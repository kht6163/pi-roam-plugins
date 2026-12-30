import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { look, serverUrl } from "../installed.ts";

it("says whether Hindsight is installed and its server answers, by Hindsight's own settings", async (test) => {
	const folder = await mkdtemp(join(tmpdir(), "hindsight-"));
	const server = createServer((request, response) => {
		response.statusCode = request.url === "/base/health" ? 200 : 404;
		response.end();
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	test.after(async () => {
		server.close();
		await rm(folder, { recursive: true, force: true });
	});
	const origin = `127.0.0.1:${(server.address() as AddressInfo).port}`;
	const env = { HINDSIGHT_PI_RUNTIME: join(folder, "pi.js"), HINDSIGHT_CONFIG: join(folder, "config.json") };
	const settings = (own: object) => writeFile(env.HINDSIGHT_CONFIG, JSON.stringify(own));

	assert.deepEqual(await look(env), { kind: "missing" });
	await writeFile(env.HINDSIGHT_PI_RUNTIME, "");
	assert.equal(await serverUrl(env), "https://api.hindsight.ai");
	assert.equal(await serverUrl({ ...env, HINDSIGHT_API_URL: "http://env" }), "http://env");
	await settings({ serverMode: "daemon", apiPort: 1234 });
	assert.equal(await serverUrl(env), "http://127.0.0.1:1234");
	await settings({ apiUrl: `http://ann:secret@${origin}/other` });
	assert.deepEqual(await look(env), { kind: "offline", server: `http://${origin}` });
	await settings({ apiUrl: `http://${origin}/base/` });
	assert.deepEqual(await look(env), { kind: "ready", server: `http://${origin}` });
});
