// The language servers agents use: one thing in Pi, hidden where a place's agents shall not. Data only: every facet
// imports it.
import { admin, agentTool, bool, editor, method, obj, viewer } from "@earendil-works/pi-roam/v1";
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
