// The kept VS Codes (`kept.ts`), drawn beside the page for its whole life, each laid exactly over the place its pane
// holds for it and hidden while no pane does. A hidden one keeps its size, so VS Code doesn't lay itself out for nothing.
import { useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { VsCode } from "./contract.ts";
import { type KeptFrame, kept } from "./kept.ts";
import styles from "./kept-frames.module.css";
import { messages } from "./messages.ts";

export function KeptFrames() {
	const { frames } = useSyncExternalStore(kept.subscribe, kept.state);
	useEffect(() => {
		const heard = ({ effectiveDirective, blockedURI }: SecurityPolicyViolationEvent) => {
			if (effectiveDirective !== "frame-src" || !URL.canParse(blockedURI)) return;
			const { origin } = new URL(blockedURI);
			if (kept.state().frames.some(({ href }) => new URL(href).origin === origin)) kept.refuse(origin);
		};
		document.addEventListener("securitypolicyviolation", heard);
		return () => document.removeEventListener("securitypolicyviolation", heard);
	}, []);
	if (frames.length === 0) return null;
	return (
		<>
			<ClearWhenOff />
			{frames.map((frame) => (
				<Frame key={frame.href} {...frame} />
			))}
		</>
	);
}

const STATUS = ["status"] as const;

function ClearWhenOff() {
	const hold = useHeld(VsCode, {}, STATUS);
	const off = hold.kind === "unavailable" || (hold.kind === "ready" && hold.held.data.status.kind === "off");
	useEffect(() => {
		if (off) kept.clear();
	}, [off]);
	return null;
}

/** How many drawn frames pass between two looks at what covers the place. */
const LOOK_EVERY = 6;

function Frame({ href, slot }: KeptFrame) {
	const { t } = useMessages(messages);
	const box = useRef<HTMLDivElement>(null);
	const frame = useRef<HTMLIFrameElement>(null);
	useEffect(() => {
		const { current: own } = box;
		if (own === null || slot === undefined) return;
		let next = 0;
		let turn = 0;
		let at = "";
		let clear = false;
		// Read at each drawn frame: a pane also moves without a size of its own changing (a drag, an animation).
		const follow = () => {
			next = requestAnimationFrame(follow);
			const { left, top, width, height } = slot.getBoundingClientRect();
			const shown = width > 0 && height > 0 && slot.checkVisibility({ visibilityProperty: true });
			const place = `${left} ${top} ${width} ${height}`;
			if (shown && place !== at) {
				Object.assign(own.style, {
					left: `${left}px`,
					top: `${top}px`,
					width: `${width}px`,
					height: `${height}px`,
				});
			}
			if (place !== at || turn++ % LOOK_EVERY === 0) clear = shown && !covered(slot, own);
			at = place;
			own.style.visibility = shown && clear ? "visible" : "hidden";
		};
		follow();
		const focus = () => frame.current?.focus();
		slot.addEventListener("focus", focus);
		return () => {
			cancelAnimationFrame(next);
			slot.removeEventListener("focus", focus);
			own.style.visibility = "hidden";
		};
	}, [slot]);
	return (
		<div className={styles.box} ref={box} style={{ visibility: "hidden" }}>
			<iframe
				allow="clipboard-read; clipboard-write; fullscreen"
				className={styles.frame}
				data-vscode-frame=""
				ref={frame}
				src={href}
				title={t("title")}
			/>
		</div>
	);
}

/**
 * Whether something of the page lies over `slot` but under `own`, which would hide it: a drawer, the mark of where a
 * dragged pane lands. What lies over both (a menu, a dialog) shows as it should.
 */
function covered(slot: HTMLElement, own: HTMLElement): boolean {
	const { left, top, right, bottom } = slot.getBoundingClientRect();
	const inset = 8;
	const points: [number, number][] = [
		[(left + right) / 2, (top + bottom) / 2],
		[left + inset, top + inset],
		[right - inset, top + inset],
		[left + inset, bottom - inset],
		[right - inset, bottom - inset],
	];
	return points.some(([x, y]) => {
		const all = document.elementsFromPoint(x, y);
		const below = all.slice(all.findLastIndex((one) => own.contains(one)) + 1);
		// A point outside the window has nothing at all.
		return below.length > 0 && below[0] !== slot;
	});
}
