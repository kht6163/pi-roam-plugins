// Pi's "This Pi → MCP" row (owners only) and its sheet: the servers with how they are, and each one's form. What a
// server's own settings have in Pi Roam (its tools, the sign-in, Reconnect) is drawn here by Pi Roam.
import { Stack } from "@earendil-works/elanor-react";
import { type Context, PI_WORKSPACE, type ThingId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { FlowName } from "@earendil-works/pi-roam/v1/auth";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { type McpServerId, McpServerKind, type McpStatus } from "@earendil-works/pi-roam/v1/mcp";
import {
	ActionRow,
	AddIcon,
	ChevronLeftIcon,
	DeleteIcon,
	EditIcon,
	ErrorLine,
	type Held,
	KeyIcon,
	PlugConnectIcon,
	RowHeading,
	RowList,
	RowNote,
	RowSheet,
	Settings,
	useAction,
	useHeld,
	useMessages,
	useThings,
	useWorkspace,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { SignInForm } from "@earendil-works/pi-roam/v1/web/auth";
import { useMemo, useState } from "react";
import { type DirectId, DirectKind, type Entry, FLOW, McpManager, namedOf } from "./contract.ts";
import { FIGMA, FRESH, type Place, ServerForm } from "./form.tsx";
import { messages } from "./messages.ts";
import { Paste } from "./paste.tsx";

const READ = ["servers"] as const;
export type HeldManager = Held<typeof McpManager, typeof READ>;

export function McpSettingRow() {
	const { t } = useMessages(messages);
	const hold = useHeld(McpManager, {}, READ);
	const [open, setOpen] = useState(false);
	if (hold.kind !== "ready") return null;
	const { held } = hold;
	return (
		<>
			<ValueRow
				data={{ "data-mcp-manager": "" }}
				Icon={PlugConnectIcon}
				label={t("title")}
				onChoose={() => setOpen(true)}
				value={t("count", held.data.servers.length)}
			/>
			{open ? (
				<RowSheet
					data={{ "data-mcp-manager-sheet": "" }}
					Icon={PlugConnectIcon}
					line={t("sheetLine")}
					onClose={() => setOpen(false)}
					title={t("title")}
				>
					{() => <Servers held={held} />}
				</RowSheet>
			) : null}
		</>
	);
}

type Shown =
	| { readonly kind: "list" }
	| { readonly kind: "server"; readonly id: string }
	/** One just saved, which may not be in the list yet. */
	| { readonly kind: "saved"; readonly name: string }
	| { readonly kind: "other"; readonly thing: ThingId }
	| { readonly kind: "form"; readonly id?: string; readonly from: typeof FRESH }
	| { readonly kind: "paste" };

function Servers({ held }: { readonly held: HeldManager }) {
	const { t } = useMessages(messages);
	const [shown, show] = useState<Shown>({ kind: "list" });
	const { servers } = held.data;
	const pi = useWorkspace(PI_WORKSPACE, ["info", "children"]);
	const things = useThings(PI_WORKSPACE, { kind: McpServerKind });
	if (pi.kind !== "ready") return null;
	const { info, children } = pi.held.data;
	const everywhere = info.workspace;
	const places: readonly Place[] = [
		{ value: everywhere, label: t("everywhere") },
		...children.rows
			.filter(({ kind }) => kind === Project.name)
			.map(({ workspace, name }) => ({ value: workspace, label: name })),
	];
	const list = () => show({ kind: "list" });
	const entry =
		shown.kind === "saved"
			? servers.findLast(({ name }) => name === shown.name)
			: "id" in shown
				? servers.find(({ id }) => id === shown.id)
				: undefined;

	if (shown.kind === "list") {
		const own = new Set(servers.map(({ thing }) => thing));
		const others = things.kind === "ready" ? things.rows.filter(({ thing }) => !own.has(thing)) : [];
		return (
			<Stack align="stretch" gap="small">
				{servers.length === 0 ? <RowNote>{t("empty")}</RowNote> : null}
				<RowList>
					{servers.map(({ id, name, thing, place, direct }) => (
						<ServerRow
							isDirect={direct === true}
							key={id}
							label={
								place === everywhere ? name : `${name} · ${places.find(({ value }) => value === place)?.label}`
							}
							onChoose={() => show({ kind: "server", id })}
							thing={thing}
							workspace={place}
						/>
					))}
				</RowList>
				<RowList>
					<ActionRow
						data={{ "data-mcp-add": "" }}
						Icon={AddIcon}
						label={t("add")}
						onChoose={() => show({ kind: "form", from: FRESH })}
					/>
					<ActionRow
						data={{ "data-mcp-add-figma": "" }}
						Icon={AddIcon}
						label={t("addFigma")}
						onChoose={() => show({ kind: "form", from: FIGMA })}
					/>
					<ActionRow
						data={{ "data-mcp-paste": "" }}
						Icon={AddIcon}
						label={t("paste")}
						onChoose={() => show({ kind: "paste" })}
					/>
				</RowList>
				{others.length === 0 ? null : (
					<>
						<RowHeading>{t("others")}</RowHeading>
						<RowList>
							{others.map(({ thing, name }) => (
								<ServerRow
									key={thing}
									label={name}
									onChoose={() => show({ kind: "other", thing })}
									thing={thing}
									workspace={everywhere}
								/>
							))}
						</RowList>
					</>
				)}
			</Stack>
		);
	}
	return (
		<Stack align="stretch" gap="small">
			<RowList>
				<ActionRow
					data={{ "data-mcp-back": "" }}
					Icon={ChevronLeftIcon}
					label={t("back")}
					onChoose={
						shown.kind === "form" && entry !== undefined ? () => show({ kind: "server", id: entry.id }) : list
					}
					plain
				/>
			</RowList>
			{shown.kind === "other" ? (
				<Settings target={{ kind: "thing", workspace: everywhere, thing: shown.thing }} />
			) : null}
			{shown.kind === "paste" ? <Paste everywhere={everywhere} held={held} onDone={list} places={places} /> : null}
			{(shown.kind === "server" || shown.kind === "saved") && entry !== undefined ? (
				<OneServer
					entry={entry}
					held={held}
					onEdit={() => show({ kind: "form", id: entry.id, from: entry })}
					onGone={list}
				/>
			) : null}
			{shown.kind === "form" ? (
				<ServerForm
					everywhere={everywhere}
					from={shown.from}
					held={held}
					id={shown.id}
					onDone={(name) => show({ kind: "saved", name })}
					places={places}
				/>
			) : null}
		</Stack>
	);
}

type RowProps = { readonly label: string; readonly workspace: WorkspaceId; readonly onChoose: () => void };

function ServerRow({
	thing,
	isDirect = false,
	...row
}: RowProps & { readonly thing: ThingId | null; readonly isDirect?: boolean }) {
	const { t } = useMessages(messages);
	return thing === null ? (
		<ValueRow label={row.label} onChoose={row.onChoose} value={t("perSessionValue")} />
	) : isDirect ? (
		<DirectRow {...row} thing={thing as DirectId} />
	) : (
		<ConnectedRow {...row} thing={thing as McpServerId} />
	);
}

function ConnectedRow({ label, workspace, thing, onChoose }: RowProps & { readonly thing: McpServerId }) {
	const hold = useHeld(McpServerKind.contract, { workspace, thing }, ["status", "tools"]);
	return <ValueRow label={label} onChoose={onChoose} value={useStatusText(hold)} />;
}

function DirectRow({ label, workspace, thing, onChoose }: RowProps & { readonly thing: DirectId }) {
	const hold = useHeld(DirectKind.contract, { workspace, thing }, ["status", "tools"]);
	return <ValueRow label={label} onChoose={onChoose} value={useStatusText(hold)} />;
}

type StatusHold =
	| {
			readonly kind: "ready";
			readonly held: { readonly data: { readonly status: McpStatus; readonly tools: readonly unknown[] } };
	  }
	| { readonly kind: "loading" | "denied" | "failed" | "ended" | "unavailable" };

function useStatusText(hold: StatusHold): string {
	const { t } = useMessages(messages);
	if (hold.kind === "loading") return "";
	if (hold.kind !== "ready") return t("gone");
	const { status, tools } = hold.held.data;
	return status.kind === "connected" ? t("connected", tools.length) : t(status.kind);
}

/** The sign-in of a server with a name of its own for Pi, which Pi Roam's settings of it leave to this plugin. */
function SignIn({
	entry: { id, name, signIn },
	held,
	thing,
}: {
	readonly entry: Entry;
	readonly held: HeldManager;
	readonly thing: ThingId;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const { plain } = held;
	const forThing = useMemo(
		() => ({ thing, start: (method: string, ctx: Context) => plain.startSignIn({ id, method }, ctx) }),
		[id, plain, thing],
	);
	return (
		<div data-mcp-sign-in="">
			<SignInForm
				flow={FLOW as FlowName}
				forThing={forThing}
				Icon={KeyIcon}
				label={t(signIn === undefined ? "signInAction" : "signInAgain")}
				name={name}
				onDone={(attempt) => void action.run((ctx) => plain.signIn({ id, attempt }, ctx))}
				press="row"
			/>
			<ErrorLine text={action.error} />
		</div>
	);
}

function OneServer({
	entry,
	held,
	onEdit,
	onGone,
}: {
	readonly entry: Entry;
	readonly held: HeldManager;
	readonly onEdit: () => void;
	readonly onGone: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [asked, setAsked] = useState(false);
	const isScripted = entry.thing !== null && entry.transport.kind === "program";
	const remove = async () => {
		if (!asked) {
			setAsked(true);
			return;
		}
		const done = await action.run((ctx) => held.plain.remove({ id: entry.id }, ctx));
		if (done.kind === "done") onGone();
	};
	return (
		<>
			<RowList>
				<ActionRow data={{ "data-mcp-edit": "" }} Icon={EditIcon} label={t("edit")} onChoose={onEdit} />
				<ActionRow
					danger
					data={{ "data-mcp-delete": "" }}
					disabled={action.pending}
					Icon={DeleteIcon}
					label={t(asked ? "deleteAgain" : "delete")}
					onChoose={() => void remove()}
				/>
			</RowList>
			<ErrorLine text={action.error} />
			{namedOf(entry.transport) === undefined || entry.thing === null ? null : (
				<SignIn entry={entry} held={held} thing={entry.thing} />
			)}
			{entry.direct === true && entry.transport.kind === "address" ? (
				<RowList>
					<ValueRow data={{ "data-mcp-url": "" }} label={t("address")} value={entry.transport.url} />
					<ValueRow data={{ "data-mcp-headers": "" }} label={t("headers")} value={entry.secrets.join(", ")} />
				</RowList>
			) : null}
			{isScripted ? <RowNote>{t("scripted")}</RowNote> : null}
			{entry.thing === null ? (
				<RowList>
					<ValueRow label={entry.name} value={t("perSessionValue")} />
				</RowList>
			) : (
				<Settings manage={[]} target={{ kind: "thing", workspace: entry.place, thing: entry.thing }} />
			)}
		</>
	);
}
