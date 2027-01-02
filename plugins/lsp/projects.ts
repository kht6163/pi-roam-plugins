// The servers running for a session, each started at its project's first use and stopped once nobody used it a while.
import { BACKGROUND_CONTEXT, type Context, reportError, sleep } from "@earendil-works/pi-roam/v1";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import type { ConversationId, ExecutionEnv } from "@earendil-works/pi-roam/v1/worker";
import type { MachineProcessStarter } from "@earendil-works/pi-roam/v1/worker/environments";
import type { OpenHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { endOf, INSTALL_TIMEOUT_S, install, isStale, type Shell } from "./install.ts";
import { type Found, type Language, languageOf, serverFor } from "./languages.ts";
import { addressOf, Project } from "./project.ts";
import { Client } from "./protocol.ts";

const IDLE_MS = 5 * 60_000;
/** What was found or failed is looked at again after this. */
const KEEP_MS = 60_000;
/** An installation isn't repeated before this, also when its server isn't found or was removed. */
const RETRY_MS = 15 * 60_000;

/** Newer servers are looked for this often. */
const UPDATE_MS = 24 * 60 * 60_000;

type Running = { readonly machine: string; readonly project: Promise<Project>; usedAt: number };
type Kept<T> = { readonly value: T; until: number };

const shellOf =
	(env: ExecutionEnv): Shell =>
	async (script, args, context) => {
		let said = "";
		let printed = "";
		const ran = await env.exec(
			["/bin/sh", "-c", script, "sh", ...args],
			{
				timeout: INSTALL_TIMEOUT_S,
				onOutput: (text, _context, { stream }) => {
					said = (said + text).slice(-4_000);
					if (stream === "stdout") printed += text;
				},
			},
			context,
		);
		if (!ran.ok) throw ran.error;
		if (ran.value.exitCode !== 0) throw new Error(endOf(said) || `The shell ended with ${ran.value.exitCode}.`);
		return printed;
	};

/** Why there is no server for a file, in words for the agent. */
export class NoServer extends Error {}

export class Projects {
	readonly #harness: () => OpenHarness | undefined;
	readonly #processes: () => MachineProcessStarter;
	readonly #running = new Map<string, Running>();
	readonly #found = new Map<string, Kept<Promise<Found | "none" | "unrooted">>>();
	readonly #failed = new Map<string, Kept<Error>>();
	readonly #mayInstall: () => boolean;
	readonly #installs = new Map<string, Kept<Promise<void>>>();
	/** When a newer one was looked for last, by machine and language. */
	readonly #updated = new Map<string, number>();
	#news: string[] = [];

	constructor(
		harness: () => OpenHarness | undefined,
		processes: () => MachineProcessStarter,
		mayInstall: () => boolean,
	) {
		this.#mayInstall = mayInstall;
		this.#harness = harness;
		this.#processes = processes;
	}

	/** What the agent is told of installations, once. */
	news(): readonly string[] {
		const news = this.#news;
		this.#news = [];
		return news;
	}

	/** Installs what is missing of `language` on `machine`, or waits for that; `NoServer` where it can't. */
	async #install(language: Language, machine: string, env: ExecutionEnv, context: Context) {
		const { name, source, install: byHand } = language;
		if (source === undefined || !this.#mayInstall())
			throw new NoServer(`No language server for ${name} is installed. To get one: ${byHand}`);
		const key = `${machine} ${name}`;
		const before = this.#installs.get(key);
		if (before !== undefined && before.until > Date.now()) return before.value;
		this.#news.push(
			`No language server for ${name} was here, so Pi is installing one now, in a folder of its own. Errors in such files are told once it is there; you have nothing to do for it.`,
		);
		const work = install(language, shellOf(env), context).finally(() => {
			now.until = Date.now() + RETRY_MS;
		});
		const value = work.catch((error: Error) => {
			const why = `The language server for ${name} couldn't be installed: ${error.message}\nBy hand: ${byHand}`;
			this.#news.push(`${why}\nGo on without it, and tell the person in your answer.`);
			throw new NoServer(why);
		});
		const now = { value, until: Number.POSITIVE_INFINITY };
		this.#installs.set(key, now);
		return value;
	}

	/** Has a newer one installed beside the one in use, which its next start takes. */
	#update(language: Language, machine: string, env: ExecutionEnv): void {
		const key = `${machine} ${language.name}`;
		if (!this.#mayInstall() || Date.now() - (this.#updated.get(key) ?? 0) < UPDATE_MS) return;
		this.#updated.set(key, Date.now());
		const shell = shellOf(env);
		const work = async () => {
			if (await isStale(language, shell, BACKGROUND_CONTEXT)) await install(language, shell, BACKGROUND_CONTEXT);
		};
		// Without the net, say: the one there goes on.
		work().catch((error: unknown) => reportError("lsp: updating a server", error, BACKGROUND_CONTEXT));
	}

	/** Where `conversation` works, and its environment there. */
	async #place(conversation: ConversationId, context: Context) {
		const harness = this.#harness();
		const location = await harness?.location(conversationKey(conversation), context);
		const env = location === undefined ? undefined : await harness!.env(location, context);
		if (location === undefined || env === undefined) throw new NoServer("There is no folder to work in here.");
		return { harness: harness!, location, env };
	}

	async path(conversation: ConversationId, path: string, context: Context): Promise<string> {
		const { env } = await this.#place(conversation, context);
		const full = await env.absolutePath(path, context);
		if (!full.ok) throw full.error;
		// One file under two names would be changed twice.
		const real = await env.canonicalPath(full.value, context);
		return real.ok ? real.value : full.value;
	}

	/**
	 * The project with the file at `path` (a full path), its server installed when it is missing and started when it
	 * isn't running; else `NoServer`. `isInstalled`: just now.
	 */
	async at(conversation: ConversationId, path: string, context: Context, isInstalled = false): Promise<Project> {
		const language = languageOf(path);
		if (language === undefined) throw new NoServer(`No language server is known for ${path}.`);
		const { harness, location, env } = await this.#place(conversation, context);
		const folder = `${location.machine} ${language.name} ${path.slice(0, path.lastIndexOf("/"))}`;
		let looked = this.#found.get(folder);
		if (looked === undefined || looked.until < Date.now()) {
			looked = { value: serverFor(language, path, env, context), until: Date.now() + KEEP_MS };
			this.#found.set(folder, looked);
			looked.value.catch(() => this.#found.delete(folder));
		}
		const found = await looked.value;
		if (found === "none") {
			if (isInstalled)
				throw new NoServer(`The language server for ${language.name} was installed, but isn't found.`);
			await this.#install(language, location.machine, env, context);
			this.#found.clear();
			return this.at(conversation, path, context, true);
		}
		if (found === "unrooted")
			throw new NoServer(
				`${path} is in no ${language.name} project: none of ${language.roots.flat().join(", ")} is above it.`,
			);

		const { root, argv, options, settings, loads, venv, isOurs } = found;
		if (isOurs && !isInstalled) this.#update(language, location.machine, env);
		const key = `${location.machine} ${root} ${argv[0]}`;
		const running = this.#running.get(key);
		if (running !== undefined) {
			running.usedAt = Date.now();
			const project = await running.project;
			if (!project.isOver) return project;
			this.#running.delete(key);
		}
		const failed = this.#failed.get(key);
		if (failed !== undefined && failed.until > Date.now()) throw failed.value;

		let said = "";
		const start = async () => {
			// Another call's end doesn't stop the server it started.
			const { machine } = location;
			const at = await harness.env({ machine, folder: root }, context);
			if (at === undefined) throw new Error("The project's folder can't be reached.");
			const client = await Client.open(
				(onStdout) =>
					this.#processes().start(
						at,
						{
							argv,
							...(venv === undefined ? {} : { env: { VIRTUAL_ENV: venv } }),
							onStdout,
							onStderr: (bytes) => {
								said = (said + Buffer.from(bytes).toString("utf8")).slice(-600);
							},
						},
						context,
					),
				addressOf(root),
				options,
				{ ...settings, ...(venv === undefined ? {} : { python: { pythonPath: `${venv}/bin/python` } }) },
			);
			return new Project(client, at, language, loads);
		};
		const project = start().catch((error: unknown) => {
			const why = `${argv[0]} doesn't start: ${said.trim() || (error as Error).message}`;
			const value = new NoServer(why);
			this.#running.delete(key);
			if (context.abortSignal?.aborted !== true) this.#failed.set(key, { value, until: Date.now() + KEEP_MS });
			throw value;
		});
		this.#running.set(key, { machine: location.machine, project, usedAt: Date.now() });
		return project;
	}

	/** The files servers hold open that changed on disk since. */
	async changed(conversation: ConversationId, context: Context): Promise<string[]> {
		if (this.#running.size === 0) return [];
		const { location } = await this.#place(conversation, context);
		const here = [...this.#running.values()].filter(({ machine }) => machine === location.machine);
		const changed = await Promise.all(
			here.map(async ({ project }) => (await project).changed(context).catch(() => [] as string[])),
		);
		return changed.flat();
	}

	/** Stops what nobody uses, until `context` ends; then everything. */
	async watch(context: Context): Promise<void> {
		try {
			for (;;) {
				await sleep(IDLE_MS / 10, context);
				for (const [key, { usedAt }] of this.#running) if (Date.now() - usedAt > IDLE_MS) this.#stop(key);
			}
		} finally {
			for (const key of [...this.#running.keys()]) this.#stop(key);
		}
	}

	#stop(key: string): void {
		const running = this.#running.get(key);
		this.#running.delete(key);
		running?.project.then(
			(project) => project.close(),
			() => {},
		);
	}
}
