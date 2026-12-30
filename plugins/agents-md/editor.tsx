// A row of the Global settings, beside Pi's own "AGENTS.md files", and the file's editor in its sheet.
import { Button, Stack, TextArea } from "@earendil-works/elanor-react";
import {
	ActionRow,
	DescriptionIcon,
	ErrorLine,
	type Held,
	plugin,
	RowHeading,
	RowList,
	RowNote,
	RowSheet,
	useAction,
	useHeld,
	useMessages,
	usePageSlot,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { GlobalFile, type Look } from "./contract.ts";
import styles from "./editor.module.css";
import { messages } from "./messages.ts";
import { agentsMd } from "./plugin.ts";

const READ = ["look"] as const;

/** What was typed and not saved, and the file's text it was typed over. The page keeps it when the settings close. */
const Draft = plugin(agentsMd.name).pageSlot<{ readonly text: string; readonly over: string } | undefined>("draft", {
	initial: undefined,
});

export function GlobalFileRow() {
	const { t } = useMessages(messages);
	const hold = useHeld(GlobalFile, {}, READ);
	const [draft] = usePageSlot(Draft);
	const [open, setOpen] = useState(false);
	if (hold.kind !== "ready") return null;
	const { held } = hold;
	const { look } = held.data;
	if (look === null) return null;
	const isUnsaved = draft !== undefined && draft.text !== look.file.text;
	return (
		<>
			<ValueRow
				data={{ "data-agents-md": "" }}
				Icon={DescriptionIcon}
				label={t("title")}
				onChoose={() => setOpen(true)}
				value={isUnsaved ? t("unsaved") : look.file.text.trim() === "" ? t("none") : ""}
			/>
			{open ? (
				<RowSheet
					data={{ "data-agents-md-sheet": "" }}
					Icon={DescriptionIcon}
					line={look.file.path}
					onClose={() => setOpen(false)}
					title={t("title")}
				>
					{() => <Editor held={held} look={look} />}
				</RowSheet>
			) : null}
		</>
	);
}

function Editor({ held, look }: { readonly held: Held<typeof GlobalFile, typeof READ>; readonly look: Look }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [draft, setDraft] = usePageSlot(Draft);
	const [isSaved, setSaved] = useState(false);
	const { file, others } = look;
	const text = draft?.text ?? file.text;
	const isUnsaved = text !== file.text;
	const isChanged = isUnsaved && draft !== undefined && draft.over !== file.text;

	const type = (next: string) => {
		setSaved(false);
		setDraft(next === file.text ? undefined : { text: next, over: isUnsaved && draft ? draft.over : file.text });
	};
	const save = async () => {
		const done = await action.run((ctx) => held.plain.save({ text, before: file.text }, ctx));
		// Changed just now: the look that follows says so.
		if (done.kind !== "done" || done.value !== "saved") return;
		setDraft(undefined);
		setSaved(true);
	};
	return (
		<Stack align="stretch" gap="small">
			<RowNote>{t("line")}</RowNote>
			<TextArea
				aria-label={t("title")}
				data-agents-md-text=""
				disabled={action.pending}
				monospace
				onValueChange={type}
				rows={16}
				spellCheck={false}
				value={text}
			/>
			<ErrorLine text={action.error ?? (isChanged ? t("changed") : undefined)} />
			{isSaved && !isUnsaved ? <RowNote>{t("saved")}</RowNote> : null}
			{isUnsaved ? (
				<Stack align="center" className={styles.buttons} direction="row" gap="xSmall">
					<Button
						data-agents-md-discard=""
						disabled={action.pending}
						onClick={() => setDraft(undefined)}
						hierarchy="secondary"
					>
						{t(isChanged ? "load" : "discard")}
					</Button>
					<Button data-agents-md-save="" onClick={() => void save()} pending={action.pending}>
						{t(isChanged ? "overwrite" : "save")}
					</Button>
				</Stack>
			) : null}
			{text === "" && others.length > 0 ? (
				<>
					<RowHeading>{t("from")}</RowHeading>
					<RowNote>{t("fromLine")}</RowNote>
					<RowList>
						{others.map((other) => (
							<ActionRow
								data={{ "data-agents-md-from": other.path }}
								Icon={DescriptionIcon}
								key={other.path}
								label={other.path}
								onChoose={() => type(other.text)}
							/>
						))}
					</RowList>
				</>
			) : null}
		</Stack>
	);
}
