// The questions on a real server with real session workers, which hear of an answer as in Pi.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	Request,
	RequestInbox,
	type SessionId,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { owner, TEST_MODEL_PROVIDER, type TestServer, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";
import type { Answers, Questions } from "../questions.ts";
import { conversation, sessionAsking } from "./asking.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

const QUESTIONS: Questions = {
	questions: [
		{ question: "Which database?", options: [{ label: "SQLite", description: "One file." }, { label: "Postgres" }] },
		{
			question: "Which pages?",
			options: [{ label: "Home" }, { label: "Shop" }, { label: "Blog" }],
			multiSelect: true,
		},
		{ question: "What is it called?" },
	],
};
const ANSWERS: Answers = {
	answers: [
		{ picked: ["SQLite"], other: "" },
		{ picked: ["Home", "Blog"], other: "a map" },
		{ picked: [], other: "Teahouse" },
	],
};
const TOLD =
	"The person answered.\n\nQuestion: Which database?\nPicked: SQLite\n\n" +
	"Question: Which pages?\nPicked: Home; Blog\nIn their own words: a map\n\n" +
	"Question: What is it called?\nIn their own words: Teahouse";

let t: TestServer;
let session: SessionId;

const asOwner = async <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> =>
	t.host.root(work, context, { principal: await owner(t, context) });

/** The one request that waits for the owner. */
async function asked() {
	for (const end = Date.now() + 20_000; ; ) {
		const { rows } = await asOwner(async (ctx) =>
			(await ctx.get(RequestInbox, {})).actionablePage({ limit: 10 }, ctx),
		);
		if (rows.length === 1) return rows[0]!.request;
		assert.ok(Date.now() < end, "nothing asked");
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
}

type Id = Awaited<ReturnType<typeof asked>>;
const answer = (request: Id, answers: Answers) =>
	asOwner(async (ctx) => (await ctx.get(Request, { request })).answer!({ answer: answers }, ctx));
const decline = (request: Id) => asOwner(async (ctx) => (await ctx.get(Request, { request })).decline!({}, ctx));

const textOf = (entry: ConversationView["entries"][number] | undefined) => {
	const content = entry?.model?.[0]?.content ?? [];
	return typeof content === "string"
		? content
		: content.map((part) => (part.type === "text" ? part.text : "")).join("");
};

/** What the agent got from its call, once it said it is done. */
const result = () =>
	asOwner(async (ctx) => {
		const read = withTicks(await conversation(session, ctx), "read")!;
		const view = (await until(
			read.view,
			(now) => (now as ConversationView | null)?.entries.some((entry) => textOf(entry) === "Done.") === true,
			within("the end", ctx),
		)) as ConversationView;
		return textOf(view.entries.findLast((entry) => entry.kind === "pi.tool-result"));
	});

beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER], bases: "installed" }, context);
	session = await sessionAsking(t, QUESTIONS);
});
afterEach(async () => {
	await t?.close(context);
});

it("gives the agent the answers, and takes only ones that fit", async () => {
	const id = await asked();
	const [first, ...rest] = ANSWERS.answers;
	for (const answers of [
		rest,
		[{ picked: ["Oracle"], other: "" }, ...rest],
		[{ picked: ["SQLite", "Postgres"], other: "" }, ...rest],
		[{ picked: ["SQLite"], other: "or not" }, ...rest],
		[first!, rest[0]!, { picked: [], other: " " }],
	])
		await assert.rejects(answer(id, { answers }));
	await answer(id, ANSWERS);
	assert.equal(await result(), TOLD);
});

it("tells the agent that the person declined", async () => {
	await decline(await asked());
	assert.match(await result(), /declined/);
});

it("still takes the answers after Pi started again", async () => {
	const id = await asked();
	t = await t.restart(context);
	assert.equal(await asked(), id);
	await answer(id, ANSWERS);
	assert.equal(await result(), TOLD);
});
