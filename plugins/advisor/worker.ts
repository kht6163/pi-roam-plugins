// On a session's worker: once the agent gave its final answer after changing something, the run waits for a check by the
// advisor's model. What it finds goes to the agent as an input of its own, which the run after this one answers; that
// one is not checked again, so a check never leads to another.
import {
	BACKGROUND_CONTEXT,
	type Context,
	contribute,
	defineFacet,
	reportError,
	sleep,
	withCancel,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import {
	type Cursor,
	defineExtension,
	defineTask,
	type EntryId,
	type EntryRecord,
	GenerationTask,
	type HookApi,
	hook,
	hookTask,
	InboxDoc,
	LiveDoc,
	recordUsage,
	WorkerRuntime,
} from "@earendil-works/pi-roam/v1/worker";
import {
	HarnessPlugins,
	type SessionObjects,
	SessionSettings,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { type Advice, Advised, AdvisorKind, isOn, type Settings } from "./contract.ts";
import { loadedModel } from "./model.ts";
import { advisorPlugin } from "./plugin.ts";
import { review, told } from "./review.ts";
import { changes, done, said } from "./work.ts";

/** A check that takes longer is given up: the person waits for the run's end. */
const CHECK_MS = 6 * 60_000;
const ENTRIES_MAX = 2_000;

/** The run's entries from its first one on. */
async function entriesFrom(
	first: EntryId,
	api: Pick<HookApi, "entries">,
	context: Context,
): Promise<readonly EntryRecord[]> {
	const entries: EntryRecord[] = [];
	let cursor: Cursor | undefined;
	do {
		const page = await api.entries({ minEntryId: first, order: "ascending" }, 200, cursor, context);
		entries.push(...page.items);
		cursor = page.next;
	} while (cursor !== undefined && entries.length < ENTRIES_MAX);
	return entries;
}

const messagesOf = (entries: readonly EntryRecord[]) => entries.flatMap(({ model }) => model ?? []);

export default defineFacet((host) => {
	contribute(host, advisorPlugin.id("checks"), (self) => {
		const { session } = self.registry(WorkerRuntime).value;
		const choices = self.registry(SessionSettings);
		let settings: () => Settings | undefined = () => undefined;
		let objects: SessionObjects | undefined;
		thingHarness(self, AdvisorKind, (things, given) => {
			objects = given;
			const use = withTicks(things.at(-1)?.ref, "use");
			// Read at each answer, so a switch holds for a run under way.
			settings = () => use?.settings.value;
			return {};
		});

		const Check = defineTask<{ first: EntryId }, { phase: "check" }, null>({
			name: advisorPlugin.id("check"),
			version: 1,
			initial: () => ({ phase: "check" }),
			phases: {
				check: async (task, runtime, context) => {
					// Opened outside the transaction: opening it inside one waits for itself.
					const conversation = await runtime.conversation(runtime.conversationId, context);
					const finish = (advice?: Advice) =>
						runtime.commit(async (tx) => {
							if (advice !== undefined && conversation !== undefined) {
								const data = { ...advice, notes: [...advice.notes] };
								await conversation.admit(
									tx,
									advice.notes.length === 0
										? { type: "write", entry: { kind: Advised.kind, data } }
										: {
												type: "input",
												content: told(advice.notes),
												whenBusy: "steer",
												entry: { kind: Advised.kind, data },
											},
								);
							}
							return { status: "terminal", outcome: { status: "completed", result: null } };
						}, context);

					const now = settings();
					const { conversationId } = runtime;
					let isSubagent = false;
					await runtime.commit(async (tx) => {
						isSubagent = (await tx.conversation(conversationId))?.owner !== undefined;
						return undefined;
					}, context);
					// A subagent answers to the main agent, which checks its work itself.
					if (now === undefined || isSubagent) return finish();
					const agent = await runtime.agent(context);
					const chosen = now.model ?? {
						provider: agent.model?.provider ?? "",
						model: agent.model?.modelId ?? "",
						thinking: agent.thinkingLevel,
					};
					let name = chosen.model;

					const { context: checking, cancel } = withCancel(context);
					let isOvertaken = false;
					/** A message the person writes meanwhile goes first. */
					const giveWay = async () => {
						for (const end = Date.now() + CHECK_MS; Date.now() < end; await sleep(1_000, checking)) {
							const inbox = await runtime.snapshot(InboxDoc, conversationId, checking);
							if (inbox?.items.some(({ mode }) => mode === "steer")) {
								isOvertaken = true;
								break;
							}
						}
						cancel("the check is given up");
					};
					giveWay().catch(() => {});
					try {
						const model = await loadedModel(chosen as ModelChoice, runtime, choices.value, objects!, checking);
						if (model === undefined) throw new Error("The model isn't offered here.");
						name = model.name;
						const { first } = task.input;
						const view = await runtime.context(conversationId, checking);
						const entries = await entriesFrom(first, runtime, checking);
						const before = view.contributions.filter((_, index) => view.entries[index]!.id < first).flat();
						const messages = messagesOf(entries);
						const since = messages.find(({ role }) => role !== "system")?.timestamp ?? runtime.now();
						const notes = await review(
							async (asked, tools) => {
								const answer = await runtime.models.completeSimple(
									model,
									{ messages: [...asked], tools },
									{
										signal: checking.abortSignal,
										telemetry: checking.telemetry,
										...(chosen.thinking === "off" ? {} : { reasoning: chosen.thinking }),
									},
								);
								await runtime.commit(async (tx) => {
									const key = `${answer.provider}/${answer.model}`;
									await recordUsage(tx, conversationId, "models", key, answer.usage);
									return undefined;
								}, context);
								return answer;
							},
							{ before: said(before), run: done(messages), since },
							await runtime.env(checking),
							checking,
						);
						await finish({ model: name, notes });
					} catch (error) {
						if (runtime.signal.aborted) throw error;
						if (isOvertaken) return finish();
						reportError("advisor: checking a run", error, BACKGROUND_CONTEXT);
						const why = checking.abortSignal?.aborted ? "It took too long." : (error as Error).message;
						await finish({ model: name, notes: [], failed: why.slice(0, 500) });
					} finally {
						cancel("the check is over");
					}
				},
			},
			abort: (_task, runtime, context) =>
				runtime.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), context),
		});

		self.contribute(HarnessPlugins, [
			defineExtension({
				name: advisorPlugin.id("checks"),
				tasks: [Check],
				hooks: [
					hook(GenerationTask, {
						onYield: async (_answer, api, context) => {
							const now = settings();
							if (now === undefined || !isOn(now, session)) return undefined;
							const first = (await api.snapshot(LiveDoc, api.conversationId, context))?.run?.first;
							if (first === undefined) return undefined;
							const entries = await entriesFrom(first, api, context);
							if (entries[0]?.kind === Advised.kind || !changes(messagesOf(entries))) return undefined;
							return { kind: "tasks", tasks: [hookTask(Check, { first })] };
						},
					}),
				],
			}),
		]);
	});
});
