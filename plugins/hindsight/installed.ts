// The Hindsight installed on this machine: its plugin for coding agents and the one settings file.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Status } from "./contract.ts";

/** Its extension for the pi command line; `HINDSIGHT_PI_RUNTIME` names another file. */
export const runtimeFile = (env = process.env) =>
	env.HINDSIGHT_PI_RUNTIME ?? join(homedir(), ".hindsight/coding-agents/dist/pi.js");

const CLOUD = "https://api.hindsight.ai";
const DAEMON_PORT = 9077;

/** The server Hindsight's settings name, as its own order goes: the file, then the environment. */
export async function serverUrl(env = process.env): Promise<string> {
	const file = env.HINDSIGHT_CONFIG ?? join(homedir(), ".hindsight/coding-agent.json");
	let own: Record<string, unknown> = {};
	try {
		const read: unknown = JSON.parse(await readFile(file, "utf8"));
		if (typeof read === "object" && read !== null) own = read as Record<string, unknown>;
	} catch {
		// None, or not JSON: Hindsight goes by the environment and its defaults, too.
	}
	if ((own.serverMode ?? env.HINDSIGHT_SERVER_MODE) === "daemon")
		return `http://127.0.0.1:${own.apiPort ?? env.HINDSIGHT_API_PORT ?? DAEMON_PORT}`;
	return String(own.apiUrl ?? env.HINDSIGHT_API_URL ?? CLOUD);
}

export async function look(env = process.env): Promise<Status> {
	if (!existsSync(runtimeFile(env))) return { kind: "missing" };
	const url = await serverUrl(env);
	// Shown to people: without a name and password in it.
	const server = URL.canParse(url) ? new URL(url).origin : url;
	try {
		const answer = await fetch(`${url.replace(/\/+$/, "")}/health`, { signal: AbortSignal.timeout(5_000) });
		return { kind: answer.ok ? "ready" : "offline", server };
	} catch {
		return { kind: "offline", server };
	}
}
