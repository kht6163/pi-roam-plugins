// Pi's `HostedView`, with one difference: a Kurowire grid that is the page's main view comes with tabs (`GridScreen`).
// Pi offers no way to wrap a view, only to replace this token, so every other view is drawn here as Pi draws it.
import {
	ErrorLine,
	NotAvailable,
	type OnPiece,
	Settings,
	type Target,
	useHostedRoute,
} from "@earendil-works/pi-roam/v1/web";
import {
	type HostedViewProps,
	InHostedView,
	NamedCommandScope,
	type Shown,
	targetKey,
	useHostedView,
	useViewOrder,
} from "@earendil-works/pi-roam/v1/web/kit";
import { TargetCommands } from "@earendil-works/pi-roam/v1/web/things";
import { useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { GridScreen } from "./grid-screen.tsx";
import { GRID_VIEW } from "./kurowire.ts";

export function HostedViewWithTabs(props: HostedViewProps) {
	const inside = useHostedView();
	const inSession = useSessionSide() !== undefined;
	const { target, view, piece, onPiece } = props;
	const pick = useViewOrder(target, { where: "tab", asked: view });
	const plain = (
		<InHostedView>
			<Picked onPiece={onPiece} pick={pick} piece={piece} target={target} view={view} />
		</InHostedView>
	);
	const isGrid = pick.kind === "view" && pick.shown.entry.id === GRID_VIEW;
	if (!isGrid || target.kind !== "thing" || inside || inSession) return plain;
	return (
		<GridScreen grid={target.thing} key={target.thing} workspace={target.workspace}>
			{plain}
		</GridScreen>
	);
}

function Picked({
	target,
	view,
	piece,
	onPiece,
	pick,
}: HostedViewProps & { readonly pick: ReturnType<typeof useViewOrder> }) {
	switch (pick.kind) {
		case "loading":
			return null;
		case "failed":
			return <ErrorLine text={pick.error} />;
		case "settings":
			return view === undefined && (target.kind === "workspace" || target.kind === "thing") ? (
				<Settings key={targetKey(target)} target={target} />
			) : (
				<NotAvailable />
			);
		case "view":
			// Another view than the one asked for is none of this place's.
			return view === undefined || pick.shown.entry.id === view ? (
				<Drawn key={targetKey(target)} onPiece={onPiece} piece={piece} shown={pick.shown} target={target} />
			) : (
				<NotAvailable />
			);
		default:
			return <NotAvailable />;
	}
}

function Drawn({
	target,
	shown,
	piece,
	onPiece,
}: {
	readonly target: Target;
	readonly shown: Shown;
	readonly piece: readonly string[];
	readonly onPiece: OnPiece;
}) {
	const route = useHostedRoute(shown.entry.route, piece, onPiece);
	return (
		<NamedCommandScope name={`view ${shown.entry.id}`}>
			<Component route={route} shown={shown} target={target} />
			<TargetCommands target={target} />
		</NamedCommandScope>
	);
}

function Component({
	target,
	shown,
	route,
}: {
	readonly target: Target;
	readonly shown: Shown;
	readonly route: ReturnType<typeof useHostedRoute>;
}) {
	const { workspace } = target;
	if (shown.kind === "workspace") return <shown.entry.component route={route} workspace={workspace} />;
	if (shown.kind === "thing" && target.kind === "thing")
		return <shown.entry.component route={route} thing={target.thing} workspace={workspace} />;
	if (shown.kind === "person" && target.kind === "person")
		return <shown.entry.component person={target.person} route={route} workspace={workspace} />;
	if (shown.kind === "group" && target.kind === "group")
		return <shown.entry.component group={target.group} route={route} workspace={workspace} />;
	return null;
}
