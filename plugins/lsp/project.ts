// One project's running server, with the files it was told about. Files are changed behind its back (by commands, by
// people), so what it holds open is compared with the disk before each question.
import { type Context, sleep } from "@earendil-works/pi-roam/v1";
import type { ExecutionEnv } from "@earendil-works/pi-roam/v1/worker";
import { type Language, languageId } from "./languages.ts";
import type { Client, Diagnostic, Location, Position, Range } from "./protocol.ts";

const OPEN_MAX = 40;
const FILE_MAX = 1_500_000;
const ANSWER_MS = 60_000;
/** A server tells a file's errors in parts: quiet this long, they are all there. */
const QUIET_MS = 300;
/** Nothing told about a file this long after another changed: its errors are the same. */
const OTHER_MS = 1_200;
/** As long after its own change: the server keeps to itself that they are. */
const SAME_MS = 3_000;

export const addressOf = (path: string) =>
	`file://${path
		.split("/")
		.map((part) => encodeURIComponent(part))
		.join("/")}`;
export const pathOf = (address: string) => decodeURIComponent(address.replace(/^file:\/\//, ""));

/** A server that looks through the project begins within this. */
const LOOKS_MS = 500;

type Open = {
	readonly version: number;
	readonly stamp: string;
	readonly lines: readonly string[];
	/** How often the server had told errors when it was told of this. */
	readonly at: number;
};

export type Place = { readonly path: string; readonly line: number; readonly column: number; readonly text: string };
export type Symbol = {
	readonly name: string;
	readonly kind: string;
	readonly path: string;
	readonly line: number;
	readonly in?: string;
};

// biome-ignore format: the protocol's list, in its order.
const KINDS = ["file", "module", "namespace", "package", "class", "method", "property", "field", "constructor", "enum",
	"interface", "function", "variable", "constant", "string", "number", "boolean", "array", "object", "key", "null",
	"enum member", "struct", "event", "operator", "type parameter"];

type Found = {
	readonly name: string;
	readonly kind: number;
	readonly containerName?: string;
	readonly location?: Location;
	readonly selectionRange?: Range;
	readonly children?: readonly Found[];
};

export class Project {
	readonly #client: Client;
	readonly #env: ExecutionEnv;
	readonly #language: Language;
	/** See `Server`. */
	readonly #loads: boolean;
	/** The oldest looked at first. */
	readonly #open = new Map<string, Open>();
	#syncing: Promise<unknown> = Promise.resolve();
	/** When the server was last told of a change, and how often it had told errors then. */
	#last = { time: 0, at: 0 };
	#workedAt = 0;

	constructor(client: Client, env: ExecutionEnv, language: Language, loads: boolean) {
		this.#client = client;
		this.#env = env;
		this.#language = language;
		this.#loads = loads;
	}

	/** The open files that changed on disk since the server was told. */
	async changed(context: Context): Promise<string[]> {
		const open = [...this.#open];
		const stamps = await Promise.all(open.map(([path]) => this.#stamp(path, context)));
		return open.flatMap(([path, { stamp }], index) => (stamps[index] !== stamp ? [path] : []));
	}

	/** `path`'s errors as the server sees them within `waitMs`; `undefined`: it doesn't know yet, or the file is gone. */
	async diagnostics(path: string, waitMs: number, context: Context): Promise<readonly Diagnostic[] | undefined> {
		const end = Date.now() + waitMs;
		const address = addressOf(path);
		await this.tell([path], context);
		const open = this.#open.get(path);
		if (open === undefined) return undefined;
		const client = this.#client;
		if (client.capabilities.diagnosticProvider) {
			while (this.#isLooking() && Date.now() < end) await sleep(50, context);
			if (Date.now() >= end) return undefined;
			const { items } = await client.request<{ items?: readonly Diagnostic[] }>(
				"textDocument/diagnostic",
				{ textDocument: { uri: address } },
				end - Date.now(),
				context.abortSignal,
			);
			return unique([...(items ?? []), ...(client.told.get(address)?.diagnostics ?? [])]);
		}
		let tellings = client.tellings;
		let quietSince = Date.now();
		for (; Date.now() < end && !client.isOver; await sleep(30, context)) {
			if (client.tellings !== tellings || client.isWorking) {
				tellings = client.tellings;
				quietSince = Date.now();
			}
			const told = client.told.get(address);
			if (told === undefined || Date.now() - quietSince < QUIET_MS) continue;
			const passed = Date.now() - this.#last.time;
			const isCurrent = told.at > this.#last.at || (told.at > open.at ? passed > OTHER_MS : passed > SAME_MS);
			if (isCurrent) return told.diagnostics;
		}
		return undefined;
	}

	/** Where `symbol` is in `path`: on `line` (from 1), else its first place as a whole word. Throws where it isn't. */
	async position(path: string, symbol: string, line: number | undefined, context: Context): Promise<Position> {
		await this.tell([path], context);
		const lines = this.#open.get(path)?.lines;
		if (lines === undefined) throw new Error(`${path} can't be read.`);
		const word = new RegExp(`(?<![\\w$])${symbol.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w$])`);
		for (const [at, text] of lines.entries()) {
			if (line !== undefined && at !== line - 1) continue;
			const character = text.search(word);
			if (character >= 0) return { line: at, character };
		}
		throw new Error(`\`${symbol}\` isn't ${line === undefined ? "" : `on line ${line} `}in ${path}.`);
	}

	async definition(path: string, position: Position, context: Context): Promise<Place[]> {
		const found = await this.#ask<Location | readonly Location[] | null>(
			"textDocument/definition",
			{ textDocument: { uri: addressOf(path) }, position },
			context,
		);
		return this.#places(found === null ? [] : ([found].flat() as Location[]), context);
	}

	async about(path: string, position: Position, context: Context): Promise<string> {
		const found = await this.#ask<{ contents: unknown } | null>(
			"textDocument/hover",
			{ textDocument: { uri: addressOf(path) }, position },
			context,
		);
		const text = (contents: unknown): string => {
			if (typeof contents === "string") return contents;
			if (Array.isArray(contents)) return contents.map(text).join("\n");
			return (contents as { value?: string } | undefined)?.value ?? "";
		};
		return text(found?.contents).trim();
	}

	async references(path: string, position: Position, context: Context): Promise<Place[]> {
		const found = await this.#ask<readonly Location[] | null>(
			"textDocument/references",
			{ textDocument: { uri: addressOf(path) }, position, context: { includeDeclaration: true } },
			context,
		);
		return this.#places(found ?? [], context);
	}

	async outline(path: string, context: Context): Promise<Symbol[]> {
		await this.tell([path], context);
		const found = await this.#ask<readonly Found[] | null>(
			"textDocument/documentSymbol",
			{ textDocument: { uri: addressOf(path) } },
			context,
		);
		const flat = (symbols: readonly Found[], parent?: string): Symbol[] =>
			symbols.flatMap((symbol) => [
				symbolOf(symbol, path, symbol.containerName || parent),
				...flat(symbol.children ?? [], symbol.name),
			]);
		return flat(found ?? []);
	}

	/** The project's symbols with `query` in their name; `path`: a file of it, so the server has it loaded. */
	async find(query: string, path: string, context: Context): Promise<Symbol[]> {
		await this.tell([path], context);
		const found = await this.#ask<readonly Found[] | null>("workspace/symbol", { query }, context);
		return (found ?? []).map((symbol) => symbolOf(symbol, path, symbol.containerName));
	}

	/** Every file with the symbol renamed, as it would read; nothing is written. */
	async renamed(path: string, position: Position, to: string, context: Context): Promise<Map<string, string>> {
		type Edit = { readonly range: Range; readonly newText: string };
		type Change = { readonly kind?: string; readonly textDocument: { uri: string }; readonly edits: readonly Edit[] };
		const edit = await this.#ask<{
			readonly changes?: Readonly<Record<string, readonly Edit[]>>;
			readonly documentChanges?: readonly Change[];
		} | null>("textDocument/rename", { textDocument: { uri: addressOf(path) }, position, newName: to }, context);
		const edits = new Map<string, Edit[]>();
		const add = (address: string, more: readonly Edit[]) =>
			edits.set(address, [...(edits.get(address) ?? []), ...more]);
		for (const change of edit?.documentChanges ?? []) {
			if (change.kind !== undefined) throw new Error("This rename also moves files, which isn't done here.");
			add(change.textDocument.uri, change.edits);
		}
		if (edit?.documentChanges === undefined)
			for (const [address, more] of Object.entries(edit?.changes ?? {})) add(address, more);
		const files = new Map<string, string>();
		for (const [address, list] of edits) {
			const file = pathOf(address);
			const read = await this.#env.readTextFile(file, context);
			if (!read.ok) throw new Error(`${file} can't be read: ${read.error.message}`);
			files.set(file, edited(read.value, list));
		}
		return files;
	}

	/** It will soon know more. */
	#isLooking(): boolean {
		const { isWorking, hasWorked, isOver } = this.#client;
		if (isWorking) this.#workedAt = Date.now();
		if (isWorking || !this.#loads || isOver) return isWorking && !isOver;
		return !hasWorked || Date.now() - Math.max(this.#workedAt, this.#last.time) < LOOKS_MS;
	}

	close(): void {
		this.#client.close();
	}

	get isOver(): boolean {
		return this.#client.isOver;
	}

	async #ask<T>(method: string, params: unknown, context: Context): Promise<T> {
		const end = Date.now() + ANSWER_MS;
		// Asked while it loads the project, it answers from the part it has.
		for (let quiet = 0; quiet < 3 && Date.now() < end; quiet = this.#isLooking() ? 0 : quiet + 1)
			await sleep(20, context);
		return this.#client.request<T>(method, params, Math.max(1_000, end - Date.now()), context.abortSignal);
	}

	async #places(locations: readonly Location[], context: Context): Promise<Place[]> {
		const paths = [...new Set(locations.map(({ uri }) => pathOf(uri)))];
		const files = new Map(
			await Promise.all(
				paths.slice(0, 200).map(async (path) => {
					const open = this.#open.get(path)?.lines;
					if (open !== undefined) return [path, open] as const;
					const read = await this.#env.readTextFile(path, context);
					return [path, read.ok ? read.value.split(/\r?\n/) : []] as const;
				}),
			),
		);
		return locations.map(({ uri, range: { start } }) => {
			const path = pathOf(uri);
			const text = files.get(path)?.[start.line]?.trim().slice(0, 300) ?? "";
			return { path, line: start.line + 1, column: start.character + 1, text };
		});
	}

	/** Tells the server what changed on disk; `paths` are opened if they aren't. */
	tell(paths: readonly string[], context: Context): Promise<void> {
		const work = async () => {
			for (const path of paths) {
				const open = this.#open.get(path);
				if (open === undefined) continue;
				// Looked at last.
				this.#open.delete(path);
				this.#open.set(path, open);
			}
			const fresh = paths.filter((path) => !this.#open.has(path));
			for (const file of new Set([...(await this.changed(context)), ...fresh])) await this.#tell(file, context);
			for (const [oldest] of this.#open) {
				if (this.#open.size <= OPEN_MAX) break;
				this.#shut(oldest);
			}
		};
		const now = this.#syncing.then(work, work);
		this.#syncing = now.catch(() => {});
		return now;
	}

	async #tell(path: string, context: Context): Promise<void> {
		const uri = addressOf(path);
		const open = this.#open.get(path);
		const stamp = await this.#stamp(path, context);
		const read = stamp === undefined ? undefined : await this.#env.readTextFile(path, context);
		this.#client.notify("workspace/didChangeWatchedFiles", {
			changes: [{ uri, type: read?.ok ? (open === undefined ? 1 : 2) : 3 }],
		});
		if (stamp === undefined || !read?.ok || read.value.length > FILE_MAX) {
			if (open !== undefined) this.#shut(path);
			return;
		}
		const text = read.value;
		const version = (open?.version ?? 0) + 1;
		const at = this.#client.tellings;
		this.#last = { time: Date.now(), at };
		this.#open.set(path, { version, stamp, lines: text.split(/\r?\n/), at });
		if (open === undefined)
			this.#client.notify("textDocument/didOpen", {
				textDocument: { uri, languageId: languageId(this.#language, path), version, text },
			});
		else
			this.#client.notify("textDocument/didChange", { textDocument: { uri, version }, contentChanges: [{ text }] });
		this.#client.notify("textDocument/didSave", { textDocument: { uri } });
	}

	#shut(path: string): void {
		this.#open.delete(path);
		this.#client.told.delete(addressOf(path));
		this.#client.notify("textDocument/didClose", { textDocument: { uri: addressOf(path) } });
	}

	async #stamp(path: string, context: Context): Promise<string | undefined> {
		const info = await this.#env.fileInfo(path, context);
		return info.ok ? `${info.value.mtimeMs} ${info.value.size}` : undefined;
	}
}

function symbolOf({ name, kind, location, selectionRange }: Found, path: string, parent: string | undefined): Symbol {
	const start = selectionRange?.start ?? location?.range?.start;
	return {
		name,
		kind: KINDS[kind - 1] ?? "symbol",
		path: location === undefined ? path : pathOf(location.uri),
		line: (start?.line ?? 0) + 1,
		...(parent === undefined || parent === "" ? {} : { in: parent }),
	};
}

const unique = (diagnostics: readonly Diagnostic[]) => [
	...new Map(diagnostics.map((each) => [`${each.range.start.line} ${each.message}`, each])).values(),
];

/** `text` with `edits` made, the last one first so the others' places hold. */
export function edited(text: string, edits: readonly { readonly range: Range; readonly newText: string }[]): string {
	const starts = [0];
	for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) starts.push(at + 1);
	const offset = ({ line, character }: Position) => (starts[line] ?? text.length) + character;
	return edits
		.map(({ range, newText }) => ({ from: offset(range.start), to: offset(range.end), newText }))
		.sort((a, b) => b.from - a.from)
		.reduce((now, { from, to, newText }) => now.slice(0, from) + newText + now.slice(to), text);
}
