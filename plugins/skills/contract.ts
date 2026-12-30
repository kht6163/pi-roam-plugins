// The skills switched off, by name, for the whole Pi. Data only: every facet imports it.
import { arr, bool, method, obj, Server, SessionId, str } from "@earendil-works/pi-roam/v1";
import { skillsPlugin } from "./plugin.ts";

export const Off = arr(str());

/** For the page, owners only. */
export const SkillSwitches = skillsPlugin.remote("switches", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { off: Off },
	methods: { turn: method(obj({ skill: str({ min: 1, max: 200 }), on: bool() })) },
});

/** For the sessions' workers, to read. */
export const SkillsOff = skillsPlugin.remote("off", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	state: { off: Off },
});
