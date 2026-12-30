import { defineFacet } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { CompactionKind, LimitsSchema } from "./contract.ts";
import { compactionPlugin } from "./plugin.ts";
import { DEFAULT_LIMITS } from "./policy.ts";

const StoredLimits = compactionPlugin.thingValue(CompactionKind, "limits", {
	version: 1,
	schema: LimitsSchema,
	empty: { ...DEFAULT_LIMITS },
});

export default defineFacet((host) => {
	thingServer(host, CompactionKind, {
		values: [StoredLimits],
		implement: ({ thing, self }) => {
			const limits = StoredLimits.at(self, thing);
			return {
				limits: () => limits.value,
				configure: ({ startAt, room }, ctx) =>
					limits.update((now) => ({ startAt: startAt ?? now.startAt, room: room ?? now.room }), ctx),
			};
		},
	});
});
