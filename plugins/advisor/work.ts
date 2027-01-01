// What a run did, as the advisor reads it. Pure.
import type { Message } from "@earendil-works/pi-roam/v1/worker";

const PROMPT_MAX = 20_000;
const WORK_MAX = 120_000;
const ARGUMENTS_MAX = 6_000;
const RESULT_MAX = 2_000;

/** `text` with its middle left out past `max`. */
export function cut(text: string, max: number): string {
	if (text.length <= max) return text;
	const half = Math.floor(max / 2);
	return `${text.slice(0, half)}\n[… ${text.length - 2 * half} characters left out …]\n${text.slice(-half)}`;
}

function textOf(content: Message["content"]): string {
	if (typeof content === "string") return content;
	return content.map((part) => (part.type === "text" ? part.text : part.type === "image" ? "[image]" : "")).join("");
}

/** What was said before the run: no calls, no thoughts, the newest of it. */
export function said(messages: readonly Message[]): string {
	const lines = messages.flatMap((message) => {
		if (message.role !== "user" && message.role !== "assistant") return [];
		const text = textOf(message.content).trim();
		return text === "" ? [] : [`[${message.role === "user" ? "person" : "agent"}] ${cut(text, 4_000)}`];
	});
	const all = lines.join("\n\n");
	return all.length > PROMPT_MAX ? `[… earlier left out …]\n${all.slice(-PROMPT_MAX)}` : all;
}

/** The run itself: what was asked, each call with its result, and the answer. */
export function done(messages: readonly Message[]): string {
	const lines = messages.flatMap((message): string[] => {
		if (message.role === "user") return [`[person] ${textOf(message.content)}`];
		if (message.role === "toolResult")
			return [
				`[result of ${message.toolName}${message.isError ? ", failed" : ""}] ${cut(textOf(message.content), RESULT_MAX)}`,
			];
		if (message.role !== "assistant") return [];
		const text = textOf(message.content).trim();
		const calls = message.content.flatMap((part) =>
			part.type === "toolCall" ? [`[call ${part.name}] ${cut(JSON.stringify(part.arguments), ARGUMENTS_MAX)}`] : [],
		);
		return [...(text === "" ? [] : [`[agent] ${text}`]), ...calls];
	});
	return cut(lines.join("\n\n"), WORK_MAX);
}

/** A shell command that looks like it writes files: a redirection, or a program that does. */
const WRITES =
	/(?<![0-9&=-])>{1,2}\s*(?!\/dev\/|&)[\w"'$./~]|\bsed\s+(-\w+\s+)*-\w*i|\b(tee|patch|mv|cp|rm|touch|mkdir)\s|\bgit\s+(apply|am|merge|rebase|revert|cherry-pick|restore|commit)\b|write_text|writeFile|\.write\(/;
const SCRIPTED = /\btools\.(edit|write)\s*\(/;

/** Whether the run changed files, or likely did: with the file tools, in a script, or with a command. */
export function changes(messages: readonly Message[]): boolean {
	const failed = new Set(
		messages.flatMap((message) => (message.role === "toolResult" && message.isError ? [message.toolCallId] : [])),
	);
	return messages.some(
		(message) =>
			message.role === "assistant" &&
			message.content.some((part) => {
				if (part.type !== "toolCall") return false;
				if (part.name === "edit" || part.name === "write") return !failed.has(part.id);
				const { command, code } = part.arguments;
				return (
					(part.name === "bash" && typeof command === "string" && WRITES.test(command)) ||
					(typeof code === "string" &&
						(SCRIPTED.test(code) || (/\btools\.bash\s*\(/.test(code) && WRITES.test(code))))
				);
			}),
	);
}
