import assert from "node:assert/strict";
import { it } from "node:test";
import { DEFAULT_LIMITS, type Limits, overrideFor, overridesFor, PI_DEFAULT, piStart } from "../policy.ts";

/** Where a model starts and waits under an override. */
function points(contextWindow: number, change: Partial<Limits> = {}, model = "m") {
	const override = overrideFor({ model, contextWindow }, { ...DEFAULT_LIMITS, ...change });
	if (override === undefined) return undefined;
	const wait = contextWindow - override.reserveTokens;
	return { start: wait - override.backgroundTokens, wait };
}

it("starts at 400,000 and waits at 430,000 on every model large enough", () => {
	for (const window of [500_000, 1_000_000]) assert.deepEqual(points(window), { start: 400_000, wait: 430_000 });
});

it("leaves a model alone that Pi Roam compacts by then anyway", () => {
	for (const window of [128_000, 200_000, 272_000, 400_000 + 49_152, 0, Number.NaN])
		assert.equal(points(window), undefined, `${window}`);
	assert.equal(piStart(272_000), 222_848);
});

it("never waits later than Pi Roam would", () => {
	assert.deepEqual(points(200_000, { startAt: 120_000, room: 100_000 }), { start: 120_000, wait: 183_616 });
});

it("takes a model's own start before the one for every model", () => {
	const models = [
		{ model: "early", startAt: 150_000 },
		{ model: "pi", startAt: PI_DEFAULT },
	];
	assert.deepEqual(points(272_000, { models }, "early"), { start: 150_000, wait: 180_000 });
	assert.equal(points(1_000_000, { models }, "pi"), undefined);
	assert.deepEqual(points(1_000_000, { models }, "other"), { start: 400_000, wait: 430_000 });
	assert.deepEqual(points(272_000, { models, startAt: PI_DEFAULT }, "early"), { start: 150_000, wait: 180_000 });
	assert.equal(points(1_000_000, { models, startAt: PI_DEFAULT }, "other"), undefined);
});

it("keys the overrides by provider and model", () => {
	const offered = new Map([
		[
			"a",
			[
				{ model: "large", contextWindow: 1_000_000 },
				{ model: "small", contextWindow: 128_000 },
			],
		],
		["b", [{ model: "large", contextWindow: 500_000 }]],
	]);
	assert.deepEqual(overridesFor(offered, DEFAULT_LIMITS), {
		"a/large": { reserveTokens: 570_000, backgroundTokens: 30_000 },
		"b/large": { reserveTokens: 70_000, backgroundTokens: 30_000 },
	});
});
