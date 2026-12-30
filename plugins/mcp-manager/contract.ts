// The MCP servers typed in here. Pi Roam's own MCP servers do the rest (the connection, the sign-in, the tools): each
// one here is such a server, or an entry of the machine's mcp.json where every session is to run its own. Data only:
// every facet imports it.
import {
	arr,
	bool,
	lit,
	method,
	nul,
	obj,
	oneOf,
	opt,
	Server,
	type Static,
	str,
	ThingId,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { mcpManager } from "./plugin.ts";

/** What its tools' names start with, `mcp__<name>__`, so no more than such a name may have. */
export const Name = str({ pattern: "^[A-Za-z0-9][A-Za-z0-9_-]{0,29}$" });

export const Transport = union([
	/** A program on this device and its arguments; `folder`: `""` for none of its own. */
	obj({ kind: lit("program"), words: arr(str({ max: 4_096 }), { max: 256 }), folder: str({ max: 4_096 }) }),
	obj({ kind: lit("address"), url: str({ max: 2_048, pattern: "^https?://\\S+$" }) }),
]);
export type Transport = Static<typeof Transport>;

/** What a server is in both directions. */
const COMMON = {
	name: Name,
	transport: Transport,
	/** A process for each session, not one for all; only for a program, and only in all of Pi. */
	perSession: bool(),
	/** Where its tools are: all of Pi, or a project. */
	place: WorkspaceId,
};

export const Entry = obj({
	...COMMON,
	id: str(),
	/** The names of its environment variables, or of an address's headers. Their values never come out. */
	secrets: arr(str()),
	/** Pi Roam's server; `null`: each session has its own. */
	thing: union([ThingId, nul()]),
});
export type Entry = Static<typeof Entry>;

export const Draft = obj({
	...COMMON,
	/** Absent: a new one. */
	id: opt(str()),
	/** All it is to have; without `value`: the one kept. */
	secrets: arr(obj({ name: str({ min: 1, max: 200 }), value: opt(str({ max: 32_768 })) }), { max: 100 }),
});
export type Draft = Static<typeof Draft>;

/** How saving went; all but `saved` changed nothing. */
export const Saved = oneOf("saved", "nameTaken", "badSecret", "badFile");
export type Saved = Static<typeof Saved>;

/** For the page, owners only: each server runs a program on this machine, or holds a key. */
export const McpManager = mcpManager.remote("servers", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { servers: arr(Entry) },
	methods: { save: method(Draft, Saved), remove: method(obj({ id: str() })) },
});
