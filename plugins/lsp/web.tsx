import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CodeIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { CodeKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { CodeSettings, SETTINGS_READ } from "./settings.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, CodeKind, {
		title: messages.message("title"),
		icon: CodeIcon,
		views: [],
		configuration: true,
		settings: { component: CodeSettings, read: SETTINGS_READ },
		hiddenLine: messages.message("hidden"),
	});
	self.contribute(Translations, messages.translations);
});
