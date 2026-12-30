import {
	ErrorLine,
	RowList,
	RowNote,
	type ThingSettingsProps,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { LimitRow } from "@earendil-works/pi-roam/v1/web/harness";
import type { CompactionKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { PI_DEFAULT } from "./policy.ts";

export const SETTINGS_READ = ["limits"] as const;

const START_PRESETS = [PI_DEFAULT, 80_000, 100_000, 120_000, 150_000, 200_000, 300_000, 400_000];
const ROOM_PRESETS = [20_000, 30_000, 50_000, 100_000];

type Props = Pick<ThingSettingsProps<typeof CompactionKind, typeof SETTINGS_READ>, "held" | "readOnly">;

export function CompactionSettings({ held, readOnly }: Props) {
	const { startAt, room } = held.data.limits;
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(held);
	const { t } = useMessages(messages);
	const off = startAt === PI_DEFAULT;
	const pick = (field: "startAt" | "room") =>
		edit === undefined
			? {}
			: { onPick: (tokens: number) => void action.run((ctx) => edit.configure({ [field]: tokens }, ctx)) };
	return (
		<>
			<RowNote>{t("note")}</RowNote>
			<RowList>
				<LimitRow
					data={{ "data-compaction-start": String(startAt) }}
					description={t("startAtLine")}
					format={(tokens) => (tokens === PI_DEFAULT ? t("piDefault") : t("tokens", tokens))}
					label={t("startAt")}
					pending={action.pending}
					presets={START_PRESETS}
					value={startAt}
					{...pick("startAt")}
				/>
				<LimitRow
					data={{ "data-compaction-room": String(room) }}
					description={off ? t("roomOff") : t("roomLine", startAt + room)}
					format={(tokens) => t("tokens", tokens)}
					label={t("room")}
					pending={action.pending}
					presets={ROOM_PRESETS}
					value={room}
					{...(off ? {} : pick("room"))}
				/>
			</RowList>
			<ErrorLine text={action.error} />
		</>
	);
}
