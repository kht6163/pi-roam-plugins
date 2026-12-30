// The skills Pi tells the agent of (its prompt section `skills`), less those switched off.
const SKILL = / {2}<skill>\n {4}<name>(.*)<\/name>\n[\s\S]*?\n {2}<\/skill>\n/g;

/** `section` without the skills named in `off`; `undefined` once none is left. */
export function withoutSkills(section: string, off: readonly string[]): string | undefined {
	if (off.length === 0) return section;
	const names = new Set(off.map(escapeXml));
	const text = section.replace(SKILL, (skill, name: string) => (names.has(name) ? "" : skill));
	return text.includes("<skill>") ? text : undefined;
}

/** As Pi writes a name there. */
const escapeXml = (text: string) =>
	text
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&apos;");
