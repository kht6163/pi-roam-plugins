// The settings in the whole app: the switch, and the servers of this machine.
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, PI_WORKSPACE, until, Workspace } from "@earendil-works/pi-roam/v1";
import { DESKTOP, openPage, owner, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

for (const [name, viewport] of Object.entries({ PHONE, DESKTOP }))
	it(`turns the check off and on, installs and removes a server: ${name}`, async () => {
		// A home and an npm of the test's own: nothing is installed on this machine.
		const home = await mkdtemp(join(tmpdir(), "lsp-page-"));
		await mkdir(join(home, "bin"));
		await writeFile(
			join(home, "bin/npm"),
			`#!/bin/sh
[ -e "${home}/works" ] || { echo "npm error network" >&2; exit 1; }
[ "$1" = view ] && { echo 1.2.3; exit; }
mkdir -p node_modules/.bin; touch node_modules/.bin/intelephense
`,
		);
		await chmod(join(home, "bin/npm"), 0o755);
		const { HOME, SHELL = "/bin/sh", PATH } = process.env;
		const page = await openPage(
			{ plugins: [ROOT], as: owner, viewport, ownServer: "it installs into a home of its own" },
			context,
		);
		Object.assign(process.env, { HOME: home, SHELL: "/usr/bin/false", PATH: `${join(home, "bin")}:${PATH}` });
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
			const php = `document.querySelector('[data-lsp-language="PHP"]')`;
			const press = async (act: string) => {
				await browser.wait(`${php}?.querySelector('[data-lsp-act="${act}"]:not([aria-busy=true])')`);
				await browser.evaluate(`${php}.querySelector("[data-lsp-act]").click()`);
			};
			await press("install");
			await browser.wait(`/npm error network/.test(document.querySelector("main").textContent)`);
			await writeFile(join(home, "works"), "");
			await press("install");
			await browser.wait(`/1\\.2\\.3 · \\d+ MB/.test(${php}.textContent)`);
			await browser.evaluate(`${php}.scrollIntoView({ block: "center" })`);
			await browser.screenshot(join(SHOTS, `lsp-servers-${name}.png`));
			await browser.wait(`document.querySelector("[data-lsp-update]")`);
			await press("remove");
			await browser.wait(`${php}.querySelector('[data-lsp-act="install"]:not([aria-busy=true])')`);
			await browser.wait(`!document.querySelector("[data-lsp-update]")`);
		} finally {
			await page.close(context);
			Object.assign(process.env, { HOME, SHELL, PATH });
			await rm(home, { recursive: true, force: true });
		}
	});
