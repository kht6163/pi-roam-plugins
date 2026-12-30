// The plugin in a real session with a scripted model of a 128,000 token window, which Pi Roam alone starts to compact
// at 78,848: the chosen limit reaches the run settings, a change is followed, and a conversation is compacted there.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type KindName, until, withTicks } from "@earendil-works/pi-roam/v1";
import { OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	owner,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, ROOT_CONVERSATION_ID } from "@earendil-works/pi-roam/v1/worker";
import { HarnessSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { CompactionKind } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const WINDOW = 128_000;

let t: TestServer;
let h: TestHarness;
beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER], bases: "installed" }, context);
	h = await testHarness(t, { plugins: [ROOT] }, context);
	h.respond(Array.from({ length: 100 }, () => fauxAssistantMessage("Noted.")));
});
afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
	}
});

/** Changes the one settings thing as the machine's owner, and `faux-1`'s own start with `model`. */
async function choose(change: { startAt?: number; room?: number }, model?: number | null): Promise<void> {
	const { thing, pi } = await t.host.root(async (ctx) => {
		const one = await ctx.get(OneThing, { kind: CompactionKind.name as KindName });
		const thing = await until(one.thing, (id) => id !== "", within("the settings thing", ctx));
		return { thing, pi: await (await ctx.get(Things, {})).pi({}, ctx) };
	}, context);
	const client = await t.client(await owner(t, context), context);
	await client.root(async (ctx) => {
		const held = await ctx.get(CompactionKind.contract, { workspace: pi, thing: thing as never });
		const edit = withTicks(held, "edit")!;
		await edit.configure(change, ctx);
		if (model !== undefined) await edit.setModel({ model: "faux-1", startAt: model }, ctx);
	}, context);
}

/** Pi Roam's compaction settings on the worker, read as it reads them: anew each time. */
async function overrides() {
	const settings = await h.host.registry(HarnessSettings, context);
	return Object.values(settings.value.compaction?.modelOverrides ?? {});
}

/** Asks for overrides until they are as `holds` wants them. */
async function settled(holds: (all: Awaited<ReturnType<typeof overrides>>) => boolean): Promise<void> {
	const end = Date.now() + 10_000;
	while (!holds(await overrides())) {
		assert.ok(Date.now() < end, `the overrides stayed ${JSON.stringify(await overrides())}`);
		await new Promise((resolve) => setTimeout(resolve, 20));
	}
}

async function compactions(): Promise<number> {
	const { durable } = await h.harness(context);
	const conversation = (await durable.conversation(ROOT_CONVERSATION_ID, context))!;
	const { items } = await conversation.entries({}, 500, undefined, context);
	return items.filter(({ kind }) => kind === "pi.compaction").length;
}

/** About 15,000 tokens. */
const LONG = "word ".repeat(12_000);

it("compacts at the chosen size, not before", async () => {
	await choose({ startAt: 50_000 });
	await settled(([all]) => all?.reserveTokens === WINDOW - 80_000 && all.backgroundTokens === 30_000);
	for (const turn of [1, 2, 3]) assert.equal((await h.ask(`${turn} ${LONG}`, context)).status, "done");
	assert.equal(await compactions(), 0, "45,000 tokens: not yet");
	assert.equal((await h.ask(`4 ${LONG}`, context)).status, "done");
	for (let more = 0; more < 5 && (await compactions()) === 0; more++) {
		await h.ask("And now?", context);
		await (await h.harness(context)).durable.waitForIdle(context);
	}
	assert.equal(await compactions(), 1);
	assert.deepEqual(h.errors, []);
});

it("follows one model's own start, and its clearing", async () => {
	assert.equal((await h.ask("Hello.", context)).status, "done");
	assert.deepEqual(await overrides(), [], "400,000 is past this window");
	await choose({}, 50_000);
	await settled((all) => all.length === 1 && all[0]!.reserveTokens === WINDOW - 80_000);
	for (const turn of [1, 2, 3, 4]) await h.ask(`${turn} ${LONG}`, context);
	for (let more = 0; more < 5 && (await compactions()) === 0; more++) {
		await h.ask("And now?", context);
		await (await h.harness(context)).durable.waitForIdle(context);
	}
	assert.equal(await compactions(), 1);
	await choose({}, null);
	await settled((all) => all.length === 0);
	assert.deepEqual(h.errors, []);
});

it("does not compact there with Pi Roam's default picked", async () => {
	await choose({ startAt: 50_000 });
	await settled((all) => all.length > 0);
	await choose({ startAt: 0 });
	await settled((all) => all.length === 0);
	for (const turn of [1, 2, 3, 4]) await h.ask(`${turn} ${LONG}`, context);
	await h.ask("And now?", context);
	await (await h.harness(context)).durable.waitForIdle(context);
	assert.equal(await compactions(), 0);
	assert.deepEqual(h.errors, []);
});
