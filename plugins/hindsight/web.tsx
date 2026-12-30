import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { HistoryIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";
import { HindsightKind, Notice } from "./contract.ts";
import { messages } from "./messages.ts";
import { NoticeLines } from "./notice.tsx";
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
	entryRenderer(self, Notice, ({ entry }) => <NoticeLines text={entry.data.text} />);
	self.contribute(Translations, messages.translations);
});
