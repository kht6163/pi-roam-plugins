// The buttons in a page of a real browser on a real Pi, over a real repository.
// roam-test: server plugins/worktrees/test/with-repository.ts
import assert from "node:assert/strict";
import { it } from "node:test";
import {
	BACKGROUND_CONTEXT,
	PI_WORKSPACE,
	sessionOf,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor } from "@testing-library/dom";
import { Worktrees } from "../contract.ts";
import { StartSection } from "../start.tsx";
import { WorktreeButton } from "../worktree.tsx";

const one = (selector: string) => document.querySelector<HTMLButtonElement>(selector);
const pressable = (name: string) =>
	waitFor(() => {
		const found = one(`button[${name}], [${name}] button`);
		assert.ok(found && !found.disabled, name);
		return found;
	});

it("starts a session from the button, shows its worktree and deletes it", async () => {
	const page = await componentPage({ as: "owner" });
	const { user, screen } = page;
	const make = (kind: string, name: string, input: object, at: WorkspaceId) =>
		page.host.root(async (ctx) => {
			const place = withTicks(await ctx.get(Workspace, { workspace: at }), "make")!;
			return (await place.makeWorkspace({ kind: kind as never, name, input }, ctx)).workspace;
		}, BACKGROUND_CONTEXT);
	const place = await make(Project.name, "Shop", { folder: "/tmp/pi-roam-worktrees-test/shop" }, PI_WORKSPACE);
	const plain = sessionOf(await make(SessionWorkspace.name, "Plain", {}, place));

	page.render(<StartSection root={PI_WORKSPACE} />);
	await user.click(await pressable("data-worktrees-start"));
	await user.click(await pressable(`data-worktrees-project="${place}"`));
	const opened = () => page.moves.at(-1)?.to.match(/\/w\/([0-9a-f-]{36})/)?.[1] as WorkspaceId | undefined;
	const session = await waitFor(
		() => {
			const to = opened();
			assert.ok(to);
			return sessionOf(to);
		},
		{ timeout: 15_000 },
	);
	assert.equal(one("[data-worktrees-sheet]"), null);

	page.render(<WorktreeButton where={{ workspace: plain, session: plain }} />);
	await page.loaded();
	assert.equal(one("[data-worktrees-button]"), null);
	page.render(<WorktreeButton where={{ workspace: session, session }} />);
	await user.click(await pressable("data-worktrees-button"));
	await screen.findByText("No commit to merge.");
	await screen.findByText(/^pi\/\d{4}-\d{6} → main$/);
	assert.equal(one("[data-worktrees-merge]")!.disabled || one("[data-worktrees-merge] button")?.disabled, true);
	await user.click(await pressable("data-worktrees-close"));
	await waitFor(() => assert.equal(one("[data-worktrees-button]"), null), { timeout: 10_000 });
	await waitFor(() => assert.equal(opened(), place));
});

it("starts one session when asked again while it is being made", async () => {
	const page = await componentPage({ as: "owner" });
	const { user } = page;
	const place = await page.host.root(async (ctx) => {
		const pi = withTicks(await ctx.get(Workspace, { workspace: PI_WORKSPACE }), "make")!;
		const input = { folder: "/tmp/pi-roam-worktrees-test/shop" };
		return (await pi.makeWorkspace({ kind: Project.name, name: "Twice", input }, ctx)).workspace;
	}, BACKGROUND_CONTEXT);
	const sessions = () =>
		page.host.root(async (ctx) => {
			const worktrees = await ctx.get(Worktrees, {});
			// In turn: after every start asked for so far.
			await worktrees.losing({ workspace: place }, ctx);
			return (await until(worktrees.sessions, () => true, ctx)).length;
		}, BACKGROUND_CONTEXT);
	const opened = () => page.moves.filter(({ to }) => to.includes("/w/")).length;
	const before = await sessions();
	page.render(<StartSection root={PI_WORKSPACE} />);
	const ask = async () => {
		await user.click(await pressable("data-worktrees-start"));
		await user.click(await pressable(`data-worktrees-project="${place}"`));
	};
	await ask();
	await user.keyboard("{Escape}");
	await waitFor(() => assert.equal(one("[data-worktrees-sheet]"), null));
	assert.equal(opened(), 0);
	await ask();
	await waitFor(() => assert.equal(one("[data-worktrees-sheet]"), null), { timeout: 15_000 });
	assert.equal(await sessions(), before + 1);
	assert.equal(opened(), 1);
});

it("offers it to owners alone", async () => {
	const page = await componentPage({ as: "admin" });
	page.render(<StartSection root={page.team} />);
	await page.loaded();
	assert.equal(one("[data-worktrees-start]"), null);
});
