// The global AGENTS.md of the machine this Pi runs on, which every session's agent gets. Data only: every facet
// imports it.
import { arr, method, nul, obj, oneOf, Server, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { agentsMd } from "./plugin.ts";

const Text = str({ max: 1_000_000 });

/** A file, its path as a person writes it (`~/…`). */
export const TextFile = obj({ path: str(), text: str() });
export type TextFile = Static<typeof TextFile>;

export const Look = obj({
	/** The one Pi reads; without one, the one a save makes, its text empty. */
	file: TextFile,
	/** The global files of other agents on this machine, which Pi doesn't read. */
	others: arr(TextFile),
});
export type Look = Static<typeof Look>;

/** For the page, owners only. */
export const GlobalFile = agentsMd.remote("global-file", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	/** `null` until it was read. */
	state: { look: union([Look, nul()]) },
	methods: {
		/** Writes `text`, unless the file has another text than `before` by now. */
		save: method(obj({ text: Text, before: str() }), oneOf("saved", "changed")),
	},
});
