// The check in one session's worker, its model answering as the test says.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type KindName,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	ThingsList,
	until,
	uuidv7,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import {
	builtInPlugin,
	owner,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import {
	fauxAssistantMessage,
	fauxToolCall,
	type Message,
	ROOT_CONVERSATION_ID,
} from "@earendil-works/pi-roam/v1/worker";
import { type Advice, Advised, AdvisorKind } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
/** What gives the agent its file tools, and a folder to work in. */
const PLUGINS = [ROOT, builtInPlugin("tools"), builtInPlugin("environments")];

let t: TestServer;
let h: TestHarness;
let folder: string;

const asOwner = async <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> =>
	t.host.root(work, context, { principal: await owner(t, context) });

const turn = (on: boolean) =>
	asOwner(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: PI_WORKSPACE, kind: AdvisorKind.name, from: "" });
		const { rows } = await until(list, (now) => now.rows.length > 0, within("the advisor", ctx));
		const thing = idOf(AdvisorKind, rows[0]!)!;
		const edit = withTicks(await ctx.get(AdvisorKind.contract, { workspace: PI_WORKSPACE, thing }), "edit")!;
		await edit.setSession({ session: h.session, on }, ctx);
	});

const using = (name: string, args: object) =>
	fauxAssistantMessage([fauxToolCall(name, args as never)], { stopReason: "toolUse" });
const WRITING = using("write", { path: "a.ts", content: "export const a = 1;\n" });
const reporting = (...texts: string[]) =>
	using("report", { notes: texts.map((text) => ({ severity: "blocker", text })) });
const say = (text: string) => fauxAssistantMessage(text);

const conversation = async () =>
	(await (await h.harness(context)).durable.conversation(ROOT_CONVERSATION_ID, context))!;
const entries = async () =>
	(await (await conversation()).entries({ order: "ascending" }, 200, undefined, context)).items;
const advice = async () =>
	(await entries()).filter(({ kind }) => kind === Advised.kind).map(({ data }) => data as unknown as Advice);
const textOf = ({ content }: Message) =>
	typeof content === "string" ? content : content.map((part) => (part.type === "text" ? part.text : "")).join("");
/** What the agent said, each answer's text. */
const answers = async () =>
	(await entries())
		.flatMap(({ model }) => model ?? [])
		.filter(({ role }) => role === "assistant")
		.map(textOf)
		.filter((text) => text !== "");

async function ask(text = "go"): Promise<void> {
	assert.equal((await h.ask(text, context)).status, "done");
	// The run that answers a note comes after the one asked for.
	await (await conversation()).waitForIdle(context);
}

beforeEach(async () => {
	folder = await realpath(await mkdtemp(join(tmpdir(), "advisor-")));
	const git = (...args: string[]) =>
		execFileSync("git", ["-c", "user.name=A", "-c", "user.email=a@example.com", ...args], { cwd: folder });
	git("init", "-q");
	await writeFile(join(folder, "b.ts"), "export const b = 1;\n");
	git("add", "-A");
	git("commit", "-qm", "b");
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER], bases: "installed" }, context);
	const machine = await t.host.root(async (ctx) => {
		const { thing } = await ctx.get(OneThing, { kind: ThisDevice.name as KindName });
		return until(thing, (id) => id !== "", within("this device", ctx));
	}, context);
	h = await testHarness(t, { plugins: PLUGINS, location: { machine, folder } as never }, context);
});
afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
		await rm(folder, { recursive: true, force: true });
	}
});

it("checks nothing until it is turned on", async () => {
	h.respond([WRITING, say("Written.")]);
	await ask();
	assert.equal(await readFile(join(folder, "a.ts"), "utf8"), "export const a = 1;\n");
	assert.deepEqual(await advice(), []);
});

it("gives the agent what it found, once, having looked at the work", async () => {
	await turn(true);
	const seen: string[] = [];
	const looking = (next: ReturnType<typeof using>) => (asked: { readonly messages: readonly Message[] }) => {
		seen.push(textOf(asked.messages.at(-1)!));
		return next;
	};
	h.respond([
		WRITING,
		say("Written."),
		looking(using("read", { path: "b.ts" })),
		looking(using("search", { pattern: "const a" })),
		looking(reporting("a.ts:1 exports a, but b was asked for.")),
		using("write", { path: "a.ts", content: "export const b = 1;\n" }),
		say("Fixed."),
	]);
	await ask("Write b");
	assert.match(seen[0]!, /\[person\][\s\S]*Write b/);
	assert.match(seen[0]!, /\?\? a\.ts/);
	assert.match(seen[1]!, /1\texport const b = 1;/);
	assert.match(seen[2]!, /a\.ts:1:export const a = 1;/);
	assert.deepEqual(await advice(), [
		{ model: "faux-1", notes: [{ severity: "blocker", text: "a.ts:1 exports a, but b was asked for." }] },
	]);
	const note = (await entries()).find(({ kind }) => kind === Advised.kind)!;
	assert.match(textOf(note.model![0]!), /1\. \[blocker\] a\.ts:1 exports a/);
	assert.deepEqual(await answers(), ["Written.", "Fixed."]);
	assert.equal(await readFile(join(folder, "a.ts"), "utf8"), "export const b = 1;\n");
});

it("says so when there is nothing to fix, and leaves the answer", async () => {
	await turn(true);
	h.respond([WRITING, say("Written."), reporting()]);
	await ask();
	assert.deepEqual(await advice(), [{ model: "faux-1", notes: [] }]);
	assert.deepEqual(await answers(), ["Written."]);
});

it("leaves a run alone that changed nothing", async () => {
	await turn(true);
	h.respond([using("bash", { command: "ls" }), say("One file.")]);
	await ask();
	assert.deepEqual(await advice(), []);
});

it("says why a check couldn't be made", async () => {
	await turn(true);
	h.respond([WRITING, say("Written."), fauxAssistantMessage("", { stopReason: "error", errorMessage: "Over quota" })]);
	await ask();
	assert.deepEqual(await advice(), [{ model: "faux-1", notes: [], failed: "Over quota" }]);
});

it("gives way to a message the person writes meanwhile", async () => {
	await turn(true);
	let asked = () => {};
	const isAsked = new Promise<void>((resolve) => {
		asked = resolve;
	});
	h.respond([
		WRITING,
		say("Written."),
		(_asked, options) =>
			new Promise((_, reject) => {
				asked();
				options?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
			}),
		say("Stopped."),
	]);
	const run = h.ask("go", context);
	await isAsked;
	const by = (await owner(t, context)) as Extract<PiRoamPrincipal, { kind: "person" }>;
	const author = { kind: "person", person: by.person, name: "Owner" } as const;
	const harness = await h.harness(context);
	const id = await harness.submit(
		undefined,
		{ text: "Stop", requestId: uuidv7(), author, whenBusy: "steer" },
		context,
	);
	assert.equal((await (await harness.durable.submission(id, context))!.wait(context)).status, "done");
	assert.equal((await run).status, "done");
	assert.deepEqual(await advice(), []);
	assert.deepEqual(await answers(), ["Written.", "Stopped."]);
});
