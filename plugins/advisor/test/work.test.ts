import assert from "node:assert/strict";
import { it } from "node:test";
import { fauxAssistantMessage, fauxToolCall, type Message } from "@earendil-works/pi-roam/v1/worker";
import { changes, cut, done } from "../work.ts";

const calling = (name: string, args: object): Message[] => [fauxAssistantMessage([fauxToolCall(name, args as never)])];

it("tells a run that changed files from one that only looked", () => {
	for (const command of [
		"echo a > a.txt",
		"cat >> notes.md <<'E'\nx\nE",
		"sed -i '' 's/a/b/' a.ts",
		"rm -f a.ts",
		"git commit -m x",
		"python3 - <<'E'\nopen('a','w').write('b')\nE",
	])
		assert.equal(changes(calling("bash", { command })), true, command);
	for (const command of [
		"ls -la",
		"npm test 2>&1 | tail -5",
		"grep -rn foo src 2>/dev/null",
		"git log --oneline",
		"node -e 'console.log([1].map((a) => a))'",
		"cat a.ts >/dev/null",
	])
		assert.equal(changes(calling("bash", { command })), false, command);
	assert.equal(changes(calling("edit", { path: "a" })), true);
	assert.equal(changes(calling("codemode", { code: 'await tools.write({ path: "a", content: "b" })' })), true);
	assert.equal(changes(calling("codemode", { code: 'await tools.bash({ command: "rm a" })' })), true);
	assert.equal(changes(calling("codemode", { code: "return [1, 2].filter((a) => a > 1)" })), false);
});

it("doesn't count an edit that failed", () => {
	const [call] = calling("edit", { path: "a" });
	const { id } = (call as { content: { id: string }[] }).content[0]!;
	const failed = { role: "toolResult", toolCallId: id, toolName: "edit", content: [], isError: true, timestamp: 0 };
	assert.equal(changes([call!, failed as Message]), false);
});

it("leaves out the middle of what is long", () => {
	assert.equal(cut("short", 10), "short");
	assert.match(cut("a".repeat(50) + "b".repeat(50), 20), /^a{10}\n\[… 80 characters left out …\]\nb{10}$/);
	assert.match(done(calling("bash", { command: "ls" })), /\[call bash\] \{"command":"ls"\}/);
});
