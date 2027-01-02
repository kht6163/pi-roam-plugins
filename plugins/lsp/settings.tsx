import { Stack } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	RowHeading,
	RowList,
	RowNote,
	SwitchRow,
	type ThingSettingsProps,
	useAction,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import type { CodeKind } from "./contract.ts";
import { LANGUAGES } from "./languages.ts";
import { messages } from "./messages.ts";

export const SETTINGS_READ = ["check", "install"] as const;

type Props = Pick<ThingSettingsProps<typeof CodeKind, typeof SETTINGS_READ>, "held" | "readOnly">;

export function CodeSettings({ held, readOnly }: Props) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const edit = readOnly ? undefined : held.can.edit;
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
			<RowHeading>{t("languages")}</RowHeading>
			<RowNote>{t("languagesLine")}</RowNote>
			<RowList>
				{LANGUAGES.map(({ name, servers, installer, install }) => (
					<ValueRow
						data={{ "data-lsp-language": name }}
						{...(installer === undefined ? { description: t("byHand", install) } : {})}
						key={name}
						label={name}
						value={servers.map(({ program }) => (program === "tsc" ? "tsc 7+" : program)).join(", ")}
					/>
				))}
			</RowList>
		</Stack>
	);
}
