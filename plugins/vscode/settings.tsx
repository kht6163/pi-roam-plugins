// Pi's "This Pi → VS Code" row (owners only) and its sheet: the switch, the way in and the owner's own address.
import { Button, Stack } from "@earendil-works/elanor-react";
import {
	CodeIcon,
	ErrorLine,
	type Held,
	InputRow,
	RowList,
	RowNote,
	RowSheet,
	SwitchRow,
	useAction,
	useHeld,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type Status, VsCode } from "./contract.ts";
import { originOf } from "./links.ts";
import { messages } from "./messages.ts";
import { LINK_READ, License, OpenLink } from "./open-link.tsx";

const READ = ["on", ...LINK_READ] as const;
type HeldEditor = Held<typeof VsCode, typeof READ>;

export function VsCodeSettingRow() {
	const { t } = useMessages(messages);
	const hold = useHeld(VsCode, {}, READ);
	const [open, setOpen] = useState(false);
	if (hold.kind !== "ready") return null;
	const { held } = hold;
	return (
		<>
			<ValueRow
				data={{ "data-vscode-row": "" }}
				Icon={CodeIcon}
				label={t("title")}
				onChoose={() => setOpen(true)}
				value={t(held.data.status.kind)}
			/>
			{open ? <VsCodeSheet held={held} onClose={() => setOpen(false)} /> : null}
		</>
	);
}

export function VsCodeSheet({ held, onClose }: { readonly held: HeldEditor; readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	return (
		<RowSheet
			data={{ "data-vscode-sheet": "" }}
			Icon={CodeIcon}
			line={t("sheetLine")}
			onClose={onClose}
			title={t("title")}
		>
			{() => <VsCodeSettings held={held} />}
		</RowSheet>
	);
}

export function VsCodeSettings({ held }: { readonly held: HeldEditor }) {
	const { t } = useMessages(messages);
	const { on, status } = held.data;
	const action = useAction(held);
	return (
		<Stack align="stretch" gap="medium">
			<RowList>
				<SwitchRow
					checked={on}
					data={{ "data-vscode-switch": "" }}
					description={t("switchLine")}
					disabled={action.pending}
					label={t("switchOn")}
					onChange={(next) => action.run((ctx) => held.plain.setOn({ on: next }, ctx))}
				/>
			</RowList>
			<ErrorLine text={action.error} />
			{on ? <OpenLink held={held} /> : <License />}
			{status.kind === "ready" ? <OwnAddress held={held} local={status} /> : null}
		</Stack>
	);
}

function OwnAddress({
	held,
	local,
}: {
	readonly held: HeldEditor;
	readonly local: Extract<Status, { kind: "ready" }>;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const { address } = held.data;
	const [typed, setTyped] = useState(address);
	const [refused, setRefused] = useState(false);
	const save = async () => {
		const origin = originOf(typed);
		setRefused(origin === undefined);
		if (origin === undefined || action.pending) return;
		const saved = await action.run((ctx) => held.plain.setAddress({ address: origin }, ctx));
		if (saved.kind === "done") setTyped(origin);
	};
	return (
		<Stack align="stretch" gap="xSmall">
			<RowList>
				<InputRow
					data={{ "data-vscode-address": "" }}
					label={t("address")}
					onChange={setTyped}
					onSubmit={save}
					placeholder="https://"
					value={typed}
				/>
			</RowList>
			<RowNote>{t("addressLine", Number(new URL(local.local).port))}</RowNote>
			<ErrorLine text={refused ? t("badAddress") : action.error} />
			{typed.trim() === address ? null : (
				<Stack align="end">
					<Button data-vscode-save="" onClick={() => void save()} pending={action.pending}>
						{t("save")}
					</Button>
				</Stack>
			)}
		</Stack>
	);
}
