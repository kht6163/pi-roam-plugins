// The Hindsight installed on this machine: its plugin for coding agents and the one settings file.
import { randomUUID } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { Connect, Connected, Place, Status } from "./contract.ts";

type Env = NodeJS.ProcessEnv;
type Settings = Record<string, unknown>;

/** Its extension for the pi command line; `HINDSIGHT_PI_RUNTIME` names another file. */
export const runtimeFile = (env: Env = process.env) =>
	env.HINDSIGHT_PI_RUNTIME ?? join(homedir(), ".hindsight/coding-agents/dist/pi.js");

const settingsFile = (env: Env) => env.HINDSIGHT_CONFIG ?? join(homedir(), ".hindsight/coding-agent.json");

/** Changes with the extension and with the settings, which it reads only as it starts. */
export const stampOf = (env: Env = process.env): string =>
	[runtimeFile(env), settingsFile(env)]
		.map((file) => statSync(file, { throwIfNoEntry: false }))
		.map((stat) => `${stat?.mtimeMs} ${stat?.size}`)
		.join();

const CLOUD = "https://api.hindsight.ai";
const DAEMON_PORT = 9077;

/** What says where the server is and how to get in: all of it goes when the server changes. */
const OF_SERVER = ["serverMode", "apiUrl", "apiToken", "apiTokenEnv", "apiHeaders", "apiHeadersCommand"];

const isSettings = (value: unknown): value is Settings =>
	typeof value === "object" && value !== null && !Array.isArray(value);
const section = (value: unknown): Settings => (isSettings(value) ? value : {});

/** The settings as written; throws for a file that is no JSON object. */
async function written(env: Env): Promise<Settings> {
	let text: string;
	try {
		text = await readFile(settingsFile(env), "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
		throw error;
	}
	const read: unknown = JSON.parse(text);
	if (!isSettings(read)) throw new Error("hindsight: its settings are no JSON object");
	return read;
}

type Access = { readonly url: string; readonly key: string; readonly headers: Settings };

/** Where Hindsight goes for pi, as its own order has it: the environment, the file, the file's part for pi. */
async function current(env: Env): Promise<Access & { readonly mode: Place["mode"] }> {
	// Not JSON: Hindsight ignores it, too.
	const file = await written(env).catch((): Settings => ({}));
	const access: Settings = {
		serverMode: env.HINDSIGHT_SERVER_MODE,
		apiUrl: env.HINDSIGHT_API_URL,
		apiPort: env.HINDSIGHT_API_PORT,
		apiToken: env.HINDSIGHT_API_TOKEN,
	};
	for (const layer of [file, section(section(file.harnesses).pi)]) {
		const named = typeof layer.apiTokenEnv === "string" ? env[layer.apiTokenEnv]?.trim() : undefined;
		Object.assign(access, layer, layer.apiToken || !named ? {} : { apiToken: named });
	}
	const url = access.serverMode === "daemon" ? `http://127.0.0.1:${access.apiPort ?? DAEMON_PORT}` : access.apiUrl;
	const base = trimmed(String(url ?? CLOUD));
	const mode = access.serverMode === "daemon" ? "daemon" : base === CLOUD ? "cloud" : "self-hosted";
	return { mode, url: base, key: String(access.apiToken ?? ""), headers: section(access.apiHeaders) };
}

const trimmed = (url: string) => url.replace(/\/+$/, "");

/** For people: without a name and password in it. */
const originOf = (url: string) => (URL.canParse(url) ? new URL(url).origin : url);

/** Asks for the banks, as `/health` answers without a key, too. */
async function tryOut({ url, key, headers }: Access): Promise<"ready" | "offline" | "denied"> {
	try {
		const answer = await fetch(`${url}/v1/default/banks`, {
			headers: { ...(headers as Record<string, string>), ...(key === "" ? {} : { authorization: `Bearer ${key}` }) },
			signal: AbortSignal.timeout(10_000),
		});
		if (answer.status === 401 || answer.status === 403) return "denied";
		// Any web server may answer; Hindsight answers with its banks.
		return answer.ok && Array.isArray(section(await answer.json()).banks) ? "ready" : "offline";
	} catch {
		return "offline";
	}
}

export async function look(env: Env = process.env): Promise<Status> {
	if (!existsSync(runtimeFile(env))) return { kind: "missing" };
	const access = await current(env);
	return { kind: await tryOut(access), server: originOf(access.url) };
}

export async function placeNow(env: Env = process.env): Promise<Place> {
	const { mode, url, key } = await current(env);
	const address = URL.canParse(url) ? Object.assign(new URL(url), { username: "", password: "" }).href : url;
	return { mode, address: trimmed(address), hasKey: key !== "" };
}

/** Writes the server into Hindsight's settings once it let us in. */
export async function connect({ mode, address = "", key = "" }: Connect, env: Env = process.env): Promise<Connected> {
	const url = mode === "cloud" ? CLOUD : addressOf(address);
	if (url === undefined) return "badAddress";
	const typed = key.trim();
	// Such a key can't be sent.
	if (/[^\x21-\x7e]/.test(typed)) return "refused";
	let file: Settings;
	try {
		file = await written(env);
	} catch {
		return "badFile";
	}
	const now = await current(env);
	// What lets us into one server is never sent to another.
	const isSame = now.url === url;
	const access = { url, key: typed || (isSame ? now.key : ""), headers: isSame ? now.headers : {} };
	const answer = await tryOut(access);
	if (answer !== "ready") return answer === "denied" ? "refused" : "noAnswer";
	const { pi, ...others } = section(file.harnesses);
	const kept = isSame ? { ...file, ...section(pi) } : {};
	const without = (from: Settings) =>
		Object.fromEntries(Object.entries(from).filter(([name]) => !OF_SERVER.includes(name)));
	await write(
		{
			...without(file),
			...Object.fromEntries(Object.entries(kept).filter(([name]) => OF_SERVER.includes(name))),
			serverMode: mode,
			// Always written: the environment's address would count without it.
			apiUrl: url,
			...(typed === "" ? {} : { apiToken: typed }),
			...(file.harnesses === undefined
				? {}
				: { harnesses: { ...others, ...(pi === undefined ? {} : { pi: without(section(pi)) }) } }),
		},
		env,
	);
	return "connected";
}

function addressOf(typed: string): string | undefined {
	const text = typed.trim();
	if (!/^https?:\/\//i.test(text) || !URL.canParse(text)) return undefined;
	const { origin, pathname, username, password } = new URL(text);
	return username === "" && password === "" ? trimmed(origin + pathname) : undefined;
}

/** Whole or not at all, for this machine's user alone: it has the key. */
async function write(settings: Settings, env: Env): Promise<void> {
	const named = settingsFile(env);
	await mkdir(dirname(named), { recursive: true });
	// A link (someone's dotfiles) stays one.
	const file = await realpath(named).catch(() => named);
	const next = `${file}.${randomUUID()}`;
	try {
		await writeFile(next, `${JSON.stringify(settings, null, 2)}\n`, { mode: 0o600 });
		await rename(next, file);
	} finally {
		await rm(next, { force: true });
	}
}
