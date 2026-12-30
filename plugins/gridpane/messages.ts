import { gridPanePlugin } from "./plugin.ts";

export const messages = gridPanePlugin.messages({
	en: {
		title: "Kurowire grid",
		loading: "Loading…",
		choose: "Which grid?",
		none: "No grid reaches this session. Make one in the session's project; a session outside it can't show it.",
	},
	ko: {
		title: "Kurowire 그리드",
		loading: "불러오는 중…",
		choose: "어느 그리드를 열까요?",
		none: "이 세션에서 볼 수 있는 그리드가 없습니다. 세션이 속한 프로젝트에 그리드를 만드세요. 다른 프로젝트의 그리드는 열 수 없습니다.",
	},
});
