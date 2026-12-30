import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { pageHold } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { SkillRowSwitches } from "./switches.tsx";

export default defineFacet((_host, self) => {
	pageHold(self, SkillRowSwitches);
	self.contribute(Translations, messages.translations);
});
