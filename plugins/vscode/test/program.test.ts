import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readlink, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { buildOf, findCode, readEnv, shareExtensions, shellEnv, startCode } from "../program.ts";
import { fakeCode } from "./fake-code.ts";

it("reads the login shell's PATH past what its startup files print, and finds code on it", async () => {
	const { shell, bin } = await fakeCode();
	const env = await shellEnv({ SHELL: shell, PATH: "/nowhere", KEPT: "1" });
	assert.equal(env.PATH, `${bin}:/usr/bin:/bin`);
	assert.equal(env.KEPT, "1");
	assert.equal(await findCode(env, "linux"), `${bin}/code`);
	assert.equal(await findCode({ PATH: "/nowhere", HOME: "/nowhere" }, "linux"), undefined);
});

it("keeps the server's environment when the shell can't be read", async () => {
	const own = { SHELL: "/nowhere/shell", PATH: "/bin" };
	assert.deepEqual(await shellEnv(own), own);
	assert.deepEqual(readEnv("nothing marked"), {});
});

it("asks the installed VS Code for its build", async () => {
	const { bin } = await fakeCode();
	assert.equal(await buildOf(`${bin}/code`, process.env), "ab".repeat(20));
	assert.equal(await buildOf("/bin/echo", process.env), undefined);
	assert.equal(await buildOf("/nowhere/code", process.env), undefined);
});

it("shares the installed VS Code's extensions, and never removes a real folder", async () => {
	const { home } = await fakeCode();
	const data = `${home}/data`;
	await shareExtensions(data, { VSCODE_EXTENSIONS: `${home}/older` });
	await shareExtensions(data, { HOME: home });
	await shareExtensions(data, { HOME: home });
	assert.equal(await readlink(`${data}/extensions`), `${home}/.vscode/extensions`);
	assert.equal(existsSync(`${home}/older`), true);
	await mkdir(`${home}/own/extensions`, { recursive: true });
	await writeFile(`${home}/own/extensions/kept`, "");
	await assert.rejects(shareExtensions(`${home}/own`, { HOME: home }));
	assert.equal(existsSync(`${home}/own/extensions/kept`), true);
});

it("stops everything it started, and removes its folder", async () => {
	const { bin, home } = await fakeCode();
	const running = await startCode({ code: `${bin}/code`, token: "secret", env: process.env, data: `${home}/data` });
	assert.equal(existsSync(running.socket), true);
	await running.stop();
	await running.ended;
	assert.equal(existsSync(running.socket), false);
});

it("tells why it can't start, without the token", async () => {
	const { bin, home } = await fakeCode();
	const env = { ...process.env, FAKE_CODE_FAILS: "1" };
	await assert.rejects(startCode({ code: `${bin}/code`, token: "secret", env, data: `${home}/data` }), {
		message: "broken with …",
	});
});

it("ends with the process that started it, however that ended", async () => {
	const { bin, home } = await fakeCode();
	const start = { code: `${bin}/code`, token: "secret", env: {}, data: `${home}/data` };
	const program = fileURLToPath(new URL("../program.ts", import.meta.url));
	const script = `import { startCode } from ${JSON.stringify(program)};
		const running = await startCode(${JSON.stringify(start)});
		console.log(running.socket);
		setInterval(() => {}, 1000);`;
	const flags = ["--import", "@earendil-works/pi-roam/v1/testing/register", "--input-type=module", "-e", script];
	const parent = spawn(process.execPath, flags, { stdio: ["ignore", "pipe", "inherit"] });
	const socket = await new Promise<string>((resolve) =>
		parent.stdout.once("data", (line) => resolve(`${line}`.trim())),
	);
	const { request } = await import("node:http");
	const answers = () =>
		new Promise<boolean>((resolve) => {
			const asked = request({ socketPath: socket, path: "/version" }, (answer) => resolve(answer.resume() !== null));
			asked.on("error", () => resolve(false));
			asked.end();
		});
	assert.equal(await answers(), true);
	parent.kill("SIGKILL");
	for (let tries = 0; await answers(); tries++) {
		assert.ok(tries < 100, "it still runs");
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
	assert.equal(existsSync(dirname(socket)), false);
});
