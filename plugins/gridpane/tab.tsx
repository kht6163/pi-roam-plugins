// What a tab beside the grid shows, drawn by Pi: a conversation, a session's view, a thing, or the start of a session.
import { Container, Text } from "@earendil-works/elanor-react";
import type { SessionId, ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { HostedView, NotAvailable, useMessages } from "@earendil-works/pi-roam/v1/web";
import { StartComposer } from "@earendil-works/pi-roam/v1/web/coding";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import { SubagentPane } from "@earendil-works/pi-roam/v1/web/subagents";
import {
	OpenConversationProvider,
	type SessionPart,
	type SessionSide,
	SessionSideProvider,
	type SideOpenOptions,
	type SidePlacement,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useId, useLayoutEffect, useMemo, useRef } from "react";
import type { View } from "./area.ts";
import styles from "./grid-screen.module.css";
import { messages } from "./messages.ts";

export type SidePart = Extract<SessionPart, { readonly slot: "side" }>;

type Props = {
	readonly view: View;
	readonly workspace: WorkspaceId;
	readonly parts: readonly SidePart[];
	readonly onOpen: (view: View, placement?: SidePlacement) => void;
	readonly onPiece: (piece: readonly string[]) => void;
	readonly onStarted: (session: SessionId) => void;
};

export function Tab(props: Props) {
	const { view, workspace, onStarted } = props;
	return (
		<div className={view.kind === "chat" || view.kind === "start" ? styles.fill : styles.tab}>
			{view.kind === "start" ? (
				<StartComposer onStarted={onStarted} place={workspace} />
			) : (
				<OfSession {...props} view={view} />
			)}
		</div>
	);
}

/** A view of a session, which opens others (a file, a subagent) as tabs of this screen. */
function OfSession({
	view,
	parts,
	onOpen,
	onPiece,
}: Props & { readonly view: Exclude<View, { readonly kind: "start" }> }) {
	const { session } = view;
	const latest = useRef({ parts, onOpen });
	useLayoutEffect(() => {
		latest.current = { parts, onOpen };
	});
	const area = useId();
	const side = useMemo<SessionSide>(
		() => ({
			area,
			open: (target: { readonly part: string } | ThingId, value?: unknown, _options?: SideOpenOptions) => {
				const now = latest.current;
				if (typeof target === "string") {
					now.onOpen({ kind: "thing", session, thing: target, piece: [] });
					return;
				}
				const entry = now.parts.find(({ part }) => part === target.part);
				if (entry === undefined) return;
				const piece = value === undefined ? [] : entry.pieceOf(value);
				now.onOpen(
					{ kind: "part", session, part: entry.part, each: entry.tabs === "each", piece },
					entry.placement,
				);
			},
		}),
		[area, session],
	);
	return (
		<SessionSideProvider value={side}>
			<OpenConversationProvider value={(conversation) => side.open(SubagentPane, conversation)}>
				<Content onPiece={onPiece} parts={parts} view={view} />
			</OpenConversationProvider>
		</SessionSideProvider>
	);
}

function Content({
	view,
	parts,
	onPiece,
}: Pick<Props, "parts" | "onPiece"> & { readonly view: Exclude<View, { readonly kind: "start" }> }) {
	const { session } = view;
	switch (view.kind) {
		case "chat":
			return <HostedView onPiece={ignore} piece={NONE} target={{ kind: "workspace", workspace: session }} />;
		case "thing":
			return (
				<HostedView
					onPiece={onPiece}
					piece={view.piece}
					target={{ kind: "thing", workspace: session, thing: view.thing }}
				/>
			);
		case "part": {
			const entry = parts.find(({ part }) => part === view.part);
			return entry === undefined ? (
				<NotAvailable />
			) : (
				<Part entry={entry} onPiece={onPiece} piece={view.piece} session={session} />
			);
		}
	}
}

const NONE: readonly string[] = [];
const ignore = () => {};

function Part({
	entry,
	session,
	piece,
	onPiece,
}: {
	readonly entry: SidePart;
	readonly session: SessionId;
	readonly piece: readonly string[];
	readonly onPiece: (piece: readonly string[]) => void;
}) {
	const { t } = useMessages(messages);
	const main = useMainConversation(session);
	if (main.kind === "ready")
		return <entry.component conversation={main.main} onPiece={onPiece} piece={piece} session={session} />;
	if (main.kind !== "loading") return <NotAvailable />;
	return (
		<Container>
			<Text>{t("loading")}</Text>
		</Container>
	);
}
