// The questions' form, the same in the transcript's card and in the Inbox.
import {
	Button,
	Checkbox,
	Fieldset,
	Form,
	Input,
	Radio,
	SelectionControlAndLabel,
	Stack,
	Text,
	TextArea,
} from "@earendil-works/elanor-react";
import { ErrorLine, type RequestFormProps, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useState } from "react";
import styles from "./form.module.css";
import { messages } from "./messages.ts";
import { type Answer, type Answers, fits, NOTHING, type Question, type Questions, wordsOf } from "./questions.ts";

type Props = RequestFormProps<Questions, Answers>;

/** One question is the card's title, so the form leaves its words out. */
export function QuestionsTitle({ input: { questions } }: Pick<Props, "input">) {
	const { t } = useMessages(messages);
	return questions.length === 1 ? questions[0]!.question : t("count", questions.length);
}

export function QuestionsForm(props: Props) {
	const { input, mine, draft, setDraft, canAnswer, refreshing, pending, failed, compact, answer, decline } = props;
	const { t } = useMessages(messages);
	const [isMissing, setMissing] = useState(false);
	const { questions } = input;
	const isOne = questions.length === 1;
	if (!canAnswer && !refreshing) {
		// Settled, or not this person's to answer.
		if (isOne && !mine) return null;
		return (
			<Stack align="stretch" gap="small">
				{questions.map((question, index) => (
					<Stack align="stretch" gap="xxSmall" key={question.question}>
						{isOne ? null : <Text className={styles.description}>{question.question}</Text>}
						{mine ? <Text data-ask-answered="">{wordsOf(mine.answers[index] ?? NOTHING)}</Text> : null}
					</Stack>
				))}
			</Stack>
		);
	}
	const answers = questions.map((_, index) => draft?.answers[index] ?? NOTHING);
	const change = (at: number, next: Answer) => {
		setMissing(false);
		setDraft({ answers: answers.map((each, index) => (index === at ? next : each)) });
	};
	const send = () => {
		if (!canAnswer || pending) return;
		if (fits(input, { answers })) void answer({ answers });
		else setMissing(true);
	};
	return (
		<Form onFormSubmit={send}>
			<Stack align="stretch" gap={compact ? "medium" : "large"}>
				{questions.map((question, index) => (
					<Stack align="stretch" gap="xSmall" key={question.question}>
						{isOne ? null : (
							<div>
								{question.header ? <Text className={styles.description}>{question.header}</Text> : null}
								<Text className={styles.question}>{question.question}</Text>
							</div>
						)}
						{question.multiSelect && question.options ? (
							<Text className={styles.description}>{t("several")}</Text>
						) : null}
						<Fields
							answer={answers[index]!}
							disabled={pending}
							onChange={(next) => change(index, next)}
							question={question}
						/>
					</Stack>
				))}
				<ErrorLine text={isMissing ? t("missing") : failed ? t("failed") : undefined} />
				<Stack align="end">
					<Stack align="center" direction="row" gap="small">
						<Button
							data-ask-decline=""
							disabled={pending || !canAnswer}
							hierarchy="tertiary"
							onClick={() => void decline()}
							type="button"
						>
							{t("decline")}
						</Button>
						<Button data-ask-send="" disabled={!canAnswer} pending={pending} type="submit">
							{t("answer")}
						</Button>
					</Stack>
				</Stack>
			</Stack>
		</Form>
	);
}

type FieldsProps = {
	readonly question: Question;
	readonly answer: Answer;
	readonly disabled: boolean;
	readonly onChange: (answer: Answer) => void;
};

function Fields({ question, answer: { picked, other }, disabled, onChange }: FieldsProps) {
	const { t } = useMessages(messages);
	const { options, multiSelect = false } = question;
	const own = {
		"aria-label": `${question.question}: ${t("own")}`,
		"data-ask-own": "",
		disabled,
		placeholder: t("own"),
		value: other,
		// Of one answer, the words take the place of the option picked.
		onValueChange: (text: string) =>
			onChange({ picked: multiSelect || text.trim() === "" ? picked : [], other: text }),
	};
	if (options === undefined) return <TextArea {...own} rows={2} />;
	const rows = (control: (label: string) => ReactNode) =>
		options.map(({ label, description }) => (
			<SelectionControlAndLabel control={control(label)} key={label}>
				<span className={styles.label}>{label}</span>
				{description ? <span className={styles.description}>{description}</span> : null}
			</SelectionControlAndLabel>
		));
	const toggle = (label: string, isOn: boolean) => {
		const now = new Set(picked);
		if (isOn) now.add(label);
		else now.delete(label);
		onChange({ picked: options.map((option) => option.label).filter((each) => now.has(each)), other });
	};
	return (
		<Stack align="stretch" gap="xSmall">
			{multiSelect ? (
				<Fieldset.Root aria-label={question.question} disabled={disabled}>
					<Stack align="stretch" gap="xSmall">
						{rows((label) => (
							<Checkbox.Root
								checked={picked.includes(label)}
								data-ask-option={label}
								onCheckedChange={(isOn) => toggle(label, isOn)}
							>
								<Checkbox.Indicator />
							</Checkbox.Root>
						))}
					</Stack>
				</Fieldset.Root>
			) : (
				<Fieldset.Root
					disabled={disabled}
					render={
						<Radio.Group
							aria-label={question.question}
							onValueChange={(label) => onChange({ picked: [label as string], other: "" })}
							value={picked[0] ?? ""}
						/>
					}
				>
					<Stack align="stretch" gap="xSmall">
						{rows((label) => (
							<Radio.Root data-ask-option={label} value={label}>
								<Radio.Indicator />
							</Radio.Root>
						))}
					</Stack>
				</Fieldset.Root>
			)}
			<Input {...own} />
		</Stack>
	);
}
