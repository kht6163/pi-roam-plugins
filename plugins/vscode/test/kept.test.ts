import assert from "node:assert/strict";
import { it } from "node:test";
import { KEPT_MAX, Kept } from "../kept.ts";

const slot = () => ({}) as HTMLElement;
const at = (n: number) => `http://localhost:1/?folder=${n}`;
const hrefs = (kept: Kept) => kept.state().frames.map(({ href }) => href);

it("keeps a frame after its pane went, in the order they came", () => {
	const kept = new Kept();
	const [a, b] = [slot(), slot()];
	const leave = kept.show(at(1), a);
	leave();
	assert.deepEqual(kept.state().frames, [{ href: at(1), slot: undefined }]);
	kept.show(at(2), b);
	kept.show(at(1), a);
	assert.deepEqual(kept.state().frames, [
		{ href: at(1), slot: a },
		{ href: at(2), slot: b },
	]);
});

it("shows an address at its newest pane, then at the one before", () => {
	const kept = new Kept();
	const [a, b] = [slot(), slot()];
	kept.show(at(1), a);
	const leave = kept.show(at(1), b);
	assert.equal(kept.state().frames[0]?.slot, b);
	leave();
	assert.equal(kept.state().frames[0]?.slot, a);
});

it("lets the one shown longest ago go past the most it keeps, never one that shows", () => {
	const kept = new Kept();
	const leaves = [0, 1, 2].map((n) => kept.show(at(n), slot()));
	assert.equal(leaves.length, KEPT_MAX);
	for (const leave of leaves) leave();
	kept.show(at(0), slot())();
	kept.show(at(3), slot());
	assert.deepEqual(hrefs(kept), [at(0), at(2), at(3)]);
	const all = new Kept();
	for (const n of [0, 1, 2, 3]) all.show(at(n), slot());
	assert.equal(hrefs(all).length, 4);
});

it("lets them go when VS Code is off or the page refuses its origin", () => {
	const kept = new Kept();
	kept.show(at(1), slot())();
	kept.clear();
	assert.deepEqual(hrefs(kept), []);
	kept.show(at(1), slot());
	kept.show("https://mac.ts.net/?folder=1", slot());
	kept.refuse("http://localhost:1");
	assert.deepEqual(hrefs(kept), ["https://mac.ts.net/?folder=1"]);
	assert.equal(kept.state().refused.has("http://localhost:1"), true);
});
