// Sessions in worktrees on a real Pi, of a real repository.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readlinkSync, symlinkSync } from "node:fs";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	type SessionId,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { owner, person, refused, type TestServer, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { Worktrees } from "../contract.ts";
import { commit, git, repository, write } from "./repository.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let root: string;
let t: TestServer;
let place: WorkspaceId;

const asOwner = async <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> =>
	t.host.root(work, context, { principal: await owner(t, context) });
const project = (name: string, folder: string) =>
	asOwner(async (ctx) => {
		const pi = withTicks(await ctx.get(Workspace, { workspace: PI_WORKSPACE }), "make")!;
		return (await pi.makeWorkspace({ kind: Project.name, name, input: { folder } }, ctx)).workspace;
	});

beforeEach(async () => {
	root = repository();
	t = await testServer({ plugins: [ROOT], bases: "installed" }, context);
	place = await project("Shop", join(root, "app"));
});
afterEach(async () => {
	await t?.close(context);
	await rm(dirname(root), { recursive: true, force: true });
});

const start = (at = place) =>
	asOwner(async (ctx) => (await (await ctx.get(Worktrees, {})).start({ place: at, name: "New" }, ctx)).session);
const look = (session: SessionId) => asOwner(async (ctx) => (await ctx.get(Worktrees, {})).look({ session }, ctx));
const merge = (session: SessionId) => asOwner(async (ctx) => (await ctx.get(Worktrees, {})).merge({ session }, ctx));
const close = (session: SessionId, discard = false) =>
	asOwner(async (ctx) => (await ctx.get(Worktrees, {})).close({ session, discard }, ctx));
const sessions = () =>
	asOwner(async (ctx) => [...(await until((await ctx.get(Worktrees, {})).sessions, () => true, ctx))]);
/** Where `session` works from its first request on. */
const folderOf = (session: SessionId) =>
	asOwner(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
		const { rows } = await until(list, (now) => now.rows.length > 0, within("the agent", ctx));
		const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
		return (await until(agent.location!, (at) => at !== null, within("its folder", ctx)))!.folder as string;
	});
const archive = (session: SessionId, archived = true) =>
	asOwner(async (ctx) => {
		const move = withTicks(await ctx.get(Workspace, { workspace: place }), "move")!;
		await move.archiveWorkspace({ workspace: session, archived }, ctx);
	});
const remove = (workspace: WorkspaceId, from: WorkspaceId = place) =>
	asOwner(async (ctx) => {
		const move = withTicks(await ctx.get(Workspace, { workspace: from }), "move")!;
		await move.removeWorkspace({ workspace }, ctx);
	});
const losing = (workspace: WorkspaceId) =>
	asOwner(async (ctx) => (await ctx.get(Worktrees, {})).losing({ workspace }, ctx));
/** Once the sessions with a worktree are `left`: a deleted one's goes after the call, an archived one's after a start. */
const leaves = (left: readonly SessionId[]) =>
	asOwner(async (ctx) => {
		const { sessions } = await ctx.get(Worktrees, {});
		await until(sessions, (now) => now.length === left.length, within("the worktrees to go", ctx));
		assert.deepEqual([...sessions.value].toSorted(), left.toSorted());
	});
const kept = () => git(root, "for-each-ref", "--format=%(refname)", "refs/pi-worktrees").split("\n").filter(Boolean);
const worktrees = () => git(root, "worktree", "list").split("\n").length - 1;

it("starts each session in a worktree of its own, ready to run, and leaves the project's folder alone", async () => {
	write(join(root, "app/a.txt"), "mine, not committed\n");
	write(join(root, ".git/info/exclude"), "linked\n");
	symlinkSync("../shop/.env", join(root, "linked"));
	const [first, second] = await Promise.all([start(), start()]);
	const folders = await Promise.all([first, second].map((session) => folderOf(session!)));
	assert.equal(new Set(folders).size, 2);
	for (const folder of folders) {
		assert.ok(folder.startsWith(join(dirname(root), ".worktrees/shop/pi-")) && folder.endsWith("/app"), folder);
		assert.equal(readFileSync(join(folder, "a.txt"), "utf8"), "one\n");
		assert.equal(readFileSync(join(folder, "../.env"), "utf8"), "SECRET=1");
		assert.ok(existsSync(join(folder, "../node_modules/pkg/index.js")));
		assert.equal(readlinkSync(join(folder, "../linked")), "../shop/.env");
		assert.ok(!existsSync(join(folder, "../dist")));
		assert.match(git(folder, "branch", "--show-current"), /^pi\/\d{4}-\d{6}(-2)?$/);
	}
	assert.equal(git(root, "branch", "--show-current"), "main");
	assert.equal(readFileSync(join(root, "app/a.txt"), "utf8"), "mine, not committed\n");
	assert.deepEqual((await sessions()).toSorted(), [first, second].toSorted());
});

it("copies only what .worktreeinclude names of what git ignores, and never a Python environment", async () => {
	write(join(root, ".venv/bin/python"), "1");
	write(join(root, "secrets/a.json"), "1");
	write(join(root, "secrets/b.json"), "1");
	write(join(root, "node_modules/pkg/.env"), "1");
	write(join(root, "app/.env"), "1");
	write(join(root, "mine.txt"), "1");
	write(join(root, ".git/info/exclude"), ".venv/\nsecrets/\n");
	const copied = async () => {
		const folder = join(await folderOf(await start()), "..");
		const ignored = git(folder, "ls-files", "--others", "--ignored", "--exclude-standard").split("\n");
		assert.ok(!existsSync(join(folder, "mine.txt")));
		return ignored.filter(Boolean).toSorted();
	};
	const modules = ["node_modules/pkg/.env", "node_modules/pkg/index.js"];
	assert.deepEqual(await copied(), [".env", "app/.env", ...modules, "secrets/a.json", "secrets/b.json"]);

	write(join(root, ".worktreeinclude"), "# settings\n.env\nsecrets/a.json\ndist/\n.venv/\nmine.txt\n");
	assert.deepEqual(await copied(), [".env", "app/.env", "dist/built.js", "secrets/a.json"]);
	write(join(root, ".worktreeinclude"), "node_modules/\n");
	assert.deepEqual(await copied(), modules);
	write(join(root, ".worktreeinclude"), "");
	assert.deepEqual(await copied(), []);
});

it("merges what is committed, and says what is in the way", async () => {
	const [first, second] = [await start(), await start()];
	const [one, two] = [join(await folderOf(first), ".."), join(await folderOf(second), "..")];
	assert.deepEqual(await merge(first), { kind: "blocked" });

	commit(one, "app/a.txt", "first\n");
	write(join(one, "new.txt"), "1");
	assert.deepEqual((await look(first)).changed, ["new.txt"]);
	assert.deepEqual(await merge(first), { kind: "blocked" });
	commit(one, "new.txt", "1");
	write(join(root, "app/a.txt"), "mine\n");
	assert.deepEqual((await look(first)).changedInProject, ["app/a.txt"]);
	assert.deepEqual(await merge(first), { kind: "blocked" });
	git(root, "checkout", "app/a.txt");
	const state = await look(first);
	assert.deepEqual([state.into, state.commits, state.changed, state.conflicts], ["main", 2, [], []]);
	assert.equal((await merge(first)).kind, "merged");
	assert.equal(readFileSync(join(root, "app/a.txt"), "utf8"), "first\n");

	commit(two, "app/a.txt", "second\n");
	assert.deepEqual((await look(second)).conflicts, ["app/a.txt"]);
	assert.deepEqual(await merge(second), { kind: "blocked" });
	assert.equal(git(root, "status", "--porcelain"), "");
	assert.equal(readFileSync(join(root, "app/a.txt"), "utf8"), "first\n");
});

it("changes nothing when git refuses the merge", async () => {
	const session = await start();
	commit(join(await folderOf(session), ".."), "new.txt", "theirs");
	write(join(root, "new.txt"), "mine");
	const went = await merge(session);
	assert.equal(went.kind, "failed");
	assert.equal(readFileSync(join(root, "new.txt"), "utf8"), "mine");
	assert.equal(git(root, "log", "--format=%s"), "app/a.txt");
});

it("deletes a worktree with its session, keeping work that is nowhere else", async () => {
	const session = await start();
	const folder = join(await folderOf(session), "..");
	commit(folder, "done.txt", "1");
	write(join(folder, "half.txt"), "half");
	assert.deepEqual(await close(session), { kind: "unmerged" });
	assert.ok(existsSync(folder));
	const went = await close(session, true);
	assert.ok(went.kind === "closed" && went.place === place);
	assert.equal(git(root, "show", `${went.kept}:half.txt`), "half");
	assert.equal(git(root, "show", `${went.kept}:done.txt`), "1");
	assert.deepEqual([existsSync(folder), worktrees(), git(root, "branch", "--list", "pi/*")], [false, 0, ""]);
	assert.deepEqual(await sessions(), []);
	await archive(session, false);
});

it("never deletes a branch it didn't make", async () => {
	git(root, "branch", "feature");
	const session = await start();
	git(join(await folderOf(session), ".."), "checkout", "-q", "feature");
	assert.equal((await close(session)).kind, "closed");
	assert.match(git(root, "branch", "--list", "feature"), /feature/);
});

it("deletes the worktrees of archived sessions at the next start, but for those with work of their own", async () => {
	const [idle, busy, live] = [await start(), await start(), await start()];
	const [idleFolder, busyFolder] = [await folderOf(idle), await folderOf(busy)];
	commit(join(busyFolder, ".."), "work.txt", "1");
	await archive(idle);
	await archive(busy);
	const next = await start();
	await leaves([busy, live, next]);
	assert.deepEqual([existsSync(idleFolder), existsSync(busyFolder)], [false, true]);
});

it("deletes the worktree of a deleted session at once, archived or not, keeping work that is nowhere else", async () => {
	const [idle, busy, archived, live] = [await start(), await start(), await start(), await start()];
	const folders = await Promise.all([idle, busy, archived].map(async (each) => join(await folderOf(each), "..")));
	write(join(folders[1]!, "half.txt"), "half");
	assert.deepEqual(await losing(idle), []);
	assert.deepEqual(
		(await losing(busy)).map(({ changed, commits }) => [changed, commits]),
		[[["half.txt"], 0]],
	);
	await archive(archived);
	await remove(idle);
	await remove(archived);
	await leaves([busy, live]);
	assert.deepEqual(kept(), []);
	await remove(busy);
	await leaves([live]);
	assert.deepEqual(folders.map(existsSync), [false, false, false]);
	assert.equal(worktrees(), 1);
	assert.equal(git(root, "show", `${kept()[0]}:half.txt`), "half");
});

it("deletes the worktrees of a deleted project's sessions", async () => {
	const [idle, busy] = [await start(), await start()];
	commit(join(await folderOf(busy), ".."), "work.txt", "1");
	const other = await project("Other", root);
	assert.deepEqual(await losing(other), []);
	assert.deepEqual(
		(await losing(place)).map(({ changed, commits }) => [changed, commits]),
		[[[], 1]],
	);
	const elsewhere = await start(other);
	assert.notEqual(idle, elsewhere);
	await remove(place, PI_WORKSPACE);
	await leaves([elsewhere]);
	assert.equal(worktrees(), 1);
	assert.equal(git(root, "show", `${kept()[0]}:work.txt`), "1");
});

it("starts nothing where it can't, and for owners alone", async () => {
	const none = await project("No git", dirname(root));
	await assert.rejects(start(none), /notGit/);
	assert.equal(worktrees(), 0);
	const other = await person(t, { name: "Anna", in: [place], role: "admin" }, context);
	await refused(
		t.host.root(async (ctx) => (await ctx.get(Worktrees, {})).start({ place, name: "New" }, ctx), context, {
			principal: other,
		}),
	);
	assert.equal(worktrees(), 0);
});
