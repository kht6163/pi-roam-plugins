import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { CallSplitIcon, MakeElsewhere, pageHold, Recommended, workspacePage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { StartKind } from "./contract.ts";
import { DeleteWarning } from "./delete.tsx";
import { messages } from "./messages.ts";
import { worktrees } from "./plugin.ts";
import { RailMark } from "./rail-mark.ts";
import { AskedStart, ask, StartSection } from "./start.tsx";
import { WorktreeButton } from "./worktree.tsx";

export default defineFacet((_host, self) => {
	// Right below New: Search is 2.
	self.contribute(CodingRailSections, [
		{ slot: "header", part: worktrees.id("start"), order: 1, component: StartSection },
	]);
	// In a project's "+ New", with what it recommends.
	workspacePage(self, StartKind, { title: messages.message("kind"), icon: CallSplitIcon, views: [] });
	self.contribute(Recommended, [{ place: Project, kinds: [SessionWorkspace, StartKind] }]);
	self.contribute(MakeElsewhere, [{ kind: StartKind.name, open: ask }]);
	pageHold(self, AskedStart);
	pageHold(self, DeleteWarning);
	pageHold(self, RailMark);
	composerPart(self, { slot: "footer", part: worktrees.id("worktree"), component: WorktreeButton });
	self.contribute(Translations, messages.translations);
});
