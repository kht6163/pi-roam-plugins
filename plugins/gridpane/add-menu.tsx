// The "+" after a group's tabs: a session's views, a conversation of the project's, or a new one.
import { IconButton } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { AddIcon, ChatBubbleIcon, Menu, useMessages, useMessageText } from "@earendil-works/pi-roam/v1/web";
import type { SidePlacement } from "@earendil-works/pi-roam/v1/web/transcript";
import { paneOf, type View } from "./area.ts";
import styles from "./grid-screen.module.css";
import { messages } from "./messages.ts";
import type { SidePart } from "./tab.tsx";

type Session = { readonly id: SessionId; readonly name: string };

export type Choices = {
	/** The session whose views are offered. */
	readonly working: Session | undefined;
	readonly sessions: readonly Session[];
	readonly parts: readonly SidePart[];
	/** The panes that are open. */
	readonly open: ReadonlySet<string>;
};

type OnAdd = (view: View, placement?: SidePlacement) => void;

export function AddMenu({ choices, onAdd }: { readonly choices: () => Choices; readonly onAdd: OnAdd }) {
	const { t } = useMessages(messages);
	return (
		<Menu.Root>
			<Menu.Trigger render={<IconButton aria-label={t("add")} data-grid-add="" hierarchy="tertiary" />}>
				<AddIcon />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start" sideOffset={4}>
					<Menu.Popup className={styles.menu}>
						<Items choices={choices} onAdd={onAdd} />
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** Mounted while the menu is open, so what it offers is of that moment (the sector the grid shows). */
function Items({ choices, onAdd }: { readonly choices: () => Choices; readonly onAdd: OnAdd }) {
	const { t } = useMessages(messages);
	const text = useMessageText();
	const { working, sessions, parts, open } = choices();
	const offered = sessions.filter(({ id }) => !open.has(paneOf({ kind: "chat", session: id })));
	return (
		<>
			{working === undefined ? null : (
				<>
					<div className={styles.heading}>{t("viewsOf", working.name)}</div>
					{parts
						.filter((part) => part.opens === "menu")
						.map(({ part, title, icon: Icon, tabs, placement }) => (
							<Menu.Item
								icon={<Icon />}
								key={part}
								onClick={() =>
									onAdd(
										{ kind: "part", session: working.id, part, each: tabs === "each", piece: [] },
										placement,
									)
								}
							>
								{text(title)}
							</Menu.Item>
						))}
					<Menu.Separator />
				</>
			)}
			{offered.length === 0 ? null : (
				<>
					<div className={styles.heading}>{t("conversations")}</div>
					{offered.map(({ id, name }) => (
						<Menu.Item
							icon={<ChatBubbleIcon />}
							key={id}
							onClick={() => onAdd({ kind: "chat", session: id })}
							title={name}
						>
							{name}
						</Menu.Item>
					))}
				</>
			)}
			<Menu.Item icon={<AddIcon />} onClick={() => onAdd({ kind: "start" })}>
				{t("newSession")}
			</Menu.Item>
		</>
	);
}
