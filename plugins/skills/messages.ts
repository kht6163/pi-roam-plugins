import { skillsPlugin } from "./plugin.ts";

export const messages = skillsPlugin.messages({
	en: {
		use: (skill: string) => `Let the agent use ${skill} by itself`,
		hint: "Off: the agent isn't told of it. You can still pick it with / or @.",
	},
	ko: {
		use: (skill: string) => `에이전트가 ${skill} 스킬을 스스로 쓰게 하기`,
		hint: "끄면 에이전트에게 알려 주지 않습니다. /나 @로 직접 고르면 그때는 씁니다.",
	},
});
