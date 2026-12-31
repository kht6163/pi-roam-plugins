import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { PiSettings, PlugConnectIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { DirectKind } from "./contract.ts";
import { DirectSettings } from "./direct-settings.tsx";
import { messages } from "./messages.ts";
import { mcpManager } from "./plugin.ts";
import { McpSettingRow } from "./settings.tsx";

export default defineFacet((_host, self) => {
	self.contribute(PiSettings, [
		{ slot: "this-pi", part: mcpManager.id("settings"), order: 41, component: McpSettingRow },
	]);
	thingPage(self, DirectKind, {
		title: messages.message("directTitle"),
		icon: PlugConnectIcon,
		views: [],
		configuration: true,
		settings: { component: DirectSettings },
	});
	self.contribute(Translations, messages.translations);
});
