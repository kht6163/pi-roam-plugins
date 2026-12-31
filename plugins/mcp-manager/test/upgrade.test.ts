// A Pi with servers of an earlier version takes this one while it runs, and keeps them.
import assert from "node:assert/strict";
import { cp, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	until,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { type McpServerId, McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { owner, type TestServer, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { DirectKind, type Entry, McpManager } from "../contract.ts";
import { httpServer } from "./http.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

it("keeps the servers of version 0.1.0", async (test) => {
	let t: TestServer = await testServer({ bases: "installed" }, context);
	test.after(() => t.close(context));
	const asOwner = async <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> =>
		t.host.root(work, context, { principal: await owner(t, context) });
	const names = () =>
		asOwner(async (ctx) => {
			const { servers } = await ctx.get(McpManager, {});
			return (await until(servers, () => true, within("the servers", ctx))).map(({ name }) => name);
		});
	const folder = join(t.userRoot, "mcp-manager");
	// What it stored then: no `clientName`, `signIn`, `bearer` or `direct`.
	await cp(ROOT, folder, { recursive: true, filter: (path) => !path.startsWith(join(ROOT, "test")) });
	const now = await readFile(join(ROOT, "store.ts"), "utf8");
	const was = now
		.replace("servers: arr(Entry) }),\n\t// Any", "servers: arr(Before) }),\n\t// Any")
		.replace("version: 4,", "version: 1,")
		.replace(/\tmigrate: .*\n/, "");
	assert.ok(was.includes("arr(Before)") && !/version: 4,|migrate/.test(was));
	const before = `import { bool, lit, nul, ThingId, union, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Name } from "./contract.ts";
const Address = obj({ kind: lit("address"), url: str() });
const Program = obj({ kind: lit("program"), words: arr(str()), folder: str() });
const Before = obj({ name: Name, transport: union([Program, Address]), perSession: bool(), place: WorkspaceId,
	id: str(), secrets: arr(str()), thing: union([ThingId, nul()]) });
`;
	await writeFile(join(folder, "store.ts"), before + was);
	await t.apply(context);
	await asOwner(async (ctx) => {
		const { info } = await ctx.get(Workspace, { workspace: PI_WORKSPACE });
		const { workspace: place } = await until(info, () => true, within("Pi", ctx));
		const transport = { kind: "address", url: "http://127.0.0.1:1/mcp" } as const;
		const draft = { name: "before", transport, secrets: [], perSession: false, place };
		assert.equal(await (await ctx.get(McpManager, {})).save(draft, ctx), "saved");
	});

	await writeFile(join(folder, "store.ts"), now);
	await t.apply(context);
	assert.deepEqual(await names(), ["before"]);
	t = await t.restart(context);
	assert.deepEqual(await names(), ["before"]);
});

it("connects by itself to an address with headers that a program sent up to 0.3.0", async (test) => {
	const http = await httpServer("right");
	test.after(() => http.close());
	const t = await testServer({ bases: "installed" }, context);
	test.after(() => t.close(context));
	const asOwner = async <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> =>
		t.host.root(work, context, { principal: await owner(t, context) });
	const folder = join(t.userRoot, "mcp-manager");
	await cp(ROOT, folder, { recursive: true, filter: (path) => !path.startsWith(join(ROOT, "test")) });
	const now = await readFile(join(ROOT, "server.ts"), "utf8");
	// Then such a server was Pi Roam's.
	const was = now.replace(/if \(.*next\.direct = true;/, "").replace("await makeDirect(entry, ctx);", ";");
	assert.ok(!/next\.direct = true|await makeDirect\(/.test(was));
	await writeFile(join(folder, "server.ts"), was);
	await t.apply(context);
	const { workspace: place } = await asOwner(async (ctx) => {
		const { info } = await ctx.get(Workspace, { workspace: PI_WORKSPACE });
		return until(info, () => true, within("Pi", ctx));
	});
	await asOwner(async (ctx) => {
		const transport = { kind: "address", url: `${http.origin}/mcp` } as const;
		const draft = { name: "web", transport, secrets: [{ name: "X-Key", value: "right" }], perSession: false, place };
		assert.equal(await (await ctx.get(McpManager, {})).save(draft, ctx), "saved");
	});
	const [before] = await asOwner(async (ctx) => {
		const { servers } = await ctx.get(McpManager, {});
		return [...(await until(servers, () => true, ctx))] as [Entry];
	});
	assert.equal(before.direct, undefined);
	const own = join(t.home, ".config/kht6163-mcp");
	await writeFile(join(own, "bridge.mjs"), "");

	await writeFile(join(folder, "server.ts"), now);
	await t.apply(context);
	const entry = await asOwner(async (ctx) => {
		const { servers } = await ctx.get(McpManager, {});
		const all = await until(
			servers,
			([first]) => first?.direct === true && first.replaces === undefined,
			within("it to be ours", ctx),
		);
		return all[0] as Entry;
	});
	await asOwner(async (ctx) => {
		const { tools } = await ctx.get(DirectKind.contract, { workspace: place, thing: entry.thing as never });
		await until(tools!, ([tool]) => tool?.name === "ask", within("its tools", ctx));
		// The one before is gone.
		await assert.rejects(ctx.get(McpServerKind.contract, { workspace: place, thing: before.thing as McpServerId }));
	});
	assert.deepEqual(await readdir(own), [`${entry.id}.json`]);
});
