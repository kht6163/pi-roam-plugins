// The questions sessions may ask: one thing in Pi, hidden where a place's agents shall ask with Pi's own tool.
import { admin, bool, editor, participant, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { askPlugin } from "./plugin.ts";
import { Answers, fits, Questions } from "./questions.ts";

/** The tool's name, as the model calls it. */
export const ASK = "ask_user_question";

export const AskKind = askPlugin.thing("asking", {
	version: 1,
	state: { on: bool() },
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["on"], atLeast: viewer },
		use: { label: messages.message("tickUse"), for: "agents", gives: ["on"], atLeast: viewer },
		edit: { label: messages.message("tickEdit"), gives: ["read"], atLeast: { people: editor, agents: admin } },
	},
	seed: { name: "Questions", input: {} },
});

/** The first person to answer or decline settles it. */
export const AskQuestions = askPlugin.request("questions", {
	version: 1,
	input: Questions,
	answer: Answers,
	answeredBy: { atLeast: participant },
	raisedBy: "agents",
	workerRaise: true,
	// The call that waits hears it itself: no message, which would start another turn.
	notice: false,
	title: messages.message("title"),
	describe: ({ questions }) => questions.map(({ question }) => question).join("\n"),
	validateAnswer: (questions, answers) => {
		if (!fits(questions, answers)) throw new Error("ask: the answers don't fit the questions");
	},
});
