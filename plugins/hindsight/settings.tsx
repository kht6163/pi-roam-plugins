import { Button, Stack } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	type Held,
	InputRow,
	PickRow,
	RowHeading,
	RowList,
	RowNote,
	TextRow,
	type ThingSettingsProps,
	useAction,
	useHeld,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type Connected, type HindsightKind, HindsightServer, type Status } from "./contract.ts";
import { messages } from "./messages.ts";

export const SETTINGS_READ = ["status"] as const;
const SERVER_READ = ["place"] as const;

const INSTALL = "npx @vectorize-io/hindsight-coding-agents install pi";

type Props = Pick<ThingSettingsProps<typeof HindsightKind, typeof SETTINGS_READ>, "held">;

export function HindsightSettings({ held }: Props) {
	const { status } = held.data;
	const { t } = useMessages(messages);
	const server = useHeld(HindsightServer, {}, SERVER_READ);
	const line = (now: Status) => ("server" in now ? t(now.kind, now.server) : t(now.kind));
	return (
		<>
			<RowNote>{t("note")}</RowNote>
			<RowList>
				<ValueRow data={{ "data-hindsight-status": status.kind }} label={t("server")} value={line(status)} />
			</RowList>
			{status.kind === "missing" ? (
				<>
					<RowNote>{t("install")}</RowNote>
					<RowList>
						<TextRow empty="" text={INSTALL} whole />
					</RowList>
				</>
			) : null}
			<RowNote>{t("scope")}</RowNote>
			{/* Owners alone have it. Its address is empty until it was read. */}
			{server.kind === "ready" && server.held.data.place.address !== "" ? <Connection held={server.held} /> : null}
		</>
	);
}

function Connection({ held }: { readonly held: Held<typeof HindsightServer, typeof SERVER_READ> }) {
	const { t } = useMessages(messages);
	const { place } = held.data;
	const action = useAction(held);
	// What was changed here; the rest follows the settings.
	const [picked, setPicked] = useState<"cloud" | "self-hosted">();
	const [typed, setTyped] = useState<string>();
	const [key, setKey] = useState("");
	const [went, setWent] = useState<Connected>();
	const mode = picked ?? place.mode;
	const address = typed ?? (place.mode === "self-hosted" ? place.address : "");
	const isSame = mode === place.mode && (mode !== "self-hosted" || address.trim() === place.address);
	const isChanged = !isSame || key.trim() !== "";

	const connect = async () => {
		if (mode === "daemon" || action.pending) return;
		setWent(undefined);
		const args = { mode, address: mode === "cloud" ? undefined : address, key: key.trim() || undefined };
		const done = await action.run((ctx) => held.plain.connect(args, ctx));
		if (done.kind !== "done") return;
		setWent(done.value);
		if (done.value !== "connected") return;
		setPicked(undefined);
		setTyped(undefined);
		setKey("");
	};
	const change =
		<T,>(set: (value: T) => void) =>
		(value: T) => {
			setWent(undefined);
			set(value);
		};
	const keyHint = isSame && place.hasKey ? "keyKept" : mode === "cloud" ? "keyNeeded" : "keyOptional";
	return (
		<Stack align="stretch" gap="xSmall">
			<RowHeading>{t("connection")}</RowHeading>
			<RowList>
				<PickRow<string>
					data={{ "data-hindsight-place": "" }}
					label={t("place")}
					onPick={(value) => change(setPicked)(value === "cloud" ? "cloud" : "self-hosted")}
					options={[
						{ value: "cloud", label: t("cloud") },
						{ value: "self-hosted", label: t("self-hosted") },
					]}
					placeholder={t("daemon")}
					value={mode}
				/>
				{mode === "self-hosted" ? (
					<InputRow
						data={{ "data-hindsight-address": "" }}
						label={t("address")}
						onChange={change(setTyped)}
						onSubmit={connect}
						placeholder="http://localhost:8888"
						value={address}
					/>
				) : null}
				{mode === "daemon" ? null : (
					<InputRow
						data={{ "data-hindsight-key": "" }}
						label={t("key")}
						onChange={change(setKey)}
						onSubmit={connect}
						placeholder={t(keyHint)}
						secret
						value={key}
					/>
				)}
			</RowList>
			<RowNote>{t("shared")}</RowNote>
			<ErrorLine text={went === undefined || went === "connected" ? action.error : t(went)} />
			{went === "connected" ? <RowNote>{t("connected")}</RowNote> : null}
			{isChanged ? (
				<Stack align="end">
					<Button data-hindsight-connect="" onClick={() => void connect()} pending={action.pending}>
						{t("connect")}
					</Button>
				</Stack>
			) : null}
		</Stack>
	);
}
