import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { type KindServer, kindServer, within } from "@earendil-works/pi-roam/v1/testing";
import { CompactionKind } from "../contract.ts";
import { compactionPlugin } from "../plugin.ts";
import server from "../server.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let k: KindServer<typeof CompactionKind>;
beforeEach(async () => {
	k = await kindServer({ name: compactionPlugin.name, root: ROOT, server }, CompactionKind, context);
});
afterEach(() => k.close());

it("starts from the defaults, and an Editor changes one field at a time", async () => {
	const ann = await k.person("Ann");
	const thing = await k.thingIn(k.pi);
	await k.role(k.pi, thing, { kind: "person", person: ann.person }, "editor");
	await k.holding(ann, k.pi, thing, async (ref, ctx) => {
		await until(ref.limits!, ({ startAt, room }) => startAt === 400_000 && room === 30_000, within("defaults", ctx));
		await ref.configure!({ startAt: 80_000 }, ctx);
		await until(ref.limits!, ({ startAt, room }) => startAt === 80_000 && room === 30_000, within("start", ctx));
		await ref.configure!({ startAt: 0, room: 50_000 }, ctx);
		await until(ref.limits!, ({ startAt, room }) => startAt === 0 && room === 50_000, within("both", ctx));
		await assert.rejects(ref.configure!({ startAt: 10_000 }, ctx));
	});
});

it("sets, changes and clears one model's start, the others kept", async () => {
	const ann = await k.person("Ann");
	const thing = await k.thingIn(k.pi);
	await k.role(k.pi, thing, { kind: "person", person: ann.person }, "editor");
	await k.holding(ann, k.pi, thing, async (ref, ctx) => {
		const holds = (models: object[]) =>
			until(ref.limits!, (now) => JSON.stringify(now.models) === JSON.stringify(models), within("the models", ctx));
		await ref.setModel!({ model: "a", startAt: 100_000 }, ctx);
		await ref.setModel!({ model: "b", startAt: 0 }, ctx);
		await ref.setModel!({ model: "a", startAt: 200_000 }, ctx);
		await holds([
			{ model: "b", startAt: 0 },
			{ model: "a", startAt: 200_000 },
		]);
		await ref.configure!({ startAt: 300_000 }, ctx);
		await ref.setModel!({ model: "b", startAt: null }, ctx);
		await holds([{ model: "a", startAt: 200_000 }]);
		await assert.rejects(ref.setModel!({ model: "a", startAt: 10_000 }, ctx));
	});
});

it("lets a Viewer read only", async () => {
	const ann = await k.person("Ann");
	const thing = await k.thingIn(k.pi);
	await k.role(k.pi, thing, { kind: "person", person: ann.person }, "viewer");
	await k.holding(ann, k.pi, thing, async (ref) => {
		assert.equal(ref.configure, undefined);
		assert.equal(ref.setModel, undefined);
	});
});
