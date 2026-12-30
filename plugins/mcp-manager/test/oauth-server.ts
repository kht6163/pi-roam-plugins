// An MCP server that wants a sign-in (OAuth) and registers only apps named `allowed`; its own authorization server too.
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

/** `lasts`: how many seconds an access token is said to. */
export async function oauthServer(allowed: string, lasts: { seconds: number }) {
	const registered: string[] = [];
	const grants: string[] = [];
	const tokens = new Set<string>();
	let refresh = "";
	let challenge = "";
	let count = 0;
	const server = createServer(async (request, response) => {
		let text = "";
		for await (const chunk of request) text += chunk;
		const origin = `http://${request.headers.host}`;
		const url = new URL(request.url!, origin);
		const say = (status: number, body: unknown, headers = {}) =>
			response.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(body));
		if (url.pathname === "/resource")
			return say(200, { resource: `${origin}/mcp`, authorization_servers: [origin], scopes_supported: ["use"] });
		if (url.pathname === "/.well-known/oauth-authorization-server")
			return say(200, {
				issuer: origin,
				authorization_endpoint: `${origin}/authorize`,
				token_endpoint: `${origin}/token`,
				registration_endpoint: `${origin}/register`,
				response_types_supported: ["code"],
				code_challenge_methods_supported: ["S256"],
				token_endpoint_auth_methods_supported: ["none"],
			});
		if (url.pathname === "/register") {
			const asked = JSON.parse(text);
			registered.push(asked.client_name);
			return asked.client_name === allowed ? say(201, { ...asked, client_id: "app" }) : say(403, { error: "no" });
		}
		if (url.pathname === "/authorize") {
			challenge = url.searchParams.get("code_challenge")!;
			const back = new URL(url.searchParams.get("redirect_uri")!);
			back.searchParams.set("code", "code");
			back.searchParams.set("state", url.searchParams.get("state")!);
			return response.writeHead(302, { location: back.href }).end();
		}
		if (url.pathname === "/token") {
			const asked = new URLSearchParams(text);
			const verifier = createHash("sha256").update(asked.get("code_verifier") ?? "");
			const isGood =
				asked.get("grant_type") === "refresh_token"
					? asked.get("refresh_token") === refresh
					: asked.get("code") === "code" && verifier.digest("base64url") === challenge;
			if (!isGood) return say(400, { error: "invalid_grant" });
			grants.push(asked.get("grant_type")!);
			refresh = `refresh-${++count}`;
			tokens.clear();
			tokens.add(`access-${count}`);
			return say(200, {
				access_token: `access-${count}`,
				token_type: "Bearer",
				expires_in: lasts.seconds,
				refresh_token: refresh,
			});
		}
		if (!url.pathname.endsWith("/mcp")) return say(404, {});
		if (!tokens.has(request.headers.authorization?.replace("Bearer ", "") ?? ""))
			return say(401, {}, { "www-authenticate": `Bearer resource_metadata="${origin}/resource"` });
		if (request.method !== "POST") return response.writeHead(405).end();
		const message = JSON.parse(text);
		if (message.id === undefined) return response.writeHead(202).end();
		const results: Record<string, unknown> = {
			initialize: {
				protocolVersion: "2025-06-18",
				capabilities: { tools: {} },
				serverInfo: { name: "oauth", version: "1" },
			},
			"tools/list": { tools: [{ name: "ask", inputSchema: { type: "object" } }] },
		};
		say(200, { jsonrpc: "2.0", id: message.id, result: results[message.method] ?? {} });
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return {
		origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
		registered,
		grants,
		close: () => {
			server.closeAllConnections();
			server.close();
		},
	};
}
