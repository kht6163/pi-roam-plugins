// The link that opens VS Code, and what stands in its place while there is none. A plain link: a phone's browser blocks
// a window opened after a wait.

import { Button, Link, Stack } from "@earendil-works/elanor-react";
import type { Problem } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	type Held,
	OpenInNewIcon,
	RowNote,
	useAction,
	useMessages,
	useMessageText,
} from "@earendil-works/pi-roam/v1/web";
import type { VsCode } from "./contract.ts";
import { baseFor, linkTo } from "./links.ts";
import { messages } from "./messages.ts";

/** What the link reads. */
export const LINK_READ = ["address", "status"] as const;
export type HeldLink = Held<typeof VsCode, typeof LINK_READ>;

const LICENSE = "https://aka.ms/vscode-server-license";

export function License() {
	const { t } = useMessages(messages);
	return (
		<RowNote>
			{t("license")}{" "}
			<Link href={LICENSE} rel="noreferrer" target="_blank">
				{t("readLicense")}
			</Link>
		</RowNote>
	);
}

/** Opens `folder`, or VS Code as it was left. */
export function OpenLink({ held, folder }: { readonly held: HeldLink; readonly folder?: string }) {
	const { t } = useMessages(messages);
	const { status, address } = held.data;
	if (status.kind === "off") return <TurnOn held={held} />;
	if (status.kind === "starting") return <RowNote>{t("starting")}</RowNote>;
	if (status.kind === "failed") return <Failed problem={status.problem} />;
	const base = baseFor(window.location.hostname, status, address);
	if (base === undefined)
		return (
			<>
				<ErrorLine text={t("noWay")} />
				{status.problem === null ? null : <Failed problem={status.problem} />}
			</>
		);
	return (
		<Stack align="start" gap="xSmall">
			<Button
				data-vscode-open=""
				nativeButton={false}
				render={
					// biome-ignore lint/a11y/useAnchorContent: the button puts its label in.
					<a href={linkTo(base, status.token, folder)} rel="noreferrer" target="_blank" />
				}
			>
				<OpenInNewIcon />
				{t(folder === undefined ? "open" : "openFolder")}
			</Button>
			<RowNote>{t("firstTime")}</RowNote>
		</Stack>
	);
}

function TurnOn({ held }: { readonly held: HeldLink }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	return (
		<Stack align="start" gap="xSmall">
			<RowNote>{t("offLine")}</RowNote>
			<Button
				data-vscode-turn-on=""
				onClick={() => void action.run((ctx) => held.plain.setOn({ on: true }, ctx))}
				pending={action.pending}
			>
				{t("turnOn")}
			</Button>
			<RowNote>{t("switchLine")}</RowNote>
			<License />
			<ErrorLine text={action.error} />
		</Stack>
	);
}

function Failed({ problem }: { readonly problem: Problem }) {
	const text = useMessageText();
	return (
		<>
			<ErrorLine text={text(problem.message)} />
			{problem.details === "" ? null : <RowNote>{problem.details}</RowNote>}
		</>
	);
}
