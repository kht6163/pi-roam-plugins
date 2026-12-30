// The warning before a session's worktree goes with it. Pi asks before it deletes a session or a project, and offers no
// way to add to that question, so the press of its Delete is held here until the worktrees are looked at: with nothing to
// lose it goes on, else a sheet on top says what would go. Where Pi's page is not as read here the warning is missing and
// Delete works as ever; the server keeps the work either way (`removeWorktree`).
//
// A session with a worktree, and any session on the page, is then deleted from here: Pi's own Delete leaves the page
// first, which on a phone closes the drawer, the question on it with it, and so takes the call back (Pi 1.12.0).
import { BACKGROUND_CONTEXT, type SessionId, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ActionRow,
	CallSplitIcon,
	DeleteIcon,
	RowList,
	RowNote,
	RowSheet,
	useHeld,
	useLinks,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import { type State, Worktrees } from "./contract.ts";
import { messages } from "./messages.ts";
import { useNamed } from "./worktree.tsx";

const READ = ["sessions"] as const;

/** A line of the rail; its menu and its question are drawn elsewhere in the document. */
const LINE = "[data-coding-row], [data-coding-archived-row], [data-coding-thing]";

/** What is at stake at a held press (`undefined`: it couldn't be looked at), and the button to press again. */
type Asked = {
	readonly go: HTMLElement;
	readonly workspace: WorkspaceId;
	readonly losing: readonly State[] | undefined;
};

/** The rail's line `target` is in; `null`: none. */
function lineOf(target: Element): Element | null {
	for (let at: Element | null = target; at !== null; at = at.parentElement) {
		const line = at.matches(LINE) ? at : at.querySelector(LINE);
		if (line !== null) return line;
	}
	return null;
}

const workspaceOf = (line: Element | null) =>
	(line?.getAttribute("data-coding-row") ?? line?.getAttribute("data-coding-archived-row") ?? undefined) as
		| WorkspaceId
		| undefined;

/** The workspace that Settings, the last opened, are of. */
const inSettings = () =>
	[...document.querySelectorAll("[data-things-workspace-settings]")]
		.at(-1)
		?.getAttribute("data-things-workspace-settings") as WorkspaceId | undefined;

/** Whether the page is of `workspace`, or of something in it. */
const isOnPage = (workspace: WorkspaceId) => location.pathname.split("/").includes(workspace);

export function DeleteWarning() {
	const hold = useHeld(Worktrees, {}, READ);
	const plain = hold.kind === "ready" ? hold.held.plain : undefined;
	const sessions: readonly SessionId[] = hold.kind === "ready" ? hold.held.data.sessions : [];
	const hasWorktree = (workspace: WorkspaceId) => sessions.some((each) => each === workspace);
	const links = useLinks();
	const [asked, setAsked] = useState<Asked>();
	/** The line last pressed in the rail: the one its menu, and then the question, is of. */
	const line = useRef<WorkspaceId>(undefined);
	const isLooking = useRef(false);
	/** The button whose press goes through. */
	const passing = useRef<HTMLElement>(undefined);
	const press = (go: HTMLElement) => {
		if (!go.isConnected) return;
		passing.current = go;
		go.click();
		passing.current = undefined;
	};
	const goOn = async (go: HTMLElement, workspace: WorkspaceId) => {
		const isShown = isOnPage(workspace);
		if (plain === undefined || !(isShown || hasWorktree(workspace))) return press(go);
		try {
			const { place } = await plain.remove({ session: sessionOf(workspace) }, BACKGROUND_CONTEXT);
			// Either closes Pi's question.
			if (isShown) links.replace({ kind: "workspace", workspace: place });
			else go.closest("[data-things-confirm]")?.querySelector<HTMLElement>("[data-things-confirm-cancel]")?.click();
		} catch {
			// Pi's own then, which says what is in the way: a project the page is in, too.
			press(go);
		}
	};

	useEffect(() => {
		const onPress = ({ target }: Event) => {
			if (target instanceof Element && target.closest("[data-coding-rail]") !== null)
				line.current = workspaceOf(lineOf(target));
		};
		const presses = ["pointerdown", "keydown", "contextmenu", "click"] as const;
		for (const kind of presses) window.addEventListener(kind, onPress, true);
		return () => {
			for (const kind of presses) window.removeEventListener(kind, onPress, true);
		};
	}, []);

	useEffect(() => {
		if (plain === undefined) return;
		const onClick = (event: MouseEvent) => {
			const go = event.target instanceof Element && event.target.closest<HTMLElement>("[data-things-confirm-go]");
			if (!go || go === passing.current) return;
			const workspace =
				go.closest("[data-coding-confirm]") !== null
					? line.current
					: go.closest("[data-things-delete-place-confirm]") !== null
						? inSettings()
						: undefined;
			// Without a worktree anywhere, only a session on the page needs more than Pi's own.
			if (workspace === undefined || (sessions.length === 0 && !isOnPage(workspace))) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			if (isLooking.current) return;
			isLooking.current = true;
			plain
				.losing({ workspace }, BACKGROUND_CONTEXT)
				.then(
					(losing) => (losing.length === 0 ? goOn(go, workspace) : setAsked({ go, workspace, losing })),
					() => setAsked({ go, workspace, losing: undefined }),
				)
				.finally(() => {
					isLooking.current = false;
				});
		};
		// Before the page's own.
		window.addEventListener("click", onClick, true);
		return () => window.removeEventListener("click", onClick, true);
	});

	if (asked === undefined) return null;
	return (
		<Warning
			losing={asked.losing}
			onClose={(isSure) => {
				setAsked(undefined);
				if (isSure) void goOn(asked.go, asked.workspace);
			}}
		/>
	);
}

function Warning({
	losing,
	onClose,
}: {
	readonly losing: readonly State[] | undefined;
	readonly onClose: (isSure: boolean) => void;
}) {
	const { t } = useMessages(messages);
	const named = useNamed();
	const isSure = useRef(false);
	const notes = (losing ?? []).flatMap(({ branch, changed, commits }) =>
		[
			...(changed.length === 0 ? [] : [t("losingChanged", named(changed))]),
			...(commits === 0 ? [] : [t("losingCommits", commits)]),
		].map((what) => (losing?.length === 1 || branch === "" ? what : t("losingIn", branch, what))),
	);
	return (
		<RowSheet
			data={{ "data-worktrees-losing": "" }}
			Icon={CallSplitIcon}
			line={null}
			note={t("losingKept")}
			onClose={() => onClose(isSure.current)}
			title={t(losing === undefined ? "title" : "losing")}
		>
			{({ close }) => (
				<>
					{losing === undefined ? <RowNote>{t("notLooked")}</RowNote> : null}
					{notes.map((note) => (
						<RowNote key={note}>{note}</RowNote>
					))}
					<RowList>
						<ActionRow
							danger
							data={{ "data-worktrees-delete-anyway": "" }}
							Icon={DeleteIcon}
							label={t("deleteAnyway")}
							onChoose={() => {
								isSure.current = true;
								close();
							}}
						/>
					</RowList>
				</>
			)}
		</RowSheet>
	);
}
