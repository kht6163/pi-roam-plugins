import { randomUUID } from "node:crypto";
import {
	type Context,
	type Ctx,
	contribute,
	defineFacet,
	type PiRoamPrincipal,
	type Reference,
	reportError,
	type ThingId,
	until,
	untilAborted,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { FlowName } from "@earendil-works/pi-roam/v1/auth";
import { type McpServerId, McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { admitOwner, makeThing, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { CredentialFlows, CredentialSignIns } from "@earendil-works/pi-roam/v1/server/auth";
import { type McpSignInSource, McpSignInSources } from "@earendil-works/pi-roam/v1/server/mcp";
import {
	type DirectId,
	DirectKind,
	type Draft,
	type Entry,
	FLOW,
	isAuthorization,
	McpManager,
	namedOf,
	type Saved,
} from "./contract.ts";
import { DirectConnection, serveDirect } from "./direct.ts";
import { type Files, filesIn, type Secrets } from "./files.ts";
import { type Credential, signInFlow, source, sourceOf } from "./oauth.ts";
import { mcpManager } from "./plugin.ts";
import { Kept, Store } from "./store.ts";

/** How Pi Roam reaches it: an address by itself, with a sign-in if it asks for one; a program by its script. */
const transportOf = ({ id, transport }: Entry, files: Files) =>
	transport.kind === "address"
		? ({ kind: "http", url: transport.url } as const)
		: ({ kind: "stdio", ...files.startOf(id) } as const);

/** Whose the server of an entry is: each session's own, Pi Roam's (signed in by itself or through a source), or ours. */
const wayOf = ({ perSession, transport, direct }: Entry) =>
	perSession ? "session" : namedOf(transport) !== undefined ? "named" : direct === true ? "direct" : "pi";

const BY = { kind: "plugin", plugin: mcpManager.name } as const;

const madeDirect = async (things: Reference<typeof Things>, { place, name }: Entry, context: Context) =>
	(await makeThing(things, DirectKind, { workspace: place, name, input: {}, by: BY }, context)).thing;

const NAMES = { program: /^[A-Za-z_][A-Za-z0-9_]*$/, address: /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/ };

/** The secrets `draft` asks for; `undefined`: a name twice, or one that can't be, a value that can't be sent or is missing. */
function secretsIn({ secrets, transport }: Draft, before: Secrets): Secrets | undefined {
	const all = new Map<string, string>();
	const names = new Set<string>();
	for (const { name, value = before[name] } of secrets) {
		const isBad = transport.kind === "address" ? /[^\t\x20-\x7e]/ : /\0/;
		// A header is the same one in any case.
		const own = transport.kind === "address" ? name.toLowerCase() : name;
		if (value === undefined || names.has(own) || !NAMES[transport.kind].test(name) || isBad.test(value))
			return undefined;
		names.add(own);
		all.set(name, value);
	}
	return Object.fromEntries(all);
}

const hasBearer = (secrets: Secrets) =>
	Object.entries(secrets).some(([name, value]) => isAuthorization(name) && /^bearer +\S/i.test(value));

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
	serveDirect(host);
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
			const sources = self.registry(McpSignInSources);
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

			/** Has Pi Roam make the server of `entry`, which is signed in through its source: only a plugin may. */
			const madeNamed = async ({ id, name, place, transport }: Entry, context: Context) => {
				const { url } = namedOf(transport)!;
				await until(sources, (all) => all.get(sourceOf(id))?.url() === url, context);
				const input = { transport: { kind: "http" as const, url }, source: sourceOf(id) };
				return (await makeThing(things, McpServerKind, { workspace: place, name, input, by: BY }, context)).thing;
			};
			/** The entry `id` with a `clientName`, which Pi Roam has a server of. */
			const namedEntry = (id: string) => {
				const entry = store.servers.value.find((each) => each.id === id);
				const named = entry === undefined ? undefined : namedOf(entry.transport);
				if (entry === undefined || named === undefined || entry.thing === null)
					throw new Error("kht6163.mcp: no such server to sign in at");
				return { entry, named, thing: entry.thing };
			};
			const signInsOf = (ctx: Ctx<PiRoamPrincipal>) => {
				if (principal.kind !== "person") throw new Error("kht6163.mcp: only a person signs in");
				return ctx.get(CredentialSignIns, { person: principal.person });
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
				const named = namedOf(draft.transport);
				if (named !== undefined && draft.secrets.length > 0) return "headersAndName";
				const namedBefore = before === undefined ? undefined : namedOf(before.transport);
				const isSameSignIn = named?.url === namedBefore?.url && named?.clientName === namedBefore?.clientName;
				const perSession = draft.perSession && draft.transport.kind === "program";
				if (perSession) {
					const takes = await files.machineTakes(id, draft.name);
					if (takes !== "yes") return takes;
				}
				const { name, transport, place } = draft;
				const thing = before?.thing ?? null;
				const next: Entry = { id, name, transport, place, perSession, secrets: Object.keys(secrets), thing };
				if (transport.kind === "address" && hasBearer(secrets)) next.bearer = true;
				if (transport.kind === "address" && next.secrets.length > 0) next.direct = true;
				if (before?.replaces !== undefined) next.replaces = before.replaces;
				const way = wayOf(next);
				if (isSameSignIn && before?.signIn !== undefined) next.signIn = before.signIn;
				const as = asPerson(context);
				await files.keep(next, secrets);
				try {
					if (!isSameSignIn) await files.keepSignIn(id, undefined);
					// Its source comes with its entry, and before its server.
					if (named !== undefined) await store.put({ ...next }, context);
					// Pi Roam's server stays the same one, and signed in, unless its tools go elsewhere.
					if (
						before?.place === place &&
						way !== "session" &&
						way === wayOf(before) &&
						(await isThere(before, context))
					) {
						if (before.name !== name) await things.rename({ thing: thing!, name }, context);
						// The others go where their entry says by themselves.
						if (way === "pi") await changed(before, next, files, as);
					} else {
						const after =
							way === "session"
								? null
								: way === "pi"
									? await made(next, files, as)
									: way === "named"
										? await madeNamed(next, context)
										: await madeDirect(things, next, context);
						if (before !== undefined) await removed(before, context);
						next.thing = after;
					}
					if (perSession || before?.perSession) await files.onMachine(id, perSession ? name : undefined);
				} catch (error) {
					if (before === undefined) await files.forget(id);
					else await files.keep(before, secretsBefore);
					if (named !== undefined)
						await (before === undefined ? store.drop({ id }, context) : store.put(before, context));
					throw error;
				}
				await store.put(next, context);
				// Its headers may be other ones, which its entry doesn't say.
				if (way === "direct")
					await as(async (ctx) =>
						(await ctx.get(DirectConnection, { thing: next.thing as DirectId })).reconnect(ctx),
					);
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
				startSignIn: async ({ id, method: by }, ctx) => {
					const { thing } = namedEntry(id);
					return (await signInsOf(ctx)).start({ flow: FLOW as FlowName, method: by, thing }, ctx);
				},
				signIn: async ({ id, attempt }, ctx) => {
					const { thing } = namedEntry(id);
					const signIns = await signInsOf(ctx);
					const { credential } = await signIns.adopt({ attempt, flow: FLOW as FlowName, thing }, ctx);
					const { url, clientName, state } = credential as Credential;
					const { entry, named } = namedEntry(id);
					if (named.url !== url || named.clientName !== clientName)
						throw new Error("kht6163.mcp: the server was changed during the sign-in");
					await files.keepSignIn(id, state);
					await store.put({ ...entry, signIn: attempt }, ctx);
					return null;
				},
			};
		},
		// Its calls carry the keys.
		{ admit: admitOwner, untraced: true },
	);
	contribute(host, mcpManager.id("sign-ins"), (self) => {
		const store = self.get(Store, {});
		const runtime = self.registry(ServerRuntime);
		const sources = self.writable<readonly McpSignInSource[]>([]);
		const unchanging = self.writable(null);
		let before = "[]";
		self.on(store.servers, ({ value }) => {
			const all = value.flatMap(({ id, transport, signIn }) => {
				const named = namedOf(transport);
				return named === undefined ? [] : [{ id, named, signIn }];
			});
			// New sources connect all their servers anew: only for a change of one of them.
			const now = JSON.stringify(all);
			if (now === before) return;
			before = now;
			const files = filesIn(runtime.value.home);
			sources.set(all.map(({ id, named }) => source(id, named, files, unchanging)));
		});
		self.contribute(McpSignInSources, sources);
		self.contribute(CredentialFlows, [signInFlow(() => store.servers.value)]);
	});
	// The scripts are as this version of the plugin writes them: anew at each start.
	contribute(host, mcpManager.id("scripts"), (self) => {
		const store = self.get(Store, {});
		const things = self.get(Things, {});
		const runtime = self.registry(ServerRuntime);
		/**
		 * Up to 0.3.0 a program between Pi Roam and an address sent its headers: it is ours to connect to since. Pi may
		 * stop in between: the next start goes on.
		 */
		const makeDirect = async (entry: Entry, context: Context) => {
			let { replaces, ...now } = entry;
			const { transport, secrets, thing, direct } = entry;
			const isThere = async (one: ThingId) => (await things.nameOf({ thing: one }, context)) !== null;
			if (transport.kind === "address" && secrets.length > 0 && direct !== true && thing !== null) {
				// Removed in Pi Roam, it stays so.
				if (!(await isThere(thing))) return;
				replaces = thing;
				now = { ...now, direct: true, thing: await madeDirect(things, entry, context) };
				await store.put({ ...now, replaces }, context);
			}
			if (replaces === undefined) return;
			if (await isThere(replaces)) await things.remove({ thing: replaces }, context);
			await store.put(now, context);
		};
		self.onLive(async (ctx) => {
			const files = filesIn(runtime.value.home);
			try {
				await files.prepare();
				for (const entry of store.servers.value) await files.keep(entry, await files.secretsKept(entry.id));
				for (const entry of store.servers.value) await makeDirect(entry, ctx);
			} catch (error) {
				if (ctx.abortSignal?.aborted !== true)
					reportError("kht6163.mcp: writing what starts the servers", error, ctx);
			}
			await untilAborted(ctx);
		});
	});
});
