import { Button, Stack } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	type Held,
	RowList,
	RowNote,
	type ThingSettingsProps,
	useAction,
	useHeld,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { type ComputerKind, ComputerSetup, type Status } from "./contract.ts";
import { messages } from "./messages.ts";

export const SETTINGS_READ = ["status"] as const;
const SETUP_READ = ["permissions", "canInstall", "doing", "problem"] as const;

type Props = Pick<ThingSettingsProps<typeof ComputerKind, typeof SETTINGS_READ>, "held">;

export function ComputerSettings({ held }: Props) {
	const { status } = held.data;
	const { t } = useMessages(messages);
	const setup = useHeld(ComputerSetup, {}, SETUP_READ);
	return (
		<>
			<RowNote>{t("note")}</RowNote>
			<RowList>
				<ValueRow
					data={{ "data-computer-status": status.kind }}
					label="Cua Driver"
					value={"version" in status ? t(status.kind, status.version) : t(status.kind)}
				/>
			</RowList>
			{/* Owners alone have it. */}
			{setup.kind === "ready" ? <Setup held={setup.held} status={status} /> : null}
			<RowNote>{t("scope")}</RowNote>
		</>
	);
}

function Setup({
	held,
	status,
}: {
	readonly held: Held<typeof ComputerSetup, typeof SETUP_READ>;
	readonly status: Status;
}) {
	const { t } = useMessages(messages);
	const { permissions, canInstall, doing, problem } = held.data;
	const action = useAction(held);
	const isMissing = status.kind === "missing";
	const isAsking = status.kind === "ready" && (permissions === "needed" || permissions === "unknown");
	return (
		<Stack align="stretch" gap="xSmall">
			{status.kind === "ready" && permissions !== "free" ? (
				<RowList>
					<ValueRow
						data={{ "data-computer-permissions": permissions }}
						label={t("permissions")}
						value={t(permissions)}
					/>
				</RowList>
			) : null}
			{isMissing || status.kind === "old" || status.kind === "broken" ? (
				<>
					<RowNote>{t(canInstall ? "installNote" : "installElsewhere")}</RowNote>
					{canInstall ? (
						<Stack align="end">
							<Button
								data-computer-install=""
								onClick={() => void action.run((ctx) => held.plain.install({}, ctx))}
								pending={doing === "installing"}
							>
								{t(isMissing ? "install" : "update")}
							</Button>
						</Stack>
					) : null}
				</>
			) : null}
			{isAsking ? (
				<>
					<RowNote>{t("allowNote")}</RowNote>
					<Stack align="end">
						<Button
							data-computer-allow=""
							onClick={() => void action.run((ctx) => held.plain.allow({}, ctx))}
							pending={doing === "allowing"}
						>
							{t("allow")}
						</Button>
					</Stack>
				</>
			) : null}
			<ErrorLine text={action.error ?? (problem === "" ? undefined : t("failed", problem))} />
		</Stack>
	);
}
