// In the row below the composer of a session with a worktree: how it stands, merging it, and deleting it.
import { Button } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import {
	ActionRow,
	CallSplitIcon,
	CheckIcon,
	DeleteIcon,
	ErrorLine,
	type PlainAccess,
	RowList,
	RowNote,
	RowSheet,
	useAction,
	useHeld,
	useLinks,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import { type State, Worktrees } from "./contract.ts";
import { canMerge } from "./git.ts";
import { messages } from "./messages.ts";
import styles from "./worktree.module.css";

const READ = ["sessions"] as const;

export function WorktreeButton({ where: { session } }: Pick<ComposerButtonProps, "where">) {
	const hold = useHeld(Worktrees, session === undefined ? undefined : {}, READ);
	if (session === undefined || hold.kind !== "ready" || !hold.held.data.sessions.includes(session)) return null;
	return <Worktree plain={hold.held.plain} session={session} />;
}

/** How many files are named. */
const NAMED = 5;

/** Files in words: the first few, and how many more. */
export function useNamed(): (files: readonly string[]) => string {
	const { t } = useMessages(messages);
	return (files) => {
		const first = files.slice(0, NAMED).join(", ");
		return files.length > NAMED ? t("more", first, files.length - NAMED) : first;
	};
}

function Worktree({ session, plain }: { readonly session: SessionId; readonly plain: PlainAccess<typeof Worktrees> }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const action = useAction(plain);
	const [open, setOpen] = useState(false);
	const [state, setState] = useState<State>();
	const [said, setSaid] = useState<string>();
	const [isUnmerged, setIsUnmerged] = useState(false);

	const look = () => {
		setOpen(true);
		setState(undefined);
		setSaid(undefined);
		setIsUnmerged(false);
		void action.overlap(async (ctx) => setState(await plain.look({ session }, ctx)));
	};
	const merge = (into: string) =>
		action.run(async (ctx) => {
			const went = await plain.merge({ session }, ctx);
			setSaid(
				went.kind === "merged"
					? t("merged", into, went.commit)
					: went.kind === "failed"
						? t("failed", went.said)
						: t("blocked"),
			);
			setState(await plain.look({ session }, ctx));
		});
	const close = async (discard: boolean) => {
		const went = await action.run((ctx) => plain.close({ session, discard }, ctx));
		if (went.kind !== "done") return;
		if (went.value.kind === "unmerged") return setIsUnmerged(true);
		setOpen(false);
		links.replace({ kind: "workspace", workspace: went.value.place });
	};
	const named = useNamed();
	const notes = (now: State): readonly string[] => {
		if (now.gone) return [t("gone")];
		if (now.branch === "" || now.into === "") return [t("detached")];
		return [
			now.commits === 0 ? t("nothing") : t("commits", now.commits),
			...(now.changed.length === 0 ? [] : [t("changed", named(now.changed))]),
			...(now.changedInProject.length === 0 ? [] : [t("changedInProject", named(now.changedInProject))]),
			...(now.conflicts.length === 0 ? [] : [t("conflicts", now.into, named(now.conflicts))]),
		];
	};
	return (
		<>
			<Button
				className={styles.button}
				data-worktrees-button=""
				density="compact"
				hierarchy="tertiary"
				iconStart={<CallSplitIcon />}
				onClick={look}
			>
				{t("title")}
			</Button>
			{open ? (
				<RowSheet
					data={{ "data-worktrees-state": "" }}
					Icon={CallSplitIcon}
					line={state === undefined || state.branch === "" ? null : t("merges", state.branch, state.into)}
					onClose={() => setOpen(false)}
					title={t("title")}
				>
					{() => (
						<>
							{said === undefined ? null : <RowNote>{said}</RowNote>}
							{state === undefined
								? action.pending && <RowNote>{t("looking")}</RowNote>
								: notes(state).map((note) => <RowNote key={note}>{note}</RowNote>)}
							{isUnmerged ? <RowNote>{t("unmerged")}</RowNote> : null}
							<RowList>
								<ActionRow
									data={{ "data-worktrees-merge": "" }}
									disabled={action.pending || state === undefined || !canMerge(state)}
									Icon={CheckIcon}
									label={t("merge", state?.into ?? "")}
									onChoose={() => void merge(state?.into ?? "")}
								/>
								<ActionRow
									danger
									data={{ "data-worktrees-close": "" }}
									disabled={action.pending}
									Icon={DeleteIcon}
									label={t(isUnmerged ? "closeAnyway" : "close")}
									onChoose={() => void close(isUnmerged)}
								/>
							</RowList>
							<ErrorLine text={action.error} />
						</>
					)}
				</RowSheet>
			) : null}
		</>
	);
}
