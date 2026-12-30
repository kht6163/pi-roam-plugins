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
import { AttemptId } from "@earendil-works/pi-roam/v1/auth";
import { mcpManager } from "./plugin.ts";

/** What its tools' names start with, `mcp__<name>__`, so no more than such a name may have. */
export const Name = str({ pattern: "^[A-Za-z0-9][A-Za-z0-9_-]{0,29}$" });

export const Transport = union([
	/** A program on this device and its arguments; `folder`: `""` for none of its own. */
	obj({ kind: lit("program"), words: arr(str({ max: 4_096 }), { max: 256 }), folder: str({ max: 4_096 }) }),
	obj({
		kind: lit("address"),
		url: str({ max: 2_048, pattern: "^https?://\\S+$" }),
		/** The name its sign-in (OAuth) knows Pi by; absent: "Pi", and Pi Roam's own sign-in. */
		clientName: opt(str({ min: 1, max: 200 })),
	}),
]);
export type Transport = Static<typeof Transport>;

/** An address with a name of its own for Pi, whose sign-in this plugin does. */
export type Named = { readonly url: string; readonly clientName: string };
export const namedOf = (transport: Transport): Named | undefined =>
	transport.kind === "address" && transport.clientName !== undefined
		? { url: transport.url, clientName: transport.clientName }
		: undefined;

/** Whether header `name` is the one a bearer token goes in. */
export const isAuthorization = (name: string): boolean => name.toLowerCase() === "authorization";

/** The name of that sign-in's flow. */
export const FLOW = mcpManager.id("oauth");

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
	/** Its `Authorization` header is `Bearer` and a token, which the form has a field for; absent: it isn't, or none. */
	bearer: opt(bool()),
	/** Pi Roam's server; `null`: each session has its own. */
	thing: union([ThingId, nul()]),
	/** The sign-in kept for an address with a `clientName`, by its attempt; absent: none. */
	signIn: opt(AttemptId),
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
export const Saved = oneOf("saved", "nameTaken", "badSecret", "badFile", "headersAndName");
export type Saved = Static<typeof Saved>;

/** For the page, owners only: each server runs a program on this machine, or holds a key. */
export const McpManager = mcpManager.remote("servers", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { servers: arr(Entry) },
	methods: {
		save: method(Draft, Saved),
		remove: method(obj({ id: str() })),
		/** Starts the caller's sign-in at an address with a `clientName`; `signIn` keeps it once it is finished. */
		startSignIn: method(obj({ id: str(), method: str({ max: 100 }) }), AttemptId),
		signIn: method(obj({ id: str(), attempt: AttemptId })),
	},
});
