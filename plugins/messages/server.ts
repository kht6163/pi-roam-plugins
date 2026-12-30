import {
	allow,
	type Ctx,
	constant,
	defineFacet,
	deny,
	foldName,
	forbidden,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	SelectionList,
	type SelectionRow,
	type SessionId,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { type ListedSession, type MessagesId, MessagesKind } from "@earendil-works/pi-roam/v1/agent-to-agent";
import { callerOfPrincipal, ServerRuntime, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { Directory, type FoundSession } from "./contract.ts";
import { messagesPlugin } from "./plugin.ts";

type Call = Ctx<PiRoamPrincipal>;

const DEFAULT_LIMIT = 20;

const AllSessions = messagesPlugin.selection("all-sessions", {
	kinds: [SessionWorkspace],
	depth: "everything",
	sort: [],
});

/** The sessions `session`'s agents may message, as Agent to agent says: read in their own call. */
async function reachable(session: SessionId, thing: MessagesId, ctx: Call): Promise<ListedSession[]> {
	const messages = withTicks(await ctx.get(MessagesKind.contract, { workspace: session, thing }), "use");
	if (messages === undefined) throw forbidden("messages: your session may not use Agent to agent");
	const sessions: ListedSession[] = [];
	let cursor: string | undefined;
	do {
		const page = await messages.list(cursor === undefined ? {} : { cursor }, ctx);
		sessions.push(...page.sessions);
		cursor = page.next;
	} while (cursor !== undefined);
	return sessions;
}

/** Every session's line, by its id, read as the server. */
async function lines(session: SessionId, root: Call): Promise<ReadonlyMap<string, SelectionRow>> {
	const all = await root.get(SelectionList, {
		screen: `${messagesPlugin.id("find")}:${session}`,
		selection: AllSessions.name,
		workspace: PI_WORKSPACE,
	});
	// It has rows only while followed.
	const followed = await all.list.watch(root);
	followed.start(async () => {});
	try {
		while (followed.value.moreAfter) await all.more(root);
		return new Map(followed.value.rows.map((row) => [row.row, row]));
	} finally {
		await followed.stop();
	}
}

async function nameOf(place: WorkspaceId, root: Call): Promise<string> {
	const { info } = await root.get(Workspace, { workspace: place });
	return (await until(info, () => true, root)).name;
}

export default defineFacet((host) => {
	serveSelections(host, [AllSessions]);
	host.serve(
		Directory,
		({ session, thing }, _principal, _admitted, self) => {
			const runtime = self.registry(ServerRuntime);
			return {
				find: async ({ query = "", limit = DEFAULT_LIMIT }, ctx) => {
					const listed = await reachable(session, thing, ctx);
					return runtime.value.host.root(async (root) => {
						const rows = await lines(session, root);
						const places = new Set(listed.flatMap((one) => rows.get(one.session)?.parent ?? []));
						places.delete(PI_WORKSPACE);
						const projects = new Map(
							await Promise.all([...places].map(async (place) => [place, await nameOf(place, root)] as const)),
						);
						const words = foldName(query).split(/\s+/).filter(Boolean);
						const sessions = listed.flatMap((one): FoundSession[] => {
							const row = rows.get(one.session);
							// Archived meanwhile.
							if (row === undefined) return [];
							const project = projects.get(row.parent);
							const text = foldName(`${row.name}\n${project ?? ""}\n${one.session}`);
							if (!words.every((word) => text.includes(word))) return [];
							return [
								{
									session: one.session,
									name: row.name,
									...(project === undefined ? {} : { project }),
									state: row.attention,
									touchedAt: row.touchedAt,
									may: one.may,
								},
							];
						});
						sessions.sort((a, b) => b.touchedAt - a.touchedAt);
						return { sessions: sessions.slice(0, limit), total: sessions.length };
					}, ctx);
				},
			};
		},
		{
			admit: ({ session }, principal) => {
				const caller = callerOfPrincipal(principal);
				return constant(
					caller.kind === "agent" && caller.session === session
						? allow({})
						: deny("messages: for the session's own agents"),
				);
			},
		},
	);
});
