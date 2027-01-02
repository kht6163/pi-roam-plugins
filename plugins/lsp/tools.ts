// The agents' tools over the servers. A place is named by what stands there, as models count columns badly.
import {
	arr,
	BACKGROUND_CONTEXT,
	type Context,
	described,
	int,
	obj,
	oneOf,
	opt,
	str,
} from "@earendil-works/pi-roam/v1";
import type { ConversationId } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool } from "@earendil-works/pi-roam/v1/worker/harness";
import { codeTool } from "./contract.ts";
import type { Projects } from "./projects.ts";

const PLACES_MAX = 200;
const ERRORS_MS = 60_000;

const Path = described(str({ min: 1, max: 4_000 }), "The file, relative to your folder or a full path.");
const At = {
	path: Path,
	symbol: described(str({ min: 1, max: 500 }), "The name as it stands in the file: one word."),
	line: opt(described(int({ min: 1 }), "The line it is on, from 1. Left out: its first place in the file.")),
};
const Places = arr(obj({ path: str(), line: int(), column: int(), text: str() }));
const Symbols = arr(obj({ name: str(), kind: str(), path: str(), line: int(), in: opt(str()) }));

const SEVERITIES = ["error", "warning", "information", "hint"] as const;

/** `work`, which goes on by itself when the call is stopped. */
const unlessStopped = <T>(work: Promise<T>, { abortSignal: signal }: Context): Promise<T> =>
	new Promise((resolve, reject) => {
		const stop = () => reject(signal?.reason);
		if (signal?.aborted) stop();
		signal?.addEventListener("abort", stop, { once: true });
		work.then(resolve, reject).finally(() => signal?.removeEventListener("abort", stop));
	});

export function codeTools(projects: Projects) {
	const open = async (conversation: ConversationId, file: string, context: Context) => {
		const path = await projects.path(conversation, file, context);
		return { path, project: await unlessStopped(projects.at(conversation, path, BACKGROUND_CONTEXT), context) };
	};
	const locate = async (
		conversation: ConversationId,
		{ path: file, symbol, line }: { path: string; symbol: string; line?: number },
		context: Context,
	) => {
		const { path, project } = await open(conversation, file, context);
		return { path, project, position: await project.position(path, symbol, line, context) };
	};

	return [
		defineTool({
			name: codeTool("definition"),
			description:
				"Where a symbol used in a file is defined, also in another file or a package, and its type and documentation. " +
				"Answers `{ places: [{ path, line, column, text }], about }`.",
			parameters: obj(At),
			structuredOutputSchema: obj({ places: Places, about: str() }),
			replay: "safe",
			execute: async (args, { conversationId }, context) => {
				const { path, project, position } = await locate(conversationId, args, context);
				const places = await project.definition(path, position, context);
				// What some servers don't have is no failure of the rest.
				const about = await project.about(path, position, context).catch(() => "");
				return answered({ places, about: about.slice(0, 4_000) });
			},
		}),
		defineTool({
			name: codeTool("references"),
			description:
				"Every place that uses a symbol, its definition included: the same symbol, not the same text as a search. " +
				`Answers \`{ places: [{ path, line, column, text }], total }\`, at most ${PLACES_MAX} places.`,
			parameters: obj(At),
			structuredOutputSchema: obj({ places: Places, total: int() }),
			replay: "safe",
			execute: async (args, { conversationId }, context) => {
				const { path, project, position } = await locate(conversationId, args, context);
				const places = await project.references(path, position, context);
				return answered({ places: places.slice(0, PLACES_MAX), total: places.length });
			},
		}),
		defineTool({
			name: codeTool("symbols"),
			description:
				"The functions, classes and other symbols of a file; with `query`, those of its whole project with that in " +
				`their name. Answers \`{ symbols: [{ name, kind, path, line, in? }], total }\`, at most ${PLACES_MAX} symbols.`,
			parameters: obj({
				path: described(
					str({ min: 1, max: 4_000 }),
					"The file; with `query`, any file of the project in its language.",
				),
				query: opt(str({ min: 1, max: 200 })),
			}),
			structuredOutputSchema: obj({ symbols: Symbols, total: int() }),
			replay: "safe",
			execute: async ({ path: file, query }, { conversationId }, context) => {
				const { path, project } = await open(conversationId, file, context);
				const symbols =
					query === undefined ? await project.outline(path, context) : await project.find(query, path, context);
				return answered({ symbols: symbols.slice(0, PLACES_MAX), total: symbols.length });
			},
		}),
		defineTool({
			name: codeTool("rename"),
			description:
				"Renames a symbol everywhere it is used in the project, and writes the files. Answers " +
				"`{ files: [path], errors: [{ path, line, text }] }`: the files written and the errors in them now.",
			parameters: obj({ ...At, to: described(str({ min: 1, max: 500 }), "Its new name.") }),
			structuredOutputSchema: obj({
				files: arr(str()),
				errors: arr(obj({ path: str(), line: int(), text: str() })),
			}),
			execute: async ({ to, ...args }, { conversationId, env }, context) => {
				const { path, project, position } = await locate(conversationId, args, context);
				const files = await project.renamed(path, position, to, context);
				if (files.size === 0) throw new Error(`\`${args.symbol}\` can't be renamed.`);
				if (env === undefined) throw new Error("There is no folder to work in here.");
				for (const [file, text] of files) {
					const written = await env.writeFile(file, text, context);
					if (!written.ok) throw new Error(`${file} wasn't written: ${written.error.message}`);
				}
				const errors = [];
				const first = [...files.keys()].slice(0, 20);
				await project.tell(first, context);
				for (const file of first)
					for (const { range, message, severity } of (await project.diagnostics(file, 10_000, context)) ?? [])
						if ((severity ?? 1) === 1) errors.push({ path: file, line: range.start.line + 1, text: message });
				return answered({ files: [...files.keys()], errors: errors.slice(0, PLACES_MAX) });
			},
		}),
		defineTool({
			name: codeTool("problems"),
			description:
				"The errors and warnings the language server has for a file, without running a build. Answers " +
				"`{ problems: [{ severity, line, column, text }] }`.",
			parameters: obj({ path: Path }),
			structuredOutputSchema: obj({
				problems: arr(obj({ severity: oneOf(...SEVERITIES), line: int(), column: int(), text: str() })),
			}),
			replay: "safe",
			execute: async ({ path: file }, { conversationId }, context) => {
				const { path, project } = await open(conversationId, file, context);
				const found = await project.diagnostics(path, ERRORS_MS, context);
				if (found === undefined) throw new Error("The language server didn't answer in time.");
				return answered({
					problems: found.slice(0, PLACES_MAX).map(({ severity = 1, range: { start }, message }) => ({
						severity: SEVERITIES[severity - 1] ?? "error",
						line: start.line + 1,
						column: start.character + 1,
						text: message,
					})),
				});
			},
		}),
	];
}
