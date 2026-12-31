// The servers typed in, on a real Pi with its own MCP plugin and a session whose agent calls their tools.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type KindName,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { type AttemptId, CredentialSignIn } from "@earendil-works/pi-roam/v1/auth";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { type McpServerId, McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import {
	owner,
	person,
	refused,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { type DirectId, DirectKind, type Draft, type Entry, McpManager } from "../contract.ts";
import { httpServer } from "./http.ts";
import { oauthServer } from "./oauth-server.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const PI = ["mcp", "environments"].map((name) =>
	join(ROOT, "../../node_modules/@earendil-works/pi-roam/plugins", name),
);
const STAND_IN = join(ROOT, "test/stand-in.mjs");

let folder: string;
let heard: string;
let t: TestServer;
let place: WorkspaceId;
const harnesses: TestHarness[] = [];

const asOwner = async <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> =>
	t.host.root(work, context, { principal: await owner(t, context) });

beforeEach(async () => {
	folder = await realpath(await mkdtemp(join(tmpdir(), "mcp-")));
	heard = join(folder, "heard");
	await writeFile(heard, "");
	t = await testServer(
		{ shipped: PI, plugins: [ROOT, TEST_MODEL_PROVIDER], bases: "installed", leaveOut: ["mcp", "environments"] },
		context,
	);
	const { workspace } = await asOwner(async (ctx) => {
		const { info } = await ctx.get(Workspace, { workspace: PI_WORKSPACE });
		return until(info, () => true, within("Pi", ctx));
	});
	place = workspace;
});
afterEach(async () => {
	for (const h of harnesses.splice(0)) await h.close(context);
	await t?.close(context);
	await rm(folder, { recursive: true, force: true });
});

const save = (draft: Partial<Draft>) =>
	asOwner(async (ctx) =>
		(await ctx.get(McpManager, {})).save(
			{
				name: "tool",
				transport: { kind: "program", words: [process.execPath, STAND_IN, "a b"], folder },
				secrets: [
					{ name: "HEARD", value: heard },
					{ name: "SECRET", value: "it's one" },
				],
				perSession: false,
				place,
				...draft,
			},
			ctx,
		),
	);
const servers = () =>
	asOwner(async (ctx) => [...(await until((await ctx.get(McpManager, {})).servers, () => true, ctx))] as Entry[]);
const remove = (id: string) => asOwner(async (ctx) => (await ctx.get(McpManager, {})).remove({ id }, ctx));

/** The tools of `entry` in Pi Roam, once it connected. */
const toolsOf = (entry: Entry) =>
	asOwner(async (ctx) => {
		const thing = entry.thing as McpServerId;
		const at = { workspace: entry.place, thing };
		const server =
			entry.direct === true
				? await ctx.get(DirectKind.contract, { ...at, thing: entry.thing as DirectId })
				: await ctx.get(McpServerKind.contract, at);
		const soon = within("the server to connect", ctx);
		await until(server.status!, ({ kind }) => kind === "connected", soon);
		return (await until(server.tools!, (tools) => tools.length > 0, soon)).map(({ name }) => name);
	});

async function session(): Promise<TestHarness> {
	const machine = await t.host.root(async (ctx) => {
		const { thing } = await ctx.get(OneThing, { kind: ThisDevice.name as KindName });
		return until(thing, (id) => id !== "", within("this device", ctx));
	}, context);
	const h = await testHarness(t, { plugins: [...PI, ROOT], location: { machine, folder } as never }, context);
	harnesses.push(h);
	return h;
}

/** What `tool` of server `name` answers the agent of `h`, once it is what `wanted` wants. */
async function answer(h: TestHarness, name: string, tool: string, wanted: RegExp): Promise<string> {
	let text = "";
	for (let tries = 0; tries < 20 && !wanted.test(text); tries++) {
		const code = `return (await tools.mcp__${name}__${tool}({})).content[0].text;`;
		h.respond([
			fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
			fauxAssistantMessage("Done."),
		]);
		await h.ask("Who?", context);
		text = h.results().at(-1)?.text.split("Output:\n").at(-1) ?? "";
		if (!wanted.test(text)) await new Promise((resolve) => setTimeout(resolve, 200));
	}
	assert.match(text, wanted);
	return text;
}
const who = (h: TestHarness, name: string, wanted = /^\d+ /) => answer(h, name, "who", wanted);

const under = async (path: string): Promise<string> => {
	const names = await readdir(path, { recursive: true, withFileTypes: true });
	const files = names.filter((each) => each.isFile()).map((each) => join(each.parentPath, each.name));
	return (await Promise.all(files.map((file) => readFile(file, "latin1")))).join("\n");
};

it("gives every session the tools of one program, which gets its variables, words and folder", async () => {
	assert.equal(await save({}), "saved");
	const [entry] = await servers();
	assert.deepEqual(entry!.secrets, ["HEARD", "SECRET"]);
	assert.deepEqual(await toolsOf(entry!), ["who"]);
	const [one, two] = [await who(await session(), "tool"), await who(await session(), "tool")];
	assert.match(one, /it's one$/);
	assert.equal(one, two);
	assert.ok((await readFile(heard, "utf8")).includes(`it's one ${folder} a b\n`));

	// The secret is in the user's own files alone, which nobody else can read.
	assert.ok(!(await under(t.dataDir)).includes("it's one"));
	const own = join(t.home, ".config/kht6163-mcp");
	assert.equal((await stat(own)).mode & 0o777, 0o700);
	for (const name of await readdir(own)) assert.equal((await stat(join(own, name))).mode & 0o777, 0o600, name);
});

it("keeps what isn't typed anew, and starts the program with what is", async () => {
	await save({});
	const h = await session();
	await who(h, "tool", /it's one$/);
	const [{ id, thing }] = (await servers()) as [Entry];
	assert.equal(await save({ id, secrets: [{ name: "HEARD" }, { name: "SECRET", value: "two" }] }), "saved");
	assert.equal((await servers())[0]!.thing, thing);
	await who(h, "tool", /two$/);

	assert.equal(await save({ id, secrets: [{ name: "HEARD" }, { name: "OTHER" }] }), "badSecret");
	assert.equal(await save({ id, secrets: [{ name: "HEARD" }, { name: "A B", value: "x" }] }), "badSecret");
	assert.equal(await save({}), "nameTaken");
	assert.equal((await servers()).length, 1);

	assert.equal(await save({ id, name: "renamed", secrets: [{ name: "HEARD" }, { name: "SECRET" }] }), "saved");
	assert.equal((await servers())[0]!.thing, thing);
	await who(h, "renamed", /two$/);
	await remove(id);
	assert.deepEqual(await servers(), []);
	assert.deepEqual(await readdir(join(t.home, ".config/kht6163-mcp")), []);
});

it("runs one for each session through the machine's mcp.json, and leaves the rest of it alone", async (test) => {
	// The session's tools take `~` from here, not from the server's own setting of it.
	const { HOME } = process.env;
	process.env.HOME = t.home;
	test.after(() => {
		process.env.HOME = HOME;
	});
	const file = join(t.home, ".config/pi/mcp.json");
	await mkdir(join(t.home, ".config/pi"), { recursive: true });
	const others = { mcpServers: { mine: { command: "/usr/bin/true", enabled: false } } };
	await writeFile(file, JSON.stringify(others));
	assert.equal(await save({ name: "mine", perSession: true }), "nameTaken");
	assert.equal(await save({ perSession: true }), "saved");
	const [entry] = await servers();
	assert.equal(entry!.thing, null);
	assert.ok(!(await readFile(file, "utf8")).includes("it's one"));
	const [one, two] = [await who(await session(), "tool"), await who(await session(), "tool")];
	assert.notEqual(one, two);

	// Shared from now on: it leaves the file.
	const secrets = [{ name: "HEARD" }, { name: "SECRET" }];
	assert.equal(await save({ id: entry!.id, secrets }), "saved");
	assert.deepEqual(JSON.parse(await readFile(file, "utf8")), others);
	assert.deepEqual(await toolsOf((await servers())[0]!), ["who"]);

	await writeFile(file, "{ broken");
	assert.equal(await save({ id: entry!.id, secrets, perSession: true }), "badFile");
	assert.equal(await readFile(file, "utf8"), "{ broken");
});

it("connects to an address with a token and headers itself, and leaves one without to Pi Roam", async () => {
	const http = await httpServer("right");
	try {
		const transport = { kind: "address", url: `${http.origin}/mcp` } as const;
		const token = { name: "Authorization", value: "Bearer t0ken" };
		const key = { name: "X-Key", value: "right" };
		const secrets = [token, key, { name: "X-Team", value: "one" }];
		assert.equal(await save({ name: "web", transport, secrets }), "saved");
		const [{ id, thing, bearer, direct }] = (await servers()) as [Entry];
		assert.deepEqual([bearer, direct], [true, true]);
		assert.deepEqual(await toolsOf((await servers())[0]!), ["ask"]);
		const h = await session();
		await answer(h, "web", "ask", /^team one$/);
		assert.ok(http.asked.every(({ headers }) => headers.authorization === "Bearer t0ken"));
		assert.ok(http.asked.every(({ headers }) => headers["x-key"] === "right"));
		// No program starts for it.
		assert.deepEqual(await readdir(join(t.home, ".config/kht6163-mcp")), [`${id}.json`]);
		assert.ok(!(await under(t.dataDir)).includes("t0ken"));

		// Each is kept unless typed anew, and the session goes on with what is.
		const names = [{ name: "Authorization" }, { name: "X-Key" }, { name: "X-Team", value: "two" }];
		assert.equal(await save({ id, name: "web", transport, secrets: names }), "saved");
		assert.equal((await servers())[0]!.thing, thing);
		await answer(h, "web", "ask", /^team two$/);
		assert.equal(http.asked.at(-1)!.headers.authorization, "Bearer t0ken");
		const twice = [...names, { name: "authorization", value: "x" }];
		assert.equal(await save({ id, name: "web", transport, secrets: twice }), "badSecret");

		// Without any it is Pi Roam's, and with one ours again.
		assert.equal(await save({ id, name: "web", transport, secrets: [] }), "saved");
		const [plain] = (await servers()) as [Entry];
		assert.equal(plain.direct, undefined);
		const kept = await asOwner(async (ctx) => {
			const server = await ctx.get(McpServerKind.contract, { workspace: place, thing: plain.thing as McpServerId });
			return until(server.transport!, () => true, ctx);
		});
		assert.equal(kept?.kind, "http");
		assert.equal(await save({ id, name: "web", transport, secrets: [key] }), "saved");
		assert.deepEqual(await toolsOf((await servers())[0]!), ["ask"]);
		await remove(id);
		assert.deepEqual(await servers(), []);
	} finally {
		http.close();
	}
});

it("says that a key is refused, and takes none along to another origin", async () => {
	const [http, other] = [await httpServer("right"), await httpServer("right")];
	try {
		const failed = (entry: Entry) =>
			asOwner(async (ctx) => {
				const at = { workspace: entry.place, thing: entry.thing as DirectId };
				const { status } = await ctx.get(DirectKind.contract, at);
				const now = await until(status!, ({ kind }) => kind === "failed", within("it to fail", ctx));
				return now.kind === "failed" ? now.problem : undefined;
			});
		const draft = (path: string, value: string) => ({
			name: "web",
			transport: { kind: "address" as const, url: `${http.origin}${path}` },
			secrets: [{ name: "X-Key", value }],
		});
		assert.equal(await save(draft("/mcp", "wr0ng-key")), "saved");
		const [entry] = (await servers()) as [Entry];
		const refusal = await failed(entry);
		assert.equal(refusal?.message.key, "refusedKey");
		assert.ok(!JSON.stringify(refusal).includes("wr0ng-key"));

		http.elsewhere.at = `${other.origin}/mcp`;
		assert.equal(await save({ id: entry.id, ...draft("/moved", "right") }), "saved");
		assert.equal((await failed(entry))?.message.key, "httpStatus");
		assert.equal(other.asked.length, 0);
	} finally {
		http.close();
		other.close();
	}
});

/** The status of `entry` in Pi Roam, once it is a `kind`. */
const statusOf = (entry: Entry, kind: string) =>
	asOwner(async (ctx) => {
		const at = { workspace: entry.place, thing: entry.thing as McpServerId };
		const server = await ctx.get(McpServerKind.contract, at);
		return until(server.status!, (status) => status.kind === kind, within(`a status of ${kind}`, ctx));
	});

/** Signs in at server `id` as its page does, the browser being `fetch`; why it failed, if it did. */
const signIn = (id: string) =>
	asOwner(async (ctx) => {
		const manager = await ctx.get(McpManager, {});
		const attempt: AttemptId = await manager.startSignIn({ id, method: "oauth" }, ctx);
		const own = await ctx.get(CredentialSignIn, {});
		const soon = within("the sign-in", ctx);
		const step = await until(own.attempt, (now) => now?.status === "ended" || !!now?.notices.length, soon);
		if (step?.status === "ended") return step.failure.said;
		const [notice] = step!.notices;
		assert.ok(notice?.type === "auth_url");
		assert.equal((await fetch(notice.url)).status, 200);
		await until(own.attempt, (now) => now?.status === "done", soon);
		await manager.signIn({ id, attempt }, ctx);
		return undefined;
	});

it("signs in under the name given, renews it, and drops it with the address", async () => {
	const lasts = { seconds: 1 };
	const oauth = await oauthServer("An App", lasts);
	try {
		const url = `${oauth.origin}/mcp`;
		const named = (clientName: string, at = url) => ({
			name: "named",
			transport: { kind: "address" as const, url: at, clientName },
			secrets: [],
		});
		const headers = [{ name: "X-Key", value: "x" }];
		assert.equal(await save({ ...named("An App"), secrets: headers }), "headersAndName");
		assert.equal(await save(named("Another")), "saved");
		const [first] = (await servers()) as [Entry];
		const { id } = first;
		await statusOf(first, "signIn");
		assert.match(JSON.stringify(await signIn(id)), /named \\"Another\\" \(403\)/);

		// The same server in Pi Roam, by its other name.
		assert.equal(await save({ id, ...named("An App") }), "saved");
		assert.equal((await servers())[0]!.thing, first.thing);
		assert.equal(await signIn(id), undefined);
		assert.deepEqual(oauth.registered, ["Another", "An App"]);
		const [signedIn] = (await servers()) as [Entry];
		assert.deepEqual(await toolsOf(signedIn), ["ask"]);
		// Its token was about to run out from the start.
		assert.ok(oauth.grants.includes("refresh_token"));

		const file = join(t.home, ".config/kht6163-mcp", `${id}.oauth.json`);
		assert.equal((await stat(file)).mode & 0o777, 0o600);
		assert.ok(!(await under(t.dataDir)).includes("refresh-"));

		// What isn't its sign-in's leaves it signed in.
		assert.equal(await save({ id, ...named("An App"), name: "renamed" }), "saved");
		assert.deepEqual(await toolsOf((await servers())[0]!), ["ask"]);
		assert.ok((await servers())[0]!.signIn);

		assert.equal(await save({ id, ...named("An App", `${oauth.origin}/other/mcp`) }), "saved");
		const [moved] = (await servers()) as [Entry];
		assert.equal(moved.signIn, undefined);
		await assert.rejects(stat(file));
		await statusOf(moved, "signIn");

		// Without a name, Pi Roam signs in to it.
		assert.equal(await save({ id, name: "named", transport: { kind: "address", url }, secrets: [] }), "saved");
		const [plain] = (await servers()) as [Entry];
		assert.notEqual(plain.thing, first.thing);
		const source = await asOwner(async (ctx) => {
			const at = { workspace: place, thing: plain.thing as McpServerId };
			return until((await ctx.get(McpServerKind.contract, at)).source!, () => true, ctx);
		});
		assert.equal(source, null);
		await remove(id);
		assert.deepEqual(await readdir(join(t.home, ".config/kht6163-mcp")), []);
	} finally {
		oauth.close();
	}
});

it("lets go of a server that was removed in Pi Roam", async () => {
	for (const name of ["one", "two"]) await save({ name });
	const [one, two] = (await servers()) as [Entry, Entry];
	await asOwner(async (ctx) => {
		const { removeThing } = withTicks(await ctx.get(Workspace, { workspace: place }), "move")!;
		for (const { thing } of [one, two]) await removeThing({ thing: thing! }, ctx);
	});
	await remove(one.id);
	assert.deepEqual(
		(await servers()).map(({ name }) => name),
		["two"],
	);
	// Saved again, it is back.
	assert.equal(await save({ id: two.id, name: "two", secrets: [{ name: "HEARD" }, { name: "SECRET" }] }), "saved");
	assert.deepEqual(await toolsOf((await servers())[0]!), ["who"]);
});

it("serves owners alone", async () => {
	const editor = await person(t, { name: "Anna", in: [place] }, context);
	await refused(
		t.host.root(async (ctx) => (await ctx.get(McpManager, {})).remove({ id: "x" }, ctx), context, {
			principal: editor,
		}),
		"forbidden",
	);
});
