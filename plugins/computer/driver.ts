// The Cua Driver installed on this machine: where it is, what it can do, and its own programs that set it up.
import { execFile } from "node:child_process";
import { existsSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { McpClient, StdioTransport } from "@earendil-works/pi-roam/v1/server";
import { type Driver, type DriverTool, OLDEST, type Permissions, type Status } from "./contract.ts";

const run = promisify(execFile);

const NAME = process.platform === "win32" ? "cua-driver.exe" : "cua-driver";

/** Its program; `CUA_DRIVER_PATH` names another one. `undefined`: not installed. */
export function driverFile(env: NodeJS.ProcessEnv = process.env): string | undefined {
	if (env.CUA_DRIVER_PATH !== undefined) return existsSync(env.CUA_DRIVER_PATH) ? env.CUA_DRIVER_PATH : undefined;
	const folders = [join(homedir(), ".local/bin"), ...(env.PATH ?? "").split(delimiter).filter((each) => each !== "")];
	return [
		...folders.map((folder) => join(folder, NAME)),
		"/Applications/CuaDriver.app/Contents/MacOS/cua-driver",
	].find((file) => existsSync(file));
}

/** Changes as the driver is installed, updated or removed. */
export function stampOf(file: string | undefined): string {
	if (file === undefined) return "";
	const real = realpathSync(file);
	const { mtimeMs, size } = statSync(real);
	return `${file} ${real} ${mtimeMs} ${size}`;
}

export const NO_DRIVER: Driver = { known: true, command: "", version: "", tools: "[]" };

/** Asks the driver at `file` for its version and tools; that takes no permissions. */
export async function look(file: string | undefined): Promise<{ readonly status: Status; readonly driver: Driver }> {
	if (file === undefined) return { status: { kind: "missing" }, driver: NO_DRIVER };
	let version = "?";
	try {
		const { stdout } = await run(file, ["--version"], { timeout: 20_000 });
		version = /\d+\.\d+\.\d+\S*/.exec(stdout)?.[0] ?? version;
		if (isOld(version)) return { status: { kind: "old", version }, driver: NO_DRIVER };
		const tools = JSON.stringify(await toolsOf(file));
		return { status: { kind: "ready", version }, driver: { known: true, command: file, version, tools } };
	} catch {
		return { status: { kind: "broken", version }, driver: NO_DRIVER };
	}
}

const isOld = (version: string) => version.localeCompare(OLDEST, "en", { numeric: true }) < 0;

async function toolsOf(command: string): Promise<DriverTool[]> {
	const client = new McpClient({ name: "Pi", version: "1", requestTimeoutMs: 20_000 });
	try {
		// In this process alone: no app of the driver's starts only to list them.
		await client.connect(new StdioTransport({ command, args: ["mcp", "--direct"], cwd: homedir() }));
		const tools = await client.listTools();
		return tools.map(({ name, description = "", inputSchema }) => ({ name, description, inputSchema }));
	} finally {
		await client.close();
	}
}

export async function permissionsNow(file: string | undefined): Promise<Permissions> {
	if (process.platform !== "darwin") return "free";
	if (file === undefined) return "unknown";
	try {
		const { stdout } = await run(file, ["permissions", "status", "--json"], { timeout: 20_000 });
		const said = JSON.parse(stdout) as Record<string, unknown>;
		if (said.daemon_running === false) return "unknown";
		return said.accessibility === true && said.screen_recording === true ? "granted" : "needed";
	} catch {
		return "unknown";
	}
}

/** Its installer is a shell script here; Windows has another one. */
export const CAN_INSTALL = process.platform !== "win32";

const INSTALLER = "https://cua.ai/driver/install.sh";

/** The driver's own installer, which also updates; nothing but the driver: it connects no other agent to it. */
export async function install(env: NodeJS.ProcessEnv = process.env): Promise<void> {
	const quiet = { CUA_DRIVER_NO_CONNECT: "1", CUA_DRIVER_NO_PERMISSIONS: "1", CUA_DRIVER_NO_TEST: "1" };
	const script = 'set -euo pipefail; script="$(curl -fsSL "$0")"; exec /bin/bash -c "$script"';
	await run("/bin/bash", ["-c", script, env.CUA_DRIVER_INSTALLER ?? INSTALLER], {
		env: { ...env, ...quiet, CUA_DRIVER_NO_MODIFY_PATH: "1" },
		timeout: 15 * 60_000,
		maxBuffer: 16 * 1024 * 1024,
	});
}

/** Has macOS ask, one switch after the other, and waits for the person. */
export async function allow(file: string): Promise<void> {
	await run(file, ["permissions", "grant"], { timeout: 10 * 60_000 });
}

/** The end of what a program said as it failed. */
export function whyOf(error: unknown): string {
	const { stderr, message } = error as { readonly stderr?: string; readonly message?: string };
	const said = (stderr?.trim() || message || String(error)).trim();
	return said.split("\n").slice(-4).join("\n").slice(-600);
}
