// A number of tokens picked from a list, or typed: "Custom…" in the list opens a field under the row.
import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, InputRow, PickRow, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { messages } from "./messages.ts";
import { parseTokens } from "./tokens.ts";

const CUSTOM = "custom";

type Option<V> = { readonly value: V; readonly label: string };

export function TokensRow<V extends number | null>({
	label,
	description,
	options,
	value,
	range,
	pending,
	onPick,
	name,
}: {
	readonly label: string;
	readonly description: string;
	/** The values listed; the current one is added when it is none of them. */
	readonly options: readonly Option<V>[];
	readonly value: V;
	/** What may be typed; without it only the list is offered. */
	readonly range: { readonly min: number; readonly max: number } | undefined;
	readonly pending: boolean;
	/** Saves a value; whether it was saved. Without it the row is read only. */
	readonly onPick: ((value: V | number) => Promise<boolean>) | undefined;
	/** The row's test hook (`data-compaction-row`), its field's too (`data-compaction-field`). */
	readonly name: string;
}) {
	const { t } = useMessages(messages);
	const [draft, setDraft] = useState<string>();
	const [wrong, setWrong] = useState(false);
	const listed: Option<V | number>[] = [...options];
	if (value !== null && !options.some((option) => option.value === value)) {
		const at = listed.findIndex((option) => option.value !== null && option.value > value);
		listed.splice(at === -1 ? listed.length : at, 0, { value, label: t("tokens", value) });
	}
	const close = () => {
		setDraft(undefined);
		setWrong(false);
	};
	const save = async () => {
		if (draft === undefined || range === undefined || onPick === undefined || pending) return;
		const tokens = parseTokens(draft);
		const fits = tokens !== undefined && tokens >= range.min && tokens <= range.max;
		setWrong(!fits);
		if (fits && (await onPick(tokens))) close();
	};
	return (
		<>
			<PickRow
				data={{ "data-compaction-row": name }}
				description={description}
				label={label}
				onPick={
					onPick === undefined
						? undefined
						: (picked) => {
								if (picked === CUSTOM) return setDraft(value === null || value === 0 ? "" : String(value));
								close();
								const option = listed.find((option) => String(option.value) === picked);
								if (option !== undefined && option.value !== value) void onPick(option.value);
							}
				}
				options={[
					...listed.map((option) => ({ value: String(option.value), label: option.label })),
					...(range === undefined || onPick === undefined ? [] : [{ value: CUSTOM, label: t("custom") }]),
				]}
				pending={pending}
				presentation="dropdown"
				value={draft === undefined ? String(value) : CUSTOM}
			/>
			{draft === undefined || range === undefined || onPick === undefined ? null : (
				<InputRow
					autoFocus
					data={{ "data-compaction-field": name }}
					description={t("customLine", range.min, range.max)}
					end={
						<Button disabled={pending} onClick={() => void save()}>
							{t("save")}
						</Button>
					}
					label={t("customLabel")}
					onChange={(text) => {
						setDraft(text);
						setWrong(false);
					}}
					onSubmit={() => void save()}
					placeholder="350K"
					value={draft}
				/>
			)}
			{wrong && range !== undefined ? (
				<li>
					<ErrorLine text={t("outOfRange", range.min, range.max)} />
				</li>
			) : null}
		</>
	);
}
