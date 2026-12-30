import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CodeIcon, PiSettings, plugin } from "@earendil-works/pi-roam/v1/web";
import { SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { messages } from "./messages.ts";
import { VsCodePane } from "./pane.tsx";
import { vscodePlugin } from "./plugin.ts";
import { VsCodeSettingRow } from "./settings.tsx";

const Pane = plugin(vscodePlugin.name).sidePart<undefined>("pane");

export default defineFacet((_host, self) => {
	self.contribute(PiSettings, [
		{ slot: "this-pi", part: vscodePlugin.id("settings"), order: 40, component: VsCodeSettingRow },
	]);
	self.contribute(SessionParts, [
		sidePart({
			token: Pane,
			title: messages.message("title"),
			icon: CodeIcon,
			component: VsCodePane,
			// Loading VS Code again takes seconds and loses where the person was.
			keepMounted: true,
		}),
	]);
	self.contribute(Translations, messages.translations);
});
