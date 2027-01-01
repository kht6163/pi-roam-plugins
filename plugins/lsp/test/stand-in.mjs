// A language server for tests, telling errors by itself as most do: each line with `bad` is one.
const say = (message) => {
	const body = JSON.stringify({ jsonrpc: "2.0", ...message });
	process.stdout.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
};
let held = Buffer.alloc(0);
process.stdin.on("data", (bytes) => {
	held = Buffer.concat([held, bytes]);
	for (;;) {
		const end = held.indexOf("\r\n\r\n");
		if (end < 0) return;
		const length = Number(/(\d+)/.exec(held.toString("latin1", 0, end))[1]);
		if (held.length < end + 4 + length) return;
		const message = JSON.parse(held.toString("utf8", end + 4, end + 4 + length));
		held = held.subarray(end + 4 + length);
		heard(message);
	}
});
process.stdin.on("end", () => process.exit());
function heard({ id, method, params }) {
	if (method === "initialize") return say({ id, result: { capabilities: { textDocumentSync: 1 } } });
	if (method !== "textDocument/didOpen" && method !== "textDocument/didChange") {
		if (id !== undefined) say({ id, error: { code: -32601, message: `No ${method} here.` } });
		return;
	}
	const text = params.contentChanges?.[0].text ?? params.textDocument.text;
	const diagnostics = text.split("\n").flatMap((line, index) =>
		line.includes("bad")
			? [
					{
						range: { start: { line: index, character: 0 }, end: { line: index, character: 3 } },
						severity: 1,
						message: `${line} is bad`,
					},
				]
			: [],
	);
	const { uri } = params.textDocument;
	// First what is quick to tell, then the rest.
	setTimeout(() => say({ method: "textDocument/publishDiagnostics", params: { uri, diagnostics: [] } }), 20);
	setTimeout(() => say({ method: "textDocument/publishDiagnostics", params: { uri, diagnostics } }), 120);
}
