// A program of its own that `extension.ts` starts in a session's folder: it runs Hindsight's extension for the pi command
// line (the file it is given) and is the `pi` that extension is given, as far as it uses it. Asked over Node's channel
// between processes: `{ id, ask, ... }`, answered `{ id, value }` or `{ id, error }`; `{ tools }` whenever it has
// more and `{ notice }` for what it tells people.
import { pathToFileURL } from "node:url";

const handlers = new Map();
const tools = new Map();
const pi = {
	on: (event, handler) => void handlers.set(event, handler),
	registerTool: (tool) => {
		tools.set(tool.name, tool);
		process.send({
			tools: [...tools.values()].map(({ name, description, parameters }) => ({ name, description, parameters })),
		});
	},
};

const contextOf = ({ cwd, session, branch = [] }) => ({
	cwd,
	hasUI: true,
	ui: { notify: (notice) => process.send({ notice }) },
	sessionManager: { getSessionId: () => session, getBranch: () => branch },
});

const answers = {
	recall: async ({ prompt, at }) => {
		const said = await handlers.get("before_agent_start")?.({ prompt }, contextOf(at));
		const content = said?.message?.content;
		return typeof content === "string" ? content : "";
	},
	compacted: async ({ at }) => {
		await handlers.get("session_compact")?.({}, contextOf(at));
		return "";
	},
	// Hindsight sends in the background; at its session's end it waits for that, a while at most.
	save: async ({ at }) => {
		await handlers.get("agent_end")?.({ messages: [] }, contextOf(at));
		await handlers.get("session_shutdown")?.({}, contextOf(at));
		return "";
	},
	call: async ({ tool, params, at }) => {
		const { content = [] } = await tools.get(tool).execute("", params, undefined, undefined, contextOf(at));
		return content.map(({ text = "" }) => text).join("\n");
	},
};

const { default: extend } = await import(pathToFileURL(process.argv[2]).href);
extend(pi);
process.on("message", async ({ id, ask, ...rest }) => {
	let answer;
	try {
		answer = { id, value: await answers[ask](rest) };
	} catch (error) {
		answer = { id, error: String(error) };
	}
	if (process.connected) process.send(answer);
});
process.on("disconnect", () => process.exit());
process.send({ ready: true });
