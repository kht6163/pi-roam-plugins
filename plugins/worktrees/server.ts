import {
	arr,
	BACKGROUND_CONTEXT,
	type Context,
	type Ctx,
	defineFacet,
	type FolderPath,
	invalid,
	method,
	obj,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	reportError,
	SessionId,
	type Static,
	sessionOf,
	str,
	until,
	Workspace,
	WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { admitOwner, makeWorkspace, ServerRuntime, Things, workspaceServer } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, type MachineKeep, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { nearestDefaults, SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { StartKind, type State, Worktrees } from "./contract.ts";
import {
	addWorktree,
	hasCommit,
	hasOwnWork,
	merge,
	PREFIX,
	removeWorktree,
	repositoryOf,
	type Shell,
	stateOf,
} from "./git.ts";
import { messages } from "./messages.ts";
import { worktrees } from "./plugin.ts";

/** A session's worktree. Any change of it is a new version of `Kept`, or a Pi with some refuses to load the plugin. */
const Entry = obj({ session: SessionId, place: WorkspaceId, machine: MachineId, root: str(), folder: str() });
type Entry = Static<typeof Entry>;

const Kept = worktrees.document("sessions", {
	schema: obj({ entries: arr(Entry) }),
	version: 1,
	initial: () => ({ entries: [] }),
	persist: true,
	checkpointWhen: () => true,
});

const Store = worktrees.local("store", {
	version: 1,
	params: {},
	members: {
		entries: arr(Entry),
		put: method(Entry),
		drop: method(obj({ session: SessionId })),
		removed: method(obj({ session: SessionId })),
	},
});

type Root = Ctx<PiRoamPrincipal>;

/** git writes many files, and runs a repository's hooks. */
const GIT_MS = 10 * 60_000;

/** Nothing waits on a person. */
const ENV = { GIT_TERMINAL_PROMPT: "0", GIT_PAGER: "cat", GIT_EDITOR: "true", LC_ALL: "C" };

const refused = (key: "button" | "noFolder" | "notHere" | "notGit" | "noCommit") =>
	invalid("args", `kht6163.worktrees: ${key}`, { message: messages.message(key) });

/** Commands on `machine`, as the server reaches it at `place`. */
async function shellAt(keep: MachineKeep, place: WorkspaceId, machine: MachineId, root: Root): Promise<Shell> {
	const host = await reachMachine(await root.get(Things, {}), keep, place, machine, root);
	if (host === undefined || host.platform !== "posix") throw refused("notHere");
	return async (argv, cwd) => {
		let [out, err] = ["", ""];
		const options = {
			cwd,
			timeout: GIT_MS,
			env: ENV,
			onOutput: (text: string, _context: Context, { stream }: { readonly stream: string }) => {
				if (stream === "stderr") err = (err + text).slice(-16_384);
				else out += text;
			},
		};
		const done = await host.env.exec(argv, options, root);
		return done.ok ? { code: done.value.exitCode, out, err } : { code: 127, out, err: done.error.message };
	};
}

/** Whether `place` is `above`, or below it. */
async function isIn(place: WorkspaceId, above: WorkspaceId, root: Root): Promise<boolean> {
	if (place === above) return true;
	const { info } = await root.get(Workspace, { workspace: place });
	const { parent } = await until(info, () => true, root);
	return parent !== null && isIn(parent, above, root);
}

const two = (n: number) => String(n).padStart(2, "0");

/** `pi/1230-174205`: when it was made, to the second: a session restored later never finds another's worktree in its folder. */
const branchNow = (now = new Date()) =>
	`${PREFIX}${two(now.getMonth() + 1)}${two(now.getDate())}-${[now.getHours(), now.getMinutes(), now.getSeconds()].map(two).join("")}`;

export default defineFacet((host, self) => {
	/** One change of worktrees at a time. */
	let last: Promise<unknown> = Promise.resolve();
	const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
		const next = last.then(work, work);
		last = next.catch(() => undefined);
		return next;
	};

	workspaceServer(host, StartKind, {
		making: () => {
			throw refused("button");
		},
	});

	// A session deleted for good, wherever that was: its worktree goes with it. A throw would hold up its deletion.
	self.contribute(SessionRemoved, async (session, ctx) => {
		try {
			await (await ctx.get(Store, {})).removed({ session }, ctx);
		} catch (error) {
			reportError("kht6163.worktrees: deleting the worktree of a deleted session", error, BACKGROUND_CONTEXT);
		}
	});

	host.serve(Store, (_params, self) => {
		const kept = self.document(Kept);
		const connections = self.registry(MachineConnections);
		return {
			entries: self.derive([kept], ([{ entries }]) => entries),
			put: async (entry, ctx) => {
				await kept.change((all) => {
					all.entries.push(entry);
				}, ctx);
				return null;
			},
			drop: async ({ session }, ctx) => {
				await kept.change((all) => {
					all.entries = all.entries.filter((entry) => entry.session !== session);
				}, ctx);
				return null;
			},
			removed: ({ session }, ctx) =>
				inTurn(async () => {
					const entry = kept.value.entries.find((each) => each.session === session);
					if (entry === undefined) return null;
					// Its project may be gone with it.
					const shell = await shellAt(connections.value, entry.place, entry.machine, ctx).catch(async () => {
						const { info } = await ctx.get(Workspace, { workspace: PI_WORKSPACE });
						const { workspace } = await until(info, () => true, ctx);
						return shellAt(connections.value, workspace, entry.machine, ctx);
					});
					await removeWorktree(shell, entry);
					await kept.change((all) => {
						all.entries = all.entries.filter((each) => each.session !== session);
					}, ctx);
					return null;
				}),
		};
	});

	host.serve(
		Worktrees,
		(_params, principal, _admitted, self) => {
			const store = self.get(Store, {});
			const runtime = self.registry(ServerRuntime);
			const connections = self.registry(MachineConnections);

			/** Works as the server: only owners get here. */
			const asServer = <T>(context: Context, work: (root: Root) => Promise<T>) =>
				inTurn(() => runtime.value.host.root(work, context));
			const at = async <T>(
				session: SessionId,
				context: Context,
				work: (shell: Shell, entry: Entry, root: Root) => Promise<T>,
			) =>
				asServer(context, async (root) => {
					const entry = store.entries.value.find((each) => each.session === session);
					if (entry === undefined) throw refused("notHere");
					return work(await shellAt(connections.value, entry.place, entry.machine, root), entry, root);
				});

			/**
			 * Deletes the worktrees of a repository's removed sessions, and of archived ones without work of their own: in
			 * a turn after this one, so a start doesn't wait for it. The page may be gone by then, so it holds its own.
			 */
			const sweepLater = (place: WorkspaceId, machine: MachineId, repository: string) => {
				const { host } = runtime.value;
				const keep = connections.value;
				const work = async (root: Root) => {
					const store = await root.get(Store, {});
					const entries = await until(store.entries, () => true, root);
					const here = entries.filter((entry) => entry.machine === machine && entry.root === repository);
					const shell = await shellAt(keep, place, machine, root);
					const things = await root.get(Things, {});
					const known = await things.archivedOf({ workspaces: here.map(({ session }) => session) }, root);
					for (const entry of here) {
						const session = known.find(({ workspace }) => workspace === entry.session);
						if (session !== undefined && (!session.archived || hasOwnWork(await stateOf(shell, entry)))) continue;
						await removeWorktree(shell, entry);
						await store.drop({ session: entry.session }, root);
					}
				};
				inTurn(() => host.root(work, BACKGROUND_CONTEXT)).catch((error: unknown) =>
					reportError("kht6163.worktrees: deleting worktrees of archived sessions", error, BACKGROUND_CONTEXT),
				);
			};

			return {
				sessions: self.derive([store.entries], ([entries]) => entries.map(({ session }) => session)),
				start: ({ place, name }, context) =>
					asServer(context, async (root) => {
						if (principal.kind !== "person") throw refused("notHere");
						const { location } = await nearestDefaults(place, root);
						if (location?.kind !== "folder") throw refused("noFolder");
						const { machine, folder } = location.location;
						const shell = await shellAt(connections.value, place, machine, root);
						const repository = await repositoryOf(shell, folder);
						if (repository === undefined) throw refused("notGit");
						if (!(await hasCommit(shell, repository.root))) throw refused("noCommit");
						const worktree = await addWorktree(shell, repository.root, branchNow());
						try {
							const works = [worktree.folder, repository.below].filter((each) => each !== "").join("/");
							const { workspace } = await makeWorkspace(
								await root.get(Things, {}),
								SessionWorkspace,
								{
									workspace: place,
									name,
									input: {
										location: { kind: "folder", location: { machine, folder: works as FolderPath } },
										nameFromFirstMessage: true,
									},
									by: { kind: "person", person: principal.person },
								},
								root,
							);
							const session = sessionOf(workspace);
							await store.put({ session, place, machine, ...worktree }, root);
							// After it, so none gets the folder of one just deleted.
							sweepLater(place, machine, repository.root);
							return { session };
						} catch (error) {
							await removeWorktree(shell, worktree);
							throw error;
						}
					}),
				look: ({ session }, context) => at(session, context, (shell, entry) => stateOf(shell, entry)),
				merge: ({ session }, context) => at(session, context, (shell, entry) => merge(shell, entry)),
				losing: ({ workspace }, context) =>
					asServer(context, async (root) => {
						const all: State[] = [];
						for (const entry of store.entries.value) {
							if (entry.session !== workspace && !(await isIn(entry.place, workspace, root))) continue;
							const state = await stateOf(
								await shellAt(connections.value, entry.place, entry.machine, root),
								entry,
							);
							if (hasOwnWork(state)) all.push(state);
						}
						return all;
					}),
				// Not in turn: its worktree goes in a turn of its own (`SessionRemoved`).
				remove: ({ session }, context) =>
					runtime.value.host.root(async (root) => {
						const { info } = await root.get(Workspace, { workspace: session });
						const { kind, parent: place } = await until(info, () => true, root);
						if (kind !== SessionWorkspace.name || place === null) throw refused("notHere");
						const above = withTicks(await root.get(Workspace, { workspace: place }), "move");
						if (above === undefined) throw refused("notHere");
						await above.removeWorkspace({ workspace: session }, root);
						return { place };
					}, context),
				close: ({ session, discard }, context) =>
					at(session, context, async (shell, entry, root) => {
						if (!discard && hasOwnWork(await stateOf(shell, entry))) return { kind: "unmerged" };
						// Its agent first: nothing writes in a folder that goes.
						const place = withTicks(await root.get(Workspace, { workspace: entry.place }), "move");
						await place?.archiveWorkspace({ workspace: session, archived: true }, root);
						const kept = await removeWorktree(shell, entry);
						await store.drop({ session }, root);
						return { kind: "closed", kept, place: entry.place };
					}),
			};
		},
		{ admit: admitOwner },
	);
});
