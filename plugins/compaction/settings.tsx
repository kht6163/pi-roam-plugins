import {
	ErrorLine,
	PickRow,
	RowHeading,
	RowList,
	RowNote,
	type ThingSettingsProps,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { LimitRow } from "@earendil-works/pi-roam/v1/web/harness";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import type { CompactionKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { overrideFor, PI_DEFAULT, piStart, type SizedModel, startOf } from "./policy.ts";

export const SETTINGS_READ = ["limits"] as const;

const STARTS = [
	60_000, 80_000, 100_000, 120_000, 150_000, 200_000, 250_000, 300_000, 400_000, 500_000, 600_000, 700_000, 800_000,
];
const ROOMS = [20_000, 30_000, 50_000, 100_000];

/** The option of a model without a start of its own. */
const SAME = "same";

type Props = Pick<ThingSettingsProps<typeof CompactionKind, typeof SETTINGS_READ>, "held" | "readOnly" | "workspace">;

export function CompactionSettings({ held, readOnly, workspace }: Props) {
	const { limits } = held.data;
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(held);
	const offered = useSessionModels(workspace, "new");
	const { t } = useMessages(messages);
	const inWords = (startAt: number) => (startAt === PI_DEFAULT ? t("piDefault") : t("tokens", startAt));
	const pick = (field: "startAt" | "room") =>
		edit === undefined
			? {}
			: { onPick: (tokens: number) => void action.run((ctx) => edit.configure({ [field]: tokens }, ctx)) };

	/** One model's row; without its window (no provider offers it now) it can only be read or put back. */
	const modelRow = (key: string, model: string, name: string, contextWindow?: number) => {
		const own = limits.models.find((one) => one.model === model)?.startAt;
		// A later start than Pi Roam's own has no effect, so none is offered; one picked before stays shown.
		const starts = STARTS.filter((start) => contextWindow !== undefined && start < piStart(contextWindow));
		const shown = [PI_DEFAULT, ...starts];
		if (own !== undefined && !shown.includes(own)) shown.push(own);
		return (
			<PickRow
				data={{ "data-compaction-model": model }}
				description={contextWindow === undefined ? t("notOffered") : startLine({ model, contextWindow })}
				key={key}
				label={name}
				onPick={
					edit === undefined
						? undefined
						: (value) =>
								void action.run((ctx) =>
									edit.setModel({ model, startAt: value === SAME ? null : Number(value) }, ctx),
								)
				}
				options={[
					{ value: SAME, label: t("sameAsAll") },
					...shown.sort((a, b) => a - b).map((start) => ({ value: String(start), label: inWords(start) })),
				]}
				pending={action.pending}
				presentation="dropdown"
				value={own === undefined ? SAME : String(own)}
			/>
		);
	};
	/** Where the model really starts. */
	const startLine = (sized: SizedModel) =>
		overrideFor(sized, limits) === undefined
			? t("piStartsAt", piStart(sized.contextWindow), sized.contextWindow)
			: t("startsAt", startOf(sized.model, limits));

	const providers = offered.kind === "ready" ? offered.rows.filter(({ models }) => models.length > 0) : [];
	const known = new Set<string>(providers.flatMap(({ models }) => models.map(({ model }) => model)));
	const gone = offered.kind === "ready" ? limits.models.filter(({ model }) => !known.has(model)) : [];
	return (
		<>
			<RowNote>{t("note")}</RowNote>
			<RowList>
				<LimitRow
					data={{ "data-compaction-start": "" }}
					description={t("startAtLine")}
					format={inWords}
					label={t("startAt")}
					pending={action.pending}
					presets={[PI_DEFAULT, ...STARTS]}
					value={limits.startAt}
					{...pick("startAt")}
				/>
				<LimitRow
					data={{ "data-compaction-room": "" }}
					description={t("roomLine")}
					format={(tokens) => t("tokens", tokens)}
					label={t("room")}
					pending={action.pending}
					presets={ROOMS}
					value={limits.room}
					{...pick("room")}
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
