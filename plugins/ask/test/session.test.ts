// The tool in one session's worker: what ends its wait there, and Pi's own `ask` offered only without it.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	RequestInbox,
	ThingsList,
	until,
	uuidv7,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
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
import { ASK, AskKind } from "../contract.ts";
import type { Questions } from "../questions.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

const QUESTIONS: Questions = {
	questions: [
		{
			question: "Which database?",
			options: [{ label: "SQLite", description: "One file." }, { label: "Postgres" }],
		},
		{
			question: "Which pages?",
			options: [{ label: "Home" }, { label: "Shop" }, { label: "Blog" }],
			multiSelect: true,
		},
		{ question: "What is it called?" },
	],
};
let t: TestServer;
let h: TestHarness;

const asOwner = async <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> =>
	t.host.root(work, context, { principal: await owner(t, context) });

/** The requests that wait for the owner, once there are `count`. */
async function inbox(count: number) {
	const read = () =>
		asOwner(async (ctx) => (await (await ctx.get(RequestInbox, {})).actionablePage({ limit: 10 }, ctx)).rows);
	let rows = await read();
	await eventually(async () => {
		rows = await read();
		return rows.length === count;
	});
	return rows;
}

/** The one request that waits. */
const asked = async () => (await inbox(1))[0]!.request;

const calling = (questions: Questions = QUESTIONS) =>
	fauxAssistantMessage([fauxToolCall(ASK, questions)], { stopReason: "toolUse" });

/** What the owner writes in the composer meanwhile: read at the agent's next step, or once it is done. */
async function write(text: string, whenBusy: "steer" | "followUp") {
	const by = (await owner(t, context)) as Extract<PiRoamPrincipal, { kind: "person" }>;
	const author = { kind: "person", person: by.person, name: "Owner" } as const;
	const harness = await h.harness(context);
	const id = await harness.submit(undefined, { text, requestId: uuidv7(), author, whenBusy }, context);
	return (await harness.durable.submission(id, context))!.wait(context);
}

const last = () => h.results().at(-1)!;

beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER], bases: "installed" }, context);
	h = await testHarness(t, { plugins: [ROOT] }, context);
});
afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
	}
});

it("takes a message as the answer, and the question back", async () => {
	h.respond([calling(), fauxAssistantMessage("Done."), fauxAssistantMessage("Done.")]);
	const run = h.ask("go", context);
	await asked();
	// Meant for later, so no answer.
	const later = write("Then the tests", "followUp");
	await new Promise((resolve) => setTimeout(resolve, 300));
	await asked();
	assert.equal((await write("SQLite, and stop asking", "steer")).status, "done");
	assert.equal((await later).status, "done");
	assert.equal((await run).status, "done");
	assert.match(last().text, /wrote a message instead/);
	await inbox(0);
});

it("still waits after the worker started again", async () => {
	h.respond([calling(), fauxAssistantMessage("Done."), fauxAssistantMessage("Done.")]);
	h.ask("go", context).catch(() => {});
	await asked();
	await h.restart(context);
	assert.equal((await write("SQLite", "steer")).status, "done");
	assert.match(last().text, /wrote a message instead/);
	await inbox(0);
});

it("takes the question back when the run is stopped", async () => {
	h.respond([calling(), fauxAssistantMessage("Done.")]);
	const run = h.ask("go", context);
	await asked();
	const { durable } = await h.harness(context);
	const { tasks } = await durable.inspect(context);
	const conversation = tasks.find(({ record }) => record.conversationId !== undefined)!.record.conversationId!;
	await (await durable.conversation(conversation, context))!.abort(context);
	await run;
	await inbox(0);
});

it("refuses options it couldn't tell apart", async () => {
	const twice = { questions: [{ question: "Which?", options: [{ label: "A" }, { label: "A" }] }] };
	h.respond([calling(twice), fauxAssistantMessage("Done.")]);
	await h.ask("go", context);
	assert.equal(last().isError, true);
	assert.match(last().text, /labels that differ/);
	await inbox(0);
});

it("hides Pi's own ask, until it is turned off", async () => {
	const code = `return await api("pi__things__workspace");`;
	const listed = async () => {
		h.respond([
			fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
			fauxAssistantMessage("Done."),
		]);
		await h.ask("go", context);
		return last().text;
	};
	const hidden = await listed();
	assert.match(hidden, /\bask_elevation,/);
	assert.doesNotMatch(hidden, /\bask,/);

	await asOwner(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: PI_WORKSPACE, kind: AskKind.name, from: "" });
		const { rows } = await until(list, (now) => now.rows.length > 0, within("the thing", ctx));
		const thing = idOf(AskKind, rows[0]!)!;
		const hide = withTicks(await ctx.get(Workspace, { workspace: h.workspace }), "hide")!;
		await hide.hideThing({ thing, shown: false }, ctx);
	});
	await eventually(async () => /\bask,/.test(await listed()));
	h.respond([calling(), fauxAssistantMessage("Done.")]);
	await h.ask("go", context);
	assert.equal(last().isError, true);
});

async function eventually(done: () => boolean | Promise<boolean>): Promise<void> {
	for (const end = Date.now() + 20_000; !(await done()); ) {
		assert.ok(Date.now() < end, "not in time");
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
}
