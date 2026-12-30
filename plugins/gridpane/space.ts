// Space held over the grid moves it for as long as it is held. Kurowire does that only while the grid itself has the
// focus, and until the first drag ends: then its cards take the pointer again. Here the hold is followed apart from it,
// marked on the pane (`data-grid-space`, for grid-screen.module.css), and handed to Kurowire as a key of the grid's own.
import { useCallback } from "react";

const STAGE = "[data-kurowire-stage]";

/** The ref of the pane the grid is in. */
export function useSpaceHold(): (pane: HTMLElement | null) => (() => void) | undefined {
	return useCallback((pane: HTMLElement | null) => (pane === null ? undefined : followSpace(pane)), []);
}

export function followSpace(pane: HTMLElement): () => void {
	let pointer: { readonly x: number; readonly y: number } | undefined;
	let held = false;
	const release = () => {
		held = false;
		pane.removeAttribute("data-grid-space");
	};
	const onMove = ({ clientX: x, clientY: y }: PointerEvent) => {
		pointer = { x, y };
	};
	const onDown = (event: KeyboardEvent) => {
		// One made here is Kurowire's to hear.
		if (event.code !== "Space" || !event.isTrusted) return;
		if (held) {
			swallow(event);
			return;
		}
		const stage = pane.querySelector<HTMLElement>(STAGE);
		if (stage === null || event.repeat || event.isComposing || hasModifier(event)) return;
		const at = pointer && document.elementFromPoint(pointer.x, pointer.y);
		if (!isGrids(focusedElement(), stage, at ?? null)) return;
		held = true;
		pane.setAttribute("data-grid-space", "");
		swallow(event);
		stage.focus({ preventScroll: true });
		stage.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", key: " ", bubbles: true, cancelable: true }));
	};
	const onUp = (event: KeyboardEvent) => {
		if (event.code === "Space" && held) release();
	};
	addEventListener("pointermove", onMove, true);
	addEventListener("keydown", onDown, true);
	addEventListener("keyup", onUp, true);
	addEventListener("blur", release);
	return () => {
		removeEventListener("pointermove", onMove, true);
		removeEventListener("keydown", onDown, true);
		removeEventListener("keyup", onUp, true);
		removeEventListener("blur", release);
		release();
	};
}

const swallow = (event: Event) => {
	event.preventDefault();
	event.stopImmediatePropagation();
};

const hasModifier = ({ altKey, ctrlKey, metaKey, shiftKey }: KeyboardEvent) => altKey || ctrlKey || metaKey || shiftKey;

/**
 * Whether Space is the grid's, with `focus` having the keys and the pointer on `at`: where the grid has them, or the
 * pointer is on it and nothing is lost by it. A field with something in it keeps its spaces, and so does an empty one the
 * pointer is on; a menu and a dialog keep their keys.
 */
export function isGrids(focus: Element | null, stage: Element, at: Element | null): boolean {
	if (focus === stage) return true;
	if (at === null || !stage.contains(at)) return false;
	if (focus === null) return true;
	if (focus.closest('[role="dialog"], [role="menu"], [role="listbox"]') !== null) return false;
	const text = textIn(focus);
	return text === undefined || (text.trim() === "" && !focus.contains(at));
}

/** What is written in `field`; `undefined`: it is none to write in. */
function textIn(field: Element): string | undefined {
	if (field instanceof HTMLTextAreaElement) return field.value;
	if (field instanceof HTMLInputElement)
		return /^(button|checkbox|radio|range|submit)$/.test(field.type) ? undefined : field.value;
	return field instanceof HTMLElement && field.isContentEditable ? (field.textContent ?? "") : undefined;
}

/** What has the focus, inside a tree of its own too (a note's editor). */
function focusedElement(): Element | null {
	let at = document.activeElement;
	while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
	return at;
}
