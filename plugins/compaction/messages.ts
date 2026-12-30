import { formatNumber } from "@earendil-works/pi-roam/v1";
import { compactionPlugin } from "./plugin.ts";

export const messages = compactionPlugin.messages({
	en: {
		title: "Early compaction",
		tickRead: "See the limits",
		tickUse: "Follow the limits",
		tickEdit: "Change the limits",
		note: "Applies to every session on this Pi, from its next request. Smaller models that compact earlier anyway keep Pi Roam's limits.",
		startAt: "Start compacting at",
		startAtLine: "The summary is made in the background while the agent works on.",
		room: "Room before waiting",
		roomLine: (tokens: number) => `Above ${formatNumber(tokens)} tokens the agent waits for the summary.`,
		roomOff: "Not used with Pi Roam's default.",
		piDefault: "Pi Roam's default",
		tokens: (tokens: number) => `${formatNumber(tokens)} tokens`,
	},
	ko: {
		title: "조기 압축",
		tickRead: "압축 기준 보기",
		tickUse: "압축 기준 적용",
		tickEdit: "압축 기준 변경",
		note: "이 Pi의 모든 세션에 다음 요청부터 적용됩니다. 원래 더 일찍 압축하는 작은 모델은 Pi Roam 기본값을 그대로 씁니다.",
		startAt: "압축 시작",
		startAtLine: "에이전트가 작업하는 동안 백그라운드에서 요약합니다.",
		room: "대기 전 여유",
		roomLine: (tokens: number) => `${formatNumber(tokens)}토큰을 넘으면 요약이 끝날 때까지 기다립니다.`,
		roomOff: "Pi Roam 기본값에서는 쓰지 않습니다.",
		piDefault: "Pi Roam 기본값",
		tokens: (tokens: number) => `${formatNumber(tokens)}토큰`,
	},
});
