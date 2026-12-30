// Starting a session in a worktree: from "New worktree session" below the rail's New, which asks for the project, and from
// "+ New" in a project, which starts it there at once.
import { Button } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ActionRow,
	CallSplitIcon,
	ErrorLine,
	FolderIcon,
	type PlainAccess,
	RowList,
	RowNote,
	RowSheet,
	useAction,
	useHeld,
	useLinks,
	useMessages,
	useRolePlaces,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Worktrees } from "./contract.ts";
import { messages } from "./messages.ts";

const MAKES_SESSION = { makes: SessionWorkspace } as const;

export function StartSection({ root }: { readonly root: WorkspaceId }) {
	const { t } = useMessages(messages);
	const hold = useHeld(Worktrees, {}, []);
	const [open, setOpen] = useState(false);
	// Owners only.
	if (hold.kind !== "ready") return null;
	return (
		<>
			<Button
				data-worktrees-start=""
				hierarchy="tertiary"
				iconStart={<CallSplitIcon />}
				onClick={() => setOpen(true)}
			>
				{t("start")}
			</Button>
			{open ? <StartSheet onClose={() => setOpen(false)} place={root} /> : null}
		</>
	);
}

/** Where "+ New" asked for one: its row is picked outside of what draws the sheet. */
let asked: WorkspaceId | undefined;
const heard = new Set<() => void>();
export function ask(place: WorkspaceId | undefined): void {
	asked = place;
	for (const hear of heard) hear();
}
const hearing = (hear: () => void) => {
	heard.add(hear);
	return () => void heard.delete(hear);
};

/** The sheet "+ New" asks for, on every page. */
export function AskedStart() {
	const place = useSyncExternalStore(hearing, () => asked);
	return place === undefined ? null : <StartSheet key={place} onClose={() => ask(undefined)} place={place} />;
}

/** The starts under way, by project: closing the sheet stops none, so asking again waits for the one there is. */
const underWay = new Map<WorkspaceId, Promise<void>>();
function once(place: WorkspaceId, start: () => Promise<void>): Promise<void> {
	const now = underWay.get(place);
	if (now !== undefined) return now;
	const next = start().finally(() => underWay.delete(place));
	underWay.set(place, next);
	return next;
}

/** Starts one in `place` where that is a project, else asks for one of those below it. */
function StartSheet({ place, onClose }: { readonly place: WorkspaceId; readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	const hold = useHeld(Worktrees, {}, []);
	return (
		<RowSheet
			data={{ "data-worktrees-sheet": "" }}
			Icon={CallSplitIcon}
			line={t("branch")}
			onClose={onClose}
			title={t("start")}
		>
			{() => (
				<>
					<RowNote>{t("startLine")}</RowNote>
					{hold.kind === "ready" ? (
						<Projects onStarted={onClose} place={place} plain={hold.held.plain} />
					) : hold.kind === "loading" ? null : (
						<ErrorLine text={hold.kind === "failed" ? hold.error : t("ownersOnly")} />
					)}
				</>
			)}
		</RowSheet>
	);
}

function Projects({
	place,
	plain,
	onStarted,
}: {
	readonly place: WorkspaceId;
	readonly plain: PlainAccess<typeof Worktrees>;
	readonly onStarted: () => void;
}) {
	const { t } = useMessages(messages);
	const places = useRolePlaces(place, MAKES_SESSION);
	const links = useLinks();
	const action = useAction(plain);
	const rows = places.kind === "ready" ? places.rows.filter(({ kind }) => kind === Project.name) : [];
	const start = async (project: WorkspaceId) => {
		const went = await action.run((ctx) =>
			once(project, async () => {
				const { session } = await plain.start({ place: project, name: t("sessionName") }, ctx);
				links.open({ kind: "workspace", workspace: session });
			}),
		);
		if (went.kind === "done") onStarted();
	};
	const isProject = rows.some(({ workspace }) => workspace === place);
	const started = useRef(false);
	useEffect(() => {
		if (!isProject || started.current) return;
		started.current = true;
		void start(place);
	});
	if (places.kind === "loading") return null;
	if (places.kind !== "ready") return <ErrorLine text={places.kind === "failed" ? places.error : t("notHere")} />;
	return (
		<>
			{rows.length === 0 ? <RowNote>{t("noProjects")}</RowNote> : null}
			{/* The one it starts in stays, to try again. */}
			{isProject && action.error === undefined ? null : (
				<RowList>
					{(isProject ? rows.filter(({ workspace }) => workspace === place) : rows)
						.toSorted((a, b) => a.name.localeCompare(b.name))
						.map(({ workspace, name }) => (
							<ActionRow
								data={{ "data-worktrees-project": workspace }}
								disabled={action.pending}
								Icon={FolderIcon}
								key={workspace}
								label={name}
								onChoose={() => void start(workspace)}
								plain
							/>
						))}
				</RowList>
			)}
			{action.pending ? <RowNote>{t("starting")}</RowNote> : null}
			<ErrorLine text={action.error} />
		</>
	);
}
