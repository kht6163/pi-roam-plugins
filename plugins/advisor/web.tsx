import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { thingPage, VisibilityIcon } from "@earendil-works/pi-roam/v1/web";
import { composerPart, entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";
import { AdviceLines } from "./advice.tsx";
import { Advised, AdvisorKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { advisorPlugin } from "./plugin.ts";
import { AdvisorButton, AdvisorSettings, SETTINGS_READ } from "./settings.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, AdvisorKind, {
		title: messages.message("title"),
		icon: VisibilityIcon,
		views: [],
		configuration: true,
		settings: { component: AdvisorSettings, read: SETTINGS_READ },
		hiddenLine: messages.message("hidden"),
	});
	composerPart(self, { slot: "footer", part: advisorPlugin.id("switch"), component: AdvisorButton });
	entryRenderer(self, Advised, ({ entry }) => <AdviceLines advice={entry.data} />);
	self.contribute(Translations, messages.translations);
});
