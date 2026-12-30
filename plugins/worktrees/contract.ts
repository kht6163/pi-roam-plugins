// Sessions started in a git worktree of their own. Only the button here starts one; every other session stays as Pi Roam
// makes it. Data only: every facet imports it.
import {
	admin,
	arr,
	bool,
	int,
	lit,
	method,
	obj,
	Server,
	SessionId,
	type Static,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { worktrees } from "./plugin.ts";

/** How a session's worktree stands against the project's folder, read when asked. */
export const State = obj({
	/** The branch it is on, `""` for none; and the one in the project's folder, which it merges into. */
	branch: str(),
	into: str(),
	/** How many commits the project's branch doesn't have. */
	commits: int(),
	/** Changed and not committed: in the worktree, and in the project's folder. */
	changed: arr(str()),
	changedInProject: arr(str()),
	/** The files a merge would conflict in. */
	conflicts: arr(str()),
	/** Its folder isn't there any more. */
	gone: bool(),
});
export type State = Static<typeof State>;

export const Merged = union([
	obj({ kind: lit("merged"), commit: str() }),
	/** Nothing was changed: `State` says what is in the way. */
	obj({ kind: lit("blocked") }),
	/** Nothing was changed: git refused, in its words. */
	obj({ kind: lit("failed"), said: str() }),
]);
export type Merged = Static<typeof Merged>;

export const Closed = union([
	/** `kept`: the ref with the work that was in no other branch, `""` for none; `place`: the project it was in. */
	obj({ kind: lit("closed"), kept: str(), place: WorkspaceId }),
	/** Nothing was changed: it has work that is nowhere else, and `discard` wasn't given. */
	obj({ kind: lit("unmerged") }),
]);
export type Closed = Static<typeof Closed>;

/**
 * What "+ New" lists beside a session. None is ever made: its row starts a session in a worktree (`MakeElsewhere`), which
 * is a session like any other.
 */
export const StartKind = worktrees.workspace("start", {
	leaf: true,
	make: { atLeast: admin, for: "people" },
	input: obj({}),
});

/** For the page, owners only: it runs git, and a repository's hooks, on the project's machine. */
export const Worktrees = worktrees.remote("sessions", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	/** The sessions with a worktree. */
	state: { sessions: arr(SessionId) },
	methods: {
		/** Makes a worktree of the repository of project `place`, and a session named `name` that works in it. */
		start: method(obj({ place: WorkspaceId, name: str({ min: 1, max: 200 }) }), obj({ session: SessionId })),
		look: method(obj({ session: SessionId }), State),
		merge: method(obj({ session: SessionId }), Merged),
		/** The sessions with work that is nowhere else, among those that go when `workspace`, one or a place, is deleted. */
		losing: method(obj({ workspace: WorkspaceId }), arr(State)),
		/** Deletes a session for good, and so its worktree if it has one; answers the place it was in. */
		remove: method(obj({ session: SessionId }), obj({ place: WorkspaceId })),
		/** Archives the session and deletes its worktree and branch. */
		close: method(obj({ session: SessionId, discard: bool() }), Closed),
	},
});
