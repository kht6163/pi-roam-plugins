// What is asked and answered, and the checks and words both need. Pure: every facet imports it.
import { arr, bool, described, obj, opt, type Static, str } from "@earendil-works/pi-roam/v1";

export const Option = obj({
	label: described(str({ min: 1, max: 200 }), "The answer in a few words, as the person picks it."),
	description: opt(described(str({ max: 1_000 }), "What picking it means: what happens, or its trade-off.")),
});

export const Question = obj({
	question: described(str({ min: 1, max: 2_000 }), "One clear question."),
	header: opt(described(str({ max: 40 }), 'One or two words naming its topic, such as "Auth method".')),
	options: opt(
		described(
			arr(Option, { min: 2, max: 6 }),
			"The answers offered, the one you recommend first. Leave out for a question only words can answer.",
		),
	),
	multiSelect: opt(described(bool(), "true: several options may be picked.")),
});
export type Question = Static<typeof Question>;

export const Questions = obj({ questions: arr(Question, { min: 1, max: 4 }) });
export type Questions = Static<typeof Questions>;

/** The labels picked, and what the person wrote themselves (empty: nothing). */
export const Answer = obj({ picked: arr(str({ max: 200 }), { max: 6 }), other: str({ max: 10_000 }) });
export type Answer = Static<typeof Answer>;

/** One for each question, in order. */
export const Answers = obj({ answers: arr(Answer, { min: 1, max: 4 }) });
export type Answers = Static<typeof Answers>;

export const NOTHING: Answer = { picked: [], other: "" };

export const isAnswered = ({ picked, other }: Answer): boolean => picked.length > 0 || other.trim() !== "";

/** Why `questions` can't be asked; `undefined`: they can. */
export function problemOf({ questions }: Questions): string | undefined {
	for (const { question, options = [] } of questions)
		if (new Set(options.map(({ label }) => label)).size < options.length)
			return `The options of "${question}" need labels that differ.`;
	return undefined;
}

/** Whether `answers` answers every one of `questions` with what it offers. */
export function fits({ questions }: Questions, { answers }: Answers): boolean {
	return (
		answers.length === questions.length &&
		questions.every(({ options = [], multiSelect }, index) => {
			const answer = answers[index]!;
			const { picked, other } = answer;
			return (
				isAnswered(answer) &&
				new Set(picked).size === picked.length &&
				picked.every((label) => options.some((option) => option.label === label)) &&
				(multiSelect === true || picked.length + (other.trim() === "" ? 0 : 1) === 1)
			);
		})
	);
}

/** An answer in one line. */
export const wordsOf = ({ picked, other }: Answer): string =>
	[...picked, other.trim()].filter((each) => each !== "").join(", ");

/** The answers as the agent reads them. */
export function told({ questions }: Questions, { answers }: Answers): string {
	const lines = questions.map(({ question }, index) => {
		const { picked, other } = answers[index] ?? NOTHING;
		return [
			`Question: ${question}`,
			...(picked.length === 0 ? [] : [`Picked: ${picked.join("; ")}`]),
			...(other.trim() === "" ? [] : [`In their own words: ${other.trim()}`]),
		].join("\n");
	});
	return `The person answered.\n\n${lines.join("\n\n")}`;
}
