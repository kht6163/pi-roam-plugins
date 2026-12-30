import assert from "node:assert/strict";
import { it } from "node:test";
import { parseTokens } from "../tokens.ts";

it("reads tokens as people write them", () => {
	const written: [string, number][] = [
		["350000", 350_000],
		[" 350,000 ", 350_000],
		["350k", 350_000],
		["350 K", 350_000],
		["1.1M", 1_100_000],
		["35만", 350_000],
		["6.5만", 65_000],
	];
	for (const [text, tokens] of written) assert.equal(parseTokens(text), tokens, text);
});

it("refuses anything else", () => {
	for (const text of ["", "lots", "-5", "1.5", "1.23456K", "35K만", "1e5", "9".repeat(20)])
		assert.equal(parseTokens(text), undefined, text);
});
