// A stand-in for Hindsight's extension for pi, of the same shape: it writes what it heard to `$HEARD`, a line each.
import { appendFileSync } from "node:fs";

export default (pi) => {
	const heard = (what, ...said) => appendFileSync(process.env.HEARD, `${JSON.stringify([what, ...said])}\n`);
	heard("start", process.cwd());
	pi.registerTool({
		name: "hindsight_search_pages",
		description: "Searches the pages.",
		parameters: {
			$schema: "https://json-schema.org/draft/2020-12/schema",
			type: "object",
			properties: { query: { type: "string" } },
			required: ["query"],
			additionalProperties: false,
		},
		async execute(_id, { query }, _signal, _onUpdate, ctx) {
			heard("call", query, ctx.cwd);
			return { content: [{ type: "text", text: `Found ${query}` }], details: null };
		},
	});
	pi.on("before_agent_start", async ({ prompt }, ctx) => {
		heard("prompt", prompt, ctx.cwd, ctx.sessionManager.getSessionId());
		if (prompt.includes("notice")) ctx.ui.notify("Hindsight: a banner", "info");
		if (prompt.includes("crash")) process.exit(3);
		if (prompt.includes("nothing")) return undefined;
		return { message: { customType: "hindsight", content: `Memory of ${prompt}`, display: false } };
	});
	pi.on("agent_end", async (_event, ctx) => {
		heard("save", ...ctx.sessionManager.getBranch().map(({ message }) => message));
	});
	pi.on("session_compact", (_event, ctx) => heard("compact", ctx.sessionManager.getSessionId()));
	pi.on("session_shutdown", async () => {
		heard("flush");
	});
};
