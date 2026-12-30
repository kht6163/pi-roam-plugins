import {
	RowList,
	RowNote,
	TextRow,
	type ThingSettingsProps,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import type { HindsightKind, Status } from "./contract.ts";
import { messages } from "./messages.ts";

export const SETTINGS_READ = ["status"] as const;

const INSTALL = "npx @vectorize-io/hindsight-coding-agents install pi";

type Props = Pick<ThingSettingsProps<typeof HindsightKind, typeof SETTINGS_READ>, "held">;

export function HindsightSettings({ held }: Props) {
	const { status } = held.data;
	const { t } = useMessages(messages);
	const line = (now: Status) =>
		now.kind === "ready" || now.kind === "offline" ? t(now.kind, now.server) : t(now.kind);
	return (
		<>
			<RowNote>{t("note")}</RowNote>
			<RowList>
				<ValueRow data={{ "data-hindsight-status": status.kind }} label={t("server")} value={line(status)} />
			</RowList>
			{status.kind === "missing" ? (
				<>
					<RowNote>{t("install")}</RowNote>
					<RowList>
						<TextRow empty="" text={INSTALL} whole />
					</RowList>
				</>
			) : null}
			<RowNote>{t("scope")}</RowNote>
		</>
	);
}
