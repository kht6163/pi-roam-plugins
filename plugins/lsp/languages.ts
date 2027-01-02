// The languages and their servers, the preferred one first. Data, and where a server's program and folder are.
import type { Context } from "@earendil-works/pi-roam/v1";
import type { ExecutionEnv } from "@earendil-works/pi-roam/v1/worker";
import { installedBin } from "./install.ts";
import type { RELEASES } from "./releases.ts";

export type Server = {
	readonly program: string;
	readonly args: readonly string[];
	/** The folders above a file a project has its own in; else the machine's PATH alone. */
	readonly own?: readonly string[];
	readonly options?: object;
	/** Knows nothing before it loaded the project, and looks through it anew after each change. */
	readonly loads?: true;
	/** Its program may be there without the server behind it. */
	readonly hollow?: true;
	/** What it is told when it asks for a section of its settings. */
	readonly settings?: Readonly<Record<string, unknown>>;
};

export type Language = {
	readonly name: string;
	/** By extension, the protocol's name of it. */
	readonly files: Readonly<Record<string, string>>;
	/** What a project's folder has in it: the nearest of the first group, else of the next. */
	readonly roots: readonly (readonly string[])[];
	/** Without one of `roots` the server knows too little and reports errors that aren't. */
	readonly rooted?: true;
	readonly servers: readonly Server[];
	/** How a person gets one. */
	readonly install: string;
	/** Where Pi gets one: packages (the server first), or what its makers publish; left out: it comes with the language. */
	readonly source?:
		| { readonly npm: readonly string[] }
		| { readonly go: string }
		| { readonly gem: string }
		| { readonly release: keyof typeof RELEASES };
};

const NODE = ["node_modules/.bin"];
const VENV = [".venv/bin", "venv/bin"];

/** A rename is made everywhere instead of importing the old name as the new one. */
const RENAMES = { preferences: { useAliasesForRenames: false } };
const TSC: Server = {
	program: "tsc",
	args: ["--lsp", "--stdio"],
	own: NODE,
	settings: { "js/ts": RENAMES, typescript: RENAMES, javascript: RENAMES },
};

export const LANGUAGES: readonly Language[] = [
	{
		name: "TypeScript, JavaScript",
		files: {
			ts: "typescript",
			mts: "typescript",
			cts: "typescript",
			tsx: "typescriptreact",
			js: "javascript",
			mjs: "javascript",
			cjs: "javascript",
			jsx: "javascriptreact",
		},
		roots: [
			["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"],
			["tsconfig.json", "jsconfig.json", "package.json"],
		],
		servers: [
			TSC,
			{
				program: "typescript-language-server",
				args: ["--stdio"],
				own: NODE,
				options: { preferences: { providePrefixAndSuffixTextForRename: false } },
			},
		],
		// The server needs a TypeScript before 7; a project with its own uses that.
		install: "npm install -g typescript-language-server typescript@6",
		source: { npm: ["typescript-language-server", "typescript@6"] },
	},
	{
		name: "Python",
		files: { py: "python", pyi: "python" },
		roots: [
			["pyrightconfig.json", "pyproject.toml", "uv.lock"],
			["setup.py", "requirements.txt"],
		],
		servers: [
			{ program: "basedpyright-langserver", args: ["--stdio"], own: [...VENV, ...NODE] },
			{ program: "pyright-langserver", args: ["--stdio"], own: [...VENV, ...NODE] },
			{ program: "ty", args: ["server"], own: VENV },
			{ program: "pylsp", args: [], own: VENV },
		],
		install: "npm install -g pyright",
		source: { npm: ["pyright"] },
	},
	{
		name: "Rust",
		files: { rs: "rust" },
		roots: [["Cargo.lock"], ["Cargo.toml"]],
		rooted: true,
		// Its own build folder: the agent's cargo never waits for it.
		servers: [
			{ program: "rust-analyzer", args: [], loads: true, hollow: true, options: { cargo: { targetDir: true } } },
		],
		install: "rustup component add rust-analyzer",
		source: { release: "rustAnalyzer" },
	},
	{
		name: "Go",
		files: { go: "go" },
		roots: [["go.work"], ["go.mod"]],
		rooted: true,
		servers: [{ program: "gopls", args: [] }],
		install: "go install golang.org/x/tools/gopls@latest",
		source: { go: "golang.org/x/tools/gopls" },
	},
	{
		name: "C, C++",
		files: { c: "c", h: "c", cc: "cpp", cpp: "cpp", cxx: "cpp", hpp: "cpp", hh: "cpp" },
		roots: [["compile_commands.json", "compile_flags.txt", ".clangd"]],
		rooted: true,
		servers: [{ program: "clangd", args: [] }],
		install: "https://clangd.llvm.org/installation",
		source: { release: "clangd" },
	},
	{
		name: "Swift",
		files: { swift: "swift" },
		roots: [["Package.swift", "buildServer.json"]],
		rooted: true,
		servers: [{ program: "sourcekit-lsp", args: [] }],
		install: "xcode-select --install",
	},
	{
		name: "Java",
		files: { java: "java" },
		roots: [
			["settings.gradle", "settings.gradle.kts", "mvnw"],
			["pom.xml", "build.gradle", "build.gradle.kts"],
		],
		rooted: true,
		servers: [
			{
				program: "jdtls",
				args: [],
				// It builds nothing into the project.
				options: { settings: { java: { autobuild: { enabled: false } } } },
			},
		],
		install: "https://github.com/eclipse-jdtls/eclipse.jdt.ls#installation",
		source: { release: "jdtls" },
	},
	{
		name: "Kotlin",
		files: { kt: "kotlin", kts: "kotlin" },
		roots: [
			["settings.gradle", "settings.gradle.kts"],
			["pom.xml", "build.gradle", "build.gradle.kts"],
		],
		rooted: true,
		servers: [
			{ program: "kotlin-lsp", args: ["--stdio"], loads: true },
			{ program: "kotlin-language-server", args: [] },
		],
		install: "https://github.com/Kotlin/kotlin-lsp",
		source: { release: "kotlin" },
	},
	{
		name: "Ruby",
		files: { rb: "ruby" },
		roots: [["Gemfile"]],
		servers: [
			{ program: "ruby-lsp", args: [] },
			{ program: "solargraph", args: ["stdio"] },
		],
		install: "gem install ruby-lsp",
		source: { gem: "ruby-lsp" },
	},
	{
		name: "PHP",
		files: { php: "php" },
		roots: [["composer.json"]],
		servers: [
			{ program: "intelephense", args: ["--stdio"], own: NODE },
			{ program: "phpactor", args: ["language-server"] },
		],
		install: "npm install -g intelephense",
		source: { npm: ["intelephense"] },
	},
	{
		name: "Dart",
		files: { dart: "dart" },
		roots: [["pubspec.yaml"]],
		rooted: true,
		servers: [{ program: "dart", args: ["language-server"] }],
		install: "https://dart.dev/get-dart",
		source: { release: "dart" },
	},
	{
		name: "Lua",
		files: { lua: "lua" },
		roots: [[".luarc.json", ".luarc.jsonc"]],
		rooted: true,
		servers: [{ program: "lua-language-server", args: [] }],
		install: "https://luals.github.io/#install",
		source: { release: "lua" },
	},
	{
		name: "Zig",
		files: { zig: "zig" },
		roots: [["build.zig"]],
		servers: [{ program: "zls", args: [] }],
		install: "https://zigtools.org/zls/install/",
		source: { release: "zls" },
	},
	{
		name: "Svelte",
		files: { svelte: "svelte" },
		roots: [["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"], ["package.json"]],
		rooted: true,
		servers: [{ program: "svelteserver", args: ["--stdio"], own: NODE }],
		install: "npm install -g svelte-language-server typescript@6",
		source: { npm: ["svelte-language-server", "typescript@6"] },
	},
];

const extension = (path: string) => /[^/]\.([^./]+)$/.exec(path)?.[1]?.toLowerCase() ?? "";

export const languageOf = (path: string): Language | undefined =>
	LANGUAGES.find(({ files }) => Object.hasOwn(files, extension(path)));

export const languageId = ({ files }: Language, path: string): string => files[extension(path)] ?? "plaintext";

/** The folders from `path`'s own up to the top, without the home folder and what is above it. */
function foldersAbove(path: string, home: string): string[] {
	const folders: string[] = [];
	for (let at = path.lastIndexOf("/"); at > 0; at = path.lastIndexOf("/", at - 1)) {
		const folder = path.slice(0, at);
		if (folder === home || home.startsWith(`${folder}/`)) break;
		folders.push(folder);
	}
	return folders;
}

export type Found = {
	readonly language: Language;
	readonly root: string;
	/** The program's path and arguments, and the protocol's options. */
	readonly argv: readonly string[];
	readonly options: object | undefined;
	readonly loads: boolean;
	readonly settings: Readonly<Record<string, unknown>> | undefined;
	/** The project's Python environment. */
	readonly venv: string | undefined;
	/** Pi installed it, and keeps it up to date. */
	readonly isOurs: boolean;
};

/** The server for the file at `path`; `"none"`: nothing installed speaks its language, `"unrooted"`: no project. */
export async function serverFor(
	language: Language,
	path: string,
	env: ExecutionEnv,
	context: Context,
): Promise<Found | "none" | "unrooted"> {
	const has = async (file: string) => {
		const found = await env.exists(file, context);
		return found.ok && found.value;
	};
	/** The first of `files` that is there, asked for together. */
	const first = async (files: readonly string[]) => {
		const there = await Promise.all(files.map(has));
		return files.find((_, index) => there[index]);
	};
	const homeFolder = await env.absolutePath("~", context);
	const home = homeFolder.ok ? homeFolder.value : "/";
	const folders = foldersAbove(path, home);

	let root: string | undefined;
	for (const group of language.roots) {
		const marker = await first(folders.flatMap((folder) => group.map((name) => `${folder}/${name}`)));
		root = marker?.slice(0, marker.lastIndexOf("/"));
		if (root !== undefined) break;
	}
	if (root === undefined && language.rooted) return "unrooted";
	root ??= folders.find((folder) => folder === env.cwd) ?? folders[0] ?? "/";

	const tsc = await first(folders.map((folder) => `${folder}/node_modules/typescript/package.json`));
	const venv = await first(folders.flatMap((folder) => [`${folder}/.venv`, `${folder}/venv`]));
	const servers = language.servers.map((server) => ({ server, own: server.own ?? [] }));
	// The project's before what Pi installed, and that before the person's: whoever had it installed wants it used.
	const places = [
		({ server, own }: (typeof servers)[number]) =>
			first(folders.flatMap((folder) => own.map((bin) => `${folder}/${bin}/${server.program}`))),
		// TypeScript is there for another server's use.
		({ server }: (typeof servers)[number]) =>
			server === TSC ? undefined : first([`${installedBin(language, home)}/${server.program}`]),
		({ server }: (typeof servers)[number]) => onPath(server.program, env, context),
	];
	for (const [index, place] of places.entries())
		for (const each of servers) {
			const { server } = each;
			const file = await place(each);
			if (file === undefined) continue;
			if (server.hollow && (await output([file, "--version"], env, context, root)) === undefined) continue;
			// Before 7, TypeScript's compiler is no language server.
			if (server === TSC && !(await isNative(file, tsc, env, context))) continue;
			const { args, options, settings, loads = false } = server;
			return { language, root, argv: [file, ...args], options, settings, loads, venv, isOurs: index === 1 };
		}
	return "none";
}

async function output(
	argv: readonly string[],
	env: ExecutionEnv,
	context: Context,
	cwd?: string,
): Promise<string | undefined> {
	let text = "";
	const ran = await env.exec(
		argv,
		{
			...(cwd === undefined ? {} : { cwd }),
			timeout: 15,
			onOutput: (chunk, _context, { stream }) => {
				if (stream === "stdout") text += chunk;
			},
		},
		context,
	);
	return ran.ok && ran.value.exitCode === 0 ? text.trim() : undefined;
}

const onPath = async (program: string, env: ExecutionEnv, context: Context) => {
	const file = await output(["/bin/sh", "-c", 'command -v "$1"', "sh", program], env, context);
	return file?.startsWith("/") ? file : undefined;
};

async function isNative(
	file: string,
	manifest: string | undefined,
	env: ExecutionEnv,
	context: Context,
): Promise<boolean> {
	const read = manifest === undefined ? undefined : await env.readTextFile(manifest, context);
	const version = read?.ok
		? /"version"\s*:\s*"(\d+)/.exec(read.value)?.[1]
		: /(\d+)\./.exec((await output([file, "--version"], env, context)) ?? "")?.[1];
	return Number(version) >= 7;
}
