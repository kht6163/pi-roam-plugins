import { defineFacet } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { AdvisorKind, Settings } from "./contract.ts";
import { advisorPlugin } from "./plugin.ts";

/** Sessions that are gone stay in the list; the oldest leave it. */
const SESSIONS_MAX = 1_000;

const Stored = advisorPlugin.thingValue(AdvisorKind, "settings", {
	version: 1,
	schema: Settings,
	empty: { everywhere: false, model: null, sessions: [] },
});

export default defineFacet((host) => {
	thingServer(host, AdvisorKind, {
		values: [Stored],
		implement: ({ thing, self }) => {
			const settings = Stored.at(self, thing);
			return {
				settings: () => settings.value,
				setEverywhere: ({ on }, ctx) => settings.update((now) => ({ ...now, everywhere: on }), ctx),
				setModel: ({ model }, ctx) => settings.update((now) => ({ ...now, model }), ctx),
				setSession: ({ session, on }, ctx) =>
					settings.update(
						(now) => ({
							...now,
							sessions: [...now.sessions.filter((one) => one.session !== session), { session, on }].slice(
								-SESSIONS_MAX,
							),
						}),
						ctx,
					),
			};
		},
	});
});
