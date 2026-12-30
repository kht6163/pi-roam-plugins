// A conversation's entries as pi's: what people and the agent said, and the tools it called.
import { epochOf } from "@earendil-works/pi-roam/v1";
import { INPUT_ENTRY, saidParts } from "@earendil-works/pi-roam/v1/harness";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/worker";
import type { PiEntry } from "./extension.ts";

/** `entry` as pi stores it; `undefined`: nothing said in it (a tool's result, a summary, bookkeeping). */
export function piEntry(entry: EntryRecord): PiEntry | undefined {
	const message = entry.model?.[0];
	if (message === undefined) return undefined;
	const timestamp = new Date(epochOf(message.timestamp)).toISOString();
	if (entry.kind === INPUT_ENTRY && message.role === "user")
		return { type: "message", timestamp, message: { role: "user", content: said(entry) } };
	if (entry.kind === "pi.assistant" && message.role === "assistant")
		return { type: "message", timestamp, message: { role: "assistant", content: message.content } };
	return undefined;
}

/** What the sender of an input wrote, without what Pi Roam puts around it. */
export function said(entry: EntryRecord): string {
	const message = entry.model?.[0];
	if (message?.role !== "user") return "";
	if (typeof message.content === "string") return message.content;
	return saidParts(message.content, entry)
		.flatMap((part) => (part.type === "text" ? [part.text] : []))
		.join("\n\n");
}
