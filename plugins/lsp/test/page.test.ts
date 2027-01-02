// The settings in the whole app: the switch, and the languages with their servers.
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, PI_WORKSPACE, until, Workspace } from "@earendil-works/pi-roam/v1";
import { DESKTOP, openPage, owner, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

for (const [name, viewport] of Object.entries({ PHONE, DESKTOP }))
	it(`turns the check off and on: ${name}`, async () => {
		const page = await openPage({ plugins: [ROOT], as: owner, viewport }, context);
		const { browser, server } = page;
		try {
			const pi = await server.host.root(async (ctx) => {
				const { info } = await ctx.get(Workspace, { workspace: PI_WORKSPACE });
				return (await until(info, () => true, ctx)).workspace;
			}, context);
			await page.open(`/w/${pi}/settings`);
			const row = `[...document.querySelectorAll("main a, main button")].findLast((each) => /^(Code intelligence|코드 분석)/.test(each.textContent))`;
			await browser.wait(row);
			await browser.evaluate(`${row}.click()`);
			const toggle = `(document.querySelector("[data-lsp-check] input, [data-lsp-check] [role=switch]") ?? document.querySelector("[data-lsp-check]"))`;
			const isOn = `(${toggle}.checked ?? ${toggle}.getAttribute("aria-checked") === "true")`;
			await browser.wait(`document.querySelector("[data-lsp-check]") && ${isOn}`);
			await browser.screenshot(join(SHOTS, `lsp-settings-${name}.png`));
			await browser.evaluate(`${toggle}.click()`);
			await browser.wait(`!${isOn}`);
			await browser.evaluate(`${toggle}.click()`);
			await browser.wait(isOn);
			await browser.wait(
				`/없으면 설치하기|Install what is missing/.test(document.querySelector("[data-lsp-install]").closest("li, div").textContent)`,
			);
			await browser.wait(`document.querySelectorAll("[data-lsp-language]").length > 10`);
		} finally {
			await page.close(context);
		}
	});
