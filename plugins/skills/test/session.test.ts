// The plugin in a real session, over real skill files that Pi finds: what is switched off never reaches the model.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type KindName, until } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import {
	owner,
	person,
	refused,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage } from "@earendil-works/pi-roam/v1/worker";
import { SkillSwitches } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
/** Pi's own plugins that find the skills and tell the agent of them. */
const PI = ["prompt", "mentions", "environments"].map((name) =>
	join(ROOT, "../../node_modules/@earendil-works/pi-roam/plugins", name),
);

let folder: string;
let t: TestServer;
let h: TestHarness;
beforeEach(async () => {
	folder = await realpath(await mkdtemp(join(tmpdir(), "skills-")));
	for (const name of ["alpha", "beta"]) {
		await mkdir(join(folder, ".agents/skills", name), { recursive: true });
		await writeFile(
			join(folder, ".agents/skills", name, "SKILL.md"),
			`---\nname: ${name}\ndescription: Does ${name}.\n---\nDo it.\n`,
		);
	}
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER], bases: "installed" }, context);
	const machine = await t.host.root(async (ctx) => {
		const { thing } = await ctx.get(OneThing, { kind: ThisDevice.name as KindName });
		return until(thing, (id) => id !== "", within("this device", ctx));
	}, context);
	h = await testHarness(t, { plugins: [ROOT, ...PI], location: { machine, folder } as never }, context);
	h.respond(Array.from({ length: 20 }, () => fauxAssistantMessage("Noted.")));
});
afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
		await rm(folder, { recursive: true, force: true });
	}
});

const turn = async (skill: string, on: boolean) =>
	t.host.root(async (ctx) => (await ctx.get(SkillSwitches, {})).turn({ skill, on }, ctx), context, {
		principal: await owner(t, context),
	});

/** The skills the model is told of at its next request. */
async function told(): Promise<string[]> {
	assert.equal((await h.ask("Hello.", context)).status, "done");
	return [...(h.sections().get("skills") ?? "").matchAll(/<name>(alpha|beta)<\/name>/g)].map(([, name]) => name!);
}

/** Asks until the worker heard of the change. */
async function tells(names: string[]): Promise<void> {
	let now = await told();
	for (let more = 0; more < 8 && now.join() !== names.join(); more++) now = await told();
	assert.deepEqual(now, names);
}

it("tells the agent of a skill only while it is on, in a running session and after a restart", async () => {
	assert.deepEqual(await told(), ["alpha", "beta"]);
	await turn("alpha", false);
	await tells(["beta"]);
	await h.restart(context);
	assert.deepEqual(await told(), ["beta"]);
	await turn("beta", false);
	await tells([]);
	await turn("alpha", true);
	await tells(["alpha"]);
	assert.deepEqual(h.errors, []);
});

it("is the owners' alone to switch", async () => {
	const ann = await person(t, { name: "Ann" }, context);
	await refused(
		t.host.root(async (ctx) => (await ctx.get(SkillSwitches, {})).turn({ skill: "alpha", on: false }, ctx), context, {
			principal: ann,
		}),
		"forbidden",
	);
});
