// What the advisor may look at where the agent works: reading only, on the session's machine, without a shell.
import type { Context } from "@earendil-works/pi-roam/v1";
import type { ExecutionEnv } from "@earendil-works/pi-roam/v1/worker";
import { cut } from "./work.ts";

const OUTPUT_MAX = 40_000;
const LINES_MAX = 1_000;
const LINE_MAX = 1_000;
const TIMEOUT_S = 30;
/** No pager, no prompt, no lock taken beside the agent's own commands, no program a repository's settings name. */
const GIT = ["git", "--no-pager", "-c", "core.fsmonitor=false"];
const ENV = { GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" };

/** `command`'s output, cut; `undefined`: it failed. */
async function run(
	env: ExecutionEnv,
	command: readonly string[],
	cwd: string | undefined,
	good: readonly number[],
	context: Context,
): Promise<string | undefined> {
	let output = "";
	const ran = await env.exec(
		command,
		{
			...(cwd === undefined ? {} : { cwd }),
			env: ENV,
			timeout: TIMEOUT_S,
			onOutput: (text, _context, info) => {
				if (info.stream === "stdout" && output.length < 4 * OUTPUT_MAX) output += text;
			},
		},
		context,
	);
	return ran.ok && good.includes(ran.value.exitCode) ? output : undefined;
}

export async function readLines(env: ExecutionEnv, path: string, from: number, context: Context): Promise<string> {
	const read = await env.readTextFile(path, context);
	if (!read.ok) return `Not read: ${read.error.message}`;
	const lines = read.value.split("\n");
	const shown = lines.slice(from - 1, from - 1 + LINES_MAX);
	const text = shown.map((line, index) => `${from + index}\t${line.slice(0, LINE_MAX)}`).join("\n");
	const more = lines.length - (from - 1 + shown.length);
	return cut(more > 0 ? `${text}\n[${more} more lines]` : text, 2 * OUTPUT_MAX);
}

export async function search(env: ExecutionEnv, pattern: string, path: string, context: Context): Promise<string> {
	const skipped = [".git", "node_modules", "dist", "build", ".venv"].map((folder) => `--exclude-dir=${folder}`);
	const found = await run(env, ["grep", "-rnIE", ...skipped, "-e", pattern, "--", path], undefined, [0, 1], context);
	if (found === undefined) return "The search failed: check the pattern (extended regular expression) and the path.";
	return found === "" ? "Nothing found." : cut(found, OUTPUT_MAX);
}

/** What git says changed in `folder` since `since`, committed or not; a line saying why when it can't tell. */
export async function diff(
	env: ExecutionEnv,
	folder: string | undefined,
	since: number,
	context: Context,
): Promise<string> {
	const git = (args: readonly string[]) => run(env, [...GIT, ...args], folder, [0], context);
	const status = await git(["status", "--short", "--untracked-files=all"]);
	if (status === undefined) return "Not a git repository.";
	const before = (await git(["rev-list", "-1", `--before=${new Date(since).toISOString()}`, "HEAD"]))?.trim();
	const changed = await git(["diff", "--no-ext-diff", "--no-textconv", before || "HEAD"]);
	return [
		`Status (?? are new files, which the diff leaves out):\n${cut(status, 8_000) || "clean"}`,
		`Diff since the run began:\n${cut(changed ?? "", 2 * OUTPUT_MAX) || "empty"}`,
	].join("\n\n");
}
