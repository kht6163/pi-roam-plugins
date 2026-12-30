// What people type or paste, as a server's parts and back.

import { checkValue } from "@earendil-works/pi-roam/v1";
import { type Draft, Name, type Transport } from "./contract.ts";

/** A command line's words, split as a shell does, without its variables; `undefined`: none, or a quote left open. */
export function wordsOf(line: string): string[] | undefined {
	const text = line.trim();
	const words = text.match(/(?:[^\s"'\\]|\\.|"(?:[^"\\]|\\.)*"|'[^']*')+/gs) ?? [];
	if (text === "" || words.join("") !== text.replace(/(\\.|"(?:[^"\\]|\\.)*"|'[^']*')|\s+/gs, "$1")) return undefined;
	return words.map((word) =>
		word.replace(
			/\\(.)|"((?:[^"\\]|\\.)*)"|'([^']*)'/gs,
			(_all, escaped, double, single) =>
				escaped ?? (double === undefined ? single : double.replace(/\\(["\\])/g, "$1")),
		),
	);
}

/** `words` as a line that is read back as them. */
export const lineOf = (words: readonly string[]): string =>
	words.map((word) => (/^[^\s"'\\]+$/.test(word) ? word : `'${word.replaceAll("'", `'"'"'`)}'`)).join(" ");

export type Pasted = Pick<Draft, "name" | "transport" | "secrets">;

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);
const pairsOf = (value: unknown) =>
	Object.entries(isObject(value) ? value : {}).map(([name, each]) => ({ name, value: String(each) }));

const addressOf = (url: string, oauth: unknown): Transport => {
	const clientName = isObject(oauth) && typeof oauth.clientName === "string" ? oauth.clientName.trim() : "";
	return { kind: "address", url, ...(clientName === "" ? {} : { clientName }) };
};

/**
 * The servers of an mcp.json, as every agent writes it: with `mcpServers` (VS Code: `servers`) around them or without.
 * `undefined`: it is none. `skipped`: the names of those that say neither a program nor an address.
 */
export function pasted(text: string): { readonly servers: Pasted[]; readonly skipped: string[] } | undefined {
	let read: unknown;
	try {
		read = JSON.parse(text);
	} catch {
		return undefined;
	}
	if (!isObject(read)) return undefined;
	const all = read.mcpServers ?? read.servers ?? read;
	const servers: Pasted[] = [];
	const skipped: string[] = [];
	for (const [key, value] of Object.entries(isObject(all) ? all : {})) {
		const name = key
			.replace(/[^A-Za-z0-9_-]+/g, "-")
			.replace(/^[^A-Za-z0-9]+/, "")
			.slice(0, 30);
		const own = isObject(value) ? value : {};
		const url = own.url ?? own.serverUrl;
		if (checkValue(Name, name) !== undefined) skipped.push(key);
		else if (typeof url === "string" && /^https?:\/\/\S+$/.test(url))
			servers.push({ name, transport: addressOf(url, own.oauth), secrets: pairsOf(own.headers) });
		else if (typeof own.command === "string" && own.command !== "") {
			const words = [own.command, ...(Array.isArray(own.args) ? own.args.map(String) : [])];
			const folder = typeof own.cwd === "string" ? own.cwd : "";
			servers.push({ name, transport: { kind: "program", words, folder }, secrets: pairsOf(own.env) });
		} else skipped.push(key);
	}
	return servers.length + skipped.length === 0 ? undefined : { servers, skipped };
}
