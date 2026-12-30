// What starts a server: the script with its secrets, and the bridge to an address.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { script } from "../files.ts";
import { httpServer } from "./http.ts";

const run = promisify(execFile);
const NONE = { home: "/nowhere", bridge: "/nowhere" };

it("gives a program its words, folder and variables as they are, whatever is in them", async (t) => {
	const folder = await realpath(await mkdtemp(join(tmpdir(), "mcp it's ")));
	t.after(() => rm(folder, { recursive: true, force: true }));
	const odd = `it's $HOME \`id\` $(id) "q" \\ \n한글`;
	const show = "console.log(JSON.stringify([process.cwd(), process.env.A, process.env.B, process.argv.slice(1)]))";
	// As an mcp.json has them.
	const outside = "$" + "{FROM_OUTSIDE}";
	const words = [process.execPath, "-e", show, odd, "", `--url=${outside}/x`];
	const file = join(folder, "s.sh");
	await writeFile(file, script({ kind: "program", words, folder }, { A: odd, B: `a${outside}'b` }, NONE));
	const { stdout } = await run("/bin/sh", [file], { env: { ...process.env, FROM_OUTSIDE: `o "u" $x` } });
	assert.deepEqual(JSON.parse(stdout), [folder, odd, `ao "u" $x'b`, [odd, "", `--url=o "u" $x/x`]]);
});

it("finds a program that only the login shell knows of", async (t) => {
	const folder = await mkdtemp(join(tmpdir(), "mcp-"));
	t.after(() => rm(folder, { recursive: true, force: true }));
	await writeFile(join(folder, "only-there"), "#!/bin/sh\necho found\n", { mode: 0o755 });
	await writeFile(join(folder, "shell"), `#!/bin/sh\necho hello\nprintf '\\n%s' "${folder}:/usr/bin:/bin"\n`, {
		mode: 0o755,
	});
	const file = join(folder, "s.sh");
	await writeFile(file, script({ kind: "program", words: ["only-there"], folder: "" }, {}, NONE));
	const { stdout } = await run("/bin/sh", [file], { env: { PATH: "/usr/bin:/bin", SHELL: join(folder, "shell") } });
	assert.equal(stdout, "found\n");
});

/** Says `messages` to the bridge, one after the other's answer, and what it answers. */
async function bridged(url: string, key: string, messages: readonly object[]) {
	const child = spawn(process.execPath, [fileURLToPath(new URL("../bridge.mjs", import.meta.url))], {
		env: { MCP_BRIDGE_URL: url, MCP_BRIDGE_NAME_0: "X-Key", MCP_BRIDGE_VALUE_0: key },
	});
	let out = "";
	child.stdout.on("data", (data) => {
		out += data;
	});
	const lines = () =>
		out
			.split("\n")
			.filter(Boolean)
			.map((line) => JSON.parse(line));
	const count = messages.filter((each) => "id" in each).length;
	// All at once: it keeps those after the first waiting for the session.
	for (const each of messages) child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...each })}\n`);
	const end = Date.now() + 5_000;
	while (lines().length < count && Date.now() < end) await new Promise((resolve) => setTimeout(resolve, 10));
	const ended = new Promise((resolve) => child.on("close", resolve));
	child.stdin.end();
	await ended;
	return lines();
}

it("bridges to an address with its headers and the session it was given", async (t) => {
	const server = await httpServer("right");
	t.after(server.close);
	const said = await bridged(`${server.origin}/mcp`, "right", [
		{ id: 1, method: "initialize", params: {} },
		{ method: "notifications/initialized" },
		{ id: 2, method: "tools/list" },
	]);
	assert.deepEqual(said.map(({ id }) => id).sort(), [1, 2]);
	assert.equal(said.find(({ id }) => id === 2).result.tools[0].name, "ask");
	assert.ok(server.asked.every(({ headers }) => headers["x-key"] === "right"));
	const later = server.asked.filter(({ said }) => said !== "initialize");
	assert.ok(later.every(({ headers }) => headers["mcp-session-id"] === "one"));
	assert.equal(server.asked.at(-1)!.method, "DELETE");
});

it("says that a key is refused, and takes none along to another address", async (t) => {
	const server = await httpServer("right");
	t.after(server.close);
	const ask = [{ id: 1, method: "initialize", params: {} }];
	const [refused] = await bridged(`${server.origin}/mcp`, "wrong", ask);
	assert.match(refused.error.message, /401 \(check its API key\)/);
	const [moved] = await bridged(`${server.origin}/moved`, "right", ask);
	assert.match(moved.error.message, /307/);
	assert.equal(server.asked.length, 2);
	const [nobody] = await bridged("http://127.0.0.1:1/mcp", "x", ask);
	assert.ok(nobody.error.message.length > 0);
});
