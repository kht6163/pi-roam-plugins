// A session's VS Code view, from its "+" menu: VS Code at the folder the conversation works in, inside the pane where
// the browser allows it, else the link that opens it in a tab.
import { Container, Link, Stack, Text } from "@earendil-works/elanor-react";
import { ErrorLine, RowNote, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import type { SidePartProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useState } from "react";
import { VsCode } from "./contract.ts";
import { baseFor, framable, linkTo } from "./links.ts";
import { messages } from "./messages.ts";
import { OpenLink, READ } from "./open-link.tsx";
import styles from "./pane.module.css";

export function VsCodePane({ session, conversation }: SidePartProps<undefined>) {
	const { t } = useMessages(messages);
	const hold = useHeld(VsCode, {}, READ);
	const where = useConversationLocation(session, conversation);
	if (hold.kind === "ready" && where.kind === "ready" && where.chosen?.machine === hold.held.data.device) {
		const { status, address } = hold.held.data;
		const { folder } = where.chosen;
		const here = window.location.hostname;
		const base = status.kind === "ready" ? baseFor(here, status, address) : undefined;
		if (status.kind === "ready" && base !== undefined && framable(here, base))
			return <Frame folder={folder} href={linkTo(base, status.token, folder)} />;
		return (
			<Container data-vscode-pane="">
				<Stack align="start" gap="small">
					<RowNote>{folder}</RowNote>
					<OpenLink folder={folder} held={hold.held} />
					{base === undefined ? null : <RowNote>{t("tabOnly")}</RowNote>}
				</Stack>
			</Container>
		);
	}
	const said = () => {
		if (hold.kind === "unavailable") return <RowNote>{hold.why}</RowNote>;
		if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
		if (hold.kind !== "ready" || where.kind !== "ready") return <RowNote>{t("loading")}</RowNote>;
		return <RowNote>{t(where.chosen === null ? "noFolder" : "otherMachine")}</RowNote>;
	};
	return <Container data-vscode-pane="">{said()}</Container>;
}

function Frame({ folder, href }: { readonly folder: string; readonly href: string }) {
	const { t } = useMessages(messages);
	const refused = useRefused(new URL(href).origin);
	return (
		<div className={styles.pane} data-vscode-pane="">
			<div className={styles.line}>
				<Text className={styles.folder}>{folder}</Text>
				<Link data-vscode-tab="" href={href} rel="noreferrer" target="_blank">
					{t("newTab")}
				</Link>
			</div>
			{refused ? (
				<Container>
					<ErrorLine text={t("reload")} />
				</Container>
			) : (
				<iframe
					allow="clipboard-read; clipboard-write; fullscreen"
					className={styles.frame}
					data-vscode-frame=""
					src={href}
					title={t("title")}
				/>
			)}
		</div>
	);
}

/** Whether this page's policy refused a frame of `origin`: it was loaded before the plugin or the address was there. */
function useRefused(origin: string): boolean {
	const [refused, setRefused] = useState<string>();
	useEffect(() => {
		const heard = (event: SecurityPolicyViolationEvent) => {
			if (event.effectiveDirective === "frame-src" && event.blockedURI.startsWith(origin)) setRefused(origin);
		};
		document.addEventListener("securitypolicyviolation", heard);
		return () => document.removeEventListener("securitypolicyviolation", heard);
	}, [origin]);
	return refused === origin;
}
