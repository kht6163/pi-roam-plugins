// Hindsight for the sessions at and below its place: one in Pi, hidden where a place wants no memory. Data only: every
// facet imports it.
import { admin, editor, lit, obj, type Static, str, union, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { hindsightPlugin } from "./plugin.ts";

export const Status = union([
	obj({ kind: lit("checking") }),
	/** Hindsight's own plugin for coding agents is not on this machine. */
	obj({ kind: lit("missing") }),
	obj({ kind: lit("offline"), server: str() }),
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
