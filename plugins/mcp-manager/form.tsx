// A server's form: a new one's, or one's there is, whose secrets are kept unless typed anew.
import { Button, Stack } from "@earendil-works/elanor-react";
import { checkValue, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	InputRow,
	PickRow,
	RowHeading,
	RowList,
	RowNote,
	SwitchRow,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type Entry, isAuthorization, Name, type Transport } from "./contract.ts";
import { messages } from "./messages.ts";
import type { HeldManager } from "./settings.tsx";
import { lineOf, wordsOf } from "./typed.ts";

export type Place = { readonly value: WorkspaceId; readonly label: string };

/** What a form begins with. */
type From = Pick<Entry, "name" | "transport" | "secrets" | "bearer" | "perSession"> & { readonly place?: WorkspaceId };

export const FRESH: From = { name: "", transport: { kind: "address", url: "" }, secrets: [], perSession: false };
/** Figma's own server for any app, which its desktop app runs. */
export const FIGMA: From = {
	...FRESH,
	name: "figma",
	transport: { kind: "address", url: "http://127.0.0.1:3845/mcp" },
};

/** One being typed; `value` `undefined`: the one kept. */
type Secret = { readonly name: string; readonly value: string | undefined };

export function ServerForm({
	held,
	id,
	from,
	places,
	everywhere,
	onDone,
}: {
	readonly held: HeldManager;
	/** `undefined`: a new one. */
	readonly id: string | undefined;
	readonly from: From;
	readonly places: readonly Place[];
	readonly everywhere: WorkspaceId;
	readonly onDone: (name: string) => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const { transport } = from;
	const [name, setName] = useState(from.name);
	const [kind, setKind] = useState<Transport["kind"]>(transport.kind);
	const [url, setUrl] = useState(transport.kind === "address" ? transport.url : "");
	const [clientName, setClientName] = useState((transport.kind === "address" && transport.clientName) || "");
	const [line, setLine] = useState(transport.kind === "program" ? lineOf(transport.words) : "");
	const [folder, setFolder] = useState(transport.kind === "program" ? transport.folder : "");
	/** The header of the token kept, which has a field of its own. */
	const [keptToken, setKeptToken] = useState(from.bearer ? from.secrets.find(isAuthorization) : undefined);
	const [token, setToken] = useState("");
	const [secrets, setSecrets] = useState<readonly Secret[]>(
		from.secrets.filter((each) => each !== keptToken).map((each) => ({ name: each, value: undefined })),
	);
	const [adding, setAdding] = useState({ name: "", value: "" });
	const [place, setPlace] = useState(from.place ?? everywhere);
	const [perSession, setPerSession] = useState(from.perSession);
	const [wrong, setWrong] = useState<
		"missingName" | "missingUrl" | "missingCommand" | "nameTaken" | "badSecret" | "badFile" | "headersAndName"
	>();

	const typed = (): Transport | undefined => {
		if (kind === "address") {
			const address = url.trim();
			if (!/^https?:\/\/\S+$/.test(address) || !URL.canParse(address)) return undefined;
			const own = clientName.trim();
			return { kind, url: address, ...(own === "" ? {} : { clientName: own }) };
		}
		const words = wordsOf(line);
		return words === undefined ? undefined : { kind, words, folder: folder.trim() };
	};
	/** The token's header: as typed, with or without its `Bearer`, or the one kept. */
	const bearer = (): readonly Secret[] => {
		if (kind !== "address") return [];
		const own = token.trim().replace(/^bearer\s+/i, "");
		if (own !== "") return [{ name: "Authorization", value: `Bearer ${own}` }];
		return keptToken === undefined ? [] : [{ name: keptToken, value: undefined }];
	};
	/** The one in the empty fields, if it was typed but not added. */
	const added = (): readonly Secret[] =>
		adding.name.trim() === "" ? [] : [{ name: adding.name.trim(), value: adding.value }];
	const save = async () => {
		if (action.pending) return;
		setWrong(undefined);
		const next = typed();
		if (checkValue(Name, name.trim()) !== undefined) return setWrong("missingName");
		if (next === undefined) return setWrong(kind === "address" ? "missingUrl" : "missingCommand");
		if (adding.value !== "" && added().length === 0) return setWrong("badSecret");
		const draft = {
			id,
			name: name.trim(),
			transport: next,
			secrets: [...bearer(), ...secrets, ...added()],
			perSession: perSession && kind === "program" && place === everywhere,
			place,
		};
		const done = await action.run((ctx) => held.plain.save(draft, ctx));
		if (done.kind !== "done") return;
		if (done.value === "saved") onDone(draft.name);
		else setWrong(done.value);
	};
	const add = () => {
		const [own] = added();
		setWrong(undefined);
		if (own === undefined || secrets.some((each) => each.name === own.name)) return setWrong("badSecret");
		setSecrets([...secrets, own]);
		setAdding({ name: "", value: "" });
	};
	return (
		<Stack align="stretch" gap="small">
			{from === FIGMA ? <RowNote>{t("figmaLine")}</RowNote> : null}
			<RowList>
				<InputRow
					data={{ "data-mcp-name": "" }}
					label={t("name")}
					onChange={setName}
					placeholder={t("namePlaceholder")}
					value={name}
				/>
				<PickRow
					data={{ "data-mcp-through": "" }}
					label={t("through")}
					onPick={setKind}
					options={[
						{ value: "address" as const, label: t("address") },
						{ value: "program" as const, label: t("program") },
					]}
					value={kind}
				/>
				{kind === "address" ? (
					<InputRow
						data={{ "data-mcp-address": "" }}
						label={t("url")}
						onChange={setUrl}
						placeholder="https://"
						value={url}
					/>
				) : (
					<>
						<InputRow
							data={{ "data-mcp-line": "" }}
							label={t("command")}
							onChange={setLine}
							placeholder="npx -y @playwright/mcp"
							value={line}
						/>
						<InputRow
							data={{ "data-mcp-cwd": "" }}
							label={t("folder")}
							onChange={setFolder}
							placeholder={t("folderPlaceholder")}
							value={folder}
						/>
					</>
				)}
			</RowList>
			<RowNote>{t("nameLine")}</RowNote>
			{kind === "address" && /^https:\/\/mcp\.figma\.com/.test(url.trim()) ? (
				<RowNote>{t("figmaRemote")}</RowNote>
			) : null}
			{kind === "address" ? (
				<>
					<RowList>
						<InputRow
							data={{ "data-mcp-token": "" }}
							end={
								keptToken === undefined ? undefined : (
									<Button
										data-mcp-token-remove=""
										hierarchy="tertiary"
										onClick={() => {
											setKeptToken(undefined);
											setToken("");
										}}
									>
										{t("remove")}
									</Button>
								)
							}
							label={t("token")}
							onChange={setToken}
							placeholder={keptToken === undefined ? "" : t("kept")}
							secret
							value={token}
						/>
					</RowList>
					<RowNote>{t("tokenLine")}</RowNote>
					<RowList>
						<InputRow
							data={{ "data-mcp-client-name": "" }}
							label={t("clientName")}
							onChange={setClientName}
							placeholder="Pi"
							value={clientName}
						/>
					</RowList>
					<RowNote>{t("clientNameLine")}</RowNote>
				</>
			) : null}
			<RowHeading>{t(kind === "address" ? "headers" : "environment")}</RowHeading>
			<RowList>
				{secrets.map(({ name: own, value }) => (
					<InputRow
						data={{ "data-mcp-secret": own }}
						end={
							<Button
								hierarchy="tertiary"
								onClick={() => setSecrets(secrets.filter((each) => each.name !== own))}
							>
								{t("remove")}
							</Button>
						}
						key={own}
						label={own}
						onChange={(next) =>
							setSecrets(secrets.map((each) => (each.name === own ? { name: own, value: next } : each)))
						}
						placeholder={value === undefined ? t("kept") : ""}
						secret
						value={value ?? ""}
					/>
				))}
				<InputRow
					data={{ "data-mcp-secret-name": "" }}
					label={t("secretName")}
					onChange={(next) => setAdding({ ...adding, name: next })}
					placeholder={kind === "address" ? "X-API-Key" : "API_KEY"}
					value={adding.name}
				/>
				<InputRow
					data={{ "data-mcp-secret-value": "" }}
					end={
						<Button data-mcp-secret-add="" hierarchy="tertiary" onClick={add}>
							{t("addSecret")}
						</Button>
					}
					label={t("secretValue")}
					onChange={(next) => setAdding({ ...adding, value: next })}
					onSubmit={add}
					secret
					value={adding.value}
				/>
			</RowList>
			<RowNote>{t(kind === "address" ? "headersLine" : "environmentLine")}</RowNote>
			<RowList>
				<PickRow<string>
					data={{ "data-mcp-place": "" }}
					label={t("place")}
					onPick={(next) => setPlace(next as WorkspaceId)}
					options={places}
					value={place}
				/>
				{kind === "program" && place === everywhere ? (
					<SwitchRow
						checked={perSession}
						data={{ "data-mcp-per-session": "" }}
						description={t("perSessionLine")}
						label={t("perSession")}
						onChange={setPerSession}
					/>
				) : null}
			</RowList>
			<ErrorLine text={wrong === undefined ? action.error : t(wrong)} />
			<Stack align="end">
				<Button data-mcp-form-save="" onClick={() => void save()} pending={action.pending}>
					{t("save")}
				</Button>
			</Stack>
		</Stack>
	);
}
