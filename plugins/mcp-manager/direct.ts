// The connection to an address with a bearer token or headers, which Pi Roam's own servers can't send: made here, in
// Pi's server, by the official MCP SDK (github.com/modelcontextprotocol/typescript-sdk). It is there while anyone holds
// its thing, and shared by them all.
import {
	arr,
	type Context,
	type FacetHost,
	type JsonValue,
	map,
	method,
	nul,
	type PiRoamPrincipal,
	type Problem,
	sleep,
	str,
	unknown,
	untilAborted,
	withCancel,
} from "@earendil-works/pi-roam/v1";
import { McpStatus, McpTool, McpToolCall } from "@earendil-works/pi-roam/v1/mcp";
import { ServerRuntime, thingServer } from "@earendil-works/pi-roam/v1/server";
import { Client, ProtocolError, SdkHttpError, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { DirectId, DirectKind } from "./contract.ts";
import { filesIn, type Secrets } from "./files.ts";
import { messages } from "./messages.ts";
import { mcpManager } from "./plugin.ts";
import { Store } from "./store.ts";

const CONNECT_MS = 30_000;
/** Some tools do a whole research. */
const CALL_MS = 5 * 60_000;
const CHECK_MS = 10_000;
const GOODBYE_MS = 1_000;
/** Between attempts: it doubles up to the last, and starts over after a connection that lasted as long as that. */
const FIRST_PAUSE_MS = 1_000;
const LAST_PAUSE_MS = 60_000;

/** The connection of one thing. */
export const DirectConnection = mcpManager.local("direct-connection", {
	version: 1,
	params: { thing: DirectId },
	members: {
		status: McpStatus,
		tools: arr(McpTool),
		inputSchemas: map(unknown()),
		outputSchemas: map(unknown()),
		instructions: str(),
		reconnect: method(undefined, nul()),
		call: method(McpToolCall, unknown()),
	},
});

type Listing = {
	readonly tools: readonly McpTool[];
	readonly inputSchemas: Readonly<Record<string, JsonValue>>;
	readonly outputSchemas: Readonly<Record<string, JsonValue>>;
	readonly instructions: string;
};
const NO_LISTING: Listing = { tools: [], inputSchemas: {}, outputSchemas: {}, instructions: "" };

const statusOf = (error: unknown) => (error instanceof SdkHttpError ? error.status : undefined);
/** Trying again doesn't help until the key is another one. */
const isRefusal = (error: unknown) => statusOf(error) === 401 || statusOf(error) === 403;

/** Why `error`, for people; a server may repeat what it was sent, so none of `secrets` is in it. */
function problemOf(error: unknown, secrets: Secrets): Problem {
	const status = statusOf(error);
	const { message, cause } = error instanceof Error ? error : { message: String(error), cause: undefined };
	let details = cause instanceof Error && cause.message !== message ? `${message}: ${cause.message}` : message;
	for (const value of Object.values(secrets))
		for (const part of [value, value.replace(/^bearer +/i, "")])
			if (part.length > 3) details = details.replaceAll(part, "•••");
	return {
		message: isRefusal(error)
			? messages.message("refusedKey", status!)
			: status !== undefined
				? messages.message("httpStatus", status)
				: messages.message("notConnected"),
		details: details.slice(0, 600),
	};
}

function clientFor(onToolsChanged: () => void): Client {
	return new Client(
		{ name: "pi", title: "Pi", version: "1" },
		{
			logger: {},
			listChanged: { tools: { autoRefresh: false, onChanged: onToolsChanged } },
			// What a tool answers is the agent's to judge, also where it isn't quite what the server announced.
			jsonSchemaValidator: {
				getValidator: () => (data) => ({ valid: true, data: data as never, errorMessage: undefined }),
			},
		},
	);
}

export function serveDirect(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(DirectConnection, ({ thing }, self) => {
		const store = self.get(Store, {});
		const runtime = self.registry(ServerRuntime);
		const status = self.writable<McpStatus>({ kind: "connecting", problem: null });
		const listing = self.writable<Listing>(NO_LISTING);
		let live: { readonly client: Client; readonly check: () => void } | undefined;
		let attempt: { readonly cancel: () => void } | undefined;

		const restart = () => {
			live = undefined;
			attempt?.cancel();
		};
		const entryNow = () => store.servers.value.find((each) => each.thing === thing);

		/** Connects and keeps the tools listed until the connection fails or `context` ends. */
		const connected = async (url: string, secrets: Secrets, context: Context): Promise<void> => {
			const signal = context.abortSignal!;
			const over = Promise.withResolvers<never>();
			over.promise.catch(() => {});
			signal.addEventListener("abort", () => over.reject(signal.reason), { once: true });
			let changed = Promise.withResolvers<void>();
			const client = clientFor(() => changed.resolve());
			// A redirect is followed to the same origin alone (the SDK's default): the key goes nowhere else.
			const transport = new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: secrets } });
			let isChecking = false;
			const check = () => {
				if (isChecking) return;
				isChecking = true;
				client
					.ping({ timeout: CHECK_MS })
					.catch((error: unknown) => {
						// It answers, if only that it knows no ping.
						if (!(error instanceof ProtocolError)) over.reject(error);
					})
					.finally(() => {
						isChecking = false;
					});
			};
			try {
				await Promise.race([client.connect(transport, { timeout: CONNECT_MS, signal }), over.promise]);
				// Not before: a connect that fails closes first, and says why after.
				client.onclose = () => over.reject(new Error("The server closed the connection."));
				client.onerror = check;
				for (;;) {
					changed = Promise.withResolvers();
					const { tools } = await Promise.race([client.listTools(undefined, { signal }), over.promise]);
					listing.set({
						tools: tools.map(({ name, title = "", description = "" }) => ({ name, title, description })),
						inputSchemas: Object.fromEntries(tools.map((each) => [each.name, each.inputSchema as JsonValue])),
						outputSchemas: Object.fromEntries(
							tools.flatMap(({ name, outputSchema }) =>
								outputSchema === undefined ? [] : [[name, outputSchema as JsonValue]],
							),
						),
						instructions: client.getInstructions()?.trim() ?? "",
					});
					live = { client, check };
					status.set({ kind: "connected" });
					await Promise.race([changed.promise, over.promise]);
				}
			} finally {
				if (live?.client === client) live = undefined;
				const goodbye = transport.terminateSession().catch(() => {});
				await Promise.race([goodbye, new Promise((resolve) => setTimeout(resolve, GOODBYE_MS))]);
				await client.close().catch(() => {});
			}
		};

		/** One attempt and the pause after it, both ended by `restart`; the next pause. */
		const attemptOnce = async (pause: number, context: Context): Promise<number> => {
			const entry = entryNow();
			// Its entry comes right after its thing.
			if (entry?.transport.kind !== "address") {
				await untilAborted(context);
				return FIRST_PAUSE_MS;
			}
			const last = status.value;
			status.set({ kind: "connecting", problem: last.kind === "connected" ? null : last.problem });
			const started = Date.now();
			let secrets: Secrets = {};
			try {
				secrets = await filesIn(runtime.value.home).secretsKept(entry.id);
				await connected(entry.transport.url, secrets, context);
			} catch (error) {
				if (context.abortSignal?.aborted === true) return FIRST_PAUSE_MS;
				status.set({ kind: "failed", problem: problemOf(error, secrets) });
				if (isRefusal(error)) await untilAborted(context);
			}
			const next = Date.now() - started >= LAST_PAUSE_MS ? FIRST_PAUSE_MS : pause;
			await sleep(next, context).catch(() => {});
			return context.abortSignal?.aborted === true ? FIRST_PAUSE_MS : Math.min(next * 2, LAST_PAUSE_MS);
		};

		let followed: string | undefined;
		self.on(store.servers, () => {
			const { transport } = entryNow() ?? {};
			const now = JSON.stringify(transport);
			if (now === followed) return;
			// Another address's tools aren't this one's.
			if (followed !== undefined) listing.set(NO_LISTING);
			followed = now;
			restart();
		});
		self.onLive(async (ctx) => {
			let pause = FIRST_PAUSE_MS;
			while (ctx.abortSignal?.aborted !== true) {
				const now = withCancel(ctx);
				attempt = now;
				try {
					pause = await attemptOnce(pause, now.context);
				} finally {
					now.cancel();
				}
			}
		});
		return {
			status: self.derive([status], ([now]) => now),
			tools: self.derive([listing], ([now]) => [...now.tools]),
			inputSchemas: self.derive([listing], ([now]) => now.inputSchemas),
			outputSchemas: self.derive([listing], ([now]) => now.outputSchemas),
			instructions: self.derive([listing], ([now]) => now.instructions),
			reconnect: async () => {
				restart();
				return null;
			},
			call: async ({ tool, arguments: args }, { abortSignal: signal }) => {
				if (live === undefined) throw new Error("The MCP server is not connected now.");
				const { client, check } = live;
				try {
					const options = { timeout: CALL_MS, ...(signal === undefined ? {} : { signal }) };
					return await client.callTool({ name: tool, arguments: args as Record<string, unknown> }, options);
				} catch (error) {
					// Unless the server itself said no, the connection may be gone.
					if (!(error instanceof ProtocolError)) check();
					throw error;
				}
			},
		};
	});
	thingServer(host, DirectKind, {
		policy: { restrict: {} },
		implement: ({ thing, self }) => {
			const connection = self.get(DirectConnection, { thing });
			return {
				status: () => connection.status,
				tools: () => connection.tools,
				inputSchemas: () => connection.inputSchemas,
				outputSchemas: () => connection.outputSchemas,
				instructions: () => connection.instructions,
				reconnect: (ctx) => connection.reconnect(ctx),
				call: (args, ctx) => connection.call(args, ctx),
			};
		},
	});
}
