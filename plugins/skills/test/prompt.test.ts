import assert from "node:assert/strict";
import { it } from "node:test";
import { withoutSkills } from "../prompt.ts";

const skill = (name: string) =>
	`  <skill>\n    <name>${name}</name>\n    <description>Uses &lt;skill&gt;</description>\n    <location>/s/${name}/SKILL.md</location>\n  </skill>`;
const section = (...names: string[]) =>
	["Intro.", "", "<available_skills>", ...names.map(skill), "</available_skills>"].join("\n");

it("leaves out the skills switched off, by their whole name", () => {
	const all = section("a", "a-b", "r&amp;d");
	assert.equal(withoutSkills(all, []), all);
	assert.equal(withoutSkills(all, ["a", "gone"]), section("a-b", "r&amp;d"));
	assert.equal(withoutSkills(all, ["r&d"]), section("a", "a-b"));
	assert.equal(withoutSkills(all, ["a", "a-b", "r&d"]), undefined);
});
