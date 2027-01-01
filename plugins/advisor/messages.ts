import { advisorPlugin } from "./plugin.ts";

export const messages = advisorPlugin.messages({
	en: {
		title: "Advisor",
		tickRead: "See the advisor's settings",
		tickUse: "Be checked by the advisor",
		tickEdit: "Turn it on and off",
		on: "Advisor on",
		note: "When the agent changed something and is done, another model checks the work once, before it is handed over. What it finds goes to the agent, which fixes it. Each check is a model call of its own, so it costs extra.",
		session: "In this session",
		everywhere: "In every session",
		everywhereLine: "A session can still be turned on or off by itself, with the button below its message field.",
		modelLine:
			"With no model chosen, the one the agent runs on checks its own work. Another model sees more. The model is the same in every session.",
		hidden: "Disabled here: the advisor checks no work here or below.",
		clean: (model: string) => `The advisor (${model}) checked the work and found nothing to fix.`,
		found: (model: string, count: number) =>
			`The advisor (${model}) checked the work and found ${count === 1 ? "1 thing" : `${count} things`} to look at.`,
		failed: (model: string, why: string) => `The advisor (${model}) couldn't check the work: ${why}`,
		blocker: "Must fix",
		concern: "Concern",
	},
	ko: {
		title: "조언자",
		tickRead: "조언자 설정 보기",
		tickUse: "조언자의 검토 받기",
		tickEdit: "켜고 끄기",
		on: "조언자 켜짐",
		note: "에이전트가 무언가를 고치고 작업을 끝내려 할 때, 다른 모델이 한 번 검토합니다. 찾은 문제는 에이전트에게 전달되어 바로 고칩니다. 검토할 때마다 모델을 따로 쓰므로 비용이 더 듭니다.",
		session: "이 세션에서 켜기",
		everywhere: "모든 세션에서 켜기",
		everywhereLine: "입력창 아래 버튼으로 세션마다 따로 켜거나 끌 수 있습니다.",
		modelLine:
			"모델을 고르지 않으면 에이전트와 같은 모델이 검토합니다. 다른 모델을 고르면 놓친 점을 더 잘 찾습니다. 모델은 모든 세션에 함께 적용됩니다.",
		hidden: "여기서 비활성화됨: 여기와 그 아래에서는 조언자가 검토하지 않습니다.",
		clean: (model: string) => `조언자(${model})가 검토했고, 고칠 점을 찾지 못했습니다.`,
		found: (model: string, count: number) => `조언자(${model})가 확인할 점 ${count}개를 찾았습니다.`,
		failed: (model: string, why: string) => `조언자(${model})가 검토하지 못했습니다: ${why}`,
		blocker: "꼭 고칠 것",
		concern: "확인할 것",
	},
});
