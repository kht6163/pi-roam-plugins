import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { ChatBubbleIcon, RowNote, requestForm, thingPage, useMessages } from "@earendil-works/pi-roam/v1/web";
import { toolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { ASK, AskKind, AskQuestions } from "./contract.ts";
import { QuestionsForm, QuestionsTitle } from "./form.tsx";
import { messages } from "./messages.ts";

function AskSettings() {
	const { t } = useMessages(messages);
	return (
		<>
			<RowNote>{t("note")}</RowNote>
			<RowNote>{t("instead")}</RowNote>
		</>
	);
}

export default defineFacet((_host, self) => {
	thingPage(self, AskKind, {
		title: messages.message("title"),
		icon: ChatBubbleIcon,
		views: [],
		configuration: true,
		settings: { component: AskSettings, read: [] },
		hiddenLine: messages.message("hidden"),
	});
	requestForm(self, AskQuestions, QuestionsForm, {
		title: messages.message("title"),
		description: QuestionsTitle,
		icon: ChatBubbleIcon,
		keepDraft: true,
	});
	toolCard(self, ASK, {
		describe: () => ({ kind: "tool", verb: messages.message("asked") }),
		running: () => ({ kind: "tool", verb: messages.message("asking") }),
		summary: (count, place) => ({ message: messages.message("askedTimes", count, place), count }),
		input: () => null,
	});
	self.contribute(Translations, messages.translations);
});
