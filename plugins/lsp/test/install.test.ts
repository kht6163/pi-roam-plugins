// What a server's makers publish, from their newest version to a program that runs; the download is a file here.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { pathToFileURL } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { install, isStale, look, remove } from "../install.ts";
import { LANGUAGES } from "../languages.ts";
import { localShell } from "../shell.ts";

const LUA = LANGUAGES.find(({ name }) => name === "Lua")!;
const { HOME, SHELL, PATH } = process.env;
const { fetch } = globalThis;

let home: string;
let shell: ReturnType<typeof localShell>;
const lua = () => join(home, ".local/share/pi-language-servers/lua");

/** The newest release is `version`, its program prints that; `sum`: the checksum its makers tell, when it is wrong. */
async function publish(version: string, sum?: string) {
	const made = join(home, "made");
	await mkdir(join(made, "bin"), { recursive: true });
	await writeFile(join(made, "bin/lua-language-server"), `#!/bin/sh\necho "${version} $1"\n`);
	await chmod(join(made, "bin/lua-language-server"), 0o755);
	const file = join(home, `${version}.tar.gz`);
	execFileSync("tar", ["-czf", file, "-C", made, "bin"]);
	const digest = `sha256:${
		sum ??
		createHash("sha256")
			.update(await readFile(file))
			.digest("hex")
	}`;
	const assets = ["darwin", "linux"].flatMap((os) =>
		["arm64", "x64"].map((arch) => ({
			name: `lua-language-server-${version}-${os}-${arch}.tar.gz`,
			browser_download_url: pathToFileURL(file).href,
			digest,
		})),
	);
	globalThis.fetch = async (url) => {
		assert.equal(String(url), "https://api.github.com/repos/LuaLS/lua-language-server/releases/latest");
		return Response.json({ tag_name: version, assets });
	};
}

beforeEach(async () => {
	home = await mkdtemp(join(tmpdir(), "lsp-install-"));
	// No shell of this machine's owner.
	Object.assign(process.env, { HOME: home, SHELL: "/usr/bin/false", PATH: "/usr/bin:/bin" });
	shell = localShell();
});
afterEach(async () => {
	globalThis.fetch = fetch;
	Object.assign(process.env, { HOME, SHELL: SHELL ?? "/bin/sh", PATH });
	await rm(home, { recursive: true, force: true });
});

it("installs, updates and removes one, keeping the version before", async () => {
	const now = async () => (await look([LUA], shell, context))[0]!;
	assert.deepEqual(await now(), { version: "", bytes: 0, elsewhere: "" });
	assert.equal(await isStale(LUA, shell, context), true);
	for (const version of ["1.0", "1.1", "1.2"]) {
		await publish(version);
		await install(LUA, shell, context);
		assert.equal((await now()).version, version);
		const program = join(lua(), "current/bin/lua-language-server");
		assert.equal(execFileSync(program, ["a b"], { encoding: "utf8" }), `${version} a b\n`);
	}
	await install(LUA, shell, context);
	assert.deepEqual((await readdir(lua())).sort(), ["1.1", "1.2", "checked", "current"]);
	assert.ok((await now()).bytes > 0);
	assert.equal(await isStale(LUA, shell, context), false);
	await remove(LUA, shell, context);
	assert.equal((await now()).version, "");
	await assert.rejects(readdir(lua()));
});

it("leaves the one there alone when a download isn't what its makers published", async () => {
	await publish("1.0");
	await install(LUA, shell, context);
	await publish("1.1", "0".repeat(64));
	await assert.rejects(install(LUA, shell, context), /The checksum of .*1\.1\.tar\.gz is wrong/);
	assert.equal((await look([LUA], shell, context))[0]!.version, "1.0");
	assert.deepEqual((await readdir(lua())).sort(), ["1.0", "checked", "current"]);
});

it("tells the person's own, and what is missing to install one", async () => {
	await mkdir(join(home, "own"));
	await writeFile(join(home, "own/pylsp"), "");
	await chmod(join(home, "own/pylsp"), 0o755);
	process.env.PATH = `${join(home, "own")}:/usr/bin:/bin`;
	shell = localShell();
	const python = LANGUAGES.find(({ name }) => name === "Python")!;
	assert.equal((await look([python], shell, context))[0]!.elsewhere, join(home, "own/pylsp"));
	await assert.rejects(install(python, shell, context), /npm is needed for that and isn't installed/);
});
