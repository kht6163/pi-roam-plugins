import { gridPanePlugin } from "./plugin.ts";

export const messages = gridPanePlugin.messages({
	en: {
		grid: "Grid",
		add: "Add a view",
		loading: "Loading…",
		gone: "Not available",
		viewsOf: (name: string) => `Work in: ${name}`,
		conversations: "Conversations",
		newSession: "New session",
	},
	ko: {
		grid: "그리드",
		add: "보기 추가",
		loading: "불러오는 중…",
		gone: "사용할 수 없음",
		viewsOf: (name: string) => `작업 위치: ${name}`,
		conversations: "대화",
		newSession: "새 세션",
	},
});
