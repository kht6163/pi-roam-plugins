// A repository of its own for a test: a commit, and what git ignores (dependencies, settings, a build).
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

export function write(path: string, text: string): void {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, text);
}

export function commit(cwd: string, file: string, text: string): void {
	write(join(cwd, file), text);
	git(cwd, "add", "--all");
	git(cwd, "commit", "-qm", file);
}

/** Its root, `shop` in `folder`: one of the test's own. */
export function repository(folder = realpathSync(mkdtempSync(join(tmpdir(), "worktrees-")))): string {
	const root = join(folder, "shop");
	mkdirSync(root, { recursive: true });
	git(root, "init", "-q", "-b", "main");
	git(root, "config", "user.name", "Test");
	git(root, "config", "user.email", "test@example.com");
	write(join(root, ".gitignore"), "node_modules/\n.env\ndist/\n");
	write(join(root, "node_modules/pkg/index.js"), "1");
	write(join(root, "dist/built.js"), "1");
	write(join(root, ".env"), "SECRET=1");
	commit(root, "app/a.txt", "one\n");
	return root;
}
