import { Text } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { HistoryIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";
import { HindsightKind, Notice } from "./contract.ts";
import { messages } from "./messages.ts";
import { HindsightSettings, SETTINGS_READ } from "./settings.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, HindsightKind, {
		title: messages.message("title"),
		icon: HistoryIcon,
		views: [],
		configuration: true,
		settings: { component: HindsightSettings, read: SETTINGS_READ },
		hiddenLine: messages.message("hidden"),
	});
	entryRenderer(self, Notice, ({ entry }) => (
		<Text color="muted" data-hindsight-notice="">
			{entry.data.text}
		</Text>
	));
	self.contribute(Translations, messages.translations);
});
