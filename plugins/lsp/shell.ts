// The shell on Pi's own machine, for the settings; a session has its machine's.
import { homedir } from "node:os";
import { runProgram } from "@earendil-works/pi-roam/v1/server/shell-env";
import { endOf, INSTALL_TIMEOUT_S, type Shell } from "./install.ts";

const MARK = "__pi_lsp_path__";
/** Node or Go installed meanwhile are found after this. */
const KEEP_MS = 60_000;
const MAX_BYTES = 16 * 1024 * 1024;
const TEXTS = {
	start: "The shell can't start.",
	long: "It took too long.",
	much: "It printed too much.",
	stopped: "It was stopped.",
};

/** The login shell's PATH: a Pi started by the system has a short one, without npm, go or ruby. */
async function loginPath(): Promise<string | undefined> {
	try {
		const { stdout } = await runProgram(
			process.env.SHELL ?? "/bin/sh",
			["-l", "-i", "-c", `printf %s ${MARK}; printenv PATH; printf %s ${MARK}`],
			{ env: process.env, cwd: homedir(), timeoutMs: 10_000, maxBytes: MAX_BYTES, texts: TEXTS },
		);
		return stdout.toString("utf8").split(MARK)[1]?.trim() || undefined;
	} catch {
		return undefined;
	}
}

export function localShell(): Shell {
	let path: Promise<string | undefined> | undefined;
	let readAt = 0;
	return async (script, args, { abortSignal: signal }) => {
		if (path === undefined || Date.now() - readAt > KEEP_MS) {
			path = loginPath();
			readAt = Date.now();
		}
		const PATH = (await path) ?? process.env.PATH;
		const { code, stdout, stderr } = await runProgram("/bin/sh", ["-c", script, "sh", ...args], {
			env: { ...process.env, PATH },
			cwd: homedir(),
			timeoutMs: INSTALL_TIMEOUT_S * 1000,
			maxBytes: MAX_BYTES,
			texts: TEXTS,
			...(signal === undefined ? {} : { signal }),
		});
		const printed = stdout.toString("utf8");
		if (code !== 0)
			throw new Error(endOf(stderr.toString("utf8")) || endOf(printed) || `The shell ended with ${code}.`);
		return printed;
	};
}
