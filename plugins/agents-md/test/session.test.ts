// What is saved reaches the agent, by Pi's own reading of it; and who may save.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { type Ctx, BACKGROUND_CONTEXT as context, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import {
	builtInPlugin,
	owner,
	person,
	refused,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage } from "@earendil-works/pi-roam/v1/worker";
import { GlobalFile } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const HOME = process.env.HOME;

let t: TestServer;
let h: TestHarness;
beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER], bases: "installed" }, context);
	// Where the session's worker, in this process, looks.
	process.env.HOME = t.home;
	h = await testHarness(t, { plugins: [builtInPlugin("prompt")] }, context);
});
afterEach(async () => {
	process.env.HOME = HOME;
	await h?.close(context);
	await t?.close(context);
});

const saveAs = (principal: PiRoamPrincipal, text: string, before: string) =>
	t.host.root(
		async (ctx: Ctx<PiRoamPrincipal>) => (await ctx.get(GlobalFile, {})).save({ text, before }, ctx),
		context,
		{ principal },
	);
const prompt = async () => {
	h.respond([fauxAssistantMessage("Done.")]);
	assert.equal((await h.ask("go", context)).status, "done");
	return [...h.sections().values()].join("\n");
};

it("reaches a session's next request, also of one at work before", async () => {
	assert.doesNotMatch(await prompt(), /project_instructions/);
	const me = await owner(t, context);
	assert.equal(await saveAs(me, "Speak like a pirate.", ""), "saved");
	for (const end = Date.now() + 10_000; !/Speak like a pirate\./.test(await prompt()); ) assert.ok(Date.now() < end);
	assert.deepEqual(t.errors, []);
});

it("is the owner's alone", async () => {
	const other = await person(t, { name: "Leo", in: [h.workspace], role: "admin" }, context);
	await refused(saveAs(other, "Mine.", ""));
});
