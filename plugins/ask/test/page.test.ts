// The questions in the whole app on a real Pi, answered where they are asked.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, PI_WORKSPACE, until, Workspace } from "@earendil-works/pi-roam/v1";
import { DESKTOP, openPage, owner, PHONE, SHOTS, TEST_MODEL_PROVIDER } from "@earendil-works/pi-roam/v1/testing";
import type { Questions } from "../questions.ts";
import { sessionAsking } from "./asking.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

const SEVERAL: Questions = {
	questions: [
		{
			header: "저장소",
			question: "주문 내역을 어디에 저장할까요?",
			options: [
				{
					label: "SQLite (추천)",
					description: "파일 하나로 끝나고 서버가 필요 없습니다. 동시에 쓰는 사람이 적을 때 좋습니다.",
				},
				{ label: "PostgreSQL", description: "따로 서버를 띄워야 하지만 여러 명이 동시에 써도 안정적입니다." },
			],
		},
		{
			header: "화면",
			question: "먼저 만들 화면을 골라 주세요.",
			options: [{ label: "주문 목록" }, { label: "주문 상세" }, { label: "환불" }],
			multiSelect: true,
		},
		{ header: "이름", question: "가게 이름을 뭐라고 표시할까요?" },
	],
};
const ONE: Questions = { questions: [SEVERAL.questions[0]!] };

for (const [name, viewport] of Object.entries({ PHONE, DESKTOP }))
	it(`answers in the conversation: ${name}`, async () => {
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
		/** Not with the pointer: the conversation scrolls back to its end under it. */
		const pick = async (option: string) => {
			await browser.wait(`document.querySelector('[data-ask-option="${option}"]')`);
			await browser.evaluate(`document.querySelector('[data-ask-option="${option}"]').click()`);
			await browser.wait(`document.querySelector('[data-ask-option="${option}"][data-checked]')`);
		};
		const shot = (what: string) => browser.screenshot(join(SHOTS, `ask-${what}-${name}.png`));
		const says = (text: string) => browser.wait(`document.querySelector("main").textContent.includes("${text}")`);
		try {
			await page.open(`/at/w/${await sessionAsking(server, SEVERAL)}?app=pi.coding.app`);
			await browser.wait(`document.querySelector("[data-ask-send]")`);
			await shot("several");
			await press("[data-ask-send]");
			await browser.wait(
				`/Answer every question|모든 질문에 답해/.test(document.querySelector("main").textContent)`,
			);
			await pick("SQLite (추천)");
			await pick("주문 목록");
			await pick("환불");
			await browser.type("textarea[data-ask-own]", "찻집");
			await shot("picked");
			await press("[data-ask-send]");
			await says("Done.");
			await browser.wait(`document.querySelectorAll("[data-ask-answered]").length === 3`);
			assert.deepEqual(
				await browser.evaluate(
					`[...document.querySelectorAll("[data-ask-answered]")].map((each) => each.textContent)`,
				),
				["SQLite (추천)", "주문 목록, 환불", "찻집"],
			);
			await shot("answered");

			await page.open(`/at/w/${await sessionAsking(server, ONE)}?app=pi.coding.app`);
			await pick("PostgreSQL");
			// Its own words take the place of the option.
			await browser.type("[data-ask-own]", "MySQL");
			await browser.wait(`!document.querySelector('[data-ask-option="PostgreSQL"][data-checked]')`);
			await shot("one");
			await press("[data-ask-send]");
			await says("Done.");
			await shot("one-answered");

			const pi = await server.host.root(async (ctx) => {
				const { info } = await ctx.get(Workspace, { workspace: PI_WORKSPACE });
				return (await until(info, () => true, ctx)).workspace;
			}, context);
			await page.open(`/w/${pi}/settings`);
			const row = `[...document.querySelectorAll("main a, main button")].findLast((each) => /^(Questions|질문)/.test(each.textContent))`;
			await browser.wait(row);
			await browser.evaluate(`${row}.scrollIntoView({ block: "center" })`);
			await shot("row");
			await browser.evaluate(`${row}.click()`);
			await browser.wait(`/ask tool is hidden|기본 질문 도구/.test(document.body.textContent)`);
			await shot("settings");
		} finally {
			await page.close(context);
		}
	});
