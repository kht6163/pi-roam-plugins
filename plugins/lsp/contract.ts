// The language servers agents use: one thing in Pi, hidden where a place's agents shall not. Data only: every facet
// imports it.
import {
	admin,
	agentTool,
	arr,
	bool,
	editor,
	int,
	method,
	nul,
	obj,
	oneOf,
	Server,
	type Static,
	str,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { lspPlugin } from "./plugin.ts";

export const CodeKind = lspPlugin.thing("code", {
	version: 1,
	state: {
		/** The agent is told the errors its changes leave. */
		check: bool(),
		/** A server that is missing is installed when an agent first needs it. */
		install: bool(),
	},
	methods: { setCheck: method(obj({ on: bool() })), setInstall: method(obj({ on: bool() })) },
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["check", "install"], atLeast: viewer },
		use: { label: messages.message("tickUse"), for: "agents", gives: ["read"], atLeast: viewer },
		edit: {
			label: messages.message("tickEdit"),
			gives: ["read", "setCheck", "setInstall"],
			atLeast: { people: editor, agents: admin },
		},
	},
	seed: { name: "Code intelligence", input: {} },
});

export const codeTool = (verb: string) => agentTool(CodeKind.name, verb);

export const ServerState = obj({
	language: str(),
	/** Of the one Pi installed; empty: none. */
	version: str(),
	bytes: int(),
	/** The program the person installed themselves; empty: none. */
	elsewhere: str(),
	doing: oneOf("nothing", "installing", "updating", "removing"),
	/** Why the last one failed; empty: it didn't. */
	problem: str(),
});
export type ServerState = Static<typeof ServerState>;

/** The servers on this machine, for the page and owners only: programs are installed. */
export const CodeServers = lspPlugin.remote("servers", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	/** Empty: not looked yet. */
	state: { servers: arr(ServerState) },
	// Each answers as it starts; `doing` says when it is done.
	methods: {
		/** Also brings the newest version of one that is there. */
		install: method(obj({ language: str() }), nul()),
		remove: method(obj({ language: str() }), nul()),
		updateAll: method(obj({}), nul()),
	},
});
