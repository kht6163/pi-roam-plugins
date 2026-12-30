import {
	ErrorLine,
	RowHeading,
	RowList,
	RowNote,
	type ThingSettingsProps,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { type CompactionKind, ROOM_RANGE, START_RANGE } from "./contract.ts";
import { messages } from "./messages.ts";
import { overrideFor, PI_DEFAULT, piStart, startOf } from "./policy.ts";
import { TokensRow } from "./tokens-row.tsx";

export const SETTINGS_READ = ["limits"] as const;

const STARTS = [
	60_000, 80_000, 100_000, 120_000, 150_000, 200_000, 250_000, 300_000, 400_000, 500_000, 600_000, 700_000, 800_000,
];
const ROOMS = [20_000, 30_000, 50_000, 100_000];

type Props = Pick<ThingSettingsProps<typeof CompactionKind, typeof SETTINGS_READ>, "held" | "readOnly" | "workspace">;

export function CompactionSettings({ held, readOnly, workspace }: Props) {
	const { limits } = held.data;
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(held);
	const offered = useSessionModels(workspace, "new");
	const { t } = useMessages(messages);
	const listed = (tokens: number) => ({ value: tokens, label: t("tokens", tokens) });
	const piDefault = { value: PI_DEFAULT, label: t("piDefault") };
	const save = (field: "startAt" | "room") =>
		edit === undefined
			? undefined
			: async (tokens: number) =>
					(await action.run((ctx) => edit.configure({ [field]: tokens }, ctx))).kind === "done";

	/** One model's row; without its window (no provider offers it now) it can only be read or put back. */
	const modelRow = (key: string, model: string, name: string, contextWindow?: number) => {
		// A start at or past Pi Roam's own has no effect, so none is offered.
		const latest = contextWindow === undefined ? 0 : piStart(contextWindow) - 1;
		const own = limits.models.find((one) => one.model === model)?.startAt ?? null;
		const line = () => {
			if (contextWindow === undefined) return t("notOffered");
			return overrideFor({ model, contextWindow }, limits) === undefined
				? t("piStartsAt", piStart(contextWindow), contextWindow)
				: t("startsAt", startOf(model, limits));
		};
		return (
			<TokensRow<number | null>
				description={line()}
				key={key}
				label={name}
				name={model}
				onPick={
					edit === undefined
						? undefined
						: async (startAt) =>
								(await action.run((ctx) => edit.setModel({ model, startAt }, ctx))).kind === "done"
				}
				options={[
					{ value: null, label: t("sameAsAll") },
					piDefault,
					...STARTS.filter((start) => start <= latest).map(listed),
				]}
				pending={action.pending}
				range={latest < START_RANGE.min ? undefined : { min: START_RANGE.min, max: latest }}
				value={own}
			/>
		);
	};

	const providers = offered.kind === "ready" ? offered.rows.filter(({ models }) => models.length > 0) : [];
	const known = new Set<string>(providers.flatMap(({ models }) => models.map(({ model }) => model)));
	const gone = offered.kind === "ready" ? limits.models.filter(({ model }) => !known.has(model)) : [];
	return (
		<>
			<RowNote>{t("note")}</RowNote>
			<RowList>
				<TokensRow
					description={t("startAtLine")}
					label={t("startAt")}
					name="start"
					onPick={save("startAt")}
					options={[piDefault, ...STARTS.map(listed)]}
					pending={action.pending}
					range={START_RANGE}
					value={limits.startAt}
				/>
				<TokensRow
					description={t("roomLine")}
					label={t("room")}
					name="room"
					onPick={save("room")}
					options={ROOMS.map(listed)}
					pending={action.pending}
					range={ROOM_RANGE}
					value={limits.room}
				/>
			</RowList>
			<ErrorLine text={action.error} />
			<RowHeading>{t("modelsHeading")}</RowHeading>
			{offered.kind === "loading" ? <RowNote>{t("modelsLoading")}</RowNote> : null}
			{offered.kind === "unavailable" ? <RowNote>{offered.why}</RowNote> : null}
			{offered.kind === "failed" ? <ErrorLine text={offered.error} /> : null}
			{offered.kind === "ready" && providers.length === 0 ? <RowNote>{t("noModels")}</RowNote> : null}
			{providers.map(({ provider, name, models }) => (
				<div key={provider}>
					<RowNote>{name}</RowNote>
					<RowList>
						{models.map(({ model, name, contextWindow }) =>
							modelRow(`${provider}/${model}`, model, name, contextWindow),
						)}
					</RowList>
				</div>
			))}
			{gone.length === 0 ? null : <RowList>{gone.map(({ model }) => modelRow(model, model, model))}</RowList>}
		</>
	);
}
