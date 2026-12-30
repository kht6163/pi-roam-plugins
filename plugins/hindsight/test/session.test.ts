// The plugin in a real session, over a stand-in for Hindsight's extension: what the agent is told, its tools, what is
// saved, and where there is no memory.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type KindName, until, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import {
	owner,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";

import { HindsightKind } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

type Said = { readonly role: string; readonly content: string | { readonly text: string }[] };

/** What the stand-in heard of `what`, each as its arguments. */
const heard = <T extends unknown[] = string[]>(what: string): T[] =>
	(existsSync(process.env.HEARD!) ? readFileSync(process.env.HEARD!, "utf8") : "")
		.split("\n")
		.flatMap((line) => (line === "" ? [] : [JSON.parse(line) as [string, ...T]]))
		.flatMap(([kind, ...said]) => (kind === what ? [said as unknown as T] : []));

let folder: string;
let t: TestServer;
let h: TestHarness;
beforeEach(async () => {
	process.env.HINDSIGHT_PI_RUNTIME = fileURLToPath(new URL("stand-in.js", import.meta.url));
	folder = await realpath(await mkdtemp(join(tmpdir(), "hindsight-")));
	process.env.HEARD = join(folder, "heard");
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER], bases: "installed" }, context);
});
afterEach(async () => {
	delete process.env.HINDSIGHT_PI_RUNTIME;
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
		await rm(folder, { recursive: true, force: true });
	}
});

async function open(where: string): Promise<void> {
	const machine = await t.host.root(async (ctx) => {
		const { thing } = await ctx.get(OneThing, { kind: ThisDevice.name as KindName });
		return until(thing, (id) => id !== "", within("this device", ctx));
	}, context);
	h = await testHarness(t, { plugins: [ROOT], location: { machine, folder: where } as never }, context);
	h.respond(Array.from({ length: 20 }, () => fauxAssistantMessage("Noted.")));
}

const ask = async (text: string) => assert.equal((await h.ask(text, context)).status, "done");

/** The save after a run's end comes a moment later. */
async function saves(count: number): Promise<Said[][]> {
	const end = Date.now() + 10_000;
	while (heard("flush").length < count) {
		assert.ok(Date.now() < end, `${heard("flush").length} of ${count} saves`);
		await new Promise((resolve) => setTimeout(resolve, 10));
	}
	return heard<Said[]>("save");
}

it("tells the agent what is remembered, keeps it, and saves the session after each run", async () => {
	await open(folder);
	await ask("the plan");
	assert.equal(h.sections().get("hindsight"), "<hindsight>\nMemory of the plan\n</hindsight>");
	assert.equal(h.sections().get("hindsight_update"), undefined);
	const [first] = await saves(1);
	assert.deepEqual(heard("start"), [[folder]]);
	assert.deepEqual(heard("prompt"), [["the plan", folder, h.session]]);
	assert.deepEqual(
		first!.map(({ role, content }) => [role, typeof content === "string" ? content : content[0]!.text]),
		[
			["user", "the plan"],
			["assistant", "Noted."],
		],
	);

	await ask("nothing more");
	assert.equal(h.sections().get("hindsight_update"), undefined);
	await ask("a change");
	assert.match(h.sections().get("hindsight")!, /the plan/);
	assert.match(h.sections().get("hindsight_update")!, /Memory of a change/);
	assert.equal((await saves(3)).at(-1)!.length, 6);

	await h.restart(context);
	await ask("nothing new");
	assert.match(h.sections().get("hindsight")!, /the plan/);
	assert.match(h.sections().get("hindsight_update")!, /a change/);
	assert.deepEqual(h.errors, []);
});

it("gives the agent Hindsight's tools from the first request, asking once a run", async () => {
	await open(folder);
	h.respond([
		fauxAssistantMessage([fauxToolCall("hindsight_search_pages", { query: "ports" })], { stopReason: "toolUse" }),
		fauxAssistantMessage("Done."),
	]);
	await ask("look it up");
	assert.deepEqual(
		h.results().map(({ isError, text }) => [isError, text]),
		[[false, "Found ports"]],
	);
	await saves(1);
	assert.deepEqual(heard("call"), [["ports", folder]]);
	assert.equal(heard("prompt").length, 1);
	assert.deepEqual(h.errors, []);
});

it("leaves a session alone that works in a folder of its own", async () => {
	const scratch = join(folder, "scratch/01a2c487-c5ff-7250-b9b2-964011da3bc4");
	await mkdir(scratch, { recursive: true });
	await open(scratch);
	await ask("the plan");
	assert.equal(h.sections().get("hindsight"), undefined);
	assert.deepEqual(heard("start"), []);
	assert.deepEqual(h.errors, []);
});

it("neither reads nor saves where it is disabled, and does again once enabled", async () => {
	await open(folder);
	const show = async (shown: boolean) => {
		const thing = await t.host.root(async (ctx) => {
			const one = await ctx.get(OneThing, { kind: HindsightKind.name as KindName });
			return until(one.thing, (id) => id !== "", within("Hindsight", ctx));
		}, context);
		await t.host.root(
			async (ctx) => {
				const place = withTicks(await ctx.get(Workspace, { workspace: h.workspace }), "hide")!;
				await place.hideThing({ thing, shown } as never, ctx);
			},
			context,
			{ principal: await owner(t, context) },
		);
	};
	await show(false);
	// The worker hears of it a moment later.
	await new Promise((resolve) => setTimeout(resolve, 500));
	const before = [heard("prompt").length, heard("save").length];
	await ask("a secret");
	await new Promise((resolve) => setTimeout(resolve, 300));
	assert.deepEqual([heard("prompt").length, heard("save").length], before);
	assert.equal(h.sections().get("hindsight"), undefined);
	await show(true);
	await new Promise((resolve) => setTimeout(resolve, 500));
	await ask("the plan");
	assert.match(h.sections().get("hindsight")!, /the plan/);
	assert.deepEqual(h.errors, []);
});

it("goes on when Hindsight's program ends, and starts it again", async () => {
	await open(folder);
	await ask("crash");
	assert.equal(h.sections().get("hindsight"), undefined);
	await ask("the plan");
	assert.match(h.sections().get("hindsight")!, /the plan/);
	assert.equal(heard("start").length, 2);
});

it("goes on without Hindsight on the machine", async () => {
	process.env.HINDSIGHT_PI_RUNTIME = join(folder, "none.js");
	await open(folder);
	await ask("the plan");
	assert.equal(h.sections().get("hindsight"), undefined);
	assert.deepEqual(h.errors, []);
});
