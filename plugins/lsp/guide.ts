// What the agents are told beside the AGENTS.md files, while language servers are on where they work.
import { codeTool } from "./contract.ts";
import { LANGUAGES } from "./languages.ts";

const tool = (verb: string) => `\`${codeTool(verb)}\``;

/** `isChecked`: the errors a change leaves come with its result. */
export const guide = (
	isChecked: boolean,
) => `Language servers understand the code here. For files in ${LANGUAGES.map(({ name }) => name).join(", ")}, prefer these tools to a text search:
- Before you change or remove a function, type or other symbol that may be used elsewhere, find every use with ${tool("references")}. A text search misses some and finds others of the same name.
- Rename a symbol with ${tool("rename")}, which changes every file at once, not by search and replace.
- Find where something is defined, its type and documentation with ${tool("definition")}; a file's or project's functions and classes with ${tool("symbols")}.
- ${
	isChecked
		? `Errors come with the result of a change: fix those you caused before you finish. After changes made by commands, ask ${tool("problems")}.`
		: `After you changed files, ask ${tool("problems")} about them and fix the errors you caused before you finish.`
}
Search as text for strings, comments, settings and other kinds of files. Pi gets the servers: never install one yourself; when a tool fails, go on without it.`;
