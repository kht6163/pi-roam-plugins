// What starts a program: the script with its secrets.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { promisify } from "node:util";
import { script } from "../files.ts";

const run = promisify(execFile);

it("gives a program its words, folder and variables as they are, whatever is in them", async (t) => {
	const folder = await realpath(await mkdtemp(join(tmpdir(), "mcp it's ")));
	t.after(() => rm(folder, { recursive: true, force: true }));
	const odd = `it's $HOME \`id\` $(id) "q" \\ \n한글`;
	const show = "console.log(JSON.stringify([process.cwd(), process.env.A, process.env.B, process.argv.slice(1)]))";
	// As an mcp.json has them.
	const outside = "$" + "{FROM_OUTSIDE}";
	const words = [process.execPath, "-e", show, odd, "", `--url=${outside}/x`];
	const file = join(folder, "s.sh");
	await writeFile(file, script({ kind: "program", words, folder }, { A: odd, B: `a${outside}'b` }, "/nowhere"));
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
	await writeFile(file, script({ kind: "program", words: ["only-there"], folder: "" }, {}, "/nowhere"));
	const { stdout } = await run("/bin/sh", [file], { env: { PATH: "/usr/bin:/bin", SHELL: join(folder, "shell") } });
	assert.equal(stdout, "found\n");
});
