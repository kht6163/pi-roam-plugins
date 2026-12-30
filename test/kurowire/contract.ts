import { editor, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { kurowirePlugin } from "./plugin.ts";

export const GridKind = kurowirePlugin.thing("grid", {
	version: 1,
	make: { atLeast: editor },
	appliesOnlyBelow: true,
	ticks: { read: { label: messages.message("look"), gives: [], atLeast: viewer } },
});
