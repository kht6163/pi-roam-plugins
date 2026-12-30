// On a session's worker: Hindsight's extension for pi, wired to the session. Its memory reaches the agent as sections of
// the prompt, which Pi Roam sends only when they change; its tools are the agent's; each run's end saves the session.

import { existsSync } from "node:fs";
import { pluginFile } from "@earendil-works/chord/plugins";
import {
	BACKGROUND_CONTEXT,
	type Context,
	contribute,
	defineFacet,
	type JsonValue,
	reportError,
	until,
	untilAborted,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { type ConversationKey, conversationId, conversationKey, INPUT_ENTRY } from "@earendil-works/pi-roam/v1/harness";
import {
	type ConversationId,
	type EntryId,
	type EntryRecord,
	GenerationTask,
	hook,
	type PromptSection,
	WorkerBusy,
	WorkerRuntime,
} from "@earendil-works/pi-roam/v1/worker";
import {
	againAll,
	againWhen,
	defineTool,
	SessionHarness,
	SessionSettings,
	shownText,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { HindsightKind, Notice } from "./contract.ts";
import { type At, Extension, type PiEntry, type PiTool } from "./extension.ts";
import { runtimeFile, stampOf } from "./installed.ts";
import { hindsightPlugin } from "./plugin.ts";
import { piEntry, said } from "./transcript.ts";

/** A session without a project works in a folder of its own, made for it: no project to remember. */
const SCRATCH = /[\\/]scratch[\\/][0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The section with the first memories and how to use the tools, and the one with what came after them. */
const FIRST = "hindsight";
const LATER = "hindsight_update";

/** A request waits at most this long for memories. Hindsight's own limits are shorter, but for a slow start. */
const RECALL_MS = 45_000;

const COMPACTION_ENTRY = "pi.compaction";

const PAGE = 100;

export default defineFacet((host) => {
	contribute(host, hindsightPlugin.id("memory"), (self) => {
		const runtime = self.registry(WorkerRuntime);
		const harness = self.registry(SessionHarness);
		const settings = self.registry(SessionSettings);
		const saving = self.writable(0);
		self.contribute(WorkerBusy, saving);
		const tools = self.writable<readonly PiTool[]>([]);
		/** This device while the agents may use Hindsight; `undefined`: they may not here. */
		let device: string | undefined;
		let running: { readonly stamp: string; readonly started: Promise<Extension | undefined> } | undefined;

		const main = (): ConversationKey | undefined => (settings.value?.known ? settings.value.main : undefined);

		const start = async (folder: string): Promise<Extension | undefined> => {
			const file = runtimeFile();
			let own: readonly PiTool[] = [];
			const onTools = (now: readonly PiTool[]) => {
				own = now;
				tools.set(now);
			};
			try {
				if (existsSync(file))
					return await Extension.start({ host: pluginFile("host.mjs"), file, folder }, { onTools, onNotice });
				return undefined;
			} catch (error) {
				reportError("hindsight: its extension for pi doesn't start", error, BACKGROUND_CONTEXT);
				return undefined;
			} finally {
				// None while Hindsight is off for this folder, or has no key.
				if (own.length === 0 && tools.value.length > 0) tools.set([]);
			}
		};

		/** What Hindsight tells people, for the main conversation: shown there, never to the agent. */
		const onNotice = (text: string) => {
			const id = main();
			if (id === undefined) return;
			const write = async () => {
				const conversation = await harness.value?.durable.conversation(conversationId(id), BACKGROUND_CONTEXT);
				await conversation?.submit(
					{ type: "write", entry: { kind: Notice.kind, data: { text } } },
					BACKGROUND_CONTEXT,
				);
			};
			write().catch((error: unknown) => reportError("hindsight: showing a notice", error, BACKGROUND_CONTEXT));
		};

		/** Its extension for `folder`, started anew after it ended, was updated or got other settings. */
		const extensionFor = async (folder: string): Promise<Extension | undefined> => {
			const stamp = stampOf();
			const last = running;
			const own = await last?.started;
			// Another caller was faster.
			if (last !== running) return extensionFor(folder);
			if (last === undefined || last.stamp !== stamp || own?.ended) {
				running = { stamp, started: start(folder) };
				void own?.retire();
			}
			return running?.started;
		};
		self.onLive(async (ctx) => {
			try {
				await untilAborted(ctx);
			} finally {
				(await running?.started)?.stop();
			}
		});

		/** Hindsight where `conversation` works now; `undefined`: no memory there. */
		const here = async (conversation: ConversationKey, context: Context) => {
			const location = await harness.value?.location(conversation, context);
			if (location === undefined || location.machine !== device || SCRATCH.test(location.folder)) return undefined;
			const hindsight = await extensionFor(location.folder);
			const at: At = { cwd: location.folder, session: runtime.value.session };
			return hindsight === undefined ? undefined : { hindsight, at };
		};

		// What the agent is told, by the section, and the input it was last asked for.
		const told = new Map<string, string>();
		let asked: EntryId | undefined;
		let asking: Promise<void> = Promise.resolve();

		const ask = async (id: ConversationId, isTold: boolean, context: Context): Promise<void> => {
			const { input, compacted } = await news(id, asked, context);
			if (input === undefined) return;
			asked = input.id;
			const prompt = said(input).trim();
			const memory = prompt === "" ? undefined : await here(conversationKey(id), context);
			if (compacted) await memory?.hindsight.compacted(memory.at);
			const memories = await memory?.hindsight.recall(prompt, memory.at);
			if (memories !== undefined) told.set(isTold || told.has(FIRST) ? LATER : FIRST, memories);
		};

		/** The newest input after entry `after`, and whether the context was compacted since the one before it. */
		const news = async (id: ConversationId, after: EntryId | undefined, context: Context) => {
			const conversation = await harness.value?.durable.conversation(id, context);
			const query = after === undefined ? {} : { minEntryId: (after + 1) as EntryId };
			let input: EntryRecord | undefined;
			let compacted = false;
			let page = await conversation?.entries(query, PAGE, undefined, context);
			while (page !== undefined) {
				for (const entry of page.items) {
					if (entry.kind === COMPACTION_ENTRY) compacted = true;
					if (entry.kind !== INPUT_ENTRY) continue;
					if (input !== undefined && after === undefined) return { input, compacted };
					input ??= entry;
				}
				if (page.next === undefined) break;
				page = await conversation?.entries(query, PAGE, page.next, context);
			}
			return { input, compacted };
		};

		const section = (key: string): PromptSection => ({
			key,
			render: async ({ conversationId, shown }, context) => {
				if (conversationId === undefined || conversationKey(conversationId) !== main()) return undefined;
				const isTold = shownText(shown, FIRST) !== undefined;
				// Both sections of a request, and the requests of a run, ask once for each input.
				asking = asking.then(() =>
					within(RECALL_MS, ask(conversationId, isTold, context)).catch((error: unknown) => {
						if (context.abortSignal?.aborted !== true) reportError("hindsight: recalling", error, context);
					}),
				);
				await asking;
				// A new worker knows of none: what the agent was told stays.
				return told.get(key) ?? shownText(shown, key);
			},
		});

		let saves: Promise<void> = Promise.resolve();
		const save = async (id: ConversationId): Promise<void> => {
			const context = BACKGROUND_CONTEXT;
			const conversation = await harness.value?.durable.conversation(id, context);
			if (conversation === undefined) return;
			const branch: PiEntry[] = [];
			let page = await conversation.entries({ order: "ascending" }, PAGE, undefined, context);
			for (;;) {
				branch.push(...page.items.flatMap((entry: EntryRecord) => piEntry(entry) ?? []));
				if (page.next === undefined) break;
				page = await conversation.entries({ order: "ascending" }, PAGE, page.next, context);
			}
			const memory = branch.length === 0 ? undefined : await here(conversationKey(id), context);
			await memory?.hindsight.save({ ...memory.at, branch });
		};
		const saved = hook(GenerationTask, {
			onRunEnd: (_end, { conversationId }) => {
				if (conversationKey(conversationId) !== main()) return;
				saving.set(saving.value + 1);
				saves = saves
					.then(() => save(conversationId))
					.catch((error: unknown) => reportError("hindsight: saving the session", error, BACKGROUND_CONTEXT))
					.finally(() => saving.set(saving.value - 1));
			},
		});

		const agentTool = (tool: PiTool) => {
			const { $schema: _, ...parameters } = tool.parameters as { readonly $schema?: string };
			return defineTool({
				name: tool.name,
				description: tool.description,
				parameters,
				direct: true,
				execute: async (args, { conversationId }, context) => {
					const memory = await here(conversationKey(conversationId), context);
					const text =
						(await memory?.hindsight.call(tool.name, args as JsonValue, memory.at)) ??
						"Hindsight has no memory where you work now.";
					return { output: [{ type: "text", text }], isError: memory === undefined };
				},
			});
		};

		thingHarness(self, HindsightKind, (things) => {
			const use = withTicks(things.at(-1)?.ref, "use");
			device = use?.device.value;
			if (use === undefined) return {};
			return {
				prompt: [section(FIRST), section(LATER)],
				hooks: [saved],
				tools: tools.value.map(agentTool),
				again: againAll(
					againWhen([tools], (now) => now.map(({ name }) => name).join()),
					againWhen([use.device], (now) => now),
				),
				// The first request has the tools.
				ready: async (context) => {
					const known = await until(settings, (now) => now?.known === true, context);
					if (known?.known) await here(known.main, context);
				},
			};
		});
	});
});

/** `work`, given up on after `ms`. */
function within<T>(ms: number, work: Promise<T>): Promise<T> {
	const { promise, reject } = Promise.withResolvers<never>();
	const timer = setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms);
	return Promise.race([work, promise]).finally(() => clearTimeout(timer));
}
