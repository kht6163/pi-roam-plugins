import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { messages } from "./messages.ts";
import { worktrees } from "./plugin.ts";
import { StartSection } from "./start.tsx";
import { WorktreeButton } from "./worktree.tsx";

export default defineFacet((_host, self) => {
	// Right below New: Search is 2.
	self.contribute(CodingRailSections, [
		{ slot: "header", part: worktrees.id("start"), order: 1, component: StartSection },
	]);
	composerPart(self, { slot: "footer", part: worktrees.id("worktree"), component: WorktreeButton });
	self.contribute(Translations, messages.translations);
});
