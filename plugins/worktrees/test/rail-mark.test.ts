// The icon of a session with a worktree in the rail, in the whole app: on that row alone, and gone with its worktree.
import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { DESKTOP, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { Worktrees } from "../contract.ts";
import { appPage } from "./app.ts";
import { repository } from "./repository.ts";

for (const [name, viewport] of Object.entries({ PHONE, DESKTOP }))
	it(`marks the sessions with a worktree in the rail: ${name}`, async () => {
		const root = repository();
		const { page, browser, project, rail, asOwner } = await appPage(viewport);
		try {
			const place = await project("Shop", root);
			const plain = await asOwner(async (ctx) => {
				const at = withTicks(await ctx.get(Workspace, { workspace: place }), "make")!;
				const input = { kind: SessionWorkspace.name, name: "A plain session", input: {} };
				return (await at.makeWorkspace(input, ctx)).workspace;
			});
			const start = (title: string) =>
				asOwner(async (ctx) => (await (await ctx.get(Worktrees, {})).start({ place, name: title }, ctx)).session);
			const kept = await start("A worktree session with a name too long for its row in the rail");
			const closed = await start("Another");
			const width = (session: string) =>
				`parseFloat(getComputedStyle(document.querySelector('[data-coding-row="${session}"] [data-coding-row-name]'), "::before").width)`;
			const isMarked = (session: string) => `${width(session)} > 10`;

			await page.open(`/at/w/${plain}?app=pi.coding.app`);
			await rail();
			await browser.wait(`${isMarked(kept)} && ${isMarked(closed)}`);
			assert.equal(await browser.evaluate(isMarked(plain)), false);
			assert.equal(await browser.evaluate(isMarked(place)), false);
			await browser.screenshot(join(SHOTS, `worktrees-rail-${name}.png`));

			await asOwner(async (ctx) => (await ctx.get(Worktrees, {})).close({ session: closed, discard: false }, ctx));
			await asOwner(async (ctx) => {
				const move = withTicks(await ctx.get(Workspace, { workspace: place }), "move")!;
				await move.archiveWorkspace({ workspace: closed, archived: false }, ctx);
			});
			await browser.wait(`document.querySelector('[data-coding-row="${closed}"]') && !(${isMarked(closed)})`);
			assert.equal(await browser.evaluate(isMarked(kept)), true);
			assert.deepEqual(browser.errors, []);
		} finally {
			await page.close(context);
			await rm(dirname(root), { recursive: true, force: true });
		}
	});
