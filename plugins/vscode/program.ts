// The `code serve-web` process: where `code` is, and one run of it.
import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, mkdir, mkdtemp, readlink, rm, symlink, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { homedir, tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { runProgram } from "@earendil-works/pi-roam/v1/server/shell-env";

export type Env = Readonly<Record<string, string | undefined>>;

const MARK = "__pi_vscode_env__";
const TEXTS = {
	start: "vscode: the login shell can't start",
	long: "vscode: the login shell took too long",
	much: "vscode: the login shell printed too much",
	stopped: "vscode: stopped",
};

/**
 * The login shell's environment over the server's own: a Pi started by the system has a short PATH, which would leave
 * the terminals and the language tools in VS Code without cargo, node or python.
 */
export async function shellEnv(own: Env, signal?: AbortSignal): Promise<Env> {
	const shell = own.SHELL ?? "/bin/sh";
	try {
		const { stdout } = await runProgram(shell, ["-l", "-i", "-c", `printf %s ${MARK}; env -0; printf %s ${MARK}`], {
			env: own,
			cwd: homedir(),
			timeoutMs: 10_000,
			maxBytes: 4 * 1024 * 1024,
			texts: TEXTS,
			...(signal === undefined ? {} : { signal }),
		});
		return { ...own, ...readEnv(stdout.toString("utf8")) };
	} catch {
		return own;
	}
}

/** The variables between the marks of what the shell printed (its startup files may print around them). */
export function readEnv(printed: string): Env {
	const between = printed.split(MARK)[1] ?? "";
	const pairs = between.split("\0").flatMap((line): [string, string][] => {
		const at = line.indexOf("=");
		return at > 0 ? [[line.slice(0, at), line.slice(at + 1)]] : [];
	});
	return Object.fromEntries(pairs);
}

/** The `code` command: on the PATH, else where VS Code installs it; `undefined`: not installed. */
export async function findCode(env: Env, platform: NodeJS.Platform = process.platform): Promise<string | undefined> {
	const folders = (env.PATH ?? "").split(delimiter).filter((folder) => folder !== "");
	if (platform === "darwin") {
		const inside = "Applications/Visual Studio Code.app/Contents/Resources/app/bin";
		folders.push(join("/", inside), join(env.HOME ?? homedir(), inside));
	}
	for (const folder of folders) {
		const path = join(folder, "code");
		const found = await access(path, constants.X_OK).then(
			() => true,
			() => false,
		);
		if (found) return path;
	}
	return undefined;
}

/** The build of the VS Code installed here (`code --version`'s second line); `undefined` when it doesn't say. */
export async function buildOf(code: string, env: Env, signal?: AbortSignal): Promise<string | undefined> {
	const run = runProgram(code, ["--version"], {
		env,
		cwd: homedir(),
		timeoutMs: 20_000,
		maxBytes: 64 * 1024,
		texts: TEXTS,
		...(signal === undefined ? {} : { signal }),
	});
	return run.then(
		({ stdout }) => /^[0-9a-f]{40}$/m.exec(stdout.toString("utf8"))?.[0],
		() => undefined,
	);
}

/**
 * Makes `data` the web VS Code's folder, with the extensions of the VS Code installed here: one folder for both, as two
 * windows of one VS Code share it, so what is installed in either is in the other.
 */
export async function shareExtensions(data: string, env: Env): Promise<void> {
	const shared = env.VSCODE_EXTENSIONS ?? join(env.HOME ?? homedir(), ".vscode", "extensions");
	const link = join(data, "extensions");
	await mkdir(data, { recursive: true, mode: 0o700 });
	await mkdir(shared, { recursive: true });
	if ((await readlink(link).catch(() => undefined)) === shared) return;
	// A link to an older place alone is replaced: `rm` refuses a real folder.
	await rm(link, { force: true });
	await symlink(shared, link);
}

/**
 * Runs `"$@"` in this shell's process group and ends the whole group when it exits or when standard input closes, which
 * the system does however the Pi ended: no VS Code outlives it, nor `$0`, the folder with the token.
 */
const WITH_PARENT = `exec 3<&0
"$@" </dev/null 3<&- &
child=$!
( cat <&3 >/dev/null; rm -rf "$0"; kill -TERM -$$ ) &
wait $child
code=$?
trap '' TERM
kill -TERM -$$
exit $code`;

const LOG_MAX = 4000;
const START_MS = 60_000;
const STOP_MS = 5_000;

export type Running = {
	readonly socket: string;
	/** Settles when it ended, with the end of what it printed. */
	readonly ended: Promise<string>;
	stop(): Promise<void>;
};

/** What a run takes: the command, the token it asks for, its folder (`data`) and the build it serves (none: the newest). */
export type Start = {
	readonly code: string;
	readonly token: string;
	readonly env: Env;
	readonly data: string;
	readonly build?: string | undefined;
};

/** Starts `code serve-web` on a private socket, answering once it takes requests; rejects with what it printed. */
export async function startCode({ code, token, env, data, build }: Start, signal?: AbortSignal): Promise<Running> {
	// 0700, for this user alone.
	const folder = await mkdtemp(join(tmpdir(), "pi-vscode-"));
	const socket = join(folder, "s");
	const tokenFile = join(folder, "token");
	await writeFile(tokenFile, token, { mode: 0o600 });
	const serve = ["serve-web", "--socket-path", socket, "--connection-token-file", tokenFile];
	serve.push("--server-data-dir", data);
	// The installed VS Code's own build: the two share their extensions, which are picked for a version.
	if (build !== undefined) serve.push("--commit-id", build);
	const child = spawn("/bin/sh", ["-c", WITH_PARENT, folder, code, ...serve, "--accept-server-license-terms"], {
		env: { ...env },
		cwd: homedir(),
		detached: true,
		stdio: ["pipe", "pipe", "pipe"],
	});
	let log = "";
	let live = true;
	const print = (chunk: Buffer) => {
		log = (log + chunk.toString("utf8")).slice(-LOG_MAX);
	};
	child.stdout.on("data", print);
	child.stderr.on("data", print);
	child.stdin.on("error", () => {});
	const ended = new Promise<string>((resolve) => {
		const end = () => {
			live = false;
			void rm(folder, { recursive: true, force: true }).then(() => resolve(log.replaceAll(token, "…").trim()));
		};
		child.once("error", (error) => {
			log += error.message;
			end();
		});
		child.once("exit", end);
	});
	const stop = async () => {
		if (!live) return void (await ended);
		child.stdin.end();
		const kill = setTimeout(() => {
			try {
				if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
			} catch {
				// Gone already.
			}
		}, STOP_MS);
		await ended;
		clearTimeout(kill);
	};
	const until = Date.now() + START_MS;
	while (!(await answers(socket))) {
		if (!live || signal?.aborted || Date.now() > until) {
			await stop();
			throw new Error(await ended);
		}
		await new Promise((resolve) => setTimeout(resolve, 200));
	}
	return { socket, ended, stop };
}

function answers(socketPath: string): Promise<boolean> {
	return new Promise((resolve) => {
		const asked = request({ socketPath, path: "/version", timeout: 2_000 }, (answer) => {
			answer.resume();
			resolve(true);
		});
		asked.on("timeout", () => asked.destroy());
		asked.on("error", () => resolve(false));
		asked.end();
	});
}
