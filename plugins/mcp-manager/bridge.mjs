// A program that is an MCP server by address to whoever starts it (Streamable HTTP), with headers of its own, which Pi
// Roam's servers by address can't have. It passes messages on as they are; what it adds is in its environment.
import { createInterface } from "node:readline";
import { Readable } from "node:stream";

const { env } = process;
const url = env.MCP_BRIDGE_URL;
const own = {};
for (let at = 0; env[`MCP_BRIDGE_NAME_${at}`] !== undefined; at++)
	own[env[`MCP_BRIDGE_NAME_${at}`]] = env[`MCP_BRIDGE_VALUE_${at}`];

let session;
let version;
const headers = (more) => ({
	...own,
	...more,
	...(session === undefined ? {} : { "mcp-session-id": session }),
	...(version === undefined ? {} : { "mcp-protocol-version": version }),
});

const tell = (message) => {
	if (message?.result?.protocolVersion !== undefined) version ??= message.result.protocolVersion;
	process.stdout.write(`${JSON.stringify(message)}\n`);
};

/** Passes on the messages of an event stream. */
async function stream(body) {
	let data = [];
	for await (const line of createInterface({ input: Readable.fromWeb(body), crlfDelay: Number.POSITIVE_INFINITY })) {
		if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
		else if (line === "" && data.length > 0) {
			const text = data.join("\n");
			data = [];
			if (text.trim() !== "") tell(JSON.parse(text));
		}
	}
}

// A redirect would take the key to another address.
const ask = (method, more, body) => fetch(url, { method, headers: headers(more), body, redirect: "manual" });

async function send(message) {
	const more = { "content-type": "application/json", accept: "application/json, text/event-stream" };
	const answer = await ask("POST", more, JSON.stringify(message));
	session ??= answer.headers.get("mcp-session-id") ?? undefined;
	if (!answer.ok) {
		await answer.body?.cancel();
		// The server forgot the session: a new start makes a new one.
		if (answer.status === 404 && session !== undefined) process.exit(1);
		const why = answer.status === 401 || answer.status === 403 ? " (check its API key)" : "";
		throw new Error(`the server answered ${answer.status}${why}`);
	}
	const type = answer.headers.get("content-type") ?? "";
	if (type.includes("text/event-stream")) await stream(answer.body);
	else if (type.includes("application/json")) {
		const said = await answer.json();
		for (const each of Array.isArray(said) ? said : [said]) tell(each);
	} else await answer.body?.cancel();
}

/** What the server says unasked, for as long as it does. */
async function listen() {
	for (;;) {
		try {
			const answer = await ask("GET", { accept: "text/event-stream" });
			if (!answer.ok || !answer.headers.get("content-type")?.includes("text/event-stream")) {
				await answer.body?.cancel();
				return;
			}
			await stream(answer.body);
		} catch {
			// Asked again below.
		}
		await new Promise((resolve) => setTimeout(resolve, 2_000));
	}
}

/** Everything waits for the first answer, which has the session. */
let first;
const input = createInterface({ input: process.stdin });
input.on("line", async (line) => {
	if (line.trim() === "") return;
	const message = JSON.parse(line);
	const before = first;
	const sent = (async () => {
		await before?.catch(() => {});
		await send(message);
	})();
	first ??= sent;
	try {
		await sent;
		if (message.method === "notifications/initialized") listen();
	} catch (error) {
		const why = error.cause?.message ?? error.message;
		process.stderr.write(`${why}\n`);
		if (message.id !== undefined && message.method !== undefined)
			tell({ jsonrpc: "2.0", id: message.id, error: { code: -32000, message: why } });
	}
});
input.on("close", async () => {
	if (session !== undefined)
		await Promise.race([ask("DELETE", {}).catch(() => {}), new Promise((resolve) => setTimeout(resolve, 1_000))]);
	process.exit();
});
