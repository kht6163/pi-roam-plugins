import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { toolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { messages } from "./messages.ts";
import { FIND, READ, SEND } from "./names.ts";

/** The first line of argument `name`, which is as the model wrote it. */
const line = (name: string) => (call: Parameters<NonNullable<Parameters<typeof toolCard>[2]["description"]>>[0]) => {
	const text = call.args.kind === "object" ? call.args.value[name] : undefined;
	return typeof text === "string" ? text.split("\n", 1)[0]!.trim() || undefined : undefined;
};

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	toolCard(self, FIND, {
		describe: () => ({ kind: "search", verb: messages.message("found") }),
		running: () => ({ kind: "search", verb: messages.message("finding") }),
		description: line("query"),
	});
	toolCard(self, SEND, {
		describe: () => ({ kind: "agent", verb: messages.message("sent") }),
		running: () => ({ kind: "agent", verb: messages.message("sending") }),
		description: line("message"),
	});
	toolCard(self, READ, {
		describe: () => ({ kind: "read", verb: messages.message("read") }),
		running: () => ({ kind: "read", verb: messages.message("reading") }),
	});
});
