import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { PiSettings } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { mcpManager } from "./plugin.ts";
import { McpSettingRow } from "./settings.tsx";

export default defineFacet((_host, self) => {
	self.contribute(PiSettings, [
		{ slot: "this-pi", part: mcpManager.id("settings"), order: 41, component: McpSettingRow },
	]);
	self.contribute(Translations, messages.translations);
});
