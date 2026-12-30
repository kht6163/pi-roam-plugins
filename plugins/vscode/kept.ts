// The VS Codes this page keeps loaded, whatever it shows: going to another session takes a pane out of the page, and a
// frame taken out loses everything in it. So a pane holds only a place (`slot`) and the frames live beside the page
// (`kept-frames.tsx`). One per address, shared by the sessions of a folder; the newest pane of an address shows it.

/** The most kept at once: each is a whole VS Code in the browser's memory. */
export const KEPT_MAX = 3;

export type KeptFrame = { readonly href: string; readonly slot: HTMLElement | undefined };

export type State = {
	/** In the order they were first shown, which never changes: a frame moved in the page loads anew. */
	readonly frames: readonly KeptFrame[];
	/** The origins this page's policy refuses: it was loaded before the plugin or the address was there. */
	readonly refused: ReadonlySet<string>;
};

export class Kept {
	#state: State = { frames: [], refused: new Set() };
	readonly #slots = new Map<string, HTMLElement[]>();
	/** The addresses, the one shown last at the end. */
	#recent: string[] = [];
	readonly #listeners = new Set<() => void>();

	readonly state = (): State => this.#state;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	/** Shows `href` at `slot` until the answer is called; the frame stays loaded then. */
	show(href: string, slot: HTMLElement): () => void {
		this.#slots.set(href, [...(this.#slots.get(href) ?? []), slot]);
		this.#recent = [...this.#recent.filter((one) => one !== href), href];
		const known = this.#state.frames.some((one) => one.href === href);
		this.#update(known ? this.#state.frames : [...this.#state.frames, { href, slot }]);
		return () => {
			const left = (this.#slots.get(href) ?? []).filter((one) => one !== slot);
			if (left.length === 0) this.#slots.delete(href);
			else this.#slots.set(href, left);
			this.#update(this.#state.frames);
		};
	}

	/** Lets every frame go: VS Code was turned off. */
	clear(): void {
		if (this.#state.frames.length > 0) this.#update([]);
	}

	refuse(origin: string): void {
		this.#state = { ...this.#state, refused: new Set([...this.#state.refused, origin]) };
		this.#update(this.#state.frames.filter(({ href }) => new URL(href).origin !== origin));
	}

	#update(frames: readonly KeptFrame[]): void {
		const spare = this.#recent.filter((href) => !this.#slots.has(href) && frames.some((one) => one.href === href));
		const gone = new Set(spare.slice(0, Math.max(0, frames.length - KEPT_MAX)));
		const next = frames
			.filter(({ href }) => !gone.has(href))
			.map((one) => {
				const slot = this.#slots.get(one.href)?.at(-1);
				return slot === one.slot ? one : { href: one.href, slot };
			});
		this.#recent = this.#recent.filter((href) => next.some((one) => one.href === href));
		this.#state = { ...this.#state, frames: next };
		for (const listener of this.#listeners) listener();
	}
}

/** This page's. */
export const kept = new Kept();
