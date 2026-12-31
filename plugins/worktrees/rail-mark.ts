// The icon before the name of a session with a worktree, in the rail. Pi draws a session's row itself and takes no mark
// from another plugin, so this is a style sheet over the page's rows: where they are not as read here (Pi 1.12.0) the
// icon is missing and nothing else changes. A sheet of the document's, as the page's CSP refuses a `<style>`.
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import { Worktrees } from "./contract.ts";
import { messages } from "./messages.ts";

const READ = ["sessions"] as const;

/** `CallSplitIcon`, the icon of all that is a worktree's here, for a mask: it takes the row's colour. */
const ICON = `url("data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960"><path d="M444-192v-273.24L264-645v117h-72v-240h240v72H315l201 201v303h-72Zm138-339-51-51 114-114H528v-72h240v240h-72v-117L582-531Z"/></svg>',
)}")`;

/** The rules for `sessions`, read out as `label`. */
export function rulesFor(sessions: readonly SessionId[], label: string): string {
	if (sessions.length === 0) return "";
	const rows = sessions.map((session) => `[data-coding-row="${session}"]`).join(", ");
	return `:is(${rows}) [data-coding-row-name]::before {
	content: "" / ${JSON.stringify(label)};
	display: inline-block;
	inline-size: 1.15em;
	block-size: 1.15em;
	margin-inline-end: 0.3em;
	vertical-align: -0.2em;
	background: currentColor;
	mask: ${ICON} center / contain no-repeat;
	forced-color-adjust: none;
}`;
}

export function RailMark() {
	const { t } = useMessages(messages);
	const hold = useHeld(Worktrees, {}, READ);
	const rules = rulesFor(hold.kind === "ready" ? hold.held.data.sessions : [], t("title"));
	useEffect(() => {
		if (rules === "") return;
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(rules);
		document.adoptedStyleSheets.push(sheet);
		return () => {
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter((each) => each !== sheet);
		};
	}, [rules]);
	return null;
}
