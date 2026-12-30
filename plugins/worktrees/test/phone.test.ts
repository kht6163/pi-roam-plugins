// "+ New" in a project, in the whole app on a phone: a worktree session starts from the list its session does.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	PI_WORKSPACE,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { openPage, owner, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { git, repository } from "./repository.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

it("starts a session from a project's + New, or says why it can't", async () => {
	const root = repository();
	const plain = join(dirname(root), "plain");
	mkdirSync(plain);
	const page = await openPage({ plugins: [ROOT], as: owner, viewport: PHONE }, context);
	try {
		const { browser, server } = page;
		const principal = await owner(server, context);
		const project = (name: string, folder: string) =>
			server.host.root(
				async (ctx) => {
					const pi = withTicks(await ctx.get(Workspace, { workspace: PI_WORKSPACE }), "make")!;
					return (await pi.makeWorkspace({ kind: Project.name, name, input: { folder } }, ctx)).workspace;
				},
				context,
				{ principal },
			);
		const [shop, notes] = [await project("Shop", root), await project("Notes", plain)];
		const press = async (selector: string) => {
			await browser.wait(`document.querySelector(${JSON.stringify(selector)})`);
			await browser.settled(selector);
			await browser.click(selector);
		};
		const pick = async (place: WorkspaceId) => {
			await page.open("/?app=pi.coding.app");
			await press("[data-coding-rail-open]");
			// Its rows move until it is in.
			await browser.wait("document.querySelector('[data-coding-drawer]')");
			await browser.wait(
				"!document.getAnimations().some((each) => each.playState === 'running' && each.effect?.target?.contains(document.querySelector('[data-coding-drawer]')))",
			);
			await browser.settled("[data-coding-drawer]");
			await press(`:has(> [data-coding-row="${place}"]) [data-coding-more]`);
			await press('[data-coding-action="pi.coding.new"]');
			await press('[data-things-recommended] [data-things-make="kht6163.worktrees.start"]');
		};

		await pick(notes);
		await browser.wait(`document.querySelector('[data-worktrees-sheet] [data-worktrees-project="${notes}"]')`);
		await browser.screenshot(join(SHOTS, "worktrees-refused.png"));
		assert.equal(await browser.evaluate("location.pathname"), "/");

		await pick(shop);
		await browser.wait("document.querySelector('[data-worktrees-button]')");
		assert.match(await browser.evaluate("location.pathname"), new RegExp(`/${shop}/[0-9a-f-]{36}$`));
		assert.equal(
			await browser.evaluate("document.querySelector('[data-worktrees-sheet], [data-things-add-thing]')"),
			null,
		);
		assert.equal(git(root, "worktree", "list").split("\n").length, 2);
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
		await rm(dirname(root), { recursive: true, force: true });
	}
});
