import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Look, TextFile } from "./contract.ts";

const FOLDER = ".config/pi";
/** The first of these that is there is the one Pi reads. */
const NAMES = ["AGENTS.override.md", "AGENTS.md", "AGENTS.MD", "CLAUDE.md", "CLAUDE.MD"];
const OTHERS = [".pi/agent/AGENTS.md", ".claude/CLAUDE.md", ".codex/AGENTS.md"];

/** `undefined`: none that can be read, which Pi passes over too. */
async function read(home: string, path: string): Promise<TextFile | undefined> {
	try {
		const text = await readFile(join(home, path), "utf8");
		return { path: `~/${path}`, text: text.replace(/^\uFEFF/, "") };
	} catch {
		return undefined;
	}
}

async function current(home: string): Promise<TextFile> {
	for (const name of NAMES) {
		const file = await read(home, `${FOLDER}/${name}`);
		if (file !== undefined) return file;
	}
	return { path: `~/${FOLDER}/AGENTS.md`, text: "" };
}

export async function look(home: string): Promise<Look> {
	const [file, ...others] = await Promise.all([current(home), ...OTHERS.map((path) => read(home, path))]);
	return { file, others: others.filter((other) => other !== undefined && other.text.trim() !== "") as TextFile[] };
}

export async function save(home: string, text: string, before: string): Promise<"saved" | "changed"> {
	const file = await current(home);
	if (file.text !== before) return "changed";
	const path = join(home, file.path.slice(2));
	await mkdir(dirname(path), { recursive: true });
	// In place, not by a rename: the file may be a link into someone's dotfiles.
	await writeFile(path, text);
	return "saved";
}
