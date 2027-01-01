// The advisor in the whole app on a real Pi: turned on below a session's message field, and what it finds in the
// conversation.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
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
import {
	callAnswer,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	SHOTS,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { AdvisorKind } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** The agent's answers, and its advisors': each conversation begins its script anew. */
const AGENT = [
	callAnswer("write", { path: "total.ts", content: "export const total = (prices) => prices[0];\n" }),
	"합계 함수를 만들었습니다.",
	"두 가지 모두 고쳤습니다.",
	callAnswer("write", { path: "total.ts", content: "export const total = 0;\n" }),
	"바꿨습니다.",
];
const STRICT = [
	callAnswer("report", {
		notes: [
			{ severity: "blocker", text: "`total.ts:1`이 가격을 더하지 않고 첫 번째 값만 돌려줍니다." },
			{ severity: "concern", text: "빈 목록일 때 `undefined`가 나옵니다. 0이어야 할 것 같습니다." },
		],
	}),
];
const CONTENT = [callAnswer("report", { notes: [] })];

async function projectSession(t: TestServer) {
	const by = (await owner(t, context)) as Extract<PiRoamPrincipal, { kind: "person" }>;
	const asOwner = <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		t.host.root(work, context, { principal: by });
	const make = (workspace: WorkspaceId, kind: string, input: object) =>
		asOwner(async (ctx) => {
			const place = withTicks(await ctx.get(Workspace, { workspace }), "make")!;
			return (await place.makeWorkspace({ kind, name: "Shop", input } as never, ctx)).workspace;
		});
	const workspace = await make(PI_WORKSPACE, Project.name, { folder: t.home });
	const provider = await testModelProvider(t, { workspace, by, script: AGENT }, context);
	const session: SessionId = sessionOf(
		await make(workspace, SessionWorkspace.name, { model: { provider, model: "faux-1", thinking: "off" } }),
	);
	const send = (text: string) =>
		asOwner(async (ctx) => {
			const { list } = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
			const { rows } = await until(list, (now) => now.rows.length > 0, within("the agent", ctx));
			const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
			const conversation = (await until(agent.main, (key) => key !== null, within("the conversation", ctx)))!;
			const held = withTicks(await ctx.get(AgentConversation, { session, conversation }), "send")!;
			await held.submit({ parts: [text], whenBusy: "steer", requestId: uuidv7() }, ctx);
		});
	const advisedBy = async (script: readonly string[]) => {
		const other = await testModelProvider(t, { workspace, by, script, name: "Other" }, context);
		await asOwner(async (ctx) => {
			const { list } = await ctx.get(ThingsList, { workspace: PI_WORKSPACE, kind: AdvisorKind.name, from: "" });
			const { rows } = await until(list, (now) => now.rows.length > 0, within("the advisor", ctx));
			const at = { workspace: PI_WORKSPACE, thing: idOf(AdvisorKind, rows[0]!)! };
			const edit = withTicks(await ctx.get(AdvisorKind.contract, at), "edit")!;
			await edit.setModel({ model: { provider: other, model: "faux-thinking" as never, thinking: "high" } }, ctx);
		});
	};
	return { session, send, advisedBy };
}

for (const [name, viewport] of Object.entries({ PHONE, DESKTOP }))
	it(`is turned on in a session and shows what it found: ${name}`, async () => {
		const page = await openPage(
			{ plugins: [ROOT, TEST_MODEL_PROVIDER], as: owner, viewport, ownServer: "it runs agents" },
			context,
		);
		const { browser, server } = page;
		const press = async (selector: string) => {
			await browser.wait(`document.querySelector('${selector}')`);
			await browser.settled(selector);
			await browser.click(selector);
		};
		const shot = (what: string) => browser.screenshot(join(SHOTS, `advisor-${what}-${name}.png`));
		try {
			const { session, send, advisedBy } = await projectSession(server);
			await page.open(`/at/w/${session}?app=pi.coding.app`);
			await press('[data-advisor-button="off"]');
			await browser.wait(`document.querySelector("[data-advisor-session]")`);
			await shot("sheet");
			await browser.evaluate(
				`(document.querySelector("[data-advisor-session] input, [data-advisor-session] [role=switch]") ?? document.querySelector("[data-advisor-session]")).click()`,
			);
			await browser.wait(`document.querySelector('[data-advisor-button="on"]')`);
			await shot("on");

			await page.open(`/at/w/${session}?app=pi.coding.app`);
			await advisedBy(STRICT);
			await send("가격 합계 함수를 만들어 줘");
			await browser.wait(`document.querySelectorAll("[data-advisor-advice='2'] li").length === 2`);
			await browser.wait(`document.querySelector("main").textContent.includes("두 가지 모두")`);
			await shot("found");
			assert.equal(
				await browser.evaluate(`document.querySelector("main").textContent.includes("An advisor (another model")`),
				false,
			);
			await advisedBy(CONTENT);
			await send("0으로 바꿔 줘");
			await browser.wait(`document.querySelector("[data-advisor-advice='0']")`);
			await shot("clean");

			const pi = await server.host.root(async (ctx) => {
				const { info } = await ctx.get(Workspace, { workspace: PI_WORKSPACE });
				return (await until(info, () => true, ctx)).workspace;
			}, context);
			await page.open(`/w/${pi}/settings`);
			const row = `[...document.querySelectorAll("main a, main button")].findLast((each) => /^(Advisor|조언자)/.test(each.textContent))`;
			await browser.wait(row);
			await browser.evaluate(`${row}.scrollIntoView({ block: "center" })`);
			await browser.evaluate(`${row}.click()`);
			await browser.wait(`document.querySelector("[data-advisor-everywhere]")`);
			await shot("settings");
		} finally {
			await page.close(context);
		}
	});
