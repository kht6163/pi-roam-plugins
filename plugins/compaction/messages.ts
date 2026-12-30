import { formatNumber } from "@earendil-works/pi-roam/v1";
import { compactionPlugin } from "./plugin.ts";

export const messages = compactionPlugin.messages({
	en: {
		title: "Early compaction",
		tickRead: "See the limits",
		tickUse: "Follow the limits",
		tickEdit: "Change the limits",
		note: "Applies to every session on this Pi, from its next request. A model Pi Roam compacts earlier anyway keeps Pi Roam's limits.",
		startAt: "Start compacting at (all models)",
		startAtLine: "The summary is made in the background while the agent works on.",
		room: "Room before waiting",
		roomLine: "Once the context grows this far past the start, the agent waits for the summary.",
		modelsHeading: "By model",
		modelsLoading: "Loading the models…",
		noModels: "No models are offered yet.",
		sameAsAll: "Same as all models",
		startsAt: (tokens: number) => `Starts at ${formatNumber(tokens)} tokens.`,
		piStartsAt: (tokens: number, window: number) =>
			`Starts at ${formatNumber(tokens)} tokens: Pi Roam's default for its ${formatNumber(window)} token window.`,
		notOffered: "No provider offers this model now.",
		custom: "Custom…",
		customLabel: "Custom number of tokens",
		customLine: (min: number, max: number) => `${formatNumber(min)} to ${formatNumber(max)}, such as 350000 or 350K.`,
		outOfRange: (min: number, max: number) =>
			`Enter a number of tokens from ${formatNumber(min)} to ${formatNumber(max)}.`,
		save: "Save",
		piDefault: "Pi Roam's default",
		tokens: (tokens: number) => `${formatNumber(tokens)} tokens`,
	},
	ko: {
		title: "조기 압축",
		tickRead: "압축 기준 보기",
		tickUse: "압축 기준 적용",
		tickEdit: "압축 기준 변경",
		note: "이 Pi의 모든 세션에 다음 요청부터 적용됩니다. Pi Roam이 원래 더 일찍 압축하는 모델은 Pi Roam 기본값을 그대로 씁니다.",
		startAt: "압축 시작 (모든 모델)",
		startAtLine: "에이전트가 작업하는 동안 백그라운드에서 요약합니다.",
		room: "대기 전 여유",
		roomLine: "시작 지점보다 이만큼 더 커지면 요약이 끝날 때까지 기다립니다.",
		modelsHeading: "모델별 설정",
		modelsLoading: "모델을 불러오는 중…",
		noModels: "아직 쓸 수 있는 모델이 없습니다.",
		sameAsAll: "모든 모델과 같게",
		startsAt: (tokens: number) => `${formatNumber(tokens)}토큰에서 시작합니다.`,
		piStartsAt: (tokens: number, window: number) =>
			`${formatNumber(tokens)}토큰에서 시작합니다. 창이 ${formatNumber(window)}토큰인 모델의 Pi Roam 기본값입니다.`,
		notOffered: "지금은 이 모델을 제공하는 공급자가 없습니다.",
		custom: "직접 입력…",
		customLabel: "토큰 수 직접 입력",
		customLine: (min: number, max: number) =>
			`${formatNumber(min)}~${formatNumber(max)}. 350000, 350K, 35만처럼 입력합니다.`,
		outOfRange: (min: number, max: number) =>
			`${formatNumber(min)}에서 ${formatNumber(max)} 사이의 토큰 수를 입력하세요.`,
		save: "저장",
		piDefault: "Pi Roam 기본값",
		tokens: (tokens: number) => `${formatNumber(tokens)}토큰`,
	},
});
