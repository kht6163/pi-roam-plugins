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
import { type ConversationKey, conversationKey, INPUT_ENTRY } from "@earendil-works/pi-roam/v1/harness";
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
import { HindsightKind } from "./contract.ts";
import { type At, Extension, type PiEntry, type PiTool } from "./extension.ts";
import { runtimeFile } from "./installed.ts";
import { hindsightPlugin } from "./plugin.ts";
import { piEntry, said } from "./transcript.ts";

/** A session without a project works in a folder of its own, made for it: no project to remember. */
const SCRATCH = /[\\/]scratch[\\/][0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The section with the first memories and how to use the tools, and the one with what came after them. */
const FIRST = "hindsight";
const LATER = "hindsight_update";

/** A request waits at most this long for memories. Hindsight's own limits are shorter, but for a slow start. */
const RECALL_MS = 45_000;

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
		let extension: Promise<Extension | undefined> | undefined;

		const main = (): ConversationKey | undefined => (settings.value?.known ? settings.value.main : undefined);

		const start = async (folder: string): Promise<Extension | undefined> => {
			const file = runtimeFile();
			if (!existsSync(file)) return undefined;
			try {
				return await Extension.start({ host: pluginFile("host.mjs"), file, folder }, (now) => tools.set(now));
			} catch (error) {
				reportError("hindsight: its extension for pi doesn't start", error, BACKGROUND_CONTEXT);
				return undefined;
			}
		};
		self.onLive(async (ctx) => {
			try {
				await untilAborted(ctx);
			} finally {
				(await extension)?.stop();
			}
		});

		/** Hindsight where `conversation` works now; `undefined`: no memory there. */
		const here = async (conversation: ConversationKey, context: Context) => {
			const location = await harness.value?.location(conversation, context);
			if (location === undefined || location.machine !== device || SCRATCH.test(location.folder)) return undefined;
			extension ??= start(location.folder);
			let hindsight = await extension;
			if (hindsight?.ended) {
				extension = start(location.folder);
				hindsight = await extension;
			}
			const at: At = { cwd: location.folder, session: runtime.value.session };
			return hindsight === undefined ? undefined : { hindsight, at };
		};

		// What the agent is told, by the section, and the input it was last asked for.
		const told = new Map<string, string>();
		let asked: EntryId | undefined;
		let asking: Promise<void> = Promise.resolve();

		const ask = async (id: ConversationId, isTold: boolean, context: Context): Promise<void> => {
			const input = await newestInput(id, asked, context);
			if (input === undefined) return;
			asked = input.id;
			const prompt = said(input).trim();
			const memory = prompt === "" ? undefined : await here(conversationKey(id), context);
			const memories = await memory?.hindsight.recall(prompt, memory.at);
			if (memories !== undefined) told.set(isTold || told.has(FIRST) ? LATER : FIRST, memories);
		};

		const newestInput = async (id: ConversationId, after: EntryId | undefined, context: Context) => {
			const conversation = await harness.value?.durable.conversation(id, context);
			const query = after === undefined ? {} : { minEntryId: (after + 1) as EntryId };
			let page = await conversation?.entries(query, PAGE, undefined, context);
			for (;;) {
				const input = page?.items.find(({ kind }) => kind === INPUT_ENTRY);
				if (input !== undefined || page?.next === undefined) return input;
				page = await conversation?.entries(query, PAGE, page.next, context);
			}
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
