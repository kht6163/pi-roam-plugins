import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { connect, look, placeNow } from "../installed.ts";

let folder: string;
let origin: string;
let env: { HINDSIGHT_PI_RUNTIME: string; HINDSIGHT_CONFIG: string };
/** What each request came with: its path and its key. */
let asked: [string | undefined, string | undefined][];
const server = createServer((request, response) => {
	asked.push([request.url, request.headers.authorization]);
	const isIn = request.url === "/open/v1/default/banks" || request.headers.authorization === "Bearer right";
	response.statusCode = request.url?.endsWith("/v1/default/banks") ? (isIn ? 200 : 401) : 404;
	response.end(request.url?.startsWith("/other/") ? "<html>" : JSON.stringify({ banks: [] }));
});

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "hindsight-"));
	env = { HINDSIGHT_PI_RUNTIME: join(folder, "pi.js"), HINDSIGHT_CONFIG: join(folder, "own/config.json") };
	asked = [];
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	await writeFile(env.HINDSIGHT_PI_RUNTIME, "");
});
afterEach(async () => {
	server.closeAllConnections();
	await new Promise((resolve) => server.close(resolve));
	await rm(folder, { recursive: true, force: true });
});

const kept = async () => JSON.parse(await readFile(env.HINDSIGHT_CONFIG, "utf8"));
const settings = async (own: object) => {
	env.HINDSIGHT_CONFIG = join(folder, "config.json");
	await writeFile(env.HINDSIGHT_CONFIG, JSON.stringify(own));
};

it("finds the server as Hindsight's own settings go", async () => {
	const cloud = "https://api.hindsight.ai";
	assert.deepEqual(await placeNow(env), { mode: "cloud", address: cloud, hasKey: false });
	const outside = { ...env, HINDSIGHT_API_URL: "http://env/", HINDSIGHT_API_TOKEN: "k" };
	assert.deepEqual(await placeNow(outside), { mode: "self-hosted", address: "http://env", hasKey: true });
	await settings({ serverMode: "daemon", apiPort: 1234 });
	assert.deepEqual(await placeNow(env), { mode: "daemon", address: "http://127.0.0.1:1234", hasKey: false });
	await settings({ apiUrl: "http://all", apiToken: "a", harnesses: { pi: { apiUrl: "http://ann:pw@pi/x" } } });
	assert.deepEqual(await placeNow(env), { mode: "self-hosted", address: "http://pi/x", hasKey: true });
	await settings({ apiUrl: "http://all", apiTokenEnv: "WORK" });
	assert.equal((await placeNow({ ...env, WORK: "w" })).hasKey, true);
});

it("says how the connection is", async () => {
	assert.deepEqual(await look({ ...env, HINDSIGHT_PI_RUNTIME: join(folder, "none") }), { kind: "missing" });
	await settings({ apiUrl: `${origin}/open` });
	assert.deepEqual(await look(env), { kind: "ready", server: origin });
	await settings({ apiUrl: origin, apiToken: "wrong" });
	assert.deepEqual(await look(env), { kind: "denied", server: origin });
	await settings({ apiUrl: origin, apiToken: "right" });
	assert.deepEqual(await look(env), { kind: "ready", server: origin });
	await settings({ apiUrl: `${origin}/other`, apiToken: "right" });
	assert.deepEqual(await look(env), { kind: "offline", server: origin });
});

it("keeps a server that let us in, and nothing else", async () => {
	const own = (address: string, key?: string) => connect({ mode: "self-hosted", address, key }, env);
	for (const address of ["", "localhost:8888", "ftp://x", "http://ann:pw@x"])
		assert.equal(await own(address), "badAddress");
	assert.equal(await own(origin), "refused");
	assert.equal(await own(origin, "wrong"), "refused");
	assert.equal(await own(origin, "키"), "refused");
	assert.equal(await own("http://127.0.0.1:1"), "noAnswer");
	await assert.rejects(kept());

	assert.equal(await own(` ${origin}/ `, " right "), "connected");
	assert.deepEqual(await kept(), { serverMode: "self-hosted", apiUrl: origin, apiToken: "right" });
	assert.equal((await stat(env.HINDSIGHT_CONFIG)).mode & 0o777, 0o600);
	// The key kept for the same server.
	assert.equal(await own(origin), "connected");
	assert.equal((await kept()).apiToken, "right");
});

it("keeps the other settings, and takes no key to another server", async () => {
	await settings({
		apiUrl: origin,
		apiToken: "right",
		apiHeaders: { "x-secret": "s" },
		autoInject: "pages",
		banks: { a: { gitIngest: "full" } },
		harnesses: { pi: { apiUrl: `${origin}/pi`, disabled: false }, codex: { disabled: true } },
	});
	assert.equal(await connect({ mode: "self-hosted", address: `${origin}/open` }, env), "connected");
	assert.deepEqual(asked, [["/open/v1/default/banks", undefined]]);
	assert.deepEqual(await kept(), {
		serverMode: "self-hosted",
		apiUrl: `${origin}/open`,
		autoInject: "pages",
		banks: { a: { gitIngest: "full" } },
		harnesses: { pi: { disabled: false }, codex: { disabled: true } },
	});
	assert.deepEqual(await look(env), { kind: "ready", server: origin });
});

it("leaves settings alone that are no JSON", async () => {
	await settings({});
	await writeFile(env.HINDSIGHT_CONFIG, "{ // mine");
	assert.equal(await connect({ mode: "self-hosted", address: `${origin}/open` }, env), "badFile");
	assert.equal(await readFile(env.HINDSIGHT_CONFIG, "utf8"), "{ // mine");
});
