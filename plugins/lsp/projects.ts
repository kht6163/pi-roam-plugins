// The servers running for a session, each started at its project's first use and stopped once nobody used it a while.
import { type Context, sleep } from "@earendil-works/pi-roam/v1";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import type { ConversationId } from "@earendil-works/pi-roam/v1/worker";
import type { MachineProcessStarter } from "@earendil-works/pi-roam/v1/worker/environments";
import type { OpenHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { type Found, languageOf, serverFor } from "./languages.ts";
import { addressOf, Project } from "./project.ts";
import { Client } from "./protocol.ts";

const IDLE_MS = 5 * 60_000;
/** What was found or failed is looked at again after this. */
const KEEP_MS = 60_000;

type Running = { readonly machine: string; readonly project: Promise<Project>; usedAt: number };
type Kept<T> = { readonly value: T; readonly until: number };

/** Why there is no server for a file, in words for the agent. */
export class NoServer extends Error {}

export class Projects {
	readonly #harness: () => OpenHarness | undefined;
	readonly #processes: () => MachineProcessStarter;
	readonly #running = new Map<string, Running>();
	readonly #found = new Map<string, Kept<Promise<Found | "none" | "unrooted">>>();
	readonly #failed = new Map<string, Kept<Error>>();

	constructor(harness: () => OpenHarness | undefined, processes: () => MachineProcessStarter) {
		this.#harness = harness;
		this.#processes = processes;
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

	/** The project with the file at `path` (a full path), its server started when it isn't running; else `NoServer`. */
	async at(conversation: ConversationId, path: string, context: Context): Promise<Project> {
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
		if (found === "none")
			throw new NoServer(`No language server for ${language.name} is installed. To get one: ${language.install}`);
		if (found === "unrooted")
			throw new NoServer(
				`${path} is in no ${language.name} project: none of ${language.roots.flat().join(", ")} is above it.`,
			);

		const { root, argv, options, settings, loads, venv } = found;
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
