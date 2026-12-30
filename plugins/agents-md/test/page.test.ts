// The Global settings in the whole app on a real Pi, on a phone and a desktop.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, PI_WORKSPACE, until, Workspace } from "@earendil-works/pi-roam/v1";
import { DESKTOP, openPage, owner, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const TEXT = "[data-agents-md-text]";

for (const [name, viewport] of Object.entries({ PHONE, DESKTOP }))
	it(`starts from another agent's file, saves, and minds a change from elsewhere: ${name}`, async () => {
		const page = await openPage(
			{ plugins: [ROOT], as: owner, viewport, ownServer: "it writes in this device's home" },
			context,
		);
		const { browser, server } = page;
		const at = (path: string) => join(server.home, path);
		const file = at(".config/pi/AGENTS.md");
		const press = async (selector: string) => {
			await browser.wait(`document.querySelector('${selector}')`);
			await browser.evaluate(`document.querySelector('${selector}').scrollIntoView({ block: "nearest" })`);
			await browser.settled(selector);
			await browser.click(selector);
		};
		const shows = (text: string) =>
			browser.wait(`document.querySelector('${TEXT}')?.value === ${JSON.stringify(text)}`);
		/** Puts `text` in the field as typing does. */
		const type = (text: string) =>
			browser.evaluate(`{
				const field = document.querySelector('${TEXT}');
				Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(field, ${JSON.stringify(text)});
				field.dispatchEvent(new Event("input", { bubbles: true }));
			}`);
		try {
			mkdirSync(at(".pi/agent"), { recursive: true });
			writeFileSync(at(".pi/agent/AGENTS.md"), "Answer briefly.\n");
			const pi = await server.host.root(async (ctx) => {
				const { info } = await ctx.get(Workspace, { workspace: PI_WORKSPACE });
				return (await until(info, () => true, ctx)).workspace;
			}, context);
			await page.open(`/w/${pi}/settings`);
			await browser.wait("document.querySelector('[data-agents-md]')");
			await browser.evaluate("document.querySelector('[data-agents-md]').scrollIntoView({ block: 'center' })");
			await browser.screenshot(join(SHOTS, `agents-md-row-${name}.png`));
			await press("[data-agents-md]");
			await shows("");
			await browser.screenshot(join(SHOTS, `agents-md-empty-${name}.png`));
			await press('[data-agents-md-from="~/.pi/agent/AGENTS.md"]');
			await shows("Answer briefly.\n");
			await press("[data-agents-md-save]");
			await browser.wait("!document.querySelector('[data-agents-md-save]')");
			assert.equal(readFileSync(file, "utf8"), "Answer briefly.\n");
			await browser.screenshot(join(SHOTS, `agents-md-saved-${name}.png`));

			await type("Mine.");
			writeFileSync(file, "Theirs.");
			await browser.wait("document.querySelector('[data-agents-md-save]')?.textContent.match(/Overwrite|덮어쓰기/)");
			await browser.screenshot(join(SHOTS, `agents-md-changed-${name}.png`));
			assert.equal(readFileSync(file, "utf8"), "Theirs.");
			await press("[data-agents-md-discard]");
			await shows("Theirs.");
			await type("Mine again.");
			await press("[data-agents-md-save]");
			await browser.wait("!document.querySelector('[data-agents-md-save]')");
			assert.equal(readFileSync(file, "utf8"), "Mine again.");
			assert.deepEqual(browser.errors, []);
		} finally {
			await page.close(context);
		}
	});
