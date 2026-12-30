// A session's VS Code view, from its "+" menu: opens the folder the conversation works in.
import { Container, Stack } from "@earendil-works/elanor-react";
import { ErrorLine, RowNote, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import type { SidePartProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { VsCode } from "./contract.ts";
import { messages } from "./messages.ts";
import { OpenLink, READ } from "./open-link.tsx";

export function VsCodePane({ session, conversation }: SidePartProps<undefined>) {
	const { t } = useMessages(messages);
	const hold = useHeld(VsCode, {}, READ);
	const where = useConversationLocation(session, conversation);
	const body = () => {
		if (hold.kind === "unavailable") return <RowNote>{hold.why}</RowNote>;
		if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
		if (hold.kind !== "ready" || where.kind !== "ready") return <RowNote>{t("loading")}</RowNote>;
		const { chosen } = where;
		if (chosen === null) return <RowNote>{t("noFolder")}</RowNote>;
		if (chosen.machine !== hold.held.data.device) return <RowNote>{t("otherMachine")}</RowNote>;
		return (
			<>
				<RowNote>{chosen.folder}</RowNote>
				<OpenLink folder={chosen.folder} held={hold.held} />
			</>
		);
	};
	return (
		<Container data-vscode-pane="">
			<Stack align="start" gap="small">
				{body()}
			</Stack>
		</Container>
	);
}
