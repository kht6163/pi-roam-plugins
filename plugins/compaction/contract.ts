// The settings: one thing in Pi, for every session. Data only: every facet imports it.
import { admin, editor, int, lit, method, obj, opt, type Static, union, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { compactionPlugin } from "./plugin.ts";
import { PI_DEFAULT } from "./policy.ts";

/** At least 50,000: the system prompt, the summary and the 20,000 newest tokens must fit well below it. */
const StartAt = union([lit(PI_DEFAULT), int({ min: 50_000, max: 10_000_000 })]);
const Room = int({ min: 10_000, max: 1_000_000 });

export const LimitsSchema = obj({ startAt: StartAt, room: Room });
export type LimitsValue = Static<typeof LimitsSchema>;

export const CompactionKind = compactionPlugin.thing("settings", {
	version: 1,
	state: { limits: LimitsSchema },
	methods: {
		/** Changes the fields given, keeps the others. */
		configure: method(obj({ startAt: opt(StartAt), room: opt(Room) })),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["limits"], atLeast: viewer },
		use: { label: messages.message("tickUse"), for: "agents", gives: ["read"], atLeast: viewer },
		edit: {
			label: messages.message("tickEdit"),
			gives: ["read", "configure"],
			atLeast: { people: editor, agents: admin },
		},
	},
	seed: { name: "Early compaction", input: {} },
});
