// A session's worktree in git: made beside the project on a branch of its own and ready to run (what git ignores is
// copied along), looked at, merged into the project's branch and taken away. Nothing here pushes, and no work goes
// without a ref that keeps it.
//
// Made after git.ts of Kurowire (https://github.com/pasevin/kurowire), whose licence is in LICENSE-kurowire.
import type { Merged, State } from "./contract.ts";

/** Runs a command on the project's machine, in `cwd`: never a shell line, always its arguments. */
export type Shell = (
	argv: readonly string[],
	cwd: string,
) => Promise<{ readonly code: number; readonly out: string; readonly err: string }>;

export type Worktree = { readonly root: string; readonly folder: string };

/** Never copied: other worktrees, and Python's environments, whose files name the folder they were made in. */
const NEVER = new Set(["worktrees", ".worktrees", ".venv", "venv"]);

/** Not copied unless `INCLUDE` names it: what a project's tools build anew, so two never share a cache. */
const BUILT = new Set([
	".next",
	".nuxt",
	".turbo",
	".cache",
	".parcel-cache",
	".vite",
	".svelte-kit",
	".gradle",
	"dist",
	"build",
	"out",
	"target",
	"coverage",
	"DerivedData",
	"__pycache__",
]);

/** A project's list of what to copy, in the patterns of `.gitignore`; Claude Code and Codex read it too. */
const INCLUDE = ".worktreeinclude";

/** What the branches made here start with. */
export const PREFIX = "pi/";

const git = (shell: Shell, cwd: string, ...args: string[]) => shell(["git", "-c", "core.quotepath=off", ...args], cwd);

const inShort = (text: string) => text.trim().split("\n").slice(0, 4).join(" ").slice(0, 600);

const listed = (text: string) => text.split("\0").filter((each) => each !== "");

/** What git answers; throws its words when it fails. */
async function answered(shell: Shell, cwd: string, ...args: string[]): Promise<string> {
	const { code, out, err } = await git(shell, cwd, ...args);
	if (code !== 0) throw new Error(`git ${args[0]}: ${inShort(err || out)}`);
	return out;
}

/** The root of the repository `folder` is in, and the folder below it (`""`: the root); `undefined`: in none. */
export async function repositoryOf(shell: Shell, folder: string) {
	const top = await git(shell, folder, "rev-parse", "--show-toplevel");
	if (top.code !== 0) return undefined;
	const below = (await answered(shell, folder, "rev-parse", "--show-prefix")).trim().replace(/\/$/, "");
	return { root: top.out.trim(), below };
}

export const hasCommit = async (shell: Shell, root: string) =>
	(await git(shell, root, "rev-parse", "--verify", "--quiet", "HEAD^{commit}")).code === 0;

/** The branch checked out in `folder`; `""`: none. */
const branchIn = async (shell: Shell, folder: string) => {
	const { code, out } = await git(shell, folder, "symbolic-ref", "--quiet", "--short", "HEAD");
	return code === 0 ? out.trim() : "";
};

/** Beside the repository, so no tool that walks the project meets them. */
function folderFor(root: string, branch: string): string {
	const cut = root.lastIndexOf("/");
	return `${root.slice(0, cut)}/.worktrees/${root.slice(cut + 1)}/${branch.replaceAll("/", "-")}`;
}

/** `wanted`, or the first of `wanted-2`, `wanted-3`… that is neither a branch nor a folder. */
async function freeBranch(shell: Shell, root: string, wanted: string): Promise<string> {
	for (let n = 1; ; n++) {
		const name = n === 1 ? wanted : `${wanted}-${n}`;
		const branch = await git(shell, root, "rev-parse", "--verify", "--quiet", `refs/heads/${name}`);
		const folder = await shell(["test", "-e", folderFor(root, name)], root);
		if (branch.code !== 0 && folder.code !== 0) return name;
	}
}

/** Makes a worktree on a new branch named after `wanted`, from the commit `root` is at. Fails with nothing left. */
export async function addWorktree(shell: Shell, root: string, wanted: string): Promise<Worktree> {
	const branch = await freeBranch(shell, root, wanted);
	const worktree = { root, folder: folderFor(root, branch) };
	await answered(shell, root, "worktree", "add", "-b", branch, worktree.folder, "HEAD");
	try {
		await copyIgnored(shell, worktree);
	} catch (error) {
		await removeWorktree(shell, worktree);
		throw error;
	}
	return worktree;
}

/** What git ignores in `root` by `rules`: a folder as one, with a `/` at its end, where all of it is. */
const ignoredBy = async (shell: Shell, root: string, rules: string) =>
	listed(await answered(shell, root, "ls-files", "-z", "--others", "--ignored", "--directory", rules));

/** What to copy: of what git ignores, what the project's `INCLUDE` names, or without one all but what is built. */
async function toCopy(shell: Shell, root: string): Promise<string[]> {
	const isIn = (names: ReadonlySet<string>) => (path: string) => path.split("/").some((part) => names.has(part));
	const ignored = (await ignoredBy(shell, root, "--exclude-standard")).filter((path) => !isIn(NEVER)(path));
	if ((await shell(["test", "-f", `${root}/${INCLUDE}`], root)).code !== 0)
		return ignored.filter((path) => !isIn(BUILT)(path));
	const named = (await ignoredBy(shell, root, `--exclude-from=${root}/${INCLUDE}`)).filter(
		// A package's own `.env` alone would leave a `node_modules` with nothing else in it.
		(path) => !isIn(NEVER)(path) && !/(^|\/)node_modules\/./.test(path),
	);
	const below = (path: string, all: readonly string[]) =>
		all.some((each) => each === path || (each.endsWith("/") && path.startsWith(each)));
	return [
		...new Set([...ignored.filter((path) => below(path, named)), ...named.filter((path) => below(path, ignored))]),
	];
}

/**
 * Clones a file or a whole folder in one call of macOS (`clonefileat`, from the working folder: -2; a link as a link:
 * 1), where `cp -c` makes one for each file: 0.5 s instead of 6 for a `node_modules` of 39,000. Apple advises against it
 * for folders, so `cp` does it where this fails, as where something is there already.
 */
const CLONE = ["/usr/bin/perl", "-e", "exit(syscall(462, -2, $ARGV[0], -2, $ARGV[1], 1) == 0 ? 0 : 1)"];

/** Copies what git ignores (dependencies, local settings), by clones that share their storage where the disk can. */
async function copyIgnored(shell: Shell, { root, folder }: Worktree): Promise<void> {
	const isMac = (await shell(["uname", "-s"], root)).out.trim() === "Darwin";
	const clone = isMac ? ["cp", "-cRp"] : ["cp", "-Rp", "--reflink=auto"];
	for (const path of await toCopy(shell, root)) {
		const clean = path.replace(/\/$/, "");
		const parent = `${folder}/${clean}`.slice(0, `${folder}/${clean}`.lastIndexOf("/"));
		await shell(["mkdir", "-p", parent], root);
		if (isMac && (await shell([...CLONE, `${root}/${clean}`, `${folder}/${clean}`], root)).code === 0) continue;
		const by = (way: readonly string[]) => shell([...way, `${root}/${clean}`, `${parent}/`], root);
		if ((await by(clone)).code === 0) continue;
		const { code, err } = await by(["cp", "-Rp"]);
		if (code !== 0) throw new Error(`${clean}: ${inShort(err)}`);
	}
}

/** The files changed and not committed in `folder`. */
async function changedIn(shell: Shell, folder: string, untracked: "normal" | "no"): Promise<string[]> {
	const parts = listed(
		await answered(shell, folder, "status", "--porcelain", "-z", `--untracked-files=${untracked}`),
	).values();
	const files: string[] = [];
	for (const part of parts) {
		files.push(part.slice(3));
		// Where it was before.
		if (/^[RC]/.test(part)) parts.next();
	}
	return files;
}

const isThere = async (shell: Shell, { root, folder }: Worktree) =>
	(await shell(["test", "-d", folder], root)).code === 0;

export async function stateOf(shell: Shell, worktree: Worktree): Promise<State> {
	const { root, folder } = worktree;
	const into = await branchIn(shell, root);
	const none = { branch: "", into, commits: 0, changed: [], changedInProject: [], conflicts: [] };
	if (!(await isThere(shell, worktree))) return { ...none, gone: true };
	const [branch, tip, changed, changedInProject] = await Promise.all([
		branchIn(shell, folder),
		answered(shell, folder, "rev-parse", "HEAD"),
		changedIn(shell, folder, "normal"),
		changedIn(shell, root, "no"),
	]);
	const commits = Number(await answered(shell, root, "rev-list", "--count", tip.trim(), "--not", "HEAD"));
	const conflicts = commits === 0 ? [] : await conflictsOf(shell, root, tip.trim());
	return { branch, into, commits, changed, changedInProject, conflicts, gone: false };
}

/** The files a merge of `tip` into what `root` is at would conflict in. */
async function conflictsOf(shell: Shell, root: string, tip: string): Promise<string[]> {
	const args = ["--write-tree", "--name-only", "--no-messages", "-z", "HEAD", tip];
	const { code, out } = await git(shell, root, "merge-tree", ...args);
	// The tree first, then the files.
	return code === 1 ? [...new Set(listed(out).slice(1))] : [];
}

/** Whether nothing is in the way of a merge. */
export const canMerge = ({ branch, into, commits, changed, changedInProject, conflicts }: State): boolean =>
	branch !== "" &&
	into !== "" &&
	commits > 0 &&
	[changed, changedInProject, conflicts].every((all) => all.length === 0);

/** Merges into the branch checked out in the project's folder, or changes nothing. */
export async function merge(shell: Shell, worktree: Worktree): Promise<Merged> {
	const { root } = worktree;
	const state = await stateOf(shell, worktree);
	if (!canMerge(state)) return { kind: "blocked" };
	const { code, out, err } = await git(shell, root, "merge", "--no-edit", state.branch);
	if (code !== 0) {
		// A hook, or an untracked file in the way: back to where it was.
		await git(shell, root, "merge", "--abort");
		return { kind: "failed", said: inShort(err || out) };
	}
	return { kind: "merged", commit: (await answered(shell, root, "rev-parse", "--short", "HEAD")).trim() };
}

/** Whether a worktree has work that is nowhere else: commits in no branch of the project's folder, or changed files. */
export const hasOwnWork = ({ commits, changed }: State) => commits > 0 || changed.length > 0;

/** Takes a worktree and its branch away. Work that is nowhere else is kept under a ref, which it answers (`""`: none). */
export async function removeWorktree(shell: Shell, worktree: Worktree): Promise<string> {
	const { root, folder } = worktree;
	const state = await stateOf(shell, worktree);
	let kept = "";
	if (!state.gone) {
		if (hasOwnWork(state)) {
			if (state.changed.length > 0) {
				await answered(shell, folder, "add", "--all");
				const by = ["-c", "user.name=Pi", "-c", "user.email=pi@localhost"];
				const args = ["commit", "--no-verify", "--no-gpg-sign", "-m", "Uncommitted work of a deleted worktree"];
				await answered(shell, folder, ...by, ...args);
			}
			const stamp = new Date().toISOString().replace(/[-:]|\..*/g, "");
			kept = `refs/pi-worktrees/${folder.slice(folder.lastIndexOf("/") + 1)}-${stamp}`;
			await answered(shell, folder, "update-ref", kept, "HEAD");
		}
		await answered(shell, root, "worktree", "remove", "--force", folder);
	}
	await git(shell, root, "worktree", "prune");
	// Only one made here: its agent may have gone to a branch that was there before, or renamed its own to keep it.
	if (state.branch.startsWith(PREFIX)) await git(shell, root, "branch", "-D", state.branch);
	return kept;
}
