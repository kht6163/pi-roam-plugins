// The tools in one session, writing to others through Pi's own Agent to agent.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	builtInPlugin,
	owner,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testModelProvider,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { FIND, READ, SEND } from "../names.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
/** Its worker part is what gives a session its Agent to agent thing. */
const PLUGINS = [ROOT, builtInPlugin("agent-to-agent")];

let t: TestServer;
let h: TestHarness;
let shop: WorkspaceId;

const asOwner = async <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> =>
	t.host.root(work, context, { principal: await owner(t, context) });

const make = (workspace: WorkspaceId, kind: string, name: string, input: object = {}) =>
	asOwner(async (ctx) => {
		const place = withTicks(await ctx.get(Workspace, { workspace }), "make")!;
		return (await place.makeWorkspace({ kind: kind as never, name, input: input as never }, ctx)).workspace;
	});

/** A session with a worker of its own, whose model gives `answers` in turn. */
async function sessionIn(place: WorkspaceId, name: string, answers: readonly string[] = []): Promise<SessionId> {
	const by = (await owner(t, context)) as Extract<PiRoamPrincipal, { kind: "person" }>;
	const provider = await testModelProvider(t, { workspace: place, by, script: answers }, context);
	return sessionOf(
		await make(place, SessionWorkspace.name, name, { model: { provider, model: "faux-1", thinking: "off" } }),
	);
}

beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER], bases: "installed" }, context);
	h = await testHarness(t, { plugins: PLUGINS }, context);
	shop = await make(PI_WORKSPACE, Project.name, "쇼핑몰", { folder: t.home });
});
afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
	}
});

/** What the agent gets from tool `name`, called from a script; a refusal's text for one that fails. */
async function call(name: string, args: object) {
	const code = `return JSON.stringify(await tools.${name}(${JSON.stringify(args)}));`;
	h.respond([
		fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
		fauxAssistantMessage("Done."),
	]);
	assert.equal((await h.ask("go", context)).status, "done");
	const { isError, text } = h.results().at(-1)!;
	return isError ? text : JSON.parse(text.slice(text.indexOf("Output:\n") + 8));
}

const names = (found: { sessions: { name: string }[] }) => found.sessions.map(({ name }) => name);

const setPrivate = (session: SessionId) =>
	asOwner(async (ctx) => {
		await withTicks(await ctx.get(Workspace, { workspace: session }), "share")!.setPrivate({ private: true }, ctx);
	});

/** What a model provider's script takes for a call of a tool. */
const calls = (tool: string, args: object) => `\u0001call ${tool} ${JSON.stringify(args)}`;

/** Starts a run in `session`, as a plugin does. */
const start = (session: SessionId) =>
	t.host.root(async (ctx) => {
		const author = { kind: "plugin", plugin: "kht6163.messages", name: "Test" } as never;
		await (await ctx.get(SessionControl, { session })).send({ text: "go", author, requestId: "start" }, ctx);
	}, context);

async function eventually<T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
	for (const end = Date.now() + 20_000; ; ) {
		const value = await read();
		if (done(value)) return value;
		assert.ok(Date.now() < end, `still ${JSON.stringify(value)}`);
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
}

it("finds the sessions it may message by name and project, the last used first", async () => {
	const blog = await make(PI_WORKSPACE, Project.name, "Blog", { folder: t.home });
	await sessionIn(shop, "결제 오류");
	await sessionIn(shop, "Café layout");
	await sessionIn(blog, "결제 글쓰기");
	await setPrivate(await sessionIn(blog, "비공개 결제"));

	const all = await call(FIND, {});
	assert.deepEqual(names(all), ["결제 글쓰기", "Café layout", "결제 오류"]);
	assert.equal(all.sessions[0].project, "Blog");
	assert.deepEqual(names(await call(FIND, { query: "결제" })), ["결제 글쓰기", "결제 오류"]);
	assert.deepEqual(names(await call(FIND, { query: "쇼핑몰 결제" })), ["결제 오류"]);
	assert.deepEqual(names(await call(FIND, { query: "cafe" })), ["Café layout"]);
	assert.deepEqual(await call(FIND, { query: "nothing like it" }), { sessions: [], total: 0 });
	const first = await call(FIND, { limit: 1 });
	assert.deepEqual([names(first), first.total], [["결제 글쓰기"], 3]);
	assert.deepEqual([h.errors, t.errors], [[], []]);
});

it("brings back the answer to each message, and reads the latest ones", async () => {
	const session = await sessionIn(shop, "Ports", ["Port 4000.", "Port 5000.", "Nobody waits."]);
	assert.deepEqual(await call(SEND, { session, message: "Which port?" }), { state: "answered", answer: "Port 4000." });
	assert.deepEqual(await call(SEND, { session, message: "And now?" }), { state: "answered", answer: "Port 5000." });
	assert.deepEqual(await call(SEND, { session, message: "So you know.", wait: false }), { state: "sent" });
	const { answers } = await eventually(
		() => call(READ, { session, count: 2 }),
		(now) => now.answers.at(-1)?.text === "Nobody waits.",
	);
	assert.deepEqual(
		answers.map(({ text, to }: { text: string; to: string }) => [text, to]),
		[
			["Port 5000.", "you"],
			["Nobody waits.", "you"],
		],
	);
	assert.deepEqual([h.errors, t.errors], [[], []]);
});

it("stops waiting after the time given, and the answer can be read later", async () => {
	const session = await sessionIn(shop, "Slow", [calls("bash", { command: "sleep 4" }), "Took a while."]);
	assert.deepEqual(await call(SEND, { session, message: "Take your time.", waitSeconds: 1 }), { state: "working" });
	const { answers } = await eventually(
		() => call(READ, { session }),
		(now) => now.state === "idle",
	);
	assert.equal(answers[0].text, "Took a while.");
});

it("messages a Private session only to answer it, and doesn't wait then", async () => {
	const script = `return await tools.${SEND}({ session: "${h.session}", message: "Which port?", wait: false });`;
	const session = await sessionIn(shop, "Private", [calls("codemode", { code: script }), "Asked.", "Thanks."]);
	await setPrivate(session);
	assert.match(await call(SEND, { session, message: "Hello?" }), /takes only replies/);
	assert.match(await call(READ, { session }), /takes only replies/);

	h.respond([fauxAssistantMessage("Noted.")]);
	await start(session);
	const found = await eventually(
		() => call(FIND, {}),
		(now) => now.total === 1,
	);
	assert.deepEqual([found.sessions[0].name, found.sessions[0].may], ["Private", "reply"]);
	assert.deepEqual(await call(SEND, { session, message: "4000." }), { state: "sent" });
	assert.match(await call(SEND, { session, message: "Again." }), /takes only replies/);
});
