// The Language Server Protocol over a program's pipes: as much of it as the tools and the check use.
import { BACKGROUND_CONTEXT, sleep } from "@earendil-works/pi-roam/v1";

export type Position = { readonly line: number; readonly character: number };
export type Range = { readonly start: Position; readonly end: Position };
export type Location = { readonly uri: string; readonly range: Range };
export type Diagnostic = {
	readonly range: Range;
	/** 1: an error, 2: a warning. Left out: the client decides. */
	readonly severity?: number;
	readonly message: string;
	readonly code?: string | number;
	readonly source?: string;
};

type Message = {
	readonly id?: number | string;
	readonly method?: string;
	// biome-ignore lint/suspicious/noExplicitAny: each method has its own.
	readonly params?: any;
	readonly result?: unknown;
	readonly error?: { readonly code: number; readonly message: string };
};

/** What a server is run in: a `MachineProcess`. */
export type Pipes = {
	write(data: Uint8Array | string): void;
	close(): void;
	readonly exited: Promise<number>;
};

/** Its file changed or the work was dropped while the server looked: asked again. */
const AGAIN = new Set([-32801, -32802]);

class Refused extends Error {
	readonly code: number;
	constructor(code: number, message: string) {
		super(message);
		this.code = code;
	}
}

/** Messages from `onData`'s bytes, each told to `heard`. */
export function reader(heard: (message: Message) => void): (bytes: Uint8Array) => void {
	let held = Buffer.alloc(0);
	return (bytes) => {
		held = Buffer.concat([held, bytes]);
		for (;;) {
			const end = held.indexOf("\r\n\r\n");
			if (end < 0) return;
			const length = Number(/content-length:\s*(\d+)/i.exec(held.toString("latin1", 0, end))?.[1]);
			if (!Number.isFinite(length)) {
				// Not the protocol (a program that prints something first).
				held = held.subarray(end + 4);
				continue;
			}
			if (held.length < end + 4 + length) return;
			const text = held.toString("utf8", end + 4, end + 4 + length);
			held = held.subarray(end + 4 + length);
			heard(JSON.parse(text));
		}
	};
}

export class Client {
	readonly #pipes: Pipes;
	readonly #waiting = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
	readonly #working = new Set<string | number>();
	readonly #root: string;
	readonly #settings: Readonly<Record<string, unknown>>;
	#last = 0;
	#end: Error | undefined;
	capabilities: Readonly<Record<string, unknown>> = {};
	/** The last errors told by itself for each file, and which telling that was. */
	readonly told = new Map<string, { readonly diagnostics: readonly Diagnostic[]; readonly at: number }>();
	tellings = 0;
	/** It loaded the project, or looked through it, before. */
	hasWorked = false;

	private constructor(pipes: Pipes, root: string, settings: Readonly<Record<string, unknown>>) {
		this.#pipes = pipes;
		this.#root = root;
		this.#settings = settings;
	}

	/**
	 * Starts a server with `start`, given where its output goes, for the project at `root` (a `file:` address);
	 * `settings`: what it is told when it asks for a section of them.
	 */
	static async open(
		start: (onStdout: (bytes: Uint8Array) => void) => Promise<Pipes>,
		root: string,
		options: object | undefined,
		settings: Readonly<Record<string, unknown>> = {},
	): Promise<Client> {
		// It says nothing before it is asked.
		const pipes = await start(reader((message) => opened.#heard(message)));
		const opened = new Client(pipes, root, settings);
		pipes.exited.then(
			(code) => opened.#over(new Error(`The language server ended (${code}).`)),
			(error) => opened.#over(error instanceof Error ? error : new Error(String(error))),
		);
		try {
			const { capabilities } = await opened.request<{ capabilities: Record<string, unknown> }>(
				"initialize",
				{
					processId: null,
					rootUri: root,
					workspaceFolders: [{ uri: root, name: "project" }],
					initializationOptions: options,
					capabilities: {
						workspace: {
							configuration: true,
							workspaceFolders: true,
							workspaceEdit: { documentChanges: true },
							symbol: {},
						},
						textDocument: {
							synchronization: { didSave: true },
							publishDiagnostics: { versionSupport: true },
							diagnostic: {},
							definition: { linkSupport: false },
							references: {},
							hover: { contentFormat: ["plaintext", "markdown"] },
							documentSymbol: { hierarchicalDocumentSymbolSupport: true },
							rename: {},
						},
						window: { workDoneProgress: true },
					},
				},
				60_000,
			);
			opened.capabilities = capabilities;
			opened.notify("initialized", {});
			// Pyright does nothing before it.
			opened.notify("workspace/didChangeConfiguration", { settings });
			return opened;
		} catch (error) {
			opened.close();
			throw error;
		}
	}

	get isOver(): boolean {
		return this.#end !== undefined;
	}

	/** It is loading the project or looking through it. */
	get isWorking(): boolean {
		return this.#working.size > 0;
	}

	close(): void {
		this.#over(new Error("The language server was stopped."));
		this.#pipes.close();
	}

	notify(method: string, params: unknown): void {
		if (this.#end === undefined) this.#send({ method, params });
	}

	async request<T>(method: string, params: unknown, timeoutMs: number, signal?: AbortSignal): Promise<T> {
		const end = Date.now() + timeoutMs;
		for (;;) {
			try {
				return await this.#ask<T>(method, params, Math.max(1, end - Date.now()), signal);
			} catch (error) {
				if (!(error instanceof Refused && AGAIN.has(error.code)) || Date.now() + 200 > end) throw error;
				await sleep(100, BACKGROUND_CONTEXT);
			}
		}
	}

	#ask<T>(method: string, params: unknown, timeoutMs: number, signal: AbortSignal | undefined): Promise<T> {
		if (this.#end !== undefined) return Promise.reject(this.#end);
		signal?.throwIfAborted();
		const id = ++this.#last;
		return new Promise<T>((resolve, reject) => {
			const settle = () => {
				clearTimeout(timer);
				signal?.removeEventListener("abort", abort);
				this.#waiting.delete(id);
			};
			const giveUp = (error: Error) => {
				settle();
				this.notify("$/cancelRequest", { id });
				reject(error);
			};
			const abort = () => giveUp(signal?.reason);
			const timer = setTimeout(
				() => giveUp(new Error("The language server took too long. It may still be loading the project.")),
				timeoutMs,
			);
			signal?.addEventListener("abort", abort, { once: true });
			this.#waiting.set(id, {
				resolve: (value) => {
					settle();
					resolve(value as T);
				},
				reject: (error) => {
					settle();
					reject(error);
				},
			});
			this.#send({ id, method, params });
		});
	}

	#send(message: Message): void {
		const body = JSON.stringify({ jsonrpc: "2.0", ...message });
		this.#pipes.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
	}

	#over(error: Error): void {
		if (this.#end !== undefined) return;
		this.#end = error;
		for (const { reject } of [...this.#waiting.values()]) reject(error);
	}

	#heard({ id, method, params, result, error }: Message): void {
		if (method === undefined) {
			const waiting = this.#waiting.get(Number(id));
			if (error === undefined) waiting?.resolve(result);
			else waiting?.reject(new Refused(error.code, error.message));
			return;
		}
		if (id !== undefined) {
			const answer = { id, result: this.#answer(method, params) ?? null };
			if (this.#end === undefined) this.#send(answer);
			return;
		}
		if (method === "textDocument/publishDiagnostics")
			this.told.set(params.uri, { diagnostics: params.diagnostics, at: ++this.tellings });
		if (method === "$/progress") {
			if (params.value?.kind === "begin") this.#working.add(params.token);
			if (params.value?.kind === "end") {
				this.#working.delete(params.token);
				this.hasWorked = true;
			}
		}
	}

	// biome-ignore lint/suspicious/noExplicitAny: each method has its own.
	#answer(method: string, params: any): unknown {
		if (method === "workspace/configuration")
			return params.items.map(({ section }: { section?: string }) => this.#settings[section ?? ""] ?? null);
		if (method === "workspace/workspaceFolders") return [{ uri: this.#root, name: "project" }];
		// Files change through the tools alone.
		if (method === "workspace/applyEdit") return { applied: false };
		return null;
	}
}
