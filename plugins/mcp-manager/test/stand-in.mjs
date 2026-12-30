// An MCP server as a program: a tool that answers its process id and what `$SECRET` is; each start is a line in `$HEARD`.
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

const { HEARD, SECRET } = process.env;
appendFileSync(HEARD, `${process.pid} ${SECRET} ${process.cwd()} ${process.argv.slice(2).join("|")}\n`);
const answers = {
	initialize: ({ protocolVersion }) => ({
		protocolVersion,
		capabilities: { tools: {} },
		serverInfo: { name: "stand-in", version: "1" },
	}),
	"tools/list": () => ({ tools: [{ name: "who", inputSchema: { type: "object" } }] }),
	"tools/call": () => ({ content: [{ type: "text", text: `${process.pid} ${SECRET}` }] }),
};
createInterface({ input: process.stdin })
	.on("line", (line) => {
		const { id, method, params } = JSON.parse(line);
		if (id !== undefined)
			process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result: answers[method]?.(params) ?? {} })}\n`);
	})
	.on("close", () => process.exit());
