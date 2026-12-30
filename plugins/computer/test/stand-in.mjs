#!/usr/bin/env node
// A stand-in for Cua Driver of the same shape: it writes what it heard to `$HEARD`, a line each, and `$HEARD.version`
// and `$HEARD.granted` say what it is.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const { HEARD } = process.env;
const heard = (...said) => appendFileSync(HEARD, `${JSON.stringify(said)}\n`);
const [what, ...args] = process.argv.slice(2);

if (what === "--version") console.log(`cua-driver ${readFileSync(`${HEARD}.version`, "utf8")}`);
if (what === "permissions" && args[0] === "grant") writeFileSync(`${HEARD}.granted`, "");
if (what === "permissions" && args[0] === "status") {
	const granted = existsSync(`${HEARD}.granted`);
	console.log(JSON.stringify({ accessibility: granted, screen_recording: granted }));
}
if (what === "mcp") {
	const isListing = args.includes("--direct");
	if (!isListing) heard("start", process.pid);
	const lines = createInterface({ input: process.stdin });
	lines.on("close", () => {
		if (!isListing) heard("end", process.pid);
		process.exit();
	});
	let selected = "nothing";
	let isBusy = false;
	const answers = {
		initialize: ({ protocolVersion }) => ({
			protocolVersion,
			capabilities: { tools: {} },
			serverInfo: { name: "cua-driver", version: "0" },
		}),
		"tools/list": () => ({
			tools: ["apps", "computer"].map((name) => ({
				name,
				description: `The ${name}.`,
				inputSchema: { type: "object", properties: { select: { type: "string" } }, additionalProperties: false },
			})),
		}),
		"tools/call": ({ name, arguments: given }) => {
			if (given.select === "crash") process.exit(3);
			if (given.select === "locked") return { content: [{ type: "text", text: "screen locked" }], isError: true };
			selected = given.select ?? selected;
			const image = {
				type: "image",
				data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgZGIGAAAOAAfXb+R4AAAAAElFTkSuQmCC",
				mimeType: "image/png",
			};
			return { content: [{ type: "text", text: `${name}: ${selected}` }, ...(name === "computer" ? [image] : [])] };
		},
	};
	lines.on("line", (line) => {
		const { id, method, params } = JSON.parse(line);
		if (id === undefined) return;
		const answer = (result) => console.log(JSON.stringify({ jsonrpc: "2.0", id, result }));
		if (method !== "tools/call") return answer(answers[method]?.(params) ?? {});
		if (isBusy) return answer({ content: [{ type: "text", text: "A turn is in progress." }], isError: true });
		isBusy = true;
		setTimeout(() => {
			isBusy = false;
			answer(answers[method](params));
		}, 50);
	});
}
