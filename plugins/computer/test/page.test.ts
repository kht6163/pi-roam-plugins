// Pi's Global settings in the whole app on a real Pi: from a driver that is too old to one that may act.
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, PI_WORKSPACE, until, Workspace } from "@earendil-works/pi-roam/v1";
import { DESKTOP, openPage, owner, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

for (const [name, viewport] of Object.entries({ PHONE, DESKTOP }))
	it(`updates the driver and has its permissions allowed: ${name}`, async () => {
		process.env.HEARD = join(await mkdtemp(join(tmpdir(), "computer-")), "heard");
		process.env.CUA_DRIVER_PATH = fileURLToPath(new URL("stand-in.mjs", import.meta.url));
		process.env.CUA_DRIVER_INSTALLER = `file://${process.env.HEARD}.sh`;
		await writeFile(`${process.env.HEARD}.version`, "0.22.1");
		await writeFile(`${process.env.HEARD}.sh`, `printf 0.89.0 > "$HEARD.version"`);
		const page = await openPage(
			{ plugins: [ROOT], as: owner, viewport, ownServer: "it has a driver of its own" },
			context,
		);
		const { browser, server } = page;
		const press = async (selector: string) => {
			await browser.wait(`document.querySelector('${selector}')`);
			await browser.evaluate(`document.querySelector('${selector}').scrollIntoView({ block: "nearest" })`);
			await browser.settled(selector);
			await browser.click(selector);
		};
		try {
			const pi = await server.host.root(async (ctx) => {
				const { info } = await ctx.get(Workspace, { workspace: PI_WORKSPACE });
				return (await until(info, () => true, ctx)).workspace;
			}, context);
			await page.open(`/w/${pi}/settings`);
			const row = `[...document.querySelectorAll("main a, main button")].findLast((each) => /Computer use|컴퓨터 사용/.test(each.textContent))`;
			await browser.wait(row);
			await browser.evaluate(`${row}.scrollIntoView({ block: "center" })`);
			await browser.screenshot(join(SHOTS, `computer-row-${name}.png`));
			await browser.evaluate(`${row}.click()`);
			await browser.wait(`document.querySelector('[data-computer-status="old"]')`);
			await browser.screenshot(join(SHOTS, `computer-old-${name}.png`));
			await press("[data-computer-install]");
			await browser.wait(`document.querySelector('[data-computer-status="ready"]')`);
			if (process.platform !== "darwin") return;
			await browser.wait(`document.querySelector('[data-computer-permissions="needed"]')`);
			await browser.screenshot(join(SHOTS, `computer-ready-${name}.png`));
			await press("[data-computer-allow]");
			await browser.wait(`document.querySelector('[data-computer-permissions="granted"]')`);
			await browser.wait(`!document.querySelector('[data-computer-allow]')`);
			await browser.screenshot(join(SHOTS, `computer-granted-${name}.png`));
		} finally {
			await page.close(context);
			delete process.env.CUA_DRIVER_PATH;
			delete process.env.CUA_DRIVER_INSTALLER;
		}
	});
