import assert from "node:assert/strict";
import { it } from "node:test";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { groupOf, groupsOf, type PaneId } from "@earendil-works/pi-roam/v1/web/layout";
import { closed, FRESH, GRID, moved, opened, paneOf, parseArea, sessionAt, started, type View } from "../area.ts";
import { workingIn } from "../kurowire.ts";

const [a, b] = ["a", "b"] as string[] as [SessionId, SessionId];
const chat = (session: SessionId): View => ({ kind: "chat", session });
const files: View = { kind: "part", session: a, part: "pi.files.pane", each: false, piece: [] };
const file = (path: string): View => ({ kind: "part", session: a, part: "pi.files.file", each: true, piece: [path] });

const groups = (area: typeof FRESH) => groupsOf(area.tree).map(({ tabs }) => tabs);

it("opens beside the grid, which keeps its group to itself", () => {
	const own = groupOf(FRESH.tree, GRID)!.paneGroup;
	const one = opened(FRESH, chat(a), own);
	assert.deepEqual(groups(one), [[GRID], ["chat:a"]]);
	assert.equal(one.focused, "chat:a");
	const two = opened(one, chat(b), own);
	assert.deepEqual(groups(two), [[GRID], ["chat:a", "chat:b"]]);
	// Under it, a terminal's place.
	const three = opened(two, files, own, "below");
	assert.equal(groups(three).length, 3);
	assert.equal(groupOf(three.tree, paneOf(files))!.tabs.length, 1);
	// From another group, a tab of that one; what is open already is only shown.
	const four = opened(three, file("/x"), groupOf(three.tree, paneOf(files))!.paneGroup, "grouped");
	assert.deepEqual(groupOf(four.tree, paneOf(file("/x")))!.tabs, [paneOf(files), paneOf(file("/x"))]);
	assert.equal(opened(four, chat(a)).focused, "chat:a");
	assert.equal(groups(opened(four, chat(a))).flat().length, groups(four).flat().length);
});

it("closes any tab but the grid", () => {
	const area = opened(FRESH, chat(a));
	const left = closed(area, [GRID, "chat:a" as PaneId]);
	assert.deepEqual(groups(left), [[GRID]]);
	assert.deepEqual([left.views, left.focused], [{}, GRID]);
});

it("shows the session a new one made in its place", () => {
	const area = started(opened(FRESH, { kind: "start" }), a);
	assert.deepEqual(groups(area), [[GRID], ["chat:a"]]);
	assert.equal(sessionAt(area), a);
});

it("reads back what it stored, and drops what isn't its own", () => {
	const area = moved(opened(opened(FRESH, chat(a)), files), paneOf(files), ["src"]);
	assert.deepEqual(parseArea(JSON.parse(JSON.stringify(area))), area);
	const odd = { ...area, views: { ...area.views, "chat:a": { kind: "chat" } }, focused: "chat:a" };
	const read = parseArea(JSON.parse(JSON.stringify(odd)))!;
	assert.deepEqual([Object.keys(read.views), read.focused], [[paneOf(files)], GRID]);
	for (const wrong of [null, 1, {}, { tree: {}, views: {} }]) assert.equal(parseArea(wrong), undefined);
});

it("works in the tab in use, else with the operator of the sector shown", () => {
	const agents = [
		{ id: a, sector: "core", operator: false },
		{ id: b, sector: "core", operator: true },
	];
	assert.equal(workingIn(agents, "core", a, [a, b]), a);
	assert.equal(workingIn(agents, "core", undefined, [a, b]), b);
	assert.equal(workingIn(agents, "other", undefined, [a, b]), a);
	assert.equal(workingIn([], "core", undefined, []), undefined);
});
