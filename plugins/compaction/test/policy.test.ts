import assert from "node:assert/strict";
import { it } from "node:test";
import { DEFAULT_LIMITS, overrideFor, overridesFor, PI_DEFAULT } from "../policy.ts";

/** Where a model starts and waits under an override. */
function points(contextWindow: number, limits = DEFAULT_LIMITS) {
	const override = overrideFor(contextWindow, limits);
	if (override === undefined) return undefined;
	const wait = contextWindow - override.reserveTokens;
	return { start: wait - override.backgroundTokens, wait };
}

it("starts at 120,000 and waits at 150,000 whatever the window", () => {
	for (const window of [200_000, 272_000, 500_000, 1_000_000])
		assert.deepEqual(points(window), { start: 120_000, wait: 150_000 }, `${window}`);
});

it("leaves a model alone that Pi Roam compacts by then anyway", () => {
	assert.equal(points(128_000), undefined);
	assert.equal(points(120_000 + 49_152), undefined);
	assert.equal(points(0), undefined);
	assert.equal(points(Number.NaN), undefined);
});

it("never waits later than Pi Roam would", () => {
	assert.deepEqual(points(200_000, { startAt: 120_000, room: 100_000 }), { start: 120_000, wait: 183_616 });
});

it("gives nothing with Pi Roam's default picked", () => {
	assert.equal(points(1_000_000, { startAt: PI_DEFAULT, room: 30_000 }), undefined);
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
		"a/large": { reserveTokens: 850_000, backgroundTokens: 30_000 },
		"b/large": { reserveTokens: 350_000, backgroundTokens: 30_000 },
	});
});
