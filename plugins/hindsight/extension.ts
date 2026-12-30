// Hindsight's extension for the pi command line, run for a session in a program of its own (`host.mjs`). It keeps what is
// Hindsight's (the bank of a folder, what to tell the agent, how a session is saved) to itself.
import { type ChildProcess, fork } from "node:child_process";
import type { JsonValue } from "@earendil-works/pi-roam/v1";

/** A session's entry as pi stores it. */
export type PiEntry = {
	readonly type: "message";
	readonly timestamp: string;
	readonly message: { readonly role: "user" | "assistant"; readonly content: unknown };
};

/** Where an event or a tool call happens; `branch`: the session so far. */
export type At = { readonly cwd: string; readonly session: string; readonly branch?: readonly PiEntry[] };

export type PiTool = { readonly name: string; readonly description: string; readonly parameters: object };

type Answer = {
	readonly id?: number;
	readonly value?: string;
	readonly error?: string;
	readonly tools?: readonly PiTool[];
	readonly notice?: string;
	readonly ready?: true;
};

type Ask =
	| { readonly ask: "recall"; readonly prompt: string; readonly at: At }
	| { readonly ask: "compacted"; readonly at: At }
	| { readonly ask: "save"; readonly at: At }
	| { readonly ask: "call"; readonly tool: string; readonly params: JsonValue; readonly at: At };

export class Extension {
	readonly #child: ChildProcess;
	readonly #waiting = new Map<number, PromiseWithResolvers<string>>();
	#next = 0;
	#ended: Error | undefined;

	private constructor(child: ChildProcess) {
		this.#child = child;
	}

	/**
	 * Starts `host` with Hindsight's extension `file` in `folder`; `onTools` hears of its tools, first before it is ready,
	 * `onNotice` of what it tells people.
	 */
	static async start(
		{ host, file, folder }: { readonly host: string; readonly file: string; readonly folder: string },
		{
			onTools,
			onNotice,
		}: { readonly onTools: (tools: readonly PiTool[]) => void; readonly onNotice: (text: string) => void },
	): Promise<Extension> {
		const child = fork(host, [file], { cwd: folder, execArgv: [], stdio: ["ignore", "ignore", "pipe", "ipc"] });
		const own = new Extension(child);
		const ready = Promise.withResolvers<void>();
		let said = "";
		child.stderr?.on("data", (data) => {
			said = `${said}${data}`.slice(-2_000);
		});
		child.on("message", (answer: Answer) => {
			if (answer.tools !== undefined) onTools(answer.tools);
			if (answer.notice !== undefined) onNotice(answer.notice);
			if (answer.ready) ready.resolve();
			if (answer.id !== undefined) own.#settle(answer.id, answer);
		});
		const end = (why: string) => {
			own.#ended ??= new Error(`hindsight: ${why}\n${said}`.trim());
			ready.reject(own.#ended);
			for (const { reject } of own.#waiting.values()) reject(own.#ended);
			own.#waiting.clear();
		};
		child.on("error", (error) => end(String(error)));
		child.on("close", (code) => end(`its program ended (${code})`));
		await ready.promise;
		return own;
	}

	get ended(): boolean {
		return this.#ended !== undefined;
	}

	/** What to tell the agent with `prompt`; `undefined`: nothing. */
	async recall(prompt: string, at: At): Promise<string | undefined> {
		return (await this.#ask({ ask: "recall", prompt, at })).trim() || undefined;
	}

	/** The agent's context was compacted: it is told anew what it was told before. */
	async compacted(at: At): Promise<void> {
		await this.#ask({ ask: "compacted", at });
	}

	/** Saves the session as `at` has it, and waits for that (Hindsight itself gives up after a while). */
	async save(at: At): Promise<void> {
		await this.#ask({ ask: "save", at });
	}

	call(tool: string, params: JsonValue, at: At): Promise<string> {
		return this.#ask({ ask: "call", tool, params, at });
	}

	/** Ends the program. */
	stop(): void {
		if (this.#child.connected) this.#child.disconnect();
	}

	/** Ends the program once it answered what it was asked. */
	async retire(): Promise<void> {
		await Promise.allSettled([...this.#waiting.values()].map(({ promise }) => promise));
		this.stop();
	}

	#ask(what: Ask): Promise<string> {
		if (this.#ended !== undefined) return Promise.reject(this.#ended);
		const id = this.#next++;
		const answer = Promise.withResolvers<string>();
		this.#waiting.set(id, answer);
		this.#child.send({ id, ...what }, (error) => {
			if (error !== null) this.#settle(id, { error: String(error) });
		});
		return answer.promise;
	}

	#settle(id: number, { value = "", error }: Answer): void {
		const waiting = this.#waiting.get(id);
		this.#waiting.delete(id);
		if (error === undefined) waiting?.resolve(value);
		else waiting?.reject(new Error(`hindsight: ${error}`));
	}
}
