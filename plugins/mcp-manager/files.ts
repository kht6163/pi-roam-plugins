// What starts a server that has secrets, in a folder of this user's alone: a script with them for each, which Pi Roam
// runs by its path, so neither its settings nor its backups have them. And the machine's mcp.json, whose servers each
// session runs for itself.
import { randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { McpOAuthServerStore, McpOAuthState } from "@earendil-works/pi-roam/v1/server";
import type { Entry, Transport } from "./contract.ts";

export type Secrets = Readonly<Record<string, string>>;

/** `text` as one word of a shell, its `${NAME}` (as mcp.json has them) taken from the environment. */
export const shellWord = (text: string): string =>
	text
		.split(/(\$\{[A-Za-z_]\w*\})/)
		.map((part, at) => (at % 2 === 1 ? `"${part}"` : part === "" ? "" : `'${part.replaceAll("'", `'\\''`)}'`))
		.join("") || "''";

/** The script that starts a server; `bridge`: the program between Pi Roam and an address. */
export function script(transport: Transport, secrets: Secrets, { home, bridge }: { home: string; bridge: string }) {
	const lines = ["#!/bin/sh"];
	const set = (name: string, word: string) => lines.push(`export ${name}=${word}`);
	if (transport.kind === "address") {
		set("MCP_BRIDGE_URL", shellWord(transport.url));
		// By number: a header's name can't be a variable's.
		Object.entries(secrets).forEach(([name, value], at) => {
			set(`MCP_BRIDGE_NAME_${at}`, shellWord(name));
			set(`MCP_BRIDGE_VALUE_${at}`, shellWord(value));
		});
		lines.push(`exec ${shellWord(process.execPath)} ${shellWord(bridge)}`);
		return `${lines.join("\n")}\n`;
	}
	for (const [name, value] of Object.entries(secrets)) set(name, shellWord(value));
	const words = transport.words.map((word) => shellWord(word.replace(/^~(?=\/)/, home)));
	const folder = transport.folder.replace(/^~(?=\/|$)/, home);
	if (folder !== "") lines.push(`cd ${shellWord(folder)} || exit 1`);
	lines.push(
		// Pi may have been started without a terminal, and so without what the login shell adds.
		`command -v ${words[0]} >/dev/null 2>&1 ||`,
		`\tPATH=$("\${SHELL:-/bin/sh}" -lic 'printf "\\n%s" "$PATH"' 2>/dev/null </dev/null | tail -n 1)`,
		`exec ${words.join(" ")}`,
	);
	return `${lines.join("\n")}\n`;
}

/** Writes `file` whole or not at all, for this user alone. */
async function write(file: string, text: string): Promise<void> {
	const next = `${file}.${randomUUID()}`;
	try {
		await writeFile(next, text, { mode: 0o600 });
		await rename(next, file);
	} finally {
		await rm(next, { force: true });
	}
}

/** What `file` has; `undefined`: there is none. */
async function read(file: string): Promise<string | undefined> {
	try {
		return await readFile(file, "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
		throw error;
	}
}

/** The last work on each sign-in: a refresh token is good for one refresh, so they take turns. */
const turns = new Map<string, Promise<unknown>>();
function inTurn<T>(file: string, work: () => Promise<T>): Promise<T> {
	const run = (turns.get(file) ?? Promise.resolve()).then(work);
	turns.set(
		file,
		run.catch(() => {}),
	);
	return run;
}

type McpJson = { mcpServers?: Record<string, { args?: unknown }> };

/** The files of the user whose home is `home`. */
export function filesIn(home: string) {
	const folder = join(home, ".config/kht6163-mcp");
	const scriptOf = (id: string) => join(folder, `${id}.sh`);
	const secretsOf = (id: string) => join(folder, `${id}.json`);
	const signInFile = (id: string) => join(folder, `${id}.oauth.json`);
	const bridge = join(folder, "bridge.mjs");
	const machineFile = join(home, ".config/pi/mcp.json");
	/** The program Pi Roam starts for server `id`. */
	const startOf = (id: string) => ({ command: "/bin/sh", args: [scriptOf(id)] });
	const isOf = (id: string, entry: { args?: unknown } | undefined) =>
		Array.isArray(entry?.args) && entry.args[0] === scriptOf(id);

	const machineServers = async (): Promise<McpJson> => {
		const all: unknown = JSON.parse((await read(machineFile)) ?? "{}");
		if (typeof all !== "object" || all === null || Array.isArray(all)) throw new Error("mcp.json is no JSON object");
		return all as McpJson;
	};
	return {
		startOf,

		/** Has the bridge there, `text` as this version of the plugin has it. */
		async prepare(text: string): Promise<void> {
			await mkdir(folder, { recursive: true, mode: 0o700 });
			await chmod(folder, 0o700);
			await write(bridge, text);
		},

		async secretsKept(id: string): Promise<Secrets> {
			return JSON.parse((await read(secretsOf(id))) ?? "{}") as Secrets;
		},

		async keep({ id, transport }: Pick<Entry, "id" | "transport">, secrets: Secrets): Promise<void> {
			await write(secretsOf(id), JSON.stringify(secrets));
			await write(scriptOf(id), script(transport, secrets, { home, bridge }));
		},

		async forget(id: string): Promise<void> {
			await rm(scriptOf(id), { force: true });
			await rm(secretsOf(id), { force: true });
			await this.keepSignIn(id, undefined);
		},

		/** Keeps `state` as server `id`'s sign-in, or none. */
		keepSignIn: (id: string, state: McpOAuthState | undefined): Promise<void> =>
			inTurn(signInFile(id), () =>
				state === undefined ? rm(signInFile(id), { force: true }) : write(signInFile(id), JSON.stringify(state)),
			),

		/** The sign-in of server `id`, for what sends and refreshes it; none that was for another address than `url`. */
		signInOf: (id: string, url: string): McpOAuthServerStore => ({
			load: async () => {
				const state = JSON.parse((await read(signInFile(id))) ?? "null") as McpOAuthState | null;
				return state?.serverUrl === new URL(url).href ? state : undefined;
			},
			save: (state) => write(signInFile(id), JSON.stringify(state)),
			withRefreshLock: (work) => inTurn(signInFile(id), work),
		}),

		/** Whether the machine's mcp.json can take server `id` as `name`. */
		async machineTakes(id: string, name: string): Promise<"yes" | "nameTaken" | "badFile"> {
			try {
				const entry = (await machineServers()).mcpServers?.[name];
				return entry === undefined || isOf(id, entry) ? "yes" : "nameTaken";
			} catch {
				return "badFile";
			}
		},

		/** Has server `id` in the machine's mcp.json as `name`, or not at all; what others wrote in it stays. */
		async onMachine(id: string, name: string | undefined): Promise<void> {
			const all = await machineServers();
			const before = Object.entries(all.mcpServers ?? {});
			const others = before.filter(([, entry]) => !isOf(id, entry));
			if (name === undefined && others.length === before.length) return;
			// Sessions start it anew when its entry changes, and nothing else in it says that the script did.
			const env = { KHT6163_MCP_VERSION: randomUUID() };
			const own = name === undefined ? [] : [[name, { ...startOf(id), env }] as const];
			await mkdir(dirname(machineFile), { recursive: true });
			// It may be a link into someone's dotfiles.
			const file = await realpath(machineFile).catch(() => machineFile);
			await write(
				file,
				`${JSON.stringify({ ...all, mcpServers: Object.fromEntries([...others, ...own]) }, null, 2)}\n`,
			);
		},
	};
}
export type Files = ReturnType<typeof filesIn>;
