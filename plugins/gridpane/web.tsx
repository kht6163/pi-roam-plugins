import { defineFacet, type ThingId, Translations } from "@earendil-works/pi-roam/v1";
import { plugin, ViewColumn2Icon } from "@earendil-works/pi-roam/v1/web";
import { SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { messages } from "./messages.ts";
import { GridPane, gridRoute } from "./pane.tsx";
import { gridPanePlugin } from "./plugin.ts";

const Pane = plugin(gridPanePlugin.name).sidePart<ThingId | undefined>("grid");

export default defineFacet((_host, self) => {
	self.contribute(SessionParts, [
		sidePart({
			token: Pane,
			title: messages.message("title"),
			icon: ViewColumn2Icon,
			component: GridPane,
			route: gridRoute,
			// Drawn again it would load every conversation of the grid anew.
			keepMounted: true,
		}),
	]);
	self.contribute(Translations, messages.translations);
});
