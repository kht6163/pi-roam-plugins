// The advisor's settings: one thing in Pi, for the sessions that have it on. Data only: every facet imports it.
import {
	admin,
	arr,
	bool,
	editor,
	method,
	nul,
	obj,
	oneOf,
	SessionId,
	type Static,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { messages } from "./messages.ts";
import { advisorPlugin } from "./plugin.ts";

const Model = union([ModelChoice, nul()]);

export const Settings = obj({
	/** For the sessions that say nothing themselves. */
	everywhere: bool(),
	/** `null`: the model of the agent it checks. */
	model: Model,
	/** The sessions that say so themselves, the last changed last. */
	sessions: arr(obj({ session: SessionId, on: bool() })),
});
export type Settings = Static<typeof Settings>;

export const isOn = ({ everywhere, sessions }: Settings, session: SessionId): boolean =>
	sessions.find((one) => one.session === session)?.on ?? everywhere;

export const AdvisorKind = advisorPlugin.thing("advisor", {
	version: 1,
	state: { settings: Settings },
	methods: {
		setEverywhere: method(obj({ on: bool() })),
		setModel: method(obj({ model: Model })),
		setSession: method(obj({ session: SessionId, on: bool() })),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["settings"], atLeast: viewer },
		use: { label: messages.message("tickUse"), for: "agents", gives: ["read"], atLeast: viewer },
		edit: {
			label: messages.message("tickEdit"),
			gives: ["read", "setEverywhere", "setModel", "setSession"],
			atLeast: { people: editor, agents: admin },
		},
	},
	seed: { name: "Advisor", input: {} },
});

/** `blocker`: wrong as it is. `concern`: likely a problem. */
export const SEVERITIES = ["blocker", "concern"] as const;
export const Severity = oneOf(...SEVERITIES);

export type Note = { readonly severity: Static<typeof Severity>; readonly text: string };

/** How a check went, as the conversation shows it; `failed`: it couldn't be made, in the provider's words. */
export type Advice = { readonly model: string; readonly notes: readonly Note[]; readonly failed?: string };

export const Advised = advisorPlugin.entry<{
	model: string;
	notes: { severity: Note["severity"]; text: string }[];
	failed?: string;
}>("advice");
