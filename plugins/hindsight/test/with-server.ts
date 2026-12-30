// What the page test starts with: a server that wants the key "right", and settings of Hindsight's in a folder of its own.
import { mkdtemp, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const server = async () => {
	const folder = await mkdtemp(join(tmpdir(), "hindsight-"));
	const own = createServer((request, response) => {
		response.statusCode = request.headers.authorization === "Bearer right" ? 200 : 401;
		response.end(JSON.stringify({ banks: [] }));
	});
	await new Promise<void>((resolve) => own.listen(0, "127.0.0.1", resolve));
	own.unref();
	const config = join(folder, "settings.json");
	await writeFile(
		config,
		JSON.stringify({ apiUrl: `http://127.0.0.1:${(own.address() as AddressInfo).port}`, apiToken: "old" }),
	);
	await writeFile(join(folder, "pi.js"), "");
	return { env: { HINDSIGHT_CONFIG: config, HINDSIGHT_PI_RUNTIME: join(folder, "pi.js") } };
};
