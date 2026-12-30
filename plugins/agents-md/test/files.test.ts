import assert from "node:assert/strict";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { look, save } from "../files.ts";

let home: string;
beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), "agents-md-"));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

const put = (path: string, text: string) => {
	mkdirSync(dirname(join(home, path)), { recursive: true });
	writeFileSync(join(home, path), text);
};
const get = (path: string) => readFileSync(join(home, path), "utf8");

it("makes AGENTS.md where there is none, and offers the files of other agents", async () => {
	put(".pi/agent/AGENTS.md", "for the terminal");
	put(".codex/AGENTS.md", "\n");
	assert.deepEqual(await look(home), {
		file: { path: "~/.config/pi/AGENTS.md", text: "" },
		others: [{ path: "~/.pi/agent/AGENTS.md", text: "for the terminal" }],
	});
	assert.equal(await save(home, "mine", ""), "saved");
	assert.equal(get(".config/pi/AGENTS.md"), "mine");
	assert.equal(get(".pi/agent/AGENTS.md"), "for the terminal");
});

it("edits the file Pi reads when there are several", async () => {
	put(".config/pi/CLAUDE.md", "claude");
	assert.equal((await look(home)).file.path, "~/.config/pi/CLAUDE.md");
	put(".config/pi/AGENTS.md", "agents");
	put(".config/pi/AGENTS.override.md", "override");
	assert.equal(await save(home, "new", "override"), "saved");
	assert.deepEqual(
		["AGENTS.override.md", "AGENTS.md", "CLAUDE.md"].map((name) => get(`.config/pi/${name}`)),
		["new", "agents", "claude"],
	);
});

it("leaves a file that was changed meanwhile", async () => {
	put(".config/pi/AGENTS.md", "theirs");
	assert.equal(await save(home, "mine", "before"), "changed");
	assert.equal(get(".config/pi/AGENTS.md"), "theirs");
});

it("writes through a link", async () => {
	put("dotfiles/AGENTS.md", "old");
	mkdirSync(join(home, ".config/pi"), { recursive: true });
	symlinkSync(join(home, "dotfiles/AGENTS.md"), join(home, ".config/pi/AGENTS.md"));
	assert.equal(await save(home, "new", "old"), "saved");
	assert.equal(get("dotfiles/AGENTS.md"), "new");
	assert.ok(lstatSync(join(home, ".config/pi/AGENTS.md")).isSymbolicLink());
});
