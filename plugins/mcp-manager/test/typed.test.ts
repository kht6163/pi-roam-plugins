import assert from "node:assert/strict";
import { it } from "node:test";
import { lineOf, pasted, wordsOf } from "../typed.ts";

it("reads a command as a shell does, and writes it so that it is read back", () => {
	assert.deepEqual(wordsOf(` npx -y  "a b" 'c "d"' e\\ f --x="1 2" `), [
		"npx",
		"-y",
		"a b",
		'c "d"',
		"e f",
		"--x=1 2",
	]);
	for (const bad of ["", "  ", 'a "b', "a 'b", "a\\"]) assert.equal(wordsOf(bad), undefined, bad);
	const words = ["/a b/c", "", "it's", 'say "hi"', "\\n", "--url=https://x/?a=1&b=2", "한글"];
	assert.deepEqual(wordsOf(lineOf(words)), words);
});

it("finds the servers in what is pasted", () => {
	const text = JSON.stringify({
		mcpServers: {
			"my db": { command: "uvx", args: ["postgres-mcp", 1], env: { DATABASE_URI: "u" }, cwd: "/x" },
			web: { type: "http", url: "https://x/mcp", headers: { Authorization: "Bearer k" } },
			none: { type: "sdk" },
			"!!": { command: "x" },
		},
	});
	assert.deepEqual(pasted(text), {
		servers: [
			{
				name: "my-db",
				transport: { kind: "program", words: ["uvx", "postgres-mcp", "1"], folder: "/x" },
				secrets: [{ name: "DATABASE_URI", value: "u" }],
			},
			{
				name: "web",
				transport: { kind: "address", url: "https://x/mcp" },
				secrets: [{ name: "Authorization", value: "Bearer k" }],
			},
		],
		skipped: ["none", "!!"],
	});
	const named = { url: "https://x/mcp", auth: "oauth", oauth: { clientName: " An App " } };
	assert.deepEqual(pasted(JSON.stringify({ mcpServers: { named, plain: { ...named, oauth: {} } } }))?.servers, [
		{ name: "named", transport: { kind: "address", url: named.url, clientName: "An App" }, secrets: [] },
		{ name: "plain", transport: { kind: "address", url: named.url }, secrets: [] },
	]);
	assert.equal(pasted('{"a":{"command":"x"}}')?.servers.length, 1);
	assert.equal(pasted('{"servers":{"a":{"url":"http://x"}}}')?.servers.length, 1);
	for (const bad of ["", "[]", "{}", "{", '{"mcpServers":{}}']) assert.equal(pasted(bad), undefined, bad);
});
