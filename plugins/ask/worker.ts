// On a session's worker: the tool that asks and waits. Its call raises a request, whose card shows under it, and sleeps
// until that is settled, also through a restart. A person who writes a message instead answers with that: the call ends,
// so the agent reads it. While the tool is given, Pi's own `ask` is offered to no one.
import {
	agentTool,
	BACKGROUND_CONTEXT,
	type Context,
	checkValue,
	contribute,
	defineFacet,
	obj,
	type RequestId,
	reportError,
	type SessionId,
	SessionRequestWrites,
	until,
	untilAborted,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import {
	type ConversationId,
	type ConversationView,
	chord,
	defineExtension,
	defineSignal,
	type Harness,
	type InboxState,
	type LiveState,
	RequestSettled,
	type RequestSettledValue,
	raiseAsAgents,
	type TaskId,
	type ToolRegistration,
	ToolTask,
	WorkerRuntime,
	wrapTool,
} from "@earendil-works/pi-roam/v1/worker";
import { defineTool, HarnessPlugins, SessionHarness, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { ASK, AskKind, AskQuestions } from "./contract.ts";
import { askPlugin } from "./plugin.ts";
import { Answers, problemOf, Questions, told } from "./questions.ts";

/** The request a call raised, kept with the call. */
const RAISED = askPlugin.id("raised");

/** Tells a waiting call that the person wrote a message instead. A call has one, so the key says nothing. */
const Wrote = defineSignal({ name: askPlugin.id("wrote"), version: 1, schema: obj({}) });
const KEY = "message";

const DESCRIPTION =
	"Asks the person one to four questions at once and waits for the answers. Use it when a decision is theirs and " +
	"changes what you do next: a preference, a choice between approaches, a missing requirement. Don't use it for what " +
	"you can find out yourself, or to ask whether to go on. Give options where you can, each with what it means; put the " +
	"one you recommend first and say so in its label. The person can always answer in their own words, so offer no " +
	'"Other". Ask related questions in one call.';

const say = (text: string) => ({ output: [{ type: "text" as const, text }] });

export default defineFacet((host) => {
	contribute(host, askPlugin.id("tool"), (self) => {
		const { session } = self.registry(WorkerRuntime).value;
		const harness = self.registry(SessionHarness);
		/** Whether the tool is given. Read for each turn, as wraps are applied. */
		let isGiven = false;
		self.contribute(HarnessPlugins, [
			defineExtension({
				name: askPlugin.id("instead"),
				wraps: [
					// Only its name counts: it is Pi's own tool, defined elsewhere.
					wrapTool({ name: agentTool(Workspace.name, "ask") } as ToolRegistration, (tool) =>
						isGiven ? { ...tool, callers: [] } : tool,
					),
				],
			}),
		]);

		const followed = new Map<ConversationId, () => void>();
		/** Watches `conversation` for a person's message while a question of it waits. */
		const follow = async (durable: Harness, conversation: ConversationId) => {
			if (followed.has(conversation)) return;
			let isOver = false;
			let detach = () => {
				isOver = true;
			};
			const stop = () => {
				followed.delete(conversation);
				detach();
			};
			followed.set(conversation, stop);
			const woken = new Set<TaskId>();
			const look = (view: ConversationView) => {
				const waiting = callsOf(view);
				if (waiting.length === 0) stop();
				else if (hasMessage(view))
					for (const task of waiting) {
						if (woken.has(task)) continue;
						woken.add(task);
						durable
							.signal(task, Wrote, KEY, {}, BACKGROUND_CONTEXT)
							.catch((error: unknown) => reportError("ask: waking a question", error, BACKGROUND_CONTEXT));
					}
			};
			const seen = await durable.observeConversation(
				conversation,
				{ advance: (call) => (call.kind === "value" ? look(call.value) : undefined), end: stop },
				BACKGROUND_CONTEXT,
				{ min: 1 },
			);
			if (isOver) return seen.detach();
			detach = () => seen.detach();
			look(seen.value);
		};

		// Questions that were waiting when the session's worker started again.
		self.onLive(async (ctx) => {
			try {
				const { durable } = await until(harness, (now) => now !== undefined, ctx).then((now) => now!);
				const { tasks } = await durable.inspect(ctx);
				for (const { record } of tasks)
					if (record.kind === ToolTask.definition.name && record.conversationId !== undefined)
						await follow(durable, record.conversationId);
				await untilAborted(ctx);
			} finally {
				for (const stop of [...followed.values()]) stop();
			}
		});

		const tool = defineTool({
			name: ASK,
			description: DESCRIPTION,
			parameters: Questions,
			direct: true,
			callers: ["model"],
			// Asking again raises the same request.
			replay: "safe",
			execute: async (questions, api, context) => {
				const problem = problemOf(questions);
				if (problem !== undefined) return { ...say(problem), isError: true };
				let request = await api.memo<RequestId>(RAISED, context);
				if (request !== undefined) {
					const settled = await api.readSignal(RequestSettled, request, context);
					if (settled?.kind === "value") return outcome(questions, settled.value);
					if ((await api.readSignal(Wrote, KEY, context))?.kind === "value") {
						await withdraw(session, request, context);
						return say(
							"The person wrote a message instead of answering. It comes next: take it as their answer. If you " +
								"don't see it yet, end your turn without going on.",
						);
					}
				}
				const receipt = await raiseAsAgents(AskQuestions, { input: questions, why: "" }, context);
				request ??= await api.memo<RequestId>(RAISED, receipt.request, context);
				// Settled with no wake to come: its session was archived while it waited.
				if (receipt.status !== "open" && receipt.status !== "resolved")
					return outcome(questions, { status: receipt.status });
				const durable = harness.value?.durable;
				if (durable !== undefined) await follow(durable, api.conversationId);
				return { kind: "sleep", signals: [RequestSettled.key(request), Wrote.key(KEY)] };
			},
			cancel: async (_questions, api, context) => {
				const request = await api.memo<RequestId>(RAISED, context);
				if (request !== undefined) await withdraw(session, request, context);
			},
		});

		thingHarness(self, AskKind, (things) => {
			isGiven = withTicks(things.at(-1)?.ref, "use") !== undefined;
			return isGiven ? { tools: [tool] } : {};
		});
	});
});

/** The tasks of the questions that wait in `view`. */
const callsOf = (view: ConversationView): TaskId[] =>
	((view.docs["pi.live"] as LiveState | undefined)?.tools ?? []).flatMap(({ name, status, taskId }) =>
		name === ASK && status !== "done" && taskId !== undefined ? [taskId] : [],
	);

/** Whether a person's message waits for the agent's next step: not one they want read once it is done. */
const hasMessage = (view: ConversationView): boolean =>
	((view.docs["pi.inbox"] as InboxState | undefined)?.items ?? []).some(
		(item) => item.mode === "steer" && inputAuthor(item.entry)?.kind === "person",
	);

function outcome(questions: Questions, { status, result }: RequestSettledValue) {
	if (status === "resolved" && checkValue(Answers, result) === undefined)
		return say(told(questions, result as Answers));
	if (status === "declined")
		return say(
			"The person declined to answer. Don't ask the same again: go on with what is safe to assume and say what you " +
				"assumed, or end your turn.",
		);
	return say("The questions were closed without an answer. End your turn.");
}

/** Takes the questions back; ones that can't be only stay in the person's Inbox. */
async function withdraw(session: SessionId, request: RequestId, context: Context): Promise<void> {
	try {
		await chord(async (ctx) => {
			await (await ctx.get(SessionRequestWrites, { session })).withdraw({ request }, ctx);
		}, context);
	} catch (error) {
		reportError("ask: taking a question back", error, context);
	}
}
