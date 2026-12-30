// The tabs of one grid's screen as plain data: the pane tree of Pi's layout, and what each pane but the grid shows.
// Stored per person, device and grid, so what is read back is checked (`parseArea`).
import type { SessionId, ThingId } from "@earendil-works/pi-roam/v1";
import {
	activatePane,
	closePanes,
	groupOf,
	groupsOf,
	keepPanes,
	openPane,
	type PaneGroupId,
	type PaneId,
	type PaneNode,
	paneTree,
	parsePaneTree,
	replacePane,
	splitPane,
} from "@earendil-works/pi-roam/v1/web/layout";
import type { SidePlacement } from "@earendil-works/pi-roam/v1/web/transcript";

/** What a tab shows: a conversation, one of a session's views (its files, a terminal), a thing, or a session to come. */
export type View =
	| { readonly kind: "chat"; readonly session: SessionId }
	| {
			readonly kind: "part";
			readonly session: SessionId;
			readonly part: string;
			/** Whether each piece has a tab of its own (an open file). */
			readonly each: boolean;
			readonly piece: readonly string[];
	  }
	| { readonly kind: "thing"; readonly session: SessionId; readonly thing: ThingId; readonly piece: readonly string[] }
	| { readonly kind: "start" };

export type Area = {
	readonly tree: PaneNode;
	readonly views: Readonly<Record<string, View>>;
	readonly focused: PaneId;
};

/** The grid's own pane, which is never closed. */
export const GRID = "grid" as PaneId;

export const FRESH: Area = { tree: paneTree([GRID]), views: {}, focused: GRID };

export function paneOf(view: View): PaneId {
	switch (view.kind) {
		case "chat":
			return `chat:${view.session}` as PaneId;
		case "part": {
			const piece = view.each ? view.piece.map(encodeURIComponent) : [];
			return `part:${[view.session, view.part, ...piece].join("/")}` as PaneId;
		}
		case "thing":
			return `thing:${view.thing}` as PaneId;
		case "start":
			return "start" as PaneId;
	}
}

/**
 * `area` with `view` open and focused. One that is open stays where it is. A new one goes into `group` as a tab, but the
 * grid keeps its group to itself: from there it opens beside it, or under it (`below`), as a session's views do.
 */
export function opened(area: Area, view: View, group?: PaneGroupId, placement?: SidePlacement): Area {
	const pane = paneOf(view);
	const views = { ...area.views, [pane]: view };
	if (groupOf(area.tree, pane) !== undefined) return { tree: activatePane(area.tree, pane), views, focused: pane };
	const own = groupOf(area.tree, GRID)!.paneGroup;
	const into = groupsOf(area.tree).find(({ paneGroup }) => paneGroup === group && paneGroup !== own);
	if (into !== undefined) return { tree: withTab(area.tree, pane, into.paneGroup), views, focused: pane };
	const beside = openPane(area.tree, pane, GRID);
	return { tree: placement === "below" ? splitPane(beside, pane, own, "bottom") : beside, views, focused: pane };
}

/** `tree` with `pane` as the last tab of `group`, active. */
function withTab(tree: PaneNode, pane: PaneId, group: PaneGroupId): PaneNode {
	if (tree.kind === "split") return { ...tree, children: tree.children.map((child) => withTab(child, pane, group)) };
	return tree.paneGroup === group ? { ...tree, tabs: [...tree.tabs, pane], active: pane } : tree;
}

/** `area` without `panes`; the grid stays. */
export function closed(area: Area, panes: readonly PaneId[]): Area {
	const gone = panes.filter((pane) => pane !== GRID);
	const { tree, focus } = closePanes(area.tree, gone, area.focused);
	const views = Object.fromEntries(Object.entries(area.views).filter(([pane]) => !gone.includes(pane as PaneId)));
	return { tree, views, focused: focus ?? GRID };
}

/** `area` with the start screen's tab showing the session it made. */
export function started(area: Area, session: SessionId): Area {
	const start = paneOf({ kind: "start" });
	const view: View = { kind: "chat", session };
	const pane = paneOf(view);
	const { [start]: _, ...views } = area.views;
	return { tree: replacePane(area.tree, start, pane), views: { ...views, [pane]: view }, focused: pane };
}

/** `area` with `pane` at `piece` of its view. */
export function moved(area: Area, pane: PaneId, piece: readonly string[]): Area {
	const view = area.views[pane];
	if (view === undefined || !("piece" in view)) return area;
	return { ...area, views: { ...area.views, [pane]: { ...view, piece } } };
}

/** The session of the conversation or the view that is focused, if one is. */
export const sessionAt = ({ views, focused }: Area): SessionId | undefined => {
	const view = views[focused];
	return view === undefined || view.kind === "start" ? undefined : view.session;
};

export function parseArea(value: unknown): Area | undefined {
	if (typeof value !== "object" || value === null) return undefined;
	const { tree, views, focused } = value as Record<string, unknown>;
	const parsed = parsePaneTree(tree);
	if (parsed === undefined || typeof views !== "object" || views === null) return undefined;
	const read = Object.fromEntries(
		Object.entries(views).filter(([pane, view]) => isView(view) && paneOf(view) === pane),
	) as Record<string, View>;
	const kept = keepPanes(parsed, (pane) => pane === GRID || Object.hasOwn(read, pane));
	if (kept === null || groupOf(kept, GRID) === undefined) return undefined;
	const there = Object.fromEntries(Object.entries(read).filter(([pane]) => groupOf(kept, pane as PaneId)));
	const known = typeof focused === "string" && groupOf(kept, focused as PaneId) !== undefined;
	return { tree: kept, views: there, focused: known ? (focused as PaneId) : GRID };
}

function isView(value: unknown): value is View {
	if (typeof value !== "object" || value === null) return false;
	const { kind, session, part, each, thing, piece } = value as Record<string, unknown>;
	if (kind === "start") return true;
	if (typeof session !== "string" || session === "") return false;
	if (kind === "chat") return true;
	if (!Array.isArray(piece) || !piece.every((one) => typeof one === "string")) return false;
	return kind === "part"
		? typeof part === "string" && typeof each === "boolean"
		: kind === "thing" && typeof thing === "string";
}
