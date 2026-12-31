// An MCP server by address, which wants its key and a session, and answers as an event stream.
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";

export async function httpServer(key: string) {
	/** Where `/moved` sends to. */
	const elsewhere = { at: "/mcp" };
	const asked: {
		readonly method: string | undefined;
		readonly said: string | undefined;
		headers: IncomingHttpHeaders;
	}[] = [];
	const server = createServer(async (request, response) => {
		let text = "";
		for await (const chunk of request) text += chunk;
		const message = text === "" ? undefined : JSON.parse(text);
		asked.push({ method: request.method, said: message?.method, headers: request.headers });
		if (request.url === "/moved") {
			response.writeHead(307, { location: elsewhere.at }).end();
			return;
		}
		if (request.headers["x-key"] !== key) {
			response.writeHead(401).end();
			return;
		}
		if (request.method !== "POST") {
			response.writeHead(405).end();
			return;
		}
		if (message.id === undefined) {
			response.writeHead(202).end();
			return;
		}
		const results: Record<string, unknown> = {
			initialize: {
				protocolVersion: "2025-06-18",
				capabilities: { tools: {} },
				serverInfo: { name: "http", version: "1" },
			},
			"tools/list": { tools: [{ name: "ask", inputSchema: { type: "object" } }] },
			"tools/call": { content: [{ type: "text", text: `team ${request.headers["x-team"]}` }] },
		};
		const answer = JSON.stringify({ jsonrpc: "2.0", id: message.id, result: results[message.method] ?? {} });
		if (message.method === "initialize")
			response.writeHead(200, { "content-type": "application/json", "mcp-session-id": "one" }).end(answer);
		else response.writeHead(200, { "content-type": "text/event-stream" }).end(`event: message\ndata: ${answer}\n\n`);
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return {
		origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
		asked,
		elsewhere,
		close: () => {
			server.closeAllConnections();
			server.close();
		},
	};
}
