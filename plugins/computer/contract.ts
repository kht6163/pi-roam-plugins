// The computer sessions use: one in Pi, hidden where a place's agents shall not. Data only: every facet imports it.
import {
	admin,
	bool,
	editor,
	lit,
	method,
	nul,
	obj,
	oneOf,
	Server,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { computerPlugin } from "./plugin.ts";

/** The first Cua Driver whose three tools (`apps`, `computer`, `browser`) all work. */
export const OLDEST = "0.89.0";

export const Status = union([
	obj({ kind: lit("checking") }),
	obj({ kind: lit("missing") }),
	obj({ kind: lit("old"), version: str() }),
	/** It is there, but doesn't say what tools it has. */
	obj({ kind: lit("broken"), version: str() }),
	obj({ kind: lit("ready"), version: str() }),
]);
export type Status = Static<typeof Status>;

/**
 * What a session starts and offers; `tools`: `DriverTool[]` as JSON, `[]` while there is no driver to use; `known`: the
 * driver was looked for.
 */
export const Driver = obj({ known: bool(), command: str(), version: str(), tools: str() });
export type Driver = Static<typeof Driver>;

export type DriverTool = { readonly name: string; readonly description: string; readonly inputSchema: object };

export const ComputerKind = computerPlugin.thing("computer", {
	version: 1,
	state: {
		status: Status,
		driver: Driver,
		/** This device's machine id: only sessions working there use it. */
		device: str(),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["status"], atLeast: viewer },
		use: { label: messages.message("tickUse"), for: "agents", gives: ["driver", "device"], atLeast: viewer },
		edit: { label: messages.message("tickEdit"), gives: ["read"], atLeast: { people: editor, agents: admin } },
	},
	seed: { name: "Computer use", input: {} },
});

/** What macOS lets the driver do; `unknown`: the driver isn't running to say so, `free`: no macOS. */
export const Permissions = oneOf("unknown", "needed", "granted", "free");
export type Permissions = Static<typeof Permissions>;

export const Doing = oneOf("nothing", "installing", "allowing");
export type Doing = Static<typeof Doing>;

/** For the page, owners only: programs started on this machine. */
export const ComputerSetup = computerPlugin.remote("setup", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		permissions: Permissions,
		canInstall: bool(),
		doing: Doing,
		/** Why the last one failed; empty: it didn't. */
		problem: str(),
	},
	methods: {
		/** Installs or updates the driver; both answer as they start, `doing` says when they are done. */
		install: method(obj({}), nul()),
		/** Has macOS ask for the driver's permissions. */
		allow: method(obj({}), nul()),
	},
});
