// Several servers at once, from an mcp.json as other agents have it.
import { Button, Stack, TextArea } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, PickRow, RowList, RowNote, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { Place } from "./form.tsx";
import { messages } from "./messages.ts";
import type { HeldManager } from "./settings.tsx";
import { pasted } from "./typed.ts";

export function Paste({
	held,
	places,
	everywhere,
	onDone,
}: {
	readonly held: HeldManager;
	readonly places: readonly Place[];
	readonly everywhere: WorkspaceId;
	readonly onDone: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [text, setText] = useState("");
	const [place, setPlace] = useState(everywhere);
	const [left, setLeft] = useState<readonly string[]>([]);
	const read = pasted(text);
	const add = async () => {
		if (read === undefined || action.pending) return;
		const refused = [...read.skipped];
		const done = await action.run(async (ctx) => {
			for (const each of read.servers) {
				const went = await held.plain.save({ ...each, perSession: false, place }, ctx);
				if (went !== "saved") refused.push(`${each.name} (${t(went)})`);
			}
		});
		if (done.kind !== "done") return;
		setLeft(refused);
		// It has keys in it.
		setText("");
		if (refused.length === 0) onDone();
	};
	return (
		<Stack align="stretch" gap="small">
			<RowNote>{t("pasteLine")}</RowNote>
			<TextArea
				aria-label={t("paste")}
				data-mcp-json=""
				monospace
				onValueChange={setText}
				placeholder={'{ "mcpServers": { … } }'}
				rows={10}
				spellCheck={false}
				value={text}
			/>
			<RowList>
				<PickRow<string>
					label={t("place")}
					onPick={(next) => setPlace(next as WorkspaceId)}
					options={places}
					value={place}
				/>
			</RowList>
			<ErrorLine text={text.trim() !== "" && read === undefined ? t("pasteBad") : action.error} />
			{left.length === 0 ? null : <ErrorLine text={t("pasteLeft", left.join(", "))} />}
			<Stack align="end">
				<Button
					data-mcp-paste-add=""
					disabled={read === undefined}
					onClick={() => void add()}
					pending={action.pending}
				>
					{t("pasteAdd", read?.servers.length ?? 0)}
				</Button>
			</Stack>
		</Stack>
	);
}
