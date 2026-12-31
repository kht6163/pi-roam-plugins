// The settings of a server this plugin connects to itself. Its address and headers are its entry's, for owners alone.
import { Notice, Stack } from "@earendil-works/elanor-react";
import {
	ActionRow,
	ErrorLine,
	RefreshIcon,
	RowList,
	type ThingSettingsProps,
	useAction,
	useMessages,
	useMessageText,
	useWatch,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import type { DirectKind } from "./contract.ts";
import { messages } from "./messages.ts";

export function DirectSettings({ held, readOnly }: ThingSettingsProps<typeof DirectKind>) {
	const { t } = useMessages(messages);
	const text = useMessageText();
	const { read, edit } = held.can;
	const status = useWatch(read?.status);
	const tools = useWatch(read?.tools);
	const action = useAction(edit);
	if (status === undefined || tools === undefined) return null;
	const problem = status.kind === "connected" ? null : status.problem;
	return (
		<Stack align="stretch" gap="small">
			<RowList>
				<ValueRow
					data={{ "data-mcp-direct-status": status.kind }}
					label={t("status")}
					value={status.kind === "connected" ? t("connected", tools.length) : t(status.kind)}
				/>
				{tools.map(({ name, title }) => (
					<ValueRow key={name} label={name} value={title} />
				))}
				{edit === undefined || readOnly ? null : (
					<ActionRow
						data={{ "data-mcp-reconnect": "" }}
						disabled={action.pending}
						Icon={RefreshIcon}
						label={t("reconnect")}
						onChoose={() => void action.run((ctx) => edit.reconnect(ctx))}
					/>
				)}
			</RowList>
			{problem === null ? null : (
				<Notice.Root live={false} semantic="negative">
					<Notice.Icon />
					<Notice.Title>{text(problem.message)}</Notice.Title>
					{problem.details === "" ? null : <Notice.Detail>{problem.details}</Notice.Detail>}
				</Notice.Root>
			)}
			<ErrorLine text={action.error} />
		</Stack>
	);
}
