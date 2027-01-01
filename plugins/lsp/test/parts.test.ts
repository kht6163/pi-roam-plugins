import assert from "node:assert/strict";
import { it } from "node:test";
import { toldOf } from "../check.ts";
import { languageOf } from "../languages.ts";
import { addressOf, edited, pathOf } from "../project.ts";
import { reader } from "../protocol.ts";

const at = (line: number, character: number) => ({ line, character });

it("reads messages that come in pieces", () => {
	const heard: unknown[] = [];
	const read = reader((message) => heard.push(message.params));
	const message = (params: string) => {
		const body = JSON.stringify({ params });
		return Buffer.from(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
	};
	const all = Buffer.concat([message("하나"), message("둘"), message("셋")]);
	for (let from = 0; from < all.length; from += 7) read(all.subarray(from, from + 7));
	assert.deepEqual(heard, ["하나", "둘", "셋"]);
});

it("makes edits that each name their place in the old text", () => {
	const edits = [
		{ range: { start: at(0, 0), end: at(0, 3) }, newText: "total" },
		{ range: { start: at(1, 3), end: at(1, 6) }, newText: "total" },
	];
	assert.equal(edited("sum = 1\n한글 sum\n", edits), "total = 1\n한글 total\n");
});

it("writes paths as addresses and back", () => {
	const path = "/tmp/가게 #1/[id].ts";
	assert.equal(pathOf(addressOf(path)), path);
	assert.match(addressOf(path), /^file:\/\/\/tmp\/[%\w]+%20%231\/%5Bid%5D\.ts$/);
});

it("knows a file's language by its ending alone", () => {
	assert.equal(languageOf("/a/b.test.TSX")?.name, "TypeScript, JavaScript");
	assert.equal(languageOf("/a/.ts"), undefined);
	assert.equal(languageOf("/a.py/README"), undefined);
});

it("tells only the errors not told before", () => {
	const error = (message: string) => ({ range: { start: at(2, 0), end: at(2, 1) }, message, code: 7 });
	const checked = [{ path: "/a.ts", errors: [error("old"), error("new\n  more")] }];
	const text = toldOf(checked, () => new Set(["7 old"]))!;
	assert.match(text, /\/a\.ts:3:1 new more \(7\)\n\(1 told before still there\)$/);
	assert.equal(
		toldOf(checked, () => new Set(["7 old", "7 new\n  more"])),
		undefined,
	);
});
