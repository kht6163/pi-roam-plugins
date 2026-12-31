// A session whose agent has just asked `questions`.
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	uuidv7,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { callAnswer, owner, type TestServer, testModelProvider, within } from "@earendil-works/pi-roam/v1/testing";
import { ASK } from "../contract.ts";
import type { Questions } from "../questions.ts";

/** The agent's conversation in `session`. */
export const conversation = async (session: SessionId, ctx: Ctx<PiRoamPrincipal>) => {
	const { list } = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
	const { rows } = await until(list, (now) => now.rows.length > 0, within("the agent", ctx));
	const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
	const main = (await until(agent.main, (key) => key !== null, within("the conversation", ctx)))!;
	return ctx.get(AgentConversation, { session, conversation: main });
};

export async function sessionAsking(t: TestServer, questions: Questions): Promise<SessionId> {
	const by = (await owner(t, context)) as Extract<PiRoamPrincipal, { kind: "person" }>;
	const asOwner = <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		t.host.root(work, context, { principal: by });
	const make = (workspace: WorkspaceId, kind: string, input: object) =>
		asOwner(async (ctx) => {
			const place = withTicks(await ctx.get(Workspace, { workspace }), "make")!;
			return (await place.makeWorkspace({ kind, name: "Shop", input } as never, ctx)).workspace;
		});
	const workspace = await make(PI_WORKSPACE, Project.name, { folder: t.home });
	const script = [callAnswer(ASK, questions), "Done."];
	const provider = await testModelProvider(t, { workspace, by, script }, context);
	const session = sessionOf(
		await make(workspace, SessionWorkspace.name, { model: { provider, model: "faux-1", thinking: "off" } }),
	);
	await asOwner(async (ctx) => {
		const send = withTicks(await conversation(session, ctx), "send")!;
		await send.submit({ parts: ["Go."], whenBusy: "steer", requestId: uuidv7() }, ctx);
	});
	return session;
}
