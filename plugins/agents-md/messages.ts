import { agentsMd } from "./plugin.ts";

export const messages = agentsMd.messages({
	en: {
		title: "Global AGENTS.md",
		none: "None",
		unsaved: "Not saved",
		line: "Every session on this Pi gets this text, from its next request.",
		from: "Start from another agent's file",
		fromLine: "Pi Roam doesn't read these. Pick one to copy its text here; the file itself stays as it is.",
		changed: "The file was changed elsewhere meanwhile. Overwrite replaces that with your text.",
		load: "Load the changed file",
		discard: "Discard",
		save: "Save",
		overwrite: "Overwrite",
		saved: "Saved.",
	},
	ko: {
		title: "전역 AGENTS.md",
		none: "없음",
		unsaved: "저장 안 됨",
		line: "이 Pi의 모든 세션이 다음 요청부터 이 내용을 받습니다.",
		from: "다른 에이전트의 파일에서 가져오기",
		fromLine: "Pi Roam이 읽지 않는 파일입니다. 고르면 내용을 여기로 복사합니다. 원래 파일은 그대로입니다.",
		changed: "그사이 다른 곳에서 파일이 바뀌었습니다. 덮어쓰기를 누르면 지금 쓴 내용으로 바뀝니다.",
		load: "바뀐 파일 불러오기",
		discard: "되돌리기",
		save: "저장",
		overwrite: "덮어쓰기",
		saved: "저장했습니다.",
	},
});
