// The tools and the check in a session's worker: with TypeScript's own server, and a stand-in that tells errors by
// itself as most others do.
import assert from "node:assert/strict";
import {
	chmod,
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	readlink,
	realpath,
	rm,
	symlink,
	utimes,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type KindName,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	ThingsList,
	until,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import {
	builtInPlugin,
	owner,
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { CodeKind, codeTool } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const MODULES = join(ROOT, "../../node_modules");
const PLUGINS = [ROOT, builtInPlugin("tools"), builtInPlugin("environments")];

let t: TestServer;
let h: TestHarness;
let folder: string;
/** A home and programs of the test's own: nothing is installed on this machine. */
let home: string;
const { HOME, PATH } = process.env;

const file = (name: string) => join(folder, name);
const put = async (files: Record<string, string>) => {
	for (const [name, text] of Object.entries(files)) {
		await mkdir(dirname(file(name)), { recursive: true });
		await writeFile(file(name), text);
	}
};

/** What the model reads of `name` called with `args`. */
async function call(name: string, args: object): Promise<string> {
	h.respond([
		fauxAssistantMessage([fauxToolCall(name, args as never)], { stopReason: "toolUse" }),
		fauxAssistantMessage("Done."),
	]);
	assert.equal((await h.ask("go", context)).status, "done");
	return h.results().at(-1)!.text;
}
const script = (code: string) => call("codemode", { code });
/** What a script gets of the plugin's tool `verb`. */
const ask = async (verb: string, args: object) => {
	const text = await script(
		`try { return JSON.stringify(await tools.${codeTool(verb)}(${JSON.stringify(args)})) } catch (error) { return "!" + error.message }`,
	);
	const answer = /^(\{.*\}|!.*)$/ms.exec(text)?.[1];
	assert.ok(answer, text);
	return answer.startsWith("!") ? answer.slice(1) : JSON.parse(answer);
};

const program = async (name: string, script: string) => {
	await writeFile(join(home, "bin", name), `#!/bin/sh\n${script}\n`);
	await chmod(join(home, "bin", name), 0o755);
};

/** A server that tells errors by itself, as the program `path`. */
const standIn = async (path: string) => {
	const server = fileURLToPath(new URL("stand-in.mjs", import.meta.url));
	await writeFile(path, `#!/bin/sh\nexec "${process.execPath}" "${server}"\n`);
	await chmod(path, 0o755);
};
const php = () => join(home, ".local/share/pi-language-servers/php");

const turnOff = async (what: "setCheck" | "setInstall") =>
	t.host.root(
		async (ctx: Ctx<PiRoamPrincipal>) => {
			const { list } = await ctx.get(ThingsList, { workspace: PI_WORKSPACE, kind: CodeKind.name, from: "" });
			const { rows } = await until(list, (now) => now.rows.length > 0, within("the thing", ctx));
			const at = { workspace: PI_WORKSPACE, thing: idOf(CodeKind, rows[0]!)! };
			await withTicks(await ctx.get(CodeKind.contract, at), "edit")![what]({ on: false }, ctx);
		},
		context,
		{ principal: await owner(t, context) },
	);

const PRICES = "export function total(prices: number[]): number {\n\treturn prices.length;\n}\n";
const SHOP = 'import { total } from "./prices.js";\n\nexport const sum: number = total([1, 2]);\n';

beforeEach(async () => {
	home = await realpath(await mkdtemp(join(tmpdir(), "lsp-home-")));
	await mkdir(join(home, "bin"));
	await symlink(process.execPath, join(home, "bin/node"));
	process.env.HOME = home;
	process.env.PATH = `${join(home, "bin")}:/usr/bin:/bin`;
	// Not below the home folder's parent, and its real path: servers answer with that.
	folder = await realpath(await mkdtemp(join(tmpdir(), "lsp-")));
	await put({
		"package.json": "{}",
		"tsconfig.json": JSON.stringify({
			compilerOptions: { strict: true, module: "nodenext", noEmit: true, types: [] },
			include: ["src"],
		}),
		"src/prices.ts": PRICES,
		"src/shop.ts": SHOP,
	});
	await mkdir(file("node_modules/.bin"), { recursive: true });
	await symlink(join(MODULES, "typescript"), file("node_modules/typescript"));
	await symlink(await realpath(join(MODULES, ".bin/tsc")), file("node_modules/.bin/tsc"));
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER], bases: "installed" }, context);
	const machine = await t.host.root(async (ctx) => {
		const { thing } = await ctx.get(OneThing, { kind: ThisDevice.name as KindName });
		return until(thing, (id) => id !== "", within("this device", ctx));
	}, context);
	h = await testHarness(t, { plugins: PLUGINS, location: { machine, folder } as never }, context);
});
afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
		process.env.HOME = HOME;
		process.env.PATH = PATH;
		await rm(folder, { recursive: true, force: true });
		await rm(home, { recursive: true, force: true });
	}
});

it("tells the errors an edit leaves, each once, and nothing when there are none", async () => {
	const wrong = await call("edit", {
		path: "src/prices.ts",
		edits: [{ oldText: "prices.length", newText: "String(prices.length)" }],
	});
	assert.match(
		wrong,
		/\[Code intelligence:.*\n.*\/src\/prices\.ts:2:2 Type 'string' is not assignable to type 'number'/,
	);
	const still = await call("write", { path: "src/prices.ts", content: `${PRICES.replace("prices.length", '""')}\n` });
	assert.doesNotMatch(still, /Code intelligence/);
	assert.doesNotMatch(await call("write", { path: "src/prices.ts", content: PRICES }), /Code intelligence/);
	assert.match(await call("write", { path: "src/new.ts", content: "missing();\n" }), /new\.ts:1:1 Cannot find name/);
});

it("tells a script's errors with the script's result, and a command's in files it knows", async () => {
	const text = await script(
		'const said = await tools.write({ path: "src/shop.ts", content: "export const a: string = 1;" }); return "said " + JSON.stringify(said).includes("Code intelligence")',
	);
	assert.match(text, /said false/);
	assert.match(text, /shop\.ts:1:14 Type 'number' is not assignable/);
	const command = await call("bash", { command: "printf 'export const a: number = true;' > src/shop.ts" });
	assert.match(command, /shop\.ts:1:14 Type 'boolean' is not assignable/);
});

it("checks files changed together as they are together", async () => {
	const text = await script(
		`await tools.write({ path: "src/shop.ts", content: ${JSON.stringify(SHOP.replaceAll("total", "sumOf"))} });
		await tools.write({ path: "src/prices.ts", content: ${JSON.stringify(PRICES.replace("total", "sumOf"))} });
		return "written"`,
	);
	assert.match(text, /written/);
	assert.doesNotMatch(text, /Code intelligence/);
});

it("finds definitions, uses and symbols", async () => {
	const definition = await ask("definition", { path: "src/shop.ts", symbol: "total", line: 3 });
	assert.deepEqual(definition.places, [
		{ path: file("src/prices.ts"), line: 1, column: 17, text: "export function total(prices: number[]): number {" },
	]);
	assert.match(definition.about, /function total\(prices: number\[\]\): number/);

	const references = await ask("references", { path: "src/prices.ts", symbol: "total" });
	assert.equal(references.total, 3);
	assert.deepEqual(
		references.places
			.map(({ path, line }: { path: string; line: number }) => `${path.slice(folder.length)}:${line}`)
			.sort(),
		["/src/prices.ts:1", "/src/shop.ts:1", "/src/shop.ts:3"],
	);

	const outline = await ask("symbols", { path: "src/shop.ts" });
	assert.ok(outline.symbols.some(({ name, line }: { name: string; line: number }) => name === "sum" && line === 3));
	const found = await ask("symbols", { path: "src/shop.ts", query: "total" });
	assert.ok(
		found.symbols.some(
			({ path, kind }: Record<string, string>) => path === file("src/prices.ts") && kind === "function",
		),
	);

	assert.match(await ask("definition", { path: "src/shop.ts", symbol: "nothing" }), /`nothing` isn't in/);
	assert.match(await ask("problems", { path: "README.md" }), /No language server is known/);
});

it("renames in every file", async () => {
	const { files, errors } = await ask("rename", { path: "src/shop.ts", symbol: "total", to: "sumOf" });
	assert.deepEqual(files.sort(), [file("src/prices.ts"), file("src/shop.ts")]);
	assert.deepEqual(errors, []);
	assert.equal(await readFile(file("src/prices.ts"), "utf8"), PRICES.replace("total", "sumOf"));
	assert.equal(await readFile(file("src/shop.ts"), "utf8"), SHOP.replaceAll("total", "sumOf"));
});

it("installs a server that is missing, and waits for one that tells errors by itself", async () => {
	await standIn(join(home, "stand-in"));
	// What npm would bring, a moment later.
	await program(
		"npm",
		`echo "$@" >> "$HOME/asked"
[ "$1" = view ] && { echo 1.2.3; exit; }
sleep 0.3; mkdir -p node_modules/.bin
cp "$HOME/stand-in" node_modules/.bin/intelephense`,
	);
	const first = await call("write", { path: "a.php", content: "fine\nbad\n" });
	assert.match(first, /No language server for PHP was here, so Pi is installing one now/);
	assert.match(first, /a\.php:2:1 bad is bad/);
	assert.doesNotMatch(await call("write", { path: "a.php", content: "fine\n" }), /Code intelligence/);
	assert.deepEqual(await ask("problems", { path: "a.php" }), { problems: [] });
	await writeFile(file("a.php"), "\nbad again\n");
	const { problems } = await ask("problems", { path: "a.php" });
	assert.deepEqual(problems, [{ severity: "error", line: 2, column: 1, text: "bad again is bad" }]);
	const [asked, got] = (await readFile(join(home, "asked"), "utf8")).split("\n");
	assert.equal(asked, "view intelephense version");
	assert.match(got!, /^install --ignore-scripts .* intelephense@1\.2\.3$/);
	assert.deepEqual((await readdir(php())).sort(), ["1.2.3", "checked", "current"]);
});

it("brings a newer one a day later, beside the one in use", async () => {
	await mkdir(join(php(), "1.0.0/bin"), { recursive: true });
	await standIn(join(php(), "1.0.0/bin/intelephense"));
	await mkdir(join(php(), "0.9.0"));
	await symlink("1.0.0", join(php(), "current"));
	await writeFile(join(php(), "checked"), "");
	const before = new Date(Date.now() - 25 * 60 * 60_000);
	await utimes(join(php(), "checked"), before, before);
	await program(
		"npm",
		'[ "$1" = view ] && { echo 1.1.0; exit; }; mkdir -p node_modules/.bin; touch node_modules/.bin/new',
	);
	assert.match(await call("write", { path: "a.php", content: "bad\n" }), /bad is bad/);
	for (const end = Date.now() + 10_000; (await readlink(join(php(), "current"))) !== "1.1.0"; await setTimeout(50))
		assert.ok(Date.now() < end, "not updated");
	await setTimeout(200);
	assert.deepEqual((await readdir(php())).sort(), ["1.0.0", "1.1.0", "checked", "current"]);
});

it("says once why a server couldn't be installed, and goes on without it", async () => {
	await program("npm", "echo 'npm error network' >&2; exit 1");
	const first = await call("write", { path: "a.php", content: "bad\n" });
	assert.match(first, /couldn't be installed: npm error network\nBy hand: npm install -g intelephense/);
	assert.doesNotMatch(await call("write", { path: "a.php", content: "bad again\n" }), /Code intelligence/);
	assert.match(await ask("problems", { path: "a.php" }), /npm error network/);
	assert.deepEqual(await readdir(php()), []);
});

it("installs nothing once that is off", async () => {
	await program("npm", 'touch "$HOME/asked"');
	await turnOff("setInstall");
	assert.doesNotMatch(await call("write", { path: "a.php", content: "bad\n" }), /Code intelligence/);
	assert.match(await ask("problems", { path: "a.php" }), /No language server for PHP is installed/);
	await assert.rejects(readFile(join(home, "asked")));
});

it("tells the agents when to use the tools, as the settings are", async () => {
	const told = async () => {
		h.respond([fauxAssistantMessage("Hello.")]);
		assert.equal((await h.ask("hello", context)).status, "done");
		return h.sections().get("code_intelligence") ?? "";
	};
	const on = await told();
	for (const verb of ["references", "rename", "definition", "symbols", "problems"])
		assert.ok(on.includes(`\`${codeTool(verb)}\``), verb);
	assert.match(on, /Errors come with the result of a change/);
	await turnOff("setCheck");
	for (const end = Date.now() + 10_000; !/After you changed files, ask/.test(await told()); )
		assert.ok(Date.now() < end, "still told of the check");
	const principal = await owner(t, context);
	await t.host.root(
		async (ctx: Ctx<PiRoamPrincipal>) => {
			const { list } = await ctx.get(ThingsList, { workspace: PI_WORKSPACE, kind: CodeKind.name, from: "" });
			const { rows } = await until(list, (now) => now.rows.length > 0, within("the thing", ctx));
			const place = withTicks(await ctx.get(Workspace, { workspace: h.workspace }), "hide")!;
			await place.hideThing({ thing: idOf(CodeKind, rows[0]!)!, shown: false }, ctx);
		},
		context,
		{ principal },
	);
	for (const end = Date.now() + 10_000; (await told()) !== ""; )
		assert.ok(Date.now() < end, "still told where it is disabled");
});

it("tells nothing once the check is off; the tools stay", async () => {
	await turnOff("setCheck");
	assert.doesNotMatch(await call("write", { path: "src/new.ts", content: "missing();\n" }), /Code intelligence/);
	assert.equal((await ask("problems", { path: "src/new.ts" })).problems.length, 1);
});
