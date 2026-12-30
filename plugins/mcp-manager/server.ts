import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pluginFile } from "@earendil-works/chord/plugins";
import {
	arr,
	type Context,
	type Ctx,
	contribute,
	defineFacet,
	method,
	obj,
	type PiRoamPrincipal,
	reportError,
	str,
	untilAborted,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { type McpServerId, McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { admitOwner, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { type Draft, Entry, McpManager, type Saved } from "./contract.ts";
import { type Files, filesIn, type Secrets } from "./files.ts";
import { mcpManager } from "./plugin.ts";

const Kept = mcpManager.document("servers", {
	schema: obj({ servers: arr(Entry) }),
	version: 1,
	initial: () => ({ servers: [] }),
	persist: true,
	checkpointWhen: () => true,
});

const Store = mcpManager.local("store", {
	version: 1,
	params: {},
	members: { servers: arr(Entry), put: method(Entry), drop: method(obj({ id: str() })) },
});

/** How Pi Roam reaches it: an address alone by itself, with a sign-in if it asks for one; all else by its script. */
const transportOf = ({ id, transport, secrets }: Entry, files: Files) =>
	transport.kind === "address" && secrets.length === 0
		? ({ kind: "http", url: transport.url } as const)
		: ({ kind: "stdio", ...files.startOf(id) } as const);

const NAMES = { program: /^[A-Za-z_][A-Za-z0-9_]*$/, address: /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/ };

/** The secrets `draft` asks for; `undefined`: a name twice, or one that can't be, a value that can't be sent or is missing. */
function secretsIn({ secrets, transport }: Draft, before: Secrets): Secrets | undefined {
	const all = new Map<string, string>();
	for (const { name, value = before[name] } of secrets) {
		const isBad = transport.kind === "address" ? /[^\t\x20-\x7e]/ : /\0/;
		if (value === undefined || all.has(name) || !NAMES[transport.kind].test(name) || isBad.test(value))
			return undefined;
		all.set(name, value);
	}
	return Object.fromEntries(all);
}

/** Pi Roam's server of an entry, with the rights of the person who asks. */
type AsPerson = <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => Promise<T>;

function ticked<T>(held: T | undefined): T {
	if (held === undefined) throw new Error("kht6163.mcp: this place doesn't let you");
	return held;
}

async function made(entry: Entry, files: Files, as: AsPerson): Promise<McpServerId> {
	return as(async (ctx) => {
		const place = ticked(withTicks(await ctx.get(Workspace, { workspace: entry.place }), "make"));
		const input = { transport: transportOf(entry, files) };
		const { thing } = await place.makeThing({ kind: McpServerKind.name, name: entry.name, input }, ctx);
		return thing as McpServerId;
	});
}

const changed = (before: Entry, after: Entry, files: Files, as: AsPerson): Promise<unknown> =>
	as(async (ctx) => {
		const held = await ctx.get(McpServerKind.contract, { workspace: after.place, thing: after.thing as McpServerId });
		const edit = ticked(withTicks(held, "configure"));
		const [was, transport] = [transportOf(before, files), transportOf(after, files)];
		if (JSON.stringify(was) !== JSON.stringify(transport)) await edit.setTransport({ transport }, ctx);
		// Its script changed, not how it is started.
		else if (transport.kind === "stdio") await edit.reconnect(ctx);
	});

export default defineFacet((host) => {
	host.serve(Store, (_params, self) => {
		const kept = self.document(Kept);
		return {
			servers: self.derive([kept], ([{ servers }]) => servers),
			put: async (entry, ctx) => {
				await kept.change((all) => {
					const at = all.servers.findIndex(({ id }) => id === entry.id);
					all.servers.splice(at === -1 ? all.servers.length : at, 1, entry);
				}, ctx);
				return null;
			},
			drop: async ({ id }, ctx) => {
				await kept.change((all) => {
					all.servers = all.servers.filter((each) => each.id !== id);
				}, ctx);
				return null;
			},
		};
	});
	host.serve(
		McpManager,
		(_params, principal, _admitted, self) => {
			const store = self.get(Store, {});
			const things = self.get(Things, {});
			const runtime = self.registry(ServerRuntime);
			const files = filesIn(runtime.value.home);
			const asPerson =
				(context: Context): AsPerson =>
				(work) =>
					runtime.value.host.root(work, context, { principal });

			/** Whether Pi Roam still has the server of `entry`: someone may have removed it in its own settings. */
			const isThere = async ({ thing }: Entry, context: Context) =>
				thing !== null && (await things.nameOf({ thing }, context)) !== null;
			const removed = async (entry: Entry, context: Context) => {
				const { thing } = entry;
				if (thing !== null && (await isThere(entry, context))) await things.remove({ thing }, context);
			};

			const save = async (draft: Draft, context: Context): Promise<Saved> => {
				const servers = store.servers.value;
				const before = servers.find(({ id }) => id === draft.id);
				const id = before?.id ?? randomUUID();
				if (servers.some((other) => other.id !== id && other.name === draft.name && other.place === draft.place))
					return "nameTaken";
				const secretsBefore = await files.secretsKept(id);
				const secrets = secretsIn(draft, secretsBefore);
				if (secrets === undefined) return "badSecret";
				const perSession = draft.perSession && draft.transport.kind === "program";
				if (perSession) {
					const takes = await files.machineTakes(id, draft.name);
					if (takes !== "yes") return takes;
				}
				const { name, transport, place } = draft;
				const thing = before?.thing ?? null;
				const next: Entry = { id, name, transport, place, perSession, secrets: Object.keys(secrets), thing };
				const as = asPerson(context);
				await files.keep(next, secrets);
				try {
					// Pi Roam's server stays the same one, and signed in, unless its tools go elsewhere.
					if (before?.place === place && !perSession && (await isThere(before, context))) {
						if (before.name !== name) await things.rename({ thing: thing!, name }, context);
						await changed(before, next, files, as);
					} else {
						const after = perSession ? null : await made(next, files, as);
						if (before !== undefined) await removed(before, context);
						next.thing = after;
					}
					if (perSession || before?.perSession) await files.onMachine(id, perSession ? name : undefined);
				} catch (error) {
					if (before === undefined) await files.forget(id);
					else await files.keep(before, secretsBefore);
					throw error;
				}
				await store.put(next, context);
				return "saved";
			};
			return {
				servers: store.servers,
				save: (draft, ctx) => save(draft, ctx),
				remove: async ({ id }, ctx) => {
					const entry = store.servers.value.find((each) => each.id === id);
					if (entry === undefined) return null;
					await removed(entry, ctx);
					if (entry.perSession) await files.onMachine(id, undefined);
					await files.forget(id);
					await store.drop({ id }, ctx);
					return null;
				},
			};
		},
		// Its calls carry the keys.
		{ admit: admitOwner, untraced: true },
	);
	// The scripts name files of this version of Pi Roam and of this plugin: written anew at each start.
	contribute(host, mcpManager.id("scripts"), (self) => {
		const store = self.get(Store, {});
		const runtime = self.registry(ServerRuntime);
		self.onLive(async (ctx) => {
			const files = filesIn(runtime.value.home);
			try {
				await files.prepare(await readFile(pluginFile("bridge.mjs"), "utf8"));
				for (const entry of store.servers.value) await files.keep(entry, await files.secretsKept(entry.id));
			} catch (error) {
				reportError("kht6163.mcp: writing what starts the servers", error, ctx);
			}
			await untilAborted(ctx);
		});
	});
});
