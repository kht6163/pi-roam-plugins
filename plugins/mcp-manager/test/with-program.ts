// What the page test starts with: the command line of the stand-in server, which no page can know.
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const server = async () => ({
	env: {
		MCP_TEST_HEARD: join(await mkdtemp(join(tmpdir(), "mcp-page-")), "heard"),
		MCP_TEST_PROGRAM: fileURLToPath(new URL("stand-in.mjs", import.meta.url)),
		MCP_TEST_NODE: process.execPath,
	},
});
