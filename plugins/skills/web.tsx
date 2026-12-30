import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import type { MentionTypeName } from "@earendil-works/pi-roam/v1/mentions";
import { pageHold } from "@earendil-works/pi-roam/v1/web";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { messages } from "./messages.ts";
import { skillsPlugin } from "./plugin.ts";
import { SkillRowSwitches } from "./switches.tsx";

/** Pi's mention of a skill, which `@` offers: `/` offers the same one, so a pick is the same chip. */
const PI_SKILL = "pi.prompt.skill" as MentionTypeName;

export default defineFacet((_host, self) => {
	composerPart(self, {
		slot: "suggestions",
		part: skillsPlugin.id("skills"),
		// Pi's own for `/` (templates, `/compact`): another one would be left out.
		trigger: { character: "/", position: "start" },
		completes: { kind: "mentions", types: [PI_SKILL] },
	});
	pageHold(self, SkillRowSwitches);
	self.contribute(Translations, messages.translations);
});
