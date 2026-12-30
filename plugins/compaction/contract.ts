// The settings: one thing in Pi, for every session. Data only: every facet imports it.
import { admin, arr, editor, int, lit, method, nul, obj, opt, str, union, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { compactionPlugin } from "./plugin.ts";
import { PI_DEFAULT } from "./policy.ts";

/** At least 50,000: the system prompt, the summary and the 20,000 newest tokens must fit well below it. */
export const START_RANGE = { min: 50_000, max: 10_000_000 } as const;
export const ROOM_RANGE = { min: 10_000, max: 1_000_000 } as const;

const StartAt = union([lit(PI_DEFAULT), int(START_RANGE)]);
const Room = int(ROOM_RANGE);

const Model = str({ min: 1, max: 512 });

export const LimitsSchema = obj({
	startAt: StartAt,
	room: Room,
	models: arr(obj({ model: Model, startAt: StartAt })),
});

export const CompactionKind = compactionPlugin.thing("settings", {
	version: 1,
	state: { limits: LimitsSchema },
	methods: {
		/** Changes the fields given, keeps the others. */
		configure: method(obj({ startAt: opt(StartAt), room: opt(Room) })),
		/** Gives one model a start of its own; `null`: back to the one for every model. */
		setModel: method(obj({ model: Model, startAt: union([StartAt, nul()]) })),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["limits"], atLeast: viewer },
		use: { label: messages.message("tickUse"), for: "agents", gives: ["read"], atLeast: viewer },
		edit: {
			label: messages.message("tickEdit"),
			gives: ["read", "configure", "setModel"],
			atLeast: { people: editor, agents: admin },
		},
	},
	seed: { name: "Early compaction", input: {} },
});
