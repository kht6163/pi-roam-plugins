// The plugin in a real session, over a stand-in for Cua Driver.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type KindName, until } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import {
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxToolCall, ROOT_CONVERSATION_ID } from "@earendil-works/pi-roam/v1/worker";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

const heard = (what: string): number[] =>
	(existsSync(process.env.HEARD!) ? readFileSync(process.env.HEARD!, "utf8") : "")
		.split("\n")
		.flatMap((line) => (line === "" ? [] : [JSON.parse(line) as [string, number]]))
		.flatMap(([kind, pid]) => (kind === what ? [pid] : []));

let folder: string;
let t: TestServer;
let h: TestHarness | undefined;
beforeEach(async () => {
	folder = await realpath(await mkdtemp(join(tmpdir(), "computer-")));
	process.env.HEARD = join(folder, "heard");
	process.env.CUA_DRIVER_PATH = fileURLToPath(new URL("stand-in.mjs", import.meta.url));
});
afterEach(async () => {
	delete process.env.CUA_DRIVER_PATH;
	try {
		await h?.close(context);
	} finally {
		h = undefined;
		await t?.close(context);
		await rm(folder, { recursive: true, force: true });
	}
});

async function open(version: string): Promise<TestHarness> {
	await writeFile(`${process.env.HEARD}.version`, version);
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER], bases: "installed" }, context);
	const machine = await t.host.root(async (ctx) => {
		const { thing } = await ctx.get(OneThing, { kind: ThisDevice.name as KindName });
		return until(thing, (id) => id !== "", within("this device", ctx));
	}, context);
	h = await testHarness(t, { plugins: [ROOT], location: { machine, folder } as never }, context);
	return h;
}

const call = (name: string, args: object) =>
	fauxAssistantMessage([fauxToolCall(name, args as never)], { stopReason: "toolUse" });

/** The tools' results so far. */
async function results(own: TestHarness): Promise<string> {
	const conversation = await (await own.harness(context)).durable.conversation(ROOT_CONVERSATION_ID, context);
	return JSON.stringify((await conversation!.entries({}, 100, undefined, context)).items);
}

it("gives the agent the driver's tools, keeps what it selected, and starts the driver anew after it ended", async () => {
	const own = await open("0.89.0");
	own.respond([
		call("apps", { select: "Notes" }),
		call("computer", {}),
		call("computer", { select: "locked" }),
		call("computer", { select: "crash" }),
		call("computer", {}),
		fauxAssistantMessage("Done."),
	]);
	assert.equal(heard("start").length, 0);
	assert.equal((await own.ask("look", context)).status, "done");
	assert.match(own.sections().get("computer_use") ?? "", /real computer/);
	const said = await results(own);
	assert.match(said, /computer: Notes/);
	assert.match(said, /"mimeType":"image\/png"/);
	assert.match(said, /screen locked/);
	assert.match(said, /computer: nothing/);
	assert.equal(heard("start").length, 2);

	await own.close(context);
	h = undefined;
	const end = Date.now() + 10_000;
	while (heard("end").length === 0) {
		assert.ok(Date.now() < end, "the driver outlives the session's worker");
		await new Promise((resolve) => setTimeout(resolve, 20));
	}
	assert.equal(heard("end")[0], heard("start")[1]);
});

it("runs calls made at once one after the other, also after one that failed", async () => {
	const own = await open("0.89.0");
	const both = (first: string) =>
		fauxAssistantMessage([fauxToolCall("apps", { select: first }), fauxToolCall("computer", {})], {
			stopReason: "toolUse",
		});
	own.respond([both("Notes"), both("crash"), fauxAssistantMessage("Done.")]);
	assert.equal((await own.ask("look", context)).status, "done");
	const said = await results(own);
	assert.doesNotMatch(said, /turn is in progress/);
	assert.match(said, /computer: Notes/);
	assert.match(said, /computer: nothing/);
});

for (const [what, prepare] of Object.entries({
	"a driver that is too old": () => {},
	"no driver": () => {
		process.env.CUA_DRIVER_PATH = join(folder, "none");
	},
}))
	it(`has the agent point to the settings with ${what}`, async () => {
		prepare();
		const own = await open("0.22.1");
		own.respond([call("apps", {}), fauxAssistantMessage("Hello.")]);
		assert.equal((await own.ask("hello", context)).status, "done");
		const section = own.sections().get("computer_use") ?? "";
		assert.match(section, /isn't installed there or is older than 0\.89\.0/);
		assert.match(section, /"Computer use" in Pi's Global settings/);
		assert.doesNotMatch(section, /act on the real computer/);
		assert.equal(heard("start").length, 0);
	});
