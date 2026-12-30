import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { PiSettings } from "@earendil-works/pi-roam/v1/web";
import { GlobalFileRow } from "./editor.tsx";
import { messages } from "./messages.ts";
import { agentsMd } from "./plugin.ts";

export default defineFacet((_host, self) => {
	// In the list that has Pi's own "AGENTS.md files".
	self.contribute(PiSettings, [{ slot: "things", part: agentsMd.id("file"), order: 10, component: GlobalFileRow }]);
	self.contribute(Translations, messages.translations);
});
