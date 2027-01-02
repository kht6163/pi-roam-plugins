// The servers Pi installs: each language's in a folder of its own, a folder per version in it, `current` naming the one
// in use. Nothing else on the machine changes. All of it runs as shell scripts: the machine may be another one.
import type { Context } from "@earendil-works/pi-roam/v1";
import type { Language } from "./languages.ts";
import { type Machine, RELEASES, type Release } from "./releases.ts";

/** Runs a script of `/bin/sh` with its arguments; answers what it printed, and throws in its words when it failed. */
export type Shell = (script: string, args: readonly string[], context: Context) => Promise<string>;

/** Below the home folder. */
const OWN = ".local/share/pi-language-servers";
export const INSTALL_TIMEOUT_S = 15 * 60;

const folderName = ({ name }: Language) =>
	name
		.toLowerCase()
		.match(/[a-z]+/g)!
		.join("-");

/** The programs Pi installed for `language`, below `home`. */
export const installedBin = (language: Language, home: string) => `${home}/${OWN}/${folderName(language)}/current/bin`;

/** What a program that failed said last. */
export const endOf = (said: string) => said.trim().split("\n").slice(-4).join("\n").slice(-600);

const needs = (...tools: readonly string[]) =>
	tools
		.map(
			(tool) =>
				`command -v ${tool} >/dev/null || { echo "${tool} is needed for that and isn't installed." >&2; exit 1; }`,
		)
		.join("\n");

/** Away from any project: its settings don't decide where a server comes from. */
const BASE = `set -e
base="$HOME/${OWN}/$1"; shift
mkdir -p "$base"
cd "$base"`;

/** `steps` fill a folder beside the others, which takes its place whole: two sessions may do this at once. */
const script = (steps: string) => `${BASE}
version="$1"; shift
find "$base" -maxdepth 1 -name 'new-*' -mtime +0 -exec rm -rf {} +
made="$(mktemp -d "$base/new-XXXXXX")"
trap 'rm -rf "$made"' EXIT
cd "$made"
${steps}
[ -n "$(ls bin 2>/dev/null)" ] || { echo "It brought no program." >&2; exit 1; }
[ -e "$base/$version" ] || mv "$made" "$base/$version"
old="$(readlink "$base/current" || :)"
ln -sfn "$version" "$base/current"
touch "$base/checked"
# The one before stays: it may still run.
for each in "$base"/*; do
	case "\${each##*/}" in
		current | checked | work | new-* | "$version" | "$old") ;;
		*) rm -rf "$each" ;;
	esac
done`;

const wrapper = (run: string) => `#!/bin/sh
here="$(cd "$(dirname "$0")/.." && pwd -P)"
${run}
`;

const FILES = script(`program="$1"; run="$2"; shift 2
while [ $# -gt 0 ]; do
	url="$1"; sum="$2"; into="$3"; shift 3
	if command -v curl >/dev/null; then curl -fsSL --retry 2 -o file "$url"; else wget -q -O file "$url"; fi
	if command -v sha256sum >/dev/null; then got="$(sha256sum file)"; else got="$(shasum -a 256 file)"; fi
	[ "\${got%% *}" = "$sum" ] || { echo "The checksum of $url is wrong." >&2; exit 1; }
	case "$url" in
		*.tar.gz) mkdir -p "$into"; tar -xzf file -C "$into" ;;
		*.tar.xz) mkdir -p "$into"; tar -xJf file -C "$into" ;;
		*.gz) gunzip -c < file > "$into"; chmod +x "$into" ;;
		*) command -v unzip >/dev/null || { echo "unzip is needed for that and isn't installed." >&2; exit 1; }
			unzip -q file -d "$into" ;;
	esac
	rm file
done
mkdir bin
printf '%s' "$run" > "bin/$program"
chmod +x "bin/$program"`);

const NPM = script(`server="$1"; shift
npm install --ignore-scripts --no-audit --no-fund --loglevel=error "$server@$version" "$@"
ln -s node_modules/.bin bin`);

const GO = script('GOBIN="$made/bin" go install "$1@$version"');

/** With a Gemfile of its own the server leaves the project's folder and gems alone. */
const GEM = script(`printf 'source "https://rubygems.org"\\ngem "%s", "%s"\\n' "$1" "\${version%+*}" > Gemfile
BUNDLE_GEMFILE="$made/Gemfile" BUNDLE_PATH="$made/gems" bundle install --quiet
mkdir bin
printf '%s' "$2" > "bin/$1"
chmod +x "bin/$1"`);

const MACHINE = `uname -s; uname -m
ls /lib/ld-musl* >/dev/null 2>&1 && echo musl || echo other
zig version 2>/dev/null || :`;

async function machineOf(shell: Shell, context: Context): Promise<Machine> {
	const [system, cpu = "", libc, zig = ""] = (await shell(MACHINE, [], context)).trim().split("\n");
	const os = system === "Darwin" ? "mac" : system === "Linux" ? "linux" : undefined;
	const arch = /^(arm64|aarch64)$/.test(cpu) ? "arm64" : /^(x86_64|amd64)$/.test(cpu) ? "x64" : undefined;
	if (os === undefined || arch === undefined) throw new Error(`There is no server to download for ${system} ${cpu}.`);
	return { os, arch, isMusl: libc === "musl", zig };
}

/** The newest version there is, and what installs it. */
async function newest(
	language: Language,
	shell: Shell,
	context: Context,
): Promise<{ readonly version: string; readonly script: string; readonly args: readonly string[] }> {
	const source = language.source!;
	const folder = folderName(language);
	const ask = async (text: string, ...args: readonly string[]) => {
		const version = (await shell(`${BASE}\n${text}`, [folder, ...args], context)).trim().split("\n").at(-1) ?? "";
		if (!/^[\w.+-]+$/.test(version)) throw new Error(`The newest version can't be told: ${version || "no answer"}`);
		return version;
	};
	if ("npm" in source) {
		const version = await ask(`${needs("npm")}\nnpm view "$1" version`, source.npm[0]!);
		return { version, script: NPM, args: source.npm };
	}
	if ("go" in source) {
		const version = await ask(`${needs("go")}\ngo list -m -f '{{.Version}}' "$1@latest"`, source.go);
		return { version, script: GO, args: [source.go] };
	}
	if ("gem" in source) {
		// What it builds fits one Ruby: another one gets its own.
		const version = await ask(
			`${needs("ruby", "gem", "bundle")}
ruby -e 'exit RUBY_VERSION >= "3"' || { echo "Ruby 3 or newer is needed for that; here is $(ruby -v)." >&2; exit 1; }
echo "$(gem list --remote --exact "$1" | sed -n 's/.*(\\([^ ,)]*\\).*/\\1/p')+ruby$(ruby -e 'print RUBY_VERSION[/\\d+\\.\\d+/]')"`,
			source.gem,
		);
		const run = `export BUNDLE_GEMFILE="$here/Gemfile" BUNDLE_PATH="$here/gems"\nexec bundle exec ${source.gem} "$@"`;
		return { version, script: GEM, args: [source.gem, wrapper(run)] };
	}
	const release: Release = await RELEASES[source.release](await machineOf(shell, context));
	const files = release.files.flatMap(({ url, sha256, into }) => [url, sha256, into]);
	return { version: release.version, script: FILES, args: [release.program, wrapper(release.run), ...files] };
}

/** Installs the newest server of `language`; nothing when that is there. */
export async function install(language: Language, shell: Shell, context: Context): Promise<void> {
	const { version, script: text, args } = await newest(language, shell, context);
	const folder = folderName(language);
	const isThere = `${BASE}
if [ "$(readlink current || :)" = "$1" ] && [ -n "$(ls current/bin 2>/dev/null)" ]; then touch checked; echo yes; fi`;
	if ((await shell(isThere, [folder, version], context)).trim() === "yes") return;
	await shell(text, [folder, version, ...args], context);
}

/** Whether nobody looked for a newer one for a day. */
export const isStale = async (language: Language, shell: Shell, context: Context): Promise<boolean> =>
	(await shell(`${BASE}\nfind checked -mtime -1 2>/dev/null || :`, [folderName(language)], context)).trim() === "";

export const remove = async (language: Language, shell: Shell, context: Context): Promise<void> =>
	void (await shell(`rm -rf "$HOME/${OWN}/$1"`, [folderName(language)], context));

export type Installed = {
	/** Of the one Pi installed; empty: none. */
	readonly version: string;
	readonly bytes: number;
	/** The person's own, outside projects; empty: none. */
	readonly elsewhere: string;
};

const LOOK = `while [ $# -gt 0 ]; do
	base="$HOME/${OWN}/$1"; programs="$2"; shift 2
	version="$([ -e "$base/current/bin" ] && readlink "$base/current" || :)"
	size="$([ -n "$version" ] && du -sk "$base" | cut -f 1 || echo 0)"
	elsewhere=""
	for program in $programs; do
		[ -n "$elsewhere" ] || elsewhere="$(command -v "$program" || :)"
	done
	# rustup answers to the name without having it.
	case "$elsewhere" in */rust-analyzer) "$elsewhere" --version >/dev/null 2>&1 || elsewhere="" ;; esac
	printf '%s\\t%s\\t%s\\n' "$version" "$size" "$elsewhere"
done`;

/** What there is of each of `languages`, in their order. */
export async function look(
	languages: readonly Language[],
	shell: Shell,
	context: Context,
): Promise<readonly Installed[]> {
	// TypeScript's own compiler is one only where a project has it.
	const programs = ({ servers }: Language) => servers.map(({ program }) => program).filter((each) => each !== "tsc");
	const args = languages.flatMap((language) => [folderName(language), programs(language).join(" ")]);
	const lines = (await shell(LOOK, args, context)).split("\n");
	return languages.map((_, index) => {
		const [version = "", kilobytes = "0", elsewhere = ""] = (lines[index] ?? "").split("\t");
		return { version, bytes: Number(kilobytes) * 1024, elsewhere };
	});
}
