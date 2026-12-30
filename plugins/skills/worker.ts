// On a session's worker: Pi's section of skills, rendered anew before each request, loses the ones switched off.
import { contribute, defineFacet, type Reference, sleep, until, untilAborted } from "@earendil-works/pi-roam/v1";
import { defineExtension, WorkerRuntime, wrapSection } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { SkillsOff } from "./contract.ts";
import { skillsPlugin } from "./plugin.ts";
import { withoutSkills } from "./prompt.ts";

/** A request waits at most this long for the first answer; without one every skill is offered, as Pi does. */
const READY_MS = 2_000;

export default defineFacet((host) => {
	contribute(host, skillsPlugin.id("prompt"), (self) => {
		const runtime = self.registry(WorkerRuntime);
		let held: Reference<typeof SkillsOff> | undefined;
		self.onLive(async (ctx) => {
			held = runtime.value.host.hold(SkillsOff, {}, ctx);
			try {
				await untilAborted(ctx);
			} finally {
				held.release();
			}
		});
		self.contribute(HarnessPlugins, [
			defineExtension({
				name: skillsPlugin.id("switches"),
				wraps: [
					wrapSection("skills", (section) => ({
						...section,
						render: async (input, context) => {
							const text = await section.render(input, context);
							if (text === undefined || held === undefined) return text;
							const { state, off } = held;
							if (state.value.kind === "loading")
								await Promise.race([
									until(state, ({ kind }) => kind !== "loading", context),
									sleep(READY_MS, context),
								]);
							return withoutSkills(text, off.value ?? []);
						},
					})),
				],
			}),
		]);
	});
});
