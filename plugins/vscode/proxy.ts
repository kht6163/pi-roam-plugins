// The port people reach, on this device only, in front of VS Code's private socket. It changes two things on the way
// and none of VS Code's files: VS Code always answers in English (Microsoft's web translations are matched to another
// build, so every label shows another one's text), and the start page gets the phone's layout. VS Code itself checks the
// token on every request.
import { createServer, type IncomingMessage, request, type Server, type ServerResponse } from "node:http";
import { connect, type Socket } from "node:net";
import { withPhoneLayout } from "./mobile.ts";

const PAGE_MAX = 4 * 1024 * 1024;

export type OpenProxy = { readonly port: number; close(): Promise<void> };

/** Listens on `port` of this device, or on another one when it is taken, for the VS Code at `socket`. */
export async function openProxy(socket: string, port: number): Promise<OpenProxy> {
	const sockets = new Set<Socket>();
	const server = createServer((incoming, answer) => forward(socket, incoming, answer));
	server.on("connection", (one) => {
		sockets.add(one);
		one.on("close", () => sockets.delete(one));
	});
	server.on("upgrade", (incoming, client: Socket, head) => upgrade(socket, incoming, client, head));
	const bound = await listen(server, port).catch((error: NodeJS.ErrnoException) => {
		if (error.code !== "EADDRINUSE" && error.code !== "EACCES") throw error;
		return listen(server, 0);
	});
	return {
		port: bound,
		close: () =>
			new Promise((resolve) => {
				server.close(() => resolve());
				for (const one of sockets) one.destroy();
			}),
	};
}

function listen(server: Server, port: number): Promise<number> {
	return new Promise((resolve, reject) => {
		server.once("error", reject);
		server.listen(port, "127.0.0.1", () => {
			server.off("error", reject);
			const at = server.address();
			resolve(typeof at === "object" && at !== null ? at.port : port);
		});
	});
}

function forward(socketPath: string, incoming: IncomingMessage, answer: ServerResponse): void {
	const { method, url = "/", headers } = incoming;
	const page = method === "GET" && /^\/(\?|$)/.test(url);
	const upstream = request(
		{
			socketPath,
			method,
			path: url,
			headers: { ...headers, "accept-language": "en", ...(page ? { "accept-encoding": "identity" } : {}) },
		},
		(from) => {
			const html = page && from.statusCode === 200 && `${from.headers["content-type"]}`.startsWith("text/html");
			if (!html || from.headers["content-encoding"] !== undefined) {
				answer.writeHead(from.statusCode ?? 502, from.headers);
				from.pipe(answer);
				from.on("error", () => answer.destroy());
				return;
			}
			void read(from).then(
				(text) => {
					const body = withPhoneLayout(text, `${from.headers["content-security-policy"]}`);
					const { "transfer-encoding": _, etag: __, ...kept } = from.headers;
					answer.writeHead(200, { ...kept, "content-length": Buffer.byteLength(body) });
					answer.end(body);
				},
				() => answer.destroy(),
			);
		},
	);
	upstream.on("error", () => {
		if (answer.headersSent) answer.destroy();
		else answer.writeHead(502, { "content-type": "text/plain" }).end("VS Code isn't running.");
	});
	answer.on("close", () => upstream.destroy());
	incoming.pipe(upstream);
}

async function read(from: IncomingMessage): Promise<string> {
	const chunks: Buffer[] = [];
	let size = 0;
	for await (const chunk of from as AsyncIterable<Buffer>) {
		size += chunk.length;
		if (size > PAGE_MAX) throw new Error("vscode: the start page is too large");
		chunks.push(chunk);
	}
	return Buffer.concat(chunks).toString("utf8");
}

/** A WebSocket: the request as it came, then both ways untouched. */
function upgrade(socketPath: string, incoming: IncomingMessage, client: Socket, head: Buffer): void {
	const upstream = connect(socketPath, () => {
		let text = `${incoming.method} ${incoming.url} HTTP/1.1\r\n`;
		for (let at = 0; at < incoming.rawHeaders.length; at += 2)
			text += `${incoming.rawHeaders[at]}: ${incoming.rawHeaders[at + 1]}\r\n`;
		upstream.write(`${text}\r\n`);
		upstream.write(head);
		upstream.pipe(client);
		client.pipe(upstream);
	});
	client.on("error", () => upstream.destroy());
	upstream.on("error", () => client.destroy());
	client.on("close", () => upstream.destroy());
	upstream.on("close", () => client.destroy());
}
