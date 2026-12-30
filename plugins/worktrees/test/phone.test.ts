// "+ New" in a project, in the whole app on a phone: a worktree session starts from the list its session does.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { appPage } from "./app.ts";
import { git, repository } from "./repository.ts";

it("starts a session from a project's + New, or says why it can't", async () => {
	const root = repository();
	const plain = join(dirname(root), "plain");
	mkdirSync(plain);
	const { page, browser, project, menu, press } = await appPage(PHONE);
	try {
		const [shop, notes] = [await project("Shop", root), await project("Notes", plain)];
		const pick = async (place: WorkspaceId) => {
			await page.open("/?app=pi.coding.app");
			await menu(place);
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
