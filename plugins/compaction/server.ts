import { defineFacet } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { CompactionKind, LimitsSchema } from "./contract.ts";
import { compactionPlugin } from "./plugin.ts";
import { DEFAULT_LIMITS } from "./policy.ts";

const StoredLimits = compactionPlugin.thingValue(CompactionKind, "limits", {
	version: 1,
	schema: LimitsSchema,
	empty: { ...DEFAULT_LIMITS, models: [] },
});

export default defineFacet((host) => {
	thingServer(host, CompactionKind, {
		values: [StoredLimits],
		implement: ({ thing, self }) => {
			const limits = StoredLimits.at(self, thing);
			return {
				limits: () => limits.value,
				configure: ({ startAt, room }, ctx) =>
					limits.update((now) => ({ ...now, startAt: startAt ?? now.startAt, room: room ?? now.room }), ctx),
				setModel: ({ model, startAt }, ctx) =>
					limits.update((now) => {
						const others = now.models.filter((own) => own.model !== model);
						return { ...now, models: startAt === null ? others : [...others, { model, startAt }] };
					}, ctx),
			};
		},
	});
});
