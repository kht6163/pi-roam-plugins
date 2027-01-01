import { imageLinks, Markdown } from "@earendil-works/elanor-markdown/react";
import { Text } from "@earendil-works/elanor-react";
import { useMessages, VisibilityIcon } from "@earendil-works/pi-roam/v1/web";
import styles from "./advisor.module.css";
import type { Advice } from "./contract.ts";
import { messages } from "./messages.ts";

/** How a check went, in the conversation. */
export function AdviceLines({ advice: { model, notes, failed } }: { readonly advice: Advice }) {
	const { t } = useMessages(messages);
	const headline =
		failed !== undefined
			? t("failed", model, failed)
			: notes.length === 0
				? t("clean", model)
				: t("found", model, notes.length);
	return (
		<div className={styles.advice} data-advisor-advice={failed === undefined ? notes.length : "failed"}>
			<VisibilityIcon aria-hidden="true" className={styles.icon} />
			<div className={styles.lines}>
				<Text className={styles.line}>{headline}</Text>
				{notes.length === 0 ? null : (
					<ul className={styles.notes}>
						{notes.map(({ severity, text }) => (
							<li key={text}>
								<span className={styles.severity} data-severity={severity}>
									{t(severity)}
								</span>
								<div className={styles.note}>
									<Markdown components={imageLinks} text={text} />
								</div>
							</li>
						))}
					</ul>
				)}
			</div>
		</div>
	);
}
