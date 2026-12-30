import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { ComputerIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { ComputerKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { ComputerSettings, SETTINGS_READ } from "./settings.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, ComputerKind, {
		title: messages.message("title"),
		icon: ComputerIcon,
		views: [],
		configuration: true,
		settings: { component: ComputerSettings, read: SETTINGS_READ },
		hiddenLine: messages.message("hidden"),
	});
	self.contribute(Translations, messages.translations);
});
