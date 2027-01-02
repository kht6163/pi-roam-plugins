import { Button, Stack } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	type Held,
	RowHeading,
	RowList,
	RowNote,
	SwitchRow,
	type ThingSettingsProps,
	useAction,
	useHeld,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { type CodeKind, CodeServers, type ServerState } from "./contract.ts";
import { LANGUAGES } from "./languages.ts";
import { messages } from "./messages.ts";

export const SETTINGS_READ = ["check", "install"] as const;
const SERVERS_READ = ["servers"] as const;

type Props = Pick<ThingSettingsProps<typeof CodeKind, typeof SETTINGS_READ>, "held" | "readOnly">;

export function CodeSettings({ held, readOnly }: Props) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const edit = readOnly ? undefined : held.can.edit;
	const servers = useHeld(CodeServers, {}, SERVERS_READ);
	return (
		<Stack align="stretch" gap="medium">
			<RowNote>{t("note")}</RowNote>
			<RowList>
				<SwitchRow
					checked={held.data.check}
					data={{ "data-lsp-check": "" }}
					description={t("checkLine")}
					disabled={edit === undefined || action.pending}
					label={t("check")}
					onChange={(on) => action.run((ctx) => edit!.setCheck({ on }, ctx))}
				/>
				<SwitchRow
					checked={held.data.install}
					data={{ "data-lsp-install": "" }}
					description={t("installLine")}
					disabled={edit === undefined || action.pending}
					label={t("install")}
					onChange={(on) => action.run((ctx) => edit!.setInstall({ on }, ctx))}
				/>
			</RowList>
			<ErrorLine text={action.error} />
			{/* Owners alone have it. */}
			{servers.kind === "ready" && servers.held.data.servers.length > 0 ? (
				<Servers held={servers.held} />
			) : (
				<>
					<RowHeading>{t("languages")}</RowHeading>
					<RowList>
						{LANGUAGES.map(({ name, servers: each }) => (
							<ValueRow
								data={{ "data-lsp-language": name }}
								key={name}
								label={name}
								value={each.map(({ program }) => (program === "tsc" ? "tsc 7+" : program)).join(", ")}
							/>
						))}
					</RowList>
				</>
			)}
		</Stack>
	);
}

const sizeOf = (bytes: number) =>
	bytes < 1e9 ? `${Math.max(1, Math.round(bytes / 1e6))} MB` : `${(bytes / 1e9).toFixed(1)} GB`;

const canInstall = (name: string) => LANGUAGES.find((each) => each.name === name)?.source !== undefined;

/** This machine's servers: what is there of each language, and its button. */
function Servers({ held }: { readonly held: Held<typeof CodeServers, typeof SERVERS_READ> }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const { servers } = held.data;
	const lineOf = ({ language, version, bytes, elsewhere }: ServerState) => {
		if (version !== "") return t("installed", version, sizeOf(bytes));
		if (elsewhere !== "") return t("elsewhere", elsewhere.slice(elsewhere.lastIndexOf("/") + 1));
		return t(canInstall(language) ? "missing" : "withLanguage");
	};
	const problems = servers.filter(({ problem }) => problem !== "");
	return (
		<>
			<RowHeading>{t("here")}</RowHeading>
			<RowNote>{t("hereLine")}</RowNote>
			<RowList>
				{servers.map((server) => {
					const { language, version, doing } = server;
					const isOurs = version !== "";
					return (
						<ValueRow
							control={
								canInstall(language) ? (
									<Button
										data-lsp-act={isOurs ? "remove" : "install"}
										density="compact"
										hierarchy={isOurs ? "tertiary" : "secondary"}
										onClick={() =>
											void action.run((ctx) =>
												isOurs
													? held.plain.remove({ language }, ctx)
													: held.plain.install({ language }, ctx),
											)
										}
										pending={doing !== "nothing"}
									>
										{t(isOurs ? "remove" : "add")}
									</Button>
								) : null
							}
							data={{ "data-lsp-language": language }}
							description={doing === "nothing" ? lineOf(server) : t(doing)}
							key={language}
							label={language}
						/>
					);
				})}
			</RowList>
			{problems.map(({ language, problem }) => (
				<ErrorLine key={language} text={t("failed", language, problem)} />
			))}
			<ErrorLine text={action.error} />
			{servers.some(({ version }) => version !== "") ? (
				<Stack align="end">
					<Button
						data-lsp-update=""
						hierarchy="secondary"
						onClick={() => void action.run((ctx) => held.plain.updateAll({}, ctx))}
						pending={servers.some(({ doing }) => doing === "updating")}
					>
						{t("update")}
					</Button>
				</Stack>
			) : null}
		</>
	);
}
