// What the page test starts with: a driver that is too old, and an installer that brings a new one.
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const server = async () => {
	const heard = join(await mkdtemp(join(tmpdir(), "computer-")), "heard");
	const installer = `${heard}.sh`;
	await writeFile(`${heard}.version`, "0.22.1");
	await writeFile(installer, `sleep 1; printf 0.89.0 > "$HEARD.version"`);
	return {
		env: {
			HEARD: heard,
			CUA_DRIVER_PATH: fileURLToPath(new URL("stand-in.mjs", import.meta.url)),
			CUA_DRIVER_INSTALLER: `file://${installer}`,
		},
	};
};
