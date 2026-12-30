// A `code` that answers as VS Code's web server does (a page under a nonce, the token refused elsewhere), and a login
// shell whose PATH finds it, so no test starts the real one.
import { chmod, mkdir, mkdtemp, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CODE = `
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
if (process.argv[2] === "--version") {
	console.log("1.2.3\\n" + "ab".repeat(20) + "\\narm64");
	process.exit(0);
}
const token = readFileSync(arg("--connection-token-file"), "utf8");
if (process.env.FAKE_CODE_FAILS) { console.log("broken with " + token); process.exit(3); }
const server = createServer((asked, answer) => {
	const url = new URL(asked.url, "http://code");
	if (url.pathname === "/version") return answer.end("1");
	if (url.pathname === "/die") process.exit(0);
	if (url.searchParams.get("tkn") !== token) return answer.writeHead(403).end();
	if (url.pathname === "/args") return answer.end(JSON.stringify({ args: process.argv.slice(2), cookie: asked.headers.cookie }));
	if (url.pathname !== "/") return answer.end("<script>1</script>");
	answer.writeHead(200, { "content-type": "text/html", "content-security-policy": "script-src 'nonce-abc_-1', frame-ancestors 'self'", "x-frame-options": "SAMEORIGIN" });
	answer.end('<script>0</script><meta id="vscode-workbench-web-configuration"><script>"' + asked.headers["accept-language"] + '"</script>');
});
server.on("upgrade", (asked, socket, head) => {
	socket.write("HTTP/1.1 101 Switching Protocols\\r\\nupgrade: websocket\\r\\nconnection: upgrade\\r\\n\\r\\n" + asked.url + " " + head);
	socket.pipe(socket);
});
server.listen(arg("--socket-path"));
`;

/** Makes the two; answers the shell's path, the `code`'s folder and the shell's home. */
export async function fakeCode(): Promise<{ readonly shell: string; readonly bin: string; readonly home: string }> {
	const root = await realpath(await mkdtemp(join(tmpdir(), "fake-code-")));
	const bin = join(root, "bin");
	await mkdir(bin);
	await writeFile(join(root, "code.mjs"), CODE);
	await writeFile(join(bin, "code"), `#!/bin/sh\nexec "${process.execPath}" "${join(root, "code.mjs")}" "$@"\n`);
	const shell = join(root, "shell");
	// As a login shell: `-l -i -c <script>`, its startup files printing something of their own.
	await writeFile(
		shell,
		`#!/bin/sh\necho welcome\nPATH="${bin}:/usr/bin:/bin"\nHOME="${root}"\nexport PATH HOME\nexec /bin/sh -c "$4"\n`,
	);
	await chmod(join(bin, "code"), 0o755);
	await chmod(shell, 0o755);
	return { shell, bin, home: root };
}
