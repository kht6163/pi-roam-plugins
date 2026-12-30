// Deleting a session from the rail, in the whole app: its worktree goes with it, after a warning where work would go too.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, until, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { DESKTOP, PHONE, SHOTS, within } from "@earendil-works/pi-roam/v1/testing";
import { Worktrees } from "../contract.ts";
import { appPage } from "./app.ts";
import { git, repository, write } from "./repository.ts";

for (const [name, viewport] of Object.entries({ PHONE, DESKTOP }))
	it(`warns before work goes with a deleted session: ${name}`, async () => {
		const root = repository();
		const { page, browser, project, rail, menu, press, asOwner } = await appPage(viewport);
		try {
			const place = await project("Shop", root);
			const start = () =>
				asOwner(async (ctx) => (await (await ctx.get(Worktrees, {})).start({ place, name: "New" }, ctx)).session);
			const folders = () =>
				git(root, "worktree", "list", "--porcelain")
					.split("\n")
					.filter((line) => line.startsWith("worktree "))
					.map((line) => line.slice("worktree ".length))
					.slice(1);
			const leaves = (count: number) =>
				asOwner(async (ctx) => {
					const { sessions } = await ctx.get(Worktrees, {});
					await until(sessions, (now) => now.length === count, within("the worktree to go", ctx));
				});
			const busy = await start();
			const [busyFolder] = folders();
			const idle = await start();
			const idleFolder = folders().find((each) => each !== busyFolder)!;
			write(join(busyFolder!, "half.txt"), "half");
			const askToDelete = async (session: typeof busy, shown = session) => {
				await page.open(`/at/w/${shown}?app=pi.coding.app`);
				await browser.wait("document.querySelector('[data-worktrees-button]')");
				await menu(session);
				await press('[data-coding-action="pi.coding.remove"]');
				await press("[data-coding-confirm] [data-things-confirm-go]");
			};

			await askToDelete(busy);
			await browser.wait("document.querySelector('[data-worktrees-losing]')?.textContent.includes('half.txt')");
			await browser.settled("[data-worktrees-losing]");
			await browser.screenshot(join(SHOTS, `worktrees-losing-${name}.png`));
			// Back closes both questions, and nothing is deleted.
			await browser.back();
			await browser.wait("!document.querySelector('[data-worktrees-losing], [data-coding-confirm]')");
			assert.ok(existsSync(busyFolder!));
			await leaves(2);
			await askToDelete(busy);
			await press("[data-worktrees-delete-anyway]");
			await leaves(1);
			assert.ok(!existsSync(busyFolder!));
			await browser.wait(`location.pathname.endsWith("${place}")`);
			const kept = git(root, "for-each-ref", "--format=%(refname)", "refs/pi-worktrees");
			assert.equal(git(root, "show", `${kept}:half.txt`), "half");

			// From another session's page, which stays.
			const other = await start();
			await askToDelete(idle, other);
			await leaves(1);
			await browser.wait("!document.querySelector('[data-coding-confirm]')");
			assert.ok((await browser.evaluate<string>("location.pathname")).endsWith(other));
			assert.ok(!existsSync(idleFolder));
			assert.equal(await browser.evaluate("document.querySelector('[data-worktrees-losing]')"), null);

			// From its Settings, and from the archive.
			const [otherFolder] = folders();
			write(join(otherFolder!, "half.txt"), "half");
			await page.open(`${await browser.evaluate<string>("location.pathname")}/settings?app=pi.coding.app`);
			await press("[data-things-delete-place]");
			await press("[data-things-delete-place-confirm] [data-things-confirm-go]");
			await browser.wait("document.querySelector('[data-worktrees-losing]')?.textContent.includes('half.txt')");
			await page.open(`/at/w/${place}?app=pi.coding.app`);
			await asOwner(async (ctx) => {
				const move = withTicks(await ctx.get(Workspace, { workspace: place }), "move")!;
				await move.archiveWorkspace({ workspace: other, archived: true }, ctx);
			});
			await rail();
			await press("[data-coding-archive-fold]");
			const row = `[data-coding-archived-row="${other}"]`;
			if (viewport.phone) {
				await press(`${row} [data-coding-more]`);
				await press('[data-coding-action="pi.coding.remove"]');
			} else {
				await browser.wait(`document.querySelector('${row} [data-coding-delete-archived]')`);
				await browser.evaluate(`document.querySelector('${row} [data-coding-delete-archived]').click()`);
			}
			await press("[data-coding-confirm] [data-things-confirm-go]");
			await press("[data-worktrees-delete-anyway]");
			await leaves(0);
			assert.ok(!existsSync(otherFolder!));
			assert.deepEqual(browser.errors, []);
		} finally {
			await page.close(context);
			await rm(dirname(root), { recursive: true, force: true });
		}
	});

for (const [name, viewport] of Object.entries({ PHONE, DESKTOP }))
	it(`deletes and archives a session without a worktree, on the page or not: ${name}`, async () => {
		const root = repository();
		const { page, browser, project, menu, press, asOwner } = await appPage(viewport);
		try {
			const place = await project("Shop", root);
			const make = (title: string) =>
				asOwner(async (ctx) => {
					const at = withTicks(await ctx.get(Workspace, { workspace: place }), "make")!;
					return (await at.makeWorkspace({ kind: SessionWorkspace.name, name: title, input: {} }, ctx)).workspace;
				});
			const [shown, away, archived, left] = [await make("A"), await make("B"), await make("C"), await make("D")];
			const row = (session: string) => `document.querySelector('[data-coding-row="${session}"]')`;
			const act = async (session: typeof shown, on: typeof shown, action: string) => {
				await page.open(`/at/w/${on}?app=pi.coding.app`);
				await browser.wait("document.querySelector('[data-composer-attach]')");
				await menu(session);
				await press(`[data-coding-action="pi.coding.${action}"]`);
				if (action === "remove") await press("[data-coding-confirm] [data-things-confirm-go]");
				await browser.wait(`${row(left)} && !${row(session)}`);
				await browser.wait(`location.pathname.endsWith("${on === session ? place : on}")`);
			};
			await act(shown, shown, "remove");
			await act(away, left, "remove");
			await act(archived, archived, "archive");
			// The page is in the project, which is no session: Pi's own Delete.
			await page.open(`/at/w/${left}?app=pi.coding.app`);
			await browser.wait("document.querySelector('[data-composer-attach]')");
			await menu(place);
			await press('[data-coding-action="pi.coding.remove"]');
			await press("[data-coding-confirm] [data-things-confirm-go]");
			await browser.wait(`!${row(place)}`);
			assert.deepEqual(browser.errors, []);
		} finally {
			await page.close(context);
			await rm(dirname(root), { recursive: true, force: true });
		}
	});
