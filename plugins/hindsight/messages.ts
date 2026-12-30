import { hindsightPlugin } from "./plugin.ts";

export const messages = hindsightPlugin.messages({
	en: {
		title: "Hindsight",
		tickRead: "See the connection",
		tickUse: "Remember with Hindsight",
		tickEdit: "Manage",
		note: "Sessions remember their project: what past sessions decided reaches the agent, and each session is saved. The memory and its settings (~/.hindsight/coding-agent.json) are those of the Hindsight installed on this machine, shared with the pi command line.",
		scope: "Not for sessions without a project folder, nor on another machine.",
		hidden: "Disabled here: sessions here and below neither read nor save memories.",
		server: "Server",
		checking: "Checking…",
		missing: "Not installed on this machine",
		offline: (server: string) => `${server} doesn't answer`,
		ready: (server: string) => `Connected to ${server}`,
		install: "Install it in a terminal, then open a new session:",
	},
	ko: {
		title: "Hindsight",
		tickRead: "연결 상태 보기",
		tickUse: "Hindsight로 기억하기",
		tickEdit: "관리",
		note: "세션이 프로젝트를 기억합니다. 지난 세션에서 정한 내용을 에이전트에게 알려 주고, 세션마다 대화를 저장합니다. 메모리와 설정(~/.hindsight/coding-agent.json)은 이 머신에 설치된 Hindsight의 것이며, 터미널의 pi와 함께 씁니다.",
		scope: "프로젝트 폴더가 없는 세션과 다른 머신에서 작업하는 세션에는 적용되지 않습니다.",
		hidden: "여기서 비활성화됨: 여기와 그 아래 세션은 메모리를 읽거나 저장하지 않습니다.",
		server: "서버",
		checking: "확인 중…",
		missing: "이 머신에 설치되어 있지 않음",
		offline: (server: string) => `${server} 응답 없음`,
		ready: (server: string) => `${server}에 연결됨`,
		install: "터미널에서 설치한 뒤 새 세션을 여세요:",
	},
});
