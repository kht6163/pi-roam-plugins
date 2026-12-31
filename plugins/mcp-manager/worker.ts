// On a session's worker: the tools of the servers this plugin connects to itself, named as Pi Roam names an MCP
// server's, `mcp__<name>__<tool>`.
import { defineFacet, type JsonValue, withTicks } from "@earendil-works/pi-roam/v1";
import {
	type CallToolResult,
	createMcpResultSchema,
	createMcpToolName,
	mcpServerSummary,
	normalizeMcpInputSchema,
	type ToolNamespace,
	toMcpModelContent,
} from "@earendil-works/pi-roam/v1/worker";
import { againWhen, type CodeModeTool, type HeldThing, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { DirectKind } from "./contract.ts";

type Held = HeldThing<typeof DirectKind>;
const grantOf = ({ ref }: Held) => withTicks(ref, "use");
type Use = NonNullable<ReturnType<typeof grantOf>>;
type Server = { readonly held: Held; readonly use: Use; readonly name: string };

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const partOf = (name: string) => name.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "") || "server";

function namespaceOf({ use, name }: Server): ToolNamespace {
	const instructions = use.instructions.value;
	const summary = mcpServerSummary(undefined, instructions).slice(0, 250);
	return {
		name: `mcp__${partOf(name)}`,
		description: `The MCP server "${name}"${summary === "" ? "." : `: ${summary}`}`,
		...(instructions === "" ? {} : { instructions }),
	};
}

function toolsOf(server: Server): CodeModeTool[] {
	const { held, use, name: serverName } = server;
	const namespace = namespaceOf(server);
	const part = partOf(serverName);
	const listed = use.tools.value;
	const plain = listed.map(({ name }) => createMcpToolName(part, name));
	return listed.flatMap(({ name, title, description }, at) => {
		const schema = use.inputSchemas.value[name];
		if (!isObject(schema)) return [];
		const output = use.outputSchemas.value[name];
		// `a-b` and `a_b` would be one name.
		const isShared = plain.indexOf(plain[at]!) !== plain.lastIndexOf(plain[at]!);
		return [
			{
				thing: held.thing,
				name: isShared ? createMcpToolName(part, name, () => true) : plain[at]!,
				namespace,
				description: description.trim() || title.trim() || `The MCP tool ${name} of ${serverName}.`,
				parameters: normalizeMcpInputSchema(schema),
				structuredOutputSchema: createMcpResultSchema(isObject(output) ? output : undefined),
				execute: async (args, _api, context) => {
					const now = grantOf(held);
					if (now === undefined)
						throw new Error(`The tools of MCP server "${serverName}" are no longer given here.`);
					const call = { tool: name, arguments: args as Record<string, unknown> };
					const result = (await now.call(call, context)) as CallToolResult;
					const { _meta, ...whole } = result;
					const content = await toMcpModelContent(serverName, result);
					const isError = result.isError === true;
					if (isError && content.length === 0)
						content.push({ type: "text", text: `The MCP tool ${serverName}/${name} failed.` });
					return { output: content, isError, structuredOutput: whole as unknown as JsonValue };
				},
			},
		];
	});
}

export default defineFacet((_host, self) => {
	thingHarness(self, DirectKind, (things) => {
		// Of two with one name the nearest, held last.
		const servers = new Map<string, Server>();
		for (const held of things) {
			const use = grantOf(held);
			const name = held.ref.name.value;
			if (use !== undefined) servers.set(partOf(name), { held, use, name });
		}
		const all = [...servers.values()];
		const isComing = ({ use }: Server) =>
			use.tools.value.length === 0 && use.status.value.kind === "connecting" && use.status.value.problem === null;
		const followed = things.flatMap((held) => {
			const use = grantOf(held);
			return use === undefined ? [] : [held.ref.name, use.inputSchemas, use.instructions];
		});
		const named = againWhen<unknown, unknown>(followed, (value) => value);
		const connected = againWhen(
			all.map(({ use }) => use.status),
			(status) => status.kind === "connecting" && status.problem === null,
		);
		return {
			tools: all.flatMap(toolsOf),
			// A call waits for the tools that are still coming.
			namespaces: all.filter(isComing).map((server) => ({ ...namespaceOf(server), pending: true })),
			again: (refresh) => {
				const stops = [named(refresh), connected(refresh)];
				return () => {
					for (const stop of stops) stop();
				};
			},
		};
	});
});
