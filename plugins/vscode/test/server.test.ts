import assert from "node:assert/strict";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { type Ctx, BACKGROUND_CONTEXT as context, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { owner, person, refused, type TestServer, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { type Ready, VsCode } from "../contract.ts";
import { linkTo } from "../links.ts";
import { vscodePlugin } from "../plugin.ts";
import { server } from "./with-code.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let t: TestServer;
let shell: string | undefined;
beforeEach(async () => {
	const { options, env } = await server();
	shell = process.env.SHELL;
	process.env.SHELL = env.SHELL;
	t = await testServer({ ...options, plugins: [ROOT, ...options.plugins] }, context);
});
afterEach(async () => {
	await t.close(context);
	if (shell === undefined) delete process.env.SHELL;
	else process.env.SHELL = shell;
});

const hold = async (ctx: Ctx<PiRoamPrincipal>) => ctx.get(VsCode, {});
type Editor = Awaited<ReturnType<typeof hold>>;

async function asOwner(on: TestServer, fn: (editor: Editor, ctx: Ctx<PiRoamPrincipal>) => Promise<void>) {
	await on.host.root(async (ctx) => fn(await hold(ctx), ctx), context, { principal: await owner(on, context) });
}

/** Waits until it runs and the forward has its address. */
async function ready(editor: Editor, ctx: Ctx<PiRoamPrincipal>): Promise<Ready> {
	await until(
		editor.status,
		(now) => now.kind === "ready" && now.remote !== null,
		within("VS Code and its forward", ctx),
	);
	return editor.status.value as Ready;
}

const status = async (url: string) => (await fetch(url)).status;

it("starts off; switched on it runs behind a private forward, and off it closes both", async () => {
	await asOwner(t, async (editor, ctx) => {
		assert.deepEqual(editor.status.value, { kind: "off" });
		assert.notEqual(editor.device.value, "");
		await editor.setOn({ on: true }, ctx);
		const { local, remote, token } = await ready(editor, ctx);
		assert.equal(remote, `https://p${new URL(local).port}.example`);
		assert.equal(await status(linkTo(local, token)), 200);
		assert.equal(await status(local), 403);
		const said = await fetch(`${local}/args?tkn=${token}`);
		const { args } = (await said.json()) as { args: string[] };
		assert.equal(args[args.indexOf("--commit-id") + 1], "ab".repeat(20));
		assert.equal(args[args.indexOf("--server-data-dir") + 1], join(t.dataDir, vscodePlugin.name));
		assert.match(said.headers.get("content-security-policy") ?? "", new RegExp(`http://localhost:${t.port}( |$)`));
		// The Pi's page may show it.
		const page = await fetch(`http://127.0.0.1:${t.port}/`);
		assert.match(page.headers.get("content-security-policy") ?? "", new RegExp(`frame-src[^;]* ${local}[ ;]`));
		await editor.setOn({ on: false }, ctx);
		await until(editor.status, (now) => now.kind === "off", within("off", ctx));
		await until(editor.on, (now) => !now, ctx);
		for (let tries = 0; ; tries++) {
			const gone = await fetch(local).then(
				() => false,
				() => true,
			);
			if (gone) break;
			assert.ok(tries < 200, "the port still answers");
			await new Promise((resolve) => setTimeout(resolve, 50));
		}
	});
});

it("starts again after it ends, and after a restart of the Pi, at the same address with the same token", async () => {
	let before: Ready | undefined;
	await asOwner(t, async (editor, ctx) => {
		await editor.setOn({ on: true }, ctx);
		before = await ready(editor, ctx);
		await fetch(`${before.local}/die`).catch(() => {});
		await until(editor.status, (now) => now.kind === "failed", within("the end seen", ctx));
		assert.deepEqual(await ready(editor, ctx), before);
	});
	t = await t.restart(context);
	await asOwner(t, async (editor, ctx) => {
		assert.deepEqual(await ready(editor, ctx), before);
	});
});

it("keeps the owner's address as an origin, and refuses what is no address", async () => {
	await asOwner(t, async (editor, ctx) => {
		await editor.setAddress({ address: "mac.tail.ts.net:8443/x" }, ctx);
		await until(editor.address, (now) => now === "https://mac.tail.ts.net:8443", within("the address", ctx));
		await refused(editor.setAddress({ address: "a b" }, ctx), "invalid", "badAddress");
		await editor.setAddress({ address: "" }, ctx);
		await until(editor.address, (now) => now === "", within("no address", ctx));
	});
});

it("is an owner's alone", async () => {
	const ann = await person(t, { name: "Ann" }, context);
	await t.host.root(async (ctx) => refused(hold(ctx), "forbidden"), context, { principal: ann });
});
