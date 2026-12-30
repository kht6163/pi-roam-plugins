import {
	allow,
	bool,
	constant,
	contribute,
	defineFacet,
	deny,
	method,
	obj,
	str,
	untilAborted,
} from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { Off, SkillSwitches, SkillsOff } from "./contract.ts";
import { skillsPlugin } from "./plugin.ts";

const Kept = skillsPlugin.document("off", {
	schema: obj({ off: Off }),
	version: 1,
	initial: () => ({ off: [] }),
	persist: true,
	checkpointWhen: () => true,
});

const Store = skillsPlugin.local("store", {
	version: 1,
	params: {},
	members: { off: Off, turn: method(obj({ skill: str(), on: bool() })) },
});

export default defineFacet((host) => {
	host.serve(Store, (_params, self) => {
		const kept = self.document(Kept);
		return {
			off: self.derive([kept], ([now]) => now.off),
			turn: async ({ skill, on }, ctx) => {
				await kept.change((draft) => {
					const others = draft.off.filter((name) => name !== skill);
					draft.off = on ? others : [...others, skill];
				}, ctx);
				return null;
			},
		};
	});
	host.serve(
		SkillSwitches,
		(_params, _principal, _admitted, self) => {
			const store = self.get(Store, {});
			return { off: store.off, turn: (args, ctx) => store.turn(args, ctx) };
		},
		{ admit: admitOwner },
	);
	host.serve(SkillsOff, (_params, _principal, _admitted, self) => ({ off: self.get(Store, {}).off }), {
		admit: (_params, principal) =>
			constant(
				principal.kind === "worker"
					? allow({ session: principal.session })
					: deny("skills: a session's worker only"),
			),
	});
	// Kept for the plugin's life: the choice is there before the first request asks.
	contribute(host, skillsPlugin.id("keep"), (self) => {
		self.get(Store, {});
		self.onLive((ctx) => untilAborted(ctx));
	});
});
