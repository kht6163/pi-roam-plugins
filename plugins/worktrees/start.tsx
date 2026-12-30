// "New worktree session" below the rail's New: the projects, and a press on one starts a session there.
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
import { useState } from "react";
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
			{open ? (
				<RowSheet
					data={{ "data-worktrees-sheet": "" }}
					Icon={CallSplitIcon}
					line={t("choose")}
					onClose={() => setOpen(false)}
					title={t("start")}
				>
					{() => <Projects onStarted={() => setOpen(false)} plain={hold.held.plain} root={root} />}
				</RowSheet>
			) : null}
		</>
	);
}

function Projects({
	root,
	plain,
	onStarted,
}: {
	readonly root: WorkspaceId;
	readonly plain: PlainAccess<typeof Worktrees>;
	readonly onStarted: () => void;
}) {
	const { t } = useMessages(messages);
	const places = useRolePlaces(root, MAKES_SESSION);
	const links = useLinks();
	const action = useAction(plain);
	if (places.kind === "loading") return null;
	if (places.kind !== "ready") return <ErrorLine text={places.kind === "failed" ? places.error : t("notHere")} />;
	const projects = places.rows
		.filter(({ kind }) => kind === Project.name)
		.toSorted((a, b) => a.name.localeCompare(b.name));
	const start = async (place: WorkspaceId) => {
		const went = await action.run((ctx) => plain.start({ place, name: t("sessionName") }, ctx));
		if (went.kind !== "done") return;
		onStarted();
		links.open({ kind: "workspace", workspace: went.value.session });
	};
	return (
		<>
			<RowNote>{t("startLine")}</RowNote>
			{projects.length === 0 ? <RowNote>{t("noProjects")}</RowNote> : null}
			<RowList>
				{projects.map(({ workspace, name }) => (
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
			{action.pending ? <RowNote>{t("starting")}</RowNote> : null}
			<ErrorLine text={action.error} />
		</>
	);
}
