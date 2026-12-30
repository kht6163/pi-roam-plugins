import assert from "node:assert/strict";
import { createServer } from "node:http";
import { connect } from "node:net";
import { after, before, it } from "node:test";
import { type Running, startCode } from "../program.ts";
import { framedBy, type OpenProxy, openProxy } from "../proxy.ts";
import { fakeCode } from "./fake-code.ts";

let running: Running;
let proxy: OpenProxy;
before(async () => {
	const { bin, home } = await fakeCode();
	running = await startCode({ code: `${bin}/code`, token: "secret", env: process.env, data: `${home}/data` });
	proxy = await openProxy(running.socket, 0, () => ["http://localhost:1"]);
});
after(async () => {
	await proxy.close();
	await running.stop();
});

const at = (path: string) => `http://127.0.0.1:${proxy.port}${path}`;

it("gives the start page the phone's script under its nonce, and always asks in English", async () => {
	const answer = await fetch(at("/?tkn=secret"), { headers: { "accept-language": "ko-KR" } });
	const text = await answer.text();
	assert.equal(answer.status, 200);
	assert.match(text, /^<script>0<\/script><meta id="[\w-]+"><script nonce="abc_-1">\(function phone\(/);
	assert.match(text, /<script>"en"<\/script>$/);
	assert.equal(Number(answer.headers.get("content-length")), Buffer.byteLength(text));
});

it("leaves everything else as it is, a refusal too", async () => {
	assert.equal(await (await fetch(at("/file?tkn=secret"))).text(), "<script>1</script>");
	assert.equal((await fetch(at("/"))).status, 403);
	assert.equal((await fetch(at("/?tkn=wrong"))).status, 403);
});

it("lets the Pi's page frame every answer, and no other page", async () => {
	const { headers } = await fetch(at("/?tkn=secret"));
	assert.equal(headers.get("x-frame-options"), null);
	assert.equal(
		headers.get("content-security-policy"),
		"script-src 'nonce-abc_-1', frame-ancestors 'self' http://localhost:1",
	);
	assert.match((await fetch(at("/"))).headers.get("content-security-policy") ?? "", /^frame-ancestors 'self' http/);
	const untouched = { "x-frame-options": "SAMEORIGIN" };
	assert.equal(framedBy(untouched, []), untouched);
});

it("keeps the Pi's cookies from VS Code", async () => {
	const answer = await fetch(at("/args?tkn=secret"), { headers: { cookie: "pi=1; vscode-tkn=a=b; other=vscode" } });
	assert.equal(((await answer.json()) as { cookie: string }).cookie, "vscode-tkn=a=b");
});

it("carries a WebSocket both ways", async () => {
	const socket = connect(proxy.port, "127.0.0.1");
	socket.write("GET /ws HTTP/1.1\r\nhost: x\r\nupgrade: websocket\r\nconnection: upgrade\r\n\r\n");
	const heard = (words: RegExp) =>
		new Promise<void>((resolve) => {
			let text = "";
			socket.on("data", (chunk) => {
				text += chunk;
				if (words.test(text)) resolve();
			});
		});
	await heard(/101[\s\S]*\/ws /);
	const echoed = heard(/hello/);
	socket.write("hello");
	await echoed;
	socket.destroy();
});

it("takes another port when its own is taken", async () => {
	const other = createServer().listen(0, "127.0.0.1");
	await new Promise((resolve) => other.once("listening", resolve));
	const { port } = other.address() as { port: number };
	const second = await openProxy(running.socket, port, () => []);
	assert.notEqual(second.port, port);
	await second.close();
	other.close();
});

it("says so when VS Code is gone", async () => {
	const lost = await openProxy(`${running.socket}-none`, 0, () => []);
	assert.equal((await fetch(`http://127.0.0.1:${lost.port}/`)).status, 502);
	await lost.close();
});
