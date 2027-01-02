// The errors a change left, told with the tool result that made it. A script's changes are told with the script's own
// result: what its calls answer goes to the script, not to the model.
import { BACKGROUND_CONTEXT, type Context, reportError, sleep, withCancel } from "@earendil-works/pi-roam/v1";
import type { ConversationId, ToolExecutionResult, ToolHooks } from "@earendil-works/pi-roam/v1/worker";
import { NoServer, type Projects } from "./projects.ts";
import type { Diagnostic } from "./protocol.ts";

/** The result waits this long at most; a server still loading the project tells nothing. */
const WAIT_MS = 10_000;
const FILES_MAX = 8;
const ERRORS_MAX = 10;
const MESSAGE_MAX = 400;

type Call = Parameters<ToolHooks["afterTool"]>[0];
type Checked = { readonly path: string; readonly errors: readonly Diagnostic[] };

/** Python packages of an environment nobody found: nothing the change did. */
const isOurs = ({ severity, code }: Diagnostic) => (severity ?? 1) === 1 && code !== "reportMissingImports";

const keyOf = ({ message, code }: Diagnostic) => `${code} ${message}`;

/** The errors as the agent reads them; `seen`: those it was told before. `undefined`: nothing new. */
export function toldOf(checked: readonly Checked[], seen: (path: string) => ReadonlySet<string>): string | undefined {
	const parts = checked.flatMap(({ path, errors }) => {
		const fresh = errors.filter((error) => !seen(path).has(keyOf(error)));
		if (fresh.length === 0) return [];
		const lines = fresh.slice(0, ERRORS_MAX).map(({ range: { start }, message, code }) => {
			const text = message.replace(/\s*\n\s*/g, " ").slice(0, MESSAGE_MAX);
			return `${path}:${start.line + 1}:${start.character + 1} ${text}${code === undefined ? "" : ` (${code})`}`;
		});
		const more = fresh.length - lines.length;
		const known = errors.length - fresh.length;
		if (more > 0) lines.push(`… and ${more} more here`);
		if (known > 0) lines.push(`(${known} told before still there)`);
		return lines;
	});
	return parts.length === 0
		? undefined
		: `[Code intelligence: errors now in the changed files. Ignore those you are about to fix or that were there before.]\n${parts.join("\n")}`;
}

export function afterTool(projects: Projects, isOn: () => boolean): ToolHooks["afterTool"] {
	/** What the calls inside a running script changed, by the script's call; `ran`: also a command ran. */
	const inside = new Map<string, { readonly paths: Set<string>; ran: boolean }>();
	const told = new Map<string, Set<string>>();

	const check = async (
		conversation: ConversationId,
		files: readonly string[],
		context: Context,
	): Promise<readonly Checked[]> => {
		const { context: looking, cancel } = withCancel(context);
		const end = Date.now() + WAIT_MS;
		try {
			const unlessNone = async <T>(work: () => Promise<T>): Promise<T[]> => {
				try {
					return [await work()];
				} catch (error) {
					if (!(error instanceof NoServer) && !looking.abortSignal?.aborted)
						reportError("lsp: checking a change", error, BACKGROUND_CONTEXT);
					return [];
				}
			};
			const look = async () => {
				const opened = await Promise.all(
					files.slice(0, FILES_MAX).map((file) =>
						unlessNone(async () => {
							const path = await projects.path(conversation, file, looking);
							// Its start outlives this check: the next one finds it ready.
							const project = await projects.at(conversation, path, BACKGROUND_CONTEXT);
							// All of them before any is asked about: they may need each other.
							await project.tell([path], looking);
							return { path, project };
						}),
					),
				);
				const checked = await Promise.all(
					opened.flat().map(({ path, project }) =>
						unlessNone(async () => {
							const errors = await project.diagnostics(path, end - Date.now(), looking);
							return errors === undefined ? [] : [{ path, errors: errors.filter(isOurs) }];
						}),
					),
				);
				return checked.flat(2);
			};
			return await Promise.race([look(), sleep(WAIT_MS, looking).then((): Checked[] => [])]);
		} finally {
			cancel("the check is over");
		}
	};

	return async (call: Call, result: ToolExecutionResult, { conversationId }, context) => {
		const isFile = call.name === "edit" || call.name === "write";
		const { path } = call.arguments;
		const changed = isFile && result.isError !== true && typeof path === "string" ? [path] : [];
		if (call.parent !== undefined) {
			const { callId } = call.parent;
			const script = inside.get(callId) ?? { paths: new Set(), ran: false };
			for (const file of changed) script.paths.add(file);
			script.ran ||= call.name === "bash";
			inside.set(callId, script);
			return undefined;
		}
		const script = inside.get(call.id);
		inside.delete(call.id);
		if (!isOn()) return undefined;
		try {
			const files = new Set([...changed, ...(script?.paths ?? [])]);
			if (call.name === "bash" || script?.ran === true)
				for (const file of await projects.changed(conversationId, context)) files.add(file);
			const checked = files.size === 0 ? [] : await check(conversationId, [...files], context);
			const text = toldOf(checked, (file) => told.get(`${conversationId} ${file}`) ?? new Set());
			for (const { path: file, errors } of checked)
				told.set(`${conversationId} ${file}`, new Set(errors.map(keyOf)));
			const news = projects.news().map((line) => `[Code intelligence: ${line}]`);
			const more = [...news, ...(text === undefined ? [] : [text])];
			if (more.length === 0) return undefined;
			return { ...result, output: [...(result.output ?? []), { type: "text", text: more.join("\n") }] };
		} catch (error) {
			if (!(error instanceof NoServer) && context.abortSignal?.aborted !== true)
				reportError("lsp: checking a change", error, BACKGROUND_CONTEXT);
			return undefined;
		}
	};
}
