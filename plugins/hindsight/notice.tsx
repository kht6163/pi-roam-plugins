import { Text } from "@earendil-works/elanor-react";
import { HistoryIcon } from "@earendil-works/pi-roam/v1/web";
import styles from "./notice.module.css";

/** What Hindsight tells people: its first line, and the details it gives under it. */
export function NoticeLines({ text }: { readonly text: string }) {
	const [headline = "", ...details] = linesOf(text);
	return (
		<div className={styles.notice} data-hindsight-notice="">
			<HistoryIcon aria-hidden="true" className={styles.icon} />
			<div className={styles.lines}>
				<Text className={styles.headline}>{headline}</Text>
				{details.length === 0 ? null : <Text className={styles.details}>{details.join("\n")}</Text>}
			</div>
		</div>
	);
}

/**
 * The lines of a notice made for a terminal, without its arrows. Hindsight makes a title of its name there
 * ("Hindsight: Is learning this repo"); here it is the sentence it was.
 */
function linesOf(text: string): string[] {
	return text
		.replace(/^Hindsight: ([A-Z])/, (_, first: string) => `Hindsight ${first.toLowerCase()}`)
		.split("\n")
		.map((line) => line.replace(/^\s*↳\s*/, "").trim())
		.filter((line) => line !== "");
}
