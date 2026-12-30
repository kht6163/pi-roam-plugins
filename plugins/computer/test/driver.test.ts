import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { driverFile, install, look, stampOf, whyOf } from "../driver.ts";

const STAND_IN = fileURLToPath(new URL("stand-in.mjs", import.meta.url));

let folder: string;
beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "computer-"));
	process.env.HEARD = join(folder, "heard");
});
afterEach(() => rm(folder, { recursive: true, force: true }));

it("finds the driver named, and sees that there is none", async () => {
	assert.equal(driverFile({ CUA_DRIVER_PATH: STAND_IN }), STAND_IN);
	assert.equal(driverFile({ CUA_DRIVER_PATH: join(folder, "none") }), undefined);
	assert.equal(stampOf(undefined), "");
	assert.equal((await look(undefined)).status.kind, "missing");
});

for (const [version, kind] of Object.entries({
	"0.22.1": "old",
	"0.88.9": "old",
	"0.89.0": "ready",
	"0.100.0": "ready",
	"1.0.0": "ready",
}))
	it(`takes ${version} as ${kind}`, async () => {
		await writeFile(`${process.env.HEARD}.version`, version);
		const { status, driver } = await look(STAND_IN);
		assert.deepEqual(status, { kind, version });
		assert.equal(JSON.parse(driver.tools).length, kind === "ready" ? 2 : 0);
	});

it("says so when the driver doesn't answer", async () => {
	assert.equal((await look(STAND_IN)).status.kind, "broken");
});

it(
	"runs the installer for the driver alone, and tells why it failed",
	{ skip: process.platform === "win32" },
	async () => {
		const script = join(folder, "install.sh");
		const env = { ...process.env, CUA_DRIVER_INSTALLER: `file://${script}` };
		await writeFile(
			script,
			'echo "$CUA_DRIVER_NO_CONNECT$CUA_DRIVER_NO_PERMISSIONS$CUA_DRIVER_NO_MODIFY_PATH" > "$HEARD"',
		);
		await install(env);
		assert.equal(readFileSync(process.env.HEARD!, "utf8"), "111\n");

		await writeFile(script, "echo no space left >&2; exit 4");
		const why = await install(env).then(() => "", whyOf);
		assert.equal(why, "no space left");

		await rm(script);
		await rm(process.env.HEARD!);
		await assert.rejects(install(env));
		assert.equal(existsSync(process.env.HEARD!), false);
	},
);
