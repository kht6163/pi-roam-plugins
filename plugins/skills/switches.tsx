// A switch at the end of each skill's row in Pi's own list (Settings, Skills). Pi has no place for one there, so it is
// put in the row on the page, found by Pi's `data-skills-skill`; without that mark Pi's list stays as it is.
import { Switch } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { SkillSwitches } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./switches.module.css";

/** One that the agent never uses by itself has nothing to switch. */
const ROWS = "[data-skills-skill]:not([data-skills-mention-only])";
const READ = ["off"] as const;

export function SkillRowSwitches() {
	const rows = useRows();
	return rows.map((row) => <RowSwitch key={keyOf(row)} row={row} />);
}

function RowSwitch({ row }: { readonly row: HTMLElement }) {
	const { t } = useMessages(messages);
	const hold = useHeld(SkillSwitches, {}, READ);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	const skill = row.dataset.skillsSkill;
	if (held === undefined || skill === undefined) return null;
	return createPortal(
		<span className={styles.switch} title={t("hint")}>
			<Switch.Root
				aria-label={t("use", skill)}
				checked={!held.data.off.includes(skill)}
				data-skill-switch={skill}
				disabled={action.pending}
				onCheckedChange={(on) => action.run((ctx) => held.plain.turn({ skill, on }, ctx))}
			>
				<Switch.Thumb />
			</Switch.Root>
			<ErrorLine text={action.error} />
		</span>,
		// The row's empty last column.
		row.lastElementChild ?? row,
	);
}

/** The skills' rows on the page now. */
function useRows(): readonly HTMLElement[] {
	const [rows, setRows] = useState<readonly HTMLElement[]>([]);
	useEffect(() => {
		let frame = 0;
		const look = () => {
			frame = 0;
			const found = [...document.querySelectorAll<HTMLElement>(ROWS)];
			setRows((now) => (now.length === found.length && now.every((row, at) => row === found[at]) ? now : found));
		};
		const observer = new MutationObserver(() => {
			frame ||= requestAnimationFrame(look);
		});
		observer.observe(document.body, { childList: true, subtree: true });
		look();
		return () => {
			observer.disconnect();
			cancelAnimationFrame(frame);
		};
	}, []);
	return rows;
}

const keys = new WeakMap<HTMLElement, number>();
let next = 0;
function keyOf(row: HTMLElement): number {
	const key = keys.get(row) ?? next++;
	keys.set(row, key);
	return key;
}
