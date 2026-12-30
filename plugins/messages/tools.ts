// The agents' tools. Every message, and every look at an answer, goes through Pi's Agent to agent, which decides each
// one: its network, a session's inbox and Private hold here too.
import {
	agentKind,
	arr,
	bool,
	type Context,
	described,
	forbidden,
	idOf,
	int,
	isChordError,
	obj,
	oneOf,
	opt,
	SessionId,
	sleep,
	str,
} from "@earendil-works/pi-roam/v1";
import { type Answers, Message, type MessagesId, MessagesKind } from "@earendil-works/pi-roam/v1/agent-to-agent";
import { ANSWER_ENTRIES_MAX } from "@earendil-works/pi-roam/v1/sessions";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, getThingWith, type Holding } from "@earendil-works/pi-roam/v1/worker/harness";
import { Directory, Find, May, SessionState } from "./contract.ts";
import { FIND, READ, SEND, SESSIONS } from "./names.ts";

export const NAMESPACE = {
	name: agentKind(SESSIONS),
	description:
		"Other sessions: find one by its name or project, message its agent and get its answer back, read its latest answers.",
	instructions:
		`Start with ${FIND}: it gives the \`session\` the others take. A session that isn't found may not be messaged ` +
		"(Private, only replies, or another network). Messages sent to you come by themselves, as inputs.",
};

/** Told to the other agent, which would else send its answer as a message too, and so start a second run here. */
export const WAITING_NOTE =
	"(The sender is waiting and reads your final answer to this. Put your whole reply there; don't send it as a message.)";

const POLL_MS = 1_000;
/** A session idle this long after a message has ended its run without an answer: it failed, or a person stopped it. */
const IDLE_MS = 15_000;
const DEFAULT_WAIT_S = 600;
const MAX_WAIT_S = 3_600;

export type Held = { readonly value: Holding | undefined | null };

function inEffect(held: Held): MessagesId {
	const nearest = held.value?.things.get(MessagesKind.name)?.at(-1);
	const thing = nearest === undefined ? undefined : idOf(MessagesKind, nearest);
	if (thing === undefined) throw forbidden("messages: no Agent to agent thing is in effect here");
	return thing;
}

export function sessionTools(self: SessionId, held: Held) {
	const look = (session: SessionId, entries: number, context: Context): Promise<Answers> =>
		chord(
			async (ctx) =>
				(await getThingWith(MessagesKind, inEffect(held), "use", ctx)).answer({ session, entries }, ctx),
			context,
		);

	/** The newest answer of `session` to a message from here. */
	const toUs = ({ answers }: Answers) =>
		answers.findLast(({ author }) => author?.kind === "agent" && author.session === self);

	return [
		defineTool({
			name: FIND,
			description:
				"Finds the sessions you may message, the last used first. `query`: words that must all be in the session's " +
				"name or its project's name; left out: every one. Answers `{ sessions: [{ session, name, project?, state, " +
				'lastUsed, may }], total }`; `may: "reply"`: only an answer to a message it sent you.',
			parameters: Find,
			structuredOutputSchema: obj({
				sessions: arr(
					obj({
						session: SessionId,
						name: str(),
						project: opt(str()),
						state: SessionState,
						lastUsed: str(),
						may: May,
					}),
				),
				total: int(),
			}),
			scope: "main",
			replay: "safe",
			execute: async (args, _api, context) => {
				const { sessions, total } = await chord(
					async (ctx) => (await ctx.get(Directory, { session: self, thing: inEffect(held) })).find(args, ctx),
					context,
				);
				return answered({
					sessions: sessions.map(({ touchedAt, ...session }) => ({
						...session,
						lastUsed: new Date(touchedAt).toISOString(),
					})),
					total,
				});
			},
		}),
		defineTool({
			name: SEND,
			description:
				`Sends \`message\` to another session's agent (\`session\` from ${FIND}) and waits for its answer. It knows ` +
				"nothing of your conversation: write all it needs. It takes the message after its run under way, or into it " +
				"with `steer: true`. Answers `{ state, answer? }`: `answered`; `working`, not done within `waitSeconds` " +
				`(${DEFAULT_WAIT_S} by default; ${READ} reads the answer later, don't send again); \`ended\`, its run ended ` +
				"without an answer; `sent`, not waited for: with `wait: false`, or for a reply to a session you may only reply to.",
			parameters: obj({
				session: SessionId,
				message: Message,
				wait: opt(described(bool(), "false: don't wait for an answer.")),
				waitSeconds: opt(int({ min: 1, max: MAX_WAIT_S })),
				steer: opt(described(bool(), "true: into the run under way instead of after it.")),
			}),
			structuredOutputSchema: obj({ state: oneOf("answered", "working", "ended", "sent"), answer: opt(str()) }),
			scope: "main",
			execute: async (
				{ session, message, wait = true, waitSeconds = DEFAULT_WAIT_S, steer = false },
				api,
				context,
			) => {
				// What it answered before is no answer to this. Refused where only a reply may be sent: nothing to wait for.
				const before = wait ? await unlessRefused(look(session, ANSWER_ENTRIES_MAX, context)) : undefined;
				const text = before === undefined ? message : `${message}\n\n${WAITING_NOTE}`;
				await chord(
					async (ctx) =>
						(await getThingWith(MessagesKind, inEffect(held), "use", ctx)).send(
							{ session, message: text, steer, call: String(api.taskId) },
							ctx,
						),
					context,
				);
				if (before === undefined) return answered({ state: "sent" });
				const last = toUs(before)?.at ?? 0;
				const end = Date.now() + waitSeconds * 1_000;
				let busyAt = Date.now();
				for (;;) {
					const now = await look(session, ANSWER_ENTRIES_MAX, context);
					const answer = toUs(now);
					if (answer !== undefined && answer.at > last)
						return answered({ state: "answered", answer: answer.text });
					if (now.state === "working") busyAt = Date.now();
					else if (Date.now() - busyAt > IDLE_MS) return answered({ state: "ended" });
					if (Date.now() >= end) return answered({ state: "working" });
					await sleep(POLL_MS, context);
				}
			},
		}),
		defineTool({
			name: READ,
			description:
				`Reads the latest answers of another session's agent (\`session\` from ${FIND}), the newest last, without ` +
				"asking it anything. Answers `{ state, answers: [{ text, at, to }] }`; `to`: who it answered, `you` for you.",
			parameters: obj({
				session: SessionId,
				count: opt(described(int({ min: 1, max: 20 }), "How many answers, 1 by default.")),
			}),
			structuredOutputSchema: obj({
				state: oneOf("working", "idle"),
				answers: arr(obj({ text: str(), at: str(), to: str() })),
			}),
			scope: "main",
			replay: "safe",
			execute: async ({ session, count = 1 }, _api, context) => {
				const { state, answers } = await look(session, ANSWER_ENTRIES_MAX, context);
				return answered({
					state,
					answers: answers.slice(-count).map(({ text, at, author }) => ({
						text,
						at: new Date(at).toISOString(),
						to: author?.kind === "agent" && author.session === self ? "you" : (author?.name ?? ""),
					})),
				});
			},
		}),
	];
}

async function unlessRefused<T>(work: Promise<T>): Promise<T | undefined> {
	try {
		return await work;
	} catch (error) {
		if (isChordError(error, "forbidden")) return undefined;
		throw error;
	}
}
