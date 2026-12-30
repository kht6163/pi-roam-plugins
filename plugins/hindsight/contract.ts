// Hindsight for the sessions at and below its place: one in Pi, hidden where a place wants no memory. Data only: every
// facet imports it.
import {
	admin,
	bool,
	editor,
	lit,
	method,
	obj,
	oneOf,
	opt,
	Server,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { hindsightPlugin } from "./plugin.ts";

export const Status = union([
	obj({ kind: lit("checking") }),
	/** Hindsight's own plugin for coding agents is not on this machine. */
	obj({ kind: lit("missing") }),
	obj({ kind: lit("offline"), server: str() }),
	/** The server wants an API key, or another one. */
	obj({ kind: lit("denied"), server: str() }),
	obj({ kind: lit("ready"), server: str() }),
]);
export type Status = Static<typeof Status>;

export const HindsightKind = hindsightPlugin.thing("memory", {
	version: 1,
	state: {
		status: Status,
		/** This device's machine id: only sessions working there have memory. */
		device: str(),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["status"], atLeast: viewer },
		use: { label: messages.message("tickUse"), for: "agents", gives: ["device"], atLeast: viewer },
		edit: { label: messages.message("tickEdit"), gives: ["read"], atLeast: { people: editor, agents: admin } },
	},
	seed: { name: "Hindsight", input: {} },
});

/** Where the memory lives, by Hindsight's own names; `daemon` is only ever set up by Hindsight's installer. */
export const Place = obj({ mode: oneOf("cloud", "self-hosted", "daemon"), address: str(), hasKey: bool() });
export type Place = Static<typeof Place>;

export const Connect = obj({
	mode: oneOf("cloud", "self-hosted"),
	/** Of an own server. */
	address: opt(str({ max: 2_000 })),
	/** Absent: the one kept for this server, if any. */
	key: opt(str({ max: 4_096 })),
});
export type Connect = Static<typeof Connect>;

/** How a connection went; all but `connected` changed nothing. */
export const Connected = oneOf("connected", "badAddress", "refused", "noAnswer", "badFile");
export type Connected = Static<typeof Connected>;

/** For the page, owners only: the server of every coding agent on this machine. A key goes in, never out. */
export const HindsightServer = hindsightPlugin.remote("server", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { place: Place },
	methods: { connect: method(Connect, Connected) },
});

/** What Hindsight tells people in a session, as pi shows its notices. */
export const Notice = hindsightPlugin.entry<{ text: string }>("notice");
