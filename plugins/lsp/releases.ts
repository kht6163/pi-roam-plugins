// What the makers of the servers publish as files: the newest version for a machine, with its checksums. Asked from
// here; the machine itself only downloads what this names.

export type Machine = {
	readonly os: "mac" | "linux";
	readonly arch: "arm64" | "x64";
	/** Alpine and its like: programs made for other Linux systems don't run there. */
	readonly isMusl: boolean;
	/** The version of the Zig there; empty: none. */
	readonly zig: string;
};

export type Release = {
	readonly version: string;
	/** Each unpacked into the folder `into`; a lone program (`.gz`) becomes the file `into`. */
	readonly files: readonly { readonly url: string; readonly sha256: string; readonly into: string }[];
	/** The program's name, and the shell line that runs it; `$here`: the folder with all of it. */
	readonly program: string;
	readonly run: string;
};

async function read(url: string): Promise<string> {
	const answer = await fetch(url, { signal: AbortSignal.timeout(20_000) });
	if (!answer.ok) throw new Error(`${new URL(url).host} answered ${answer.status} for ${url}`);
	return answer.text();
}

const shaIn = (text: string, url: string): string => {
	const sha = /\b[0-9a-f]{64}\b/.exec(text)?.[0];
	if (sha === undefined) throw new Error(`There is no checksum for ${url}.`);
	return sha;
};

const noneFor = (what: string, { os, arch, isMusl }: Machine) =>
	new Error(`${what} isn't published for ${os} ${arch}${isMusl ? " (musl)" : ""}.`);

type Asset = { readonly name: string; readonly browser_download_url: string; readonly digest: string | null };

/** The newest release of `repository` with its file `name` (`VERSION` in it: the release's). */
async function github(repository: string, name: string | undefined, machine: Machine) {
	const text = await read(`https://api.github.com/repos/${repository}/releases/latest`);
	const { tag_name: version, assets } = JSON.parse(text) as { tag_name: string; assets: readonly Asset[] };
	const asset = assets.find((each) => each.name === name?.replace("VERSION", version));
	if (asset === undefined) throw noneFor(repository, machine);
	const url = asset.browser_download_url;
	return { version, url, sha256: shaIn(asset.digest ?? "", url) };
}

const clangd = async (machine: Machine): Promise<Release> => {
	const { os, arch, isMusl } = machine;
	const name =
		os === "mac" ? "clangd-mac-VERSION.zip" : arch === "x64" && !isMusl ? "clangd-linux-VERSION.zip" : undefined;
	const { version, url, sha256 } = await github("clangd/clangd", name, machine);
	return {
		version,
		files: [{ url, sha256, into: "." }],
		program: "clangd",
		run: 'exec "$here"/clangd_*/bin/clangd "$@"',
	};
};

const rustAnalyzer = async (machine: Machine): Promise<Release> => {
	const { os, arch, isMusl } = machine;
	const cpu = arch === "arm64" ? "aarch64" : "x86_64";
	const name =
		os === "mac"
			? `rust-analyzer-${cpu}-apple-darwin.gz`
			: `rust-analyzer-${cpu}-unknown-linux-${isMusl ? "musl" : "gnu"}.gz`;
	const { version, url, sha256 } = await github("rust-lang/rust-analyzer", name, machine);
	return {
		version,
		files: [{ url, sha256, into: "rust-analyzer" }],
		program: "rust-analyzer",
		run: 'exec "$here/rust-analyzer" "$@"',
	};
};

const lua = async (machine: Machine): Promise<Release> => {
	const { os, arch, isMusl } = machine;
	const name = isMusl ? undefined : `lua-language-server-VERSION-${os === "mac" ? "darwin" : "linux"}-${arch}.tar.gz`;
	const { version, url, sha256 } = await github("LuaLS/lua-language-server", name, machine);
	return {
		version,
		files: [{ url, sha256, into: "lua" }],
		program: "lua-language-server",
		run: 'exec "$here/lua/bin/lua-language-server" "$@"',
	};
};

/** One that fits the Zig there: another one reads its build files wrong. */
const zls = async (machine: Machine): Promise<Release> => {
	const { os, arch, zig } = machine;
	const target = `${arch === "arm64" ? "aarch64" : "x86_64"}-${os === "mac" ? "macos" : "linux"}`;
	const shared = { program: "zls", run: 'exec "$here/zls/zls" "$@"' };
	if (zig === "") {
		const { version, url, sha256 } = await github("zigtools/zls", `zls-${target}.tar.xz`, machine);
		return { ...shared, version, files: [{ url, sha256, into: "zls" }] };
	}
	const query = new URLSearchParams({ zig_version: zig, compatibility: "only-runtime" });
	const found = JSON.parse(await read(`https://releases.zigtools.org/v1/zls/select-version?${query}`)) as {
		readonly version?: string;
		readonly message?: string;
	} & Readonly<Record<string, { readonly tarball: string; readonly shasum: string } | undefined>>;
	if (found.version === undefined) throw new Error(`There is no zls for Zig ${zig}: ${found.message}`);
	const file = found[target];
	if (file === undefined) throw noneFor("zls", machine);
	return {
		...shared,
		version: found.version,
		files: [{ url: file.tarball, sha256: shaIn(file.shasum, file.tarball), into: "zls" }],
	};
};

const dart = async (machine: Machine): Promise<Release> => {
	const { os, arch, isMusl } = machine;
	if (isMusl) throw noneFor("The Dart SDK", machine);
	const latest = "https://storage.googleapis.com/dart-archive/channels/stable/release";
	const { version } = JSON.parse(await read(`${latest}/latest/VERSION`)) as { version: string };
	const url = `${latest}/${version}/sdk/dartsdk-${os === "mac" ? "macos" : "linux"}-${arch}-release.zip`;
	return {
		version,
		files: [{ url, sha256: shaIn(await read(`${url}.sha256sum`), url), into: "." }],
		program: "dart",
		run: 'exec "$here/dart-sdk/bin/dart" "$@"',
	};
};

const kotlin = async (machine: Machine): Promise<Release> => {
	if (machine.isMusl) throw noneFor("The Kotlin language server", machine);
	const text = await read("https://api.github.com/repos/Kotlin/kotlin-lsp/releases/latest");
	const version = (JSON.parse(text) as { tag_name: string }).tag_name.replace(/^kotlin-lsp\/v/, "");
	const end = `${machine.arch === "arm64" ? "-aarch64" : ""}${machine.os === "mac" ? ".sit" : ".tar.gz"}`;
	const url = `https://download.jetbrains.com/language-server/kotlin-server/${version}/kotlin-server-${version}${end}`;
	return {
		version,
		files: [{ url, sha256: shaIn(await read(`${url}.sha256`), url), into: "." }],
		program: "kotlin-lsp",
		run: 'exec "$here"/kotlin-server-*/bin/intellij-server "$@"',
	};
};

/** The Java it runs with: the newest it supports that is kept up for years. */
const JAVA = 25;

const jdtls = async (machine: Machine): Promise<Release> => {
	const { os, arch, isMusl } = machine;
	const milestones = "https://download.eclipse.org/jdtls/milestones";
	const versions = [...(await read(`${milestones}/`)).matchAll(/milestones\/(\d+\.\d+\.\d+)/g)].map(
		([, each]) => each!,
	);
	const version = versions.sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1);
	if (version === undefined) throw new Error(`No version is listed at ${milestones}.`);
	const file = (await read(`${milestones}/${version}/latest.txt`)).trim();
	const url = `${milestones}/${version}/${file}`;
	const query = new URLSearchParams({
		image_type: "jre",
		vendor: "eclipse",
		os: isMusl ? "alpine-linux" : os,
		architecture: arch === "arm64" ? "aarch64" : "x64",
	});
	const [java] = JSON.parse(await read(`https://api.adoptium.net/v3/assets/latest/${JAVA}/hotspot?${query}`)) as {
		readonly binary: { readonly package: { readonly link: string; readonly checksum: string } };
	}[];
	if (java === undefined) throw noneFor(`Java ${JAVA}`, machine);
	const { link, checksum } = java.binary.package;
	return {
		version,
		files: [
			{ url, sha256: shaIn(await read(`${url}.sha256`), url), into: "jdtls" },
			{ url: link, sha256: shaIn(checksum, link), into: "java" },
		],
		program: "jdtls",
		// It keeps what it knows of a project in a folder that one process at a time may use.
		run: `java="$(ls "$here"/java/*/bin/java "$here"/java/*/Contents/Home/bin/java 2>/dev/null | head -n 1)"
project="$here/../work/$(pwd -P | cksum | tr ' ' -)"
turn=1
while kill -0 "$(cat "$project-$turn/pid" 2>/dev/null)" 2>/dev/null; do turn=$((turn + 1)); done
mkdir -p "$project-$turn"
echo $$ > "$project-$turn/pid"
exec "$java" -Declipse.application=org.eclipse.jdt.ls.core.id1 -Declipse.product=org.eclipse.jdt.ls.core.product \\
	-Dosgi.bundles.defaultStartLevel=4 -Dosgi.checkConfiguration=true \\
	-Dosgi.sharedConfiguration.area="$here/jdtls/config_${os}" -Dosgi.sharedConfiguration.area.readOnly=true \\
	-Dosgi.configuration.cascaded=true -Djava.import.generatesMetadataFilesAtProjectRoot=false --add-modules=ALL-SYSTEM \\
	--add-opens java.base/java.util=ALL-UNNAMED --add-opens java.base/java.lang=ALL-UNNAMED \\
	-jar "$here"/jdtls/plugins/org.eclipse.equinox.launcher_*.jar \\
	-configuration "$project-$turn/config" -data "$project-$turn/data" "$@"`,
	};
};

export const RELEASES = { clangd, dart, jdtls, kotlin, lua, rustAnalyzer, zls } as const;
