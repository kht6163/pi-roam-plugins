// The one VS Code of this Pi, for its owners only: whoever opens it has a terminal on the machine. Data only: every
// facet imports it.
import { bool, lit, method, nul, obj, Problem, Server, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { vscodePlugin } from "./plugin.ts";

export const Status = union([
	obj({ kind: lit("off") }),
	obj({ kind: lit("starting") }),
	obj({ kind: lit("failed"), problem: Problem }),
	obj({
		kind: lit("ready"),
		/** The secret every address carries once. */
		token: str(),
		/** The address on this device. */
		local: str(),
		/** The private forward's address (Radius); `null`: none now, `problem` says why when known. */
		remote: union([str(), nul()]),
		problem: union([Problem, nul()]),
	}),
]);
export type Status = Static<typeof Status>;
export type Ready = Extract<Status, { kind: "ready" }>;

/** An address of the owner's own (Tailscale, a reverse proxy) reaching the port; `""`: none. */
export const Address = str({ max: 300 });

export const VsCode = vscodePlugin.remote("editor", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		on: bool(),
		address: Address,
		status: Status,
		/** This device's machine id: only its folders open here. */
		device: str(),
	},
	methods: {
		/** Switches VS Code on or off; on, it starts with the Pi. */
		setOn: method(obj({ on: bool() })),
		setAddress: method(obj({ address: Address })),
	},
});
