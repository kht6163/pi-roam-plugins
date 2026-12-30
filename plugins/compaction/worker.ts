// On a session's worker: the limits and the offered models, as Pi Roam's compaction settings. Pi Roam reads them before
// each request, so a change holds from a running agent's next step.
import {
	BACKGROUND_CONTEXT,
	contribute,
	defineFacet,
	reportError,
	sleep,
	until,
	withCancel,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import { againWhen, HarnessSettings, type RunSettings, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { CompactionKind } from "./contract.ts";
import { compactionPlugin } from "./plugin.ts";
import { DEFAULT_LIMITS, type Limits, overridesFor, type SizedModel } from "./policy.ts";

/** A request waits at most this long for the models; until they are there Pi Roam's own limits hold. */
const READY_MS = 2_000;

export default defineFacet((host) => {
	contribute(host, compactionPlugin.id("limits"), (self) => {
		const offered = self.writable<ReadonlyMap<string, readonly SizedModel[]>>(new Map());
		let limits: Limits = DEFAULT_LIMITS;

		thingHarness(self, CompactionKind, (things) => {
			const use = withTicks(things.at(-1)?.ref, "use");
			limits = use?.limits.value ?? DEFAULT_LIMITS;
			return use === undefined
				? {}
				: { again: againWhen([use.limits], ({ startAt, room }) => `${startAt}/${room}`) };
		});

		thingHarness(self, ModelProvider, (things) => ({
			ready: async (context) => {
				const listed = until(offered, (now) => things.every(({ thing }) => now.has(thing)), context);
				await Promise.race([listed, sleep(READY_MS, context)]);
			},
			// Not for a refresh: `again` is where a part follows live state and hears when to stop.
			again: () => {
				const { context, cancel } = withCancel(BACKGROUND_CONTEXT);
				const ended = () => context.abortSignal?.aborted === true;
				for (const { thing, ref } of things) {
					const follow = async () => {
						const watch = await ref.models.watch(context);
						const take = (rows: readonly SizedModel[]) => {
							if (!ended()) offered.set(new Map(offered.value).set(thing, rows));
						};
						take(watch.value.rows);
						watch.start(async (call) => {
							if (call.kind === "value") take(call.value.rows);
						});
					};
					follow().catch((error: unknown) => {
						if (!ended())
							reportError("early compaction: following a provider's models", error, BACKGROUND_CONTEXT);
					});
				}
				return () => cancel("the providers changed");
			},
		}));

		const settings: RunSettings = {
			compaction: {
				get modelOverrides() {
					return overridesFor(offered.value, limits);
				},
			},
		};
		self.contribute(HarnessSettings, settings);
	});
});
