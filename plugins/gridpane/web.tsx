import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, componentOf, HostedView } from "@earendil-works/pi-roam/v1/web";
import { HostedViewWithTabs } from "./hosted-view.tsx";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(HostedView, HostedViewWithTabs, { replaces: true })]);
	self.contribute(Translations, messages.translations);
});
