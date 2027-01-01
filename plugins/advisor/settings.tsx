// The switches and the model: on the thing's settings page, and behind a session's button below its message field.
import { Button, Stack } from "@earendil-works/elanor-react";
import type { SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { idOf } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	inEffectOf,
	RowList,
	RowNote,
	RowSheet,
	SwitchRow,
	type ThingSettingsProps,
	useAction,
	useMessages,
	useThing,
	useThings,
	VisibilityIcon,
} from "@earendil-works/pi-roam/v1/web";
import { ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import styles from "./advisor.module.css";
import { AdvisorKind, isOn } from "./contract.ts";
import { messages } from "./messages.ts";

export const SETTINGS_READ = ["settings"] as const;

type Props = Pick<ThingSettingsProps<typeof AdvisorKind, typeof SETTINGS_READ>, "held" | "readOnly" | "workspace">;

export const AdvisorSettings = (props: Props) => <Controls {...props} />;

/** `session`: the one whose own switch comes first. */
function Controls({ held, readOnly, workspace, session }: Props & { readonly session?: SessionId }) {
	const { t } = useMessages(messages);
	const { settings } = held.data;
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(held);
	const offered = useSessionModels(workspace, session === undefined ? "new" : "own");
	const disabled = edit === undefined || action.pending;
	return (
		<Stack align="stretch" gap="medium">
			<RowNote>{t("note")}</RowNote>
			<RowList>
				{session === undefined ? (
					<SwitchRow
						checked={settings.everywhere}
						data={{ "data-advisor-everywhere": "" }}
						description={t("everywhereLine")}
						disabled={disabled}
						label={t("everywhere")}
						onChange={(on) => action.run((ctx) => edit!.setEverywhere({ on }, ctx))}
					/>
				) : (
					<SwitchRow
						checked={isOn(settings, session)}
						data={{ "data-advisor-session": "" }}
						disabled={disabled}
						label={t("session")}
						onChange={(on) => action.run((ctx) => edit!.setSession({ session, on }, ctx))}
					/>
				)}
				<ModelPicker
					addProvidersAt={workspace}
					models={offered.kind === "ready" ? offered.rows : undefined}
					value={settings.model}
					variant="rows"
					{...(edit === undefined
						? {}
						: {
								onChange: (model) => void action.overlap((ctx) => edit.setModel({ model }, ctx)),
								onNone: () => void action.overlap((ctx) => edit.setModel({ model: null }, ctx)),
							})}
				/>
			</RowList>
			<RowNote>{t("modelLine")}</RowNote>
			<ErrorLine text={action.error} />
		</Stack>
	);
}

export function AdvisorButton({ where: { session, workspace } }: Pick<ComposerButtonProps, "where">) {
	return session === undefined ? null : <SessionButton session={session} workspace={workspace} />;
}

function SessionButton({ session, workspace }: { readonly session: SessionId; readonly workspace: WorkspaceId }) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	const things = useThings(workspace, { kind: AdvisorKind });
	const row = things.kind === "ready" ? inEffectOf(things.rows, AdvisorKind.name) : undefined;
	const hold = useThing(AdvisorKind, workspace, row && idOf(AdvisorKind, row), SETTINGS_READ);
	if (hold.kind !== "ready") return null;
	const { held } = hold;
	const on = isOn(held.data.settings, session);
	return (
		<>
			<Button
				className={styles.button}
				data-advisor-button={on ? "on" : "off"}
				density="compact"
				hierarchy="tertiary"
				iconStart={<VisibilityIcon />}
				onClick={() => setOpen(true)}
			>
				{on ? t("on") : t("title")}
			</Button>
			{open ? (
				<RowSheet Icon={VisibilityIcon} line={null} onClose={() => setOpen(false)} title={t("title")}>
					{() => (
						<Controls
							held={held}
							readOnly={held.can.edit === undefined}
							session={session}
							workspace={workspace}
						/>
					)}
				</RowSheet>
			) : null}
		</>
	);
}
