// A grid's screen with tabs: the grid first, and beside it whatever a session's screen offers (`Tab`), in Pi's own pane
// layout, so tabs are dragged, split and resized as they are there.
import type { SessionId, ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	AddIcon,
	ChatBubbleIcon,
	LanIcon,
	plugin,
	useMessages,
	useMessageText,
	usePageSlot,
	useRegistry,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import {
	activatePane,
	applyPaneEdit,
	groupOf,
	type Pane,
	type PaneId,
	PaneLayout,
} from "@earendil-works/pi-roam/v1/web/layout";
import { SessionParts } from "@earendil-works/pi-roam/v1/web/transcript";
import { type ReactNode, useCallback, useMemo } from "react";
import { AddMenu } from "./add-menu.tsx";
import { type Area, closed, FRESH, GRID, moved, opened, parseArea, sessionAt, started, type View } from "./area.ts";
import styles from "./grid-screen.module.css";
import { sectorOf, useAgents, workingIn } from "./kurowire.ts";
import { messages } from "./messages.ts";
import { gridPanePlugin } from "./plugin.ts";
import { useSpaceHold } from "./space.ts";
import { type SidePart, Tab } from "./tab.tsx";

const Areas = plugin(gridPanePlugin.name).pageSlot<Area>("area", {
	initial: FRESH,
	stored: { version: 1, parse: parseArea },
});

/** Marks what the coding app puts around a view, up to the row it leaves free above it. */
function useReach() {
	return useCallback((screen: HTMLElement | null) => {
		const around: HTMLElement[] = [];
		let at = screen?.parentElement ?? null;
		while (at !== null && at.previousElementSibling?.matches("[data-coding-title-row]") !== true) {
			around.push(at);
			at = at.parentElement;
		}
		// No such row: the view is shown by something else than the coding app.
		if (at === null) return;
		around.push(at);
		for (const each of around) each.setAttribute("data-grid-tabs-reach", "");
		return () => {
			for (const each of around) each.removeAttribute("data-grid-tabs-reach");
		};
	}, []);
}

const READ = ["children"] as const;

export function GridScreen({
	workspace,
	grid,
	children,
}: {
	readonly workspace: WorkspaceId;
	readonly grid: ThingId;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	const text = useMessageText();
	const [area, setArea] = usePageSlot(Areas, grid);
	const place = useWorkspace(workspace, READ);
	const agents = useAgents(workspace, grid);
	const entries = useRegistry(SessionParts);
	const parts = useMemo(() => (entries ?? []).filter((entry): entry is SidePart => entry.slot === "side"), [entries]);
	const rows = place.kind === "ready" ? place.held.data.children : undefined;
	const sessions = useMemo(
		() =>
			(rows?.rows ?? [])
				.filter(({ kind }) => kind === SessionWorkspace.name)
				// A session's workspace is the session.
				.map(({ workspace: id, name }) => ({ id: id as string as SessionId, name })),
		[rows],
	);
	const nameOf = (session: SessionId) =>
		sessions.find(({ id }) => id === session)?.name ?? t(rows === undefined ? "loading" : "gone");
	const titleOf = (view: View): string => {
		switch (view.kind) {
			case "chat":
				return nameOf(view.session);
			case "part": {
				const entry = parts.find(({ part }) => part === view.part);
				const title = entry === undefined ? t("gone") : (entry.tabTitle(view.piece) ?? text(entry.title));
				return `${title} · ${nameOf(view.session)}`;
			}
			case "thing":
				return nameOf(view.session);
			case "start":
				return t("newSession");
		}
	};
	const panes: readonly Pane[] = [
		// Drawn again it would load every conversation on it anew.
		{
			pane: GRID,
			title: t("grid"),
			icon: LanIcon,
			closable: false,
			keepMounted: true,
			content: (
				<div className={styles.fill} ref={useSpaceHold()}>
					{children}
				</div>
			),
		},
		...Object.entries(area.views).map(([key, view]): Pane => {
			const pane = key as PaneId;
			const entry = view.kind === "part" ? parts.find(({ part }) => part === view.part) : undefined;
			return {
				pane,
				title: titleOf(view),
				icon: view.kind === "chat" ? ChatBubbleIcon : view.kind === "start" ? AddIcon : entry?.icon,
				closable: true,
				keepMounted: entry?.keepMounted ?? false,
				content: (
					<Tab
						onOpen={(next, placement) =>
							setArea((now) => opened(now, next, groupOf(now.tree, pane)?.paneGroup, placement))
						}
						onPiece={(piece) => setArea((now) => moved(now, pane, piece))}
						onStarted={(session) => setArea((now) => started(now, session))}
						parts={parts}
						view={view}
						workspace={workspace}
					/>
				),
			};
		}),
	];
	const open = new Set(Object.keys(area.views));
	return (
		<div className={styles.screen} data-grid-tabs="" ref={useReach()}>
			<PaneLayout
				extendIntoTitleBar
				focused={area.focused}
				groupEnd={(group) => (
					<AddMenu
						choices={() => {
							const ids = sessions.map(({ id }) => id);
							const session = workingIn(agents, sectorOf(grid), sessionAt(area), ids);
							return { working: sessions.find(({ id }) => id === session), sessions, parts, open };
						}}
						onAdd={(view, placement) => setArea((now) => opened(now, view, group, placement))}
					/>
				)}
				onChange={(edit) => setArea((now) => ({ ...now, tree: applyPaneEdit(now.tree, edit) }))}
				onClose={(gone) => setArea((now) => closed(now, gone))}
				onFocus={(pane) => setArea((now) => ({ ...now, tree: activatePane(now.tree, pane), focused: pane }))}
				panes={panes}
				tree={area.tree}
			/>
		</div>
	);
}
