// A Kurowire grid as a view of a session's area, so Pi's own panes (the chat, files, a terminal) stand beside it. The
// grid is Kurowire's own view, hosted by Pi (`HostedView`); nothing of Kurowire is imported, only its kind is named.
import { Container, Text } from "@earendil-works/elanor-react";
import { checkValue, type KindName, type ThingId, ThingId as ThingIdSchema } from "@earendil-works/pi-roam/v1";
import {
	ActionRow,
	ErrorLine,
	HostedView,
	type RouteShape,
	RowHeading,
	RowList,
	useMessages,
	useThings,
} from "@earendil-works/pi-roam/v1/web";
import type { SidePartProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useState } from "react";
import { messages } from "./messages.ts";

/** Kurowire's kind of grid. */
export const GRID = { kind: "thing", name: "pasevin.kurowire.grid" as KindName } as const;

/** The grid picked, where a session has several. */
export const gridRoute: RouteShape<ThingId | undefined> = {
	parse: ([thing, ...inner]) => {
		if (thing === undefined) return { value: undefined, inner: [] };
		return checkValue(ThingIdSchema, thing) === undefined ? { value: thing as ThingId, inner } : undefined;
	},
	format: (thing) => (thing === undefined ? [] : [thing]),
};

export function GridPane({ session, route }: SidePartProps<ThingId | undefined>) {
	const { t } = useMessages(messages);
	const grids = useThings(session, { kind: GRID });
	// Where the grid is inside its view (a sector, a spot): not kept in the address, which names the grid.
	const [piece, setPiece] = useState<readonly string[]>([]);
	const onPiece = useCallback((next: readonly string[]) => setPiece(next), []);
	if (grids.kind === "failed") return <ErrorLine text={grids.error} />;
	if (grids.kind === "loading") return <Note text={t("loading")} />;
	const rows = grids.kind === "ready" ? grids.rows : [];
	const shown = rows.find(({ thing }) => thing === route.value) ?? (rows.length === 1 ? rows[0] : undefined);
	if (shown !== undefined) {
		const target = { kind: "thing", workspace: shown.from ?? session, thing: shown.thing } as const;
		return <HostedView key={shown.thing} onPiece={onPiece} piece={piece} target={target} />;
	}
	if (rows.length === 0) return <Note text={t("none")} />;
	return (
		<Container>
			<RowHeading>{t("choose")}</RowHeading>
			<RowList>
				{rows.map(({ thing, name }) => (
					<ActionRow key={thing} label={name} onChoose={() => route.go(thing)} />
				))}
			</RowList>
		</Container>
	);
}

function Note({ text }: { readonly text: string }) {
	return (
		<Container>
			<Text>{text}</Text>
		</Container>
	);
}
