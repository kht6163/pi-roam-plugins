import { lspPlugin } from "./plugin.ts";

export const messages = lspPlugin.messages({
	en: {
		title: "Code intelligence",
		tickRead: "See its settings",
		tickUse: "Use language servers",
		tickEdit: "Turn the check on and off",
		note: "Agents use the language servers installed where a session works: to find definitions and uses, to rename in every file, and to see errors right away. It costs no model calls of its own.",
		check: "Tell errors after a change",
		checkLine: "When a file an agent changed has errors, they come with the result of the change.",
		install: "Install what is missing",
		installLine:
			"When an agent needs a language's server and there is none, it is installed where the session works, with npm, go, Homebrew or rustup.",
		byHand: (how: string) => `Install it yourself: ${how}`,
		languages: "Languages",
		languagesLine: "One server per language is enough. A project's own is used first.",
		hidden: "Disabled here: agents here and below use no language servers.",
	},
	ko: {
		title: "코드 분석",
		tickRead: "설정 보기",
		tickUse: "언어 서버 쓰기",
		tickEdit: "오류 알리기 켜고 끄기",
		note: "세션이 일하는 컴퓨터에 설치된 언어 서버로 에이전트가 정의와 쓰인 곳을 찾고, 이름을 모든 파일에서 한 번에 바꾸고, 오류를 바로 압니다. 모델 비용은 따로 들지 않습니다.",
		check: "고친 뒤 오류 알리기",
		checkLine: "에이전트가 고친 파일에 오류가 있으면 수정 결과와 함께 알려 줍니다.",
		install: "없으면 설치하기",
		installLine:
			"에이전트가 처음 쓰는 언어의 서버가 없으면 세션이 일하는 컴퓨터에 자동으로 설치합니다. npm, go, Homebrew, rustup을 씁니다.",
		byHand: (how: string) => `직접 설치: ${how}`,
		languages: "언어",
		languagesLine: "언어마다 하나만 설치되어 있으면 됩니다. 프로젝트에 설치된 것을 먼저 씁니다.",
		hidden: "여기서 비활성화됨: 여기와 그 아래의 에이전트는 언어 서버를 쓰지 않습니다.",
	},
});
