// Getting a language's server where a session works. What npm and go bring goes into a folder of its own, so nothing
// the person installed changes; brew and rustup add to what they keep themselves.
import type { Context } from "@earendil-works/pi-roam/v1";
import type { ExecutionEnv } from "@earendil-works/pi-roam/v1/worker";
import type { Language } from "./languages.ts";

/** Below the home folder; one folder per language. */
const OWN = ".local/share/pi-language-servers";
const TIMEOUT_S = 15 * 60;

const folderName = ({ name }: Language) => name.toLowerCase().replace(/[^a-z]+/g, "-");

/** Where a server installed from here is, below `home`. */
export const installedBins = (language: Language, home: string): readonly string[] => {
	const folder = `${home}/${OWN}/${folderName(language)}`;
	return [`${folder}/node_modules/.bin`, folder];
};

/** Built beside its place and moved there whole: two sessions may install the same at once. */
const aside = (command: string) => `
mkdir -p "$HOME/${OWN}"
made="$(mktemp -d "$HOME/${OWN}/new-XXXXXX")"
trap 'rm -rf "$made"' EXIT
cd "$made"
${command}
[ -e "$HOME/${OWN}/$name" ] || mv "$made" "$HOME/${OWN}/$name"`;

const COMMANDS: Readonly<Record<NonNullable<Language["installer"]>["tool"], string>> = {
	npm: aside('npm install --prefix "$made" --ignore-scripts --no-audit --no-fund --loglevel=error "$@"'),
	go: aside('GOBIN="$made" go install "$@"'),
	brew: 'HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_INSTALL_UPGRADE=1 HOMEBREW_NO_INSTALLED_DEPENDENTS_CHECK=1 brew install "$@"',
	// For the toolchain of the folder it runs in.
	rustup: 'rustup component add "$@"',
};

/** Installs `language`'s server, for a file in `folder`; throws in the installer's words. */
export async function install(language: Language, folder: string, env: ExecutionEnv, context: Context): Promise<void> {
	const { tool, packages } = language.installer!;
	const script = `set -e
name="$1"; shift
command -v ${tool} >/dev/null || { echo "${tool} is needed for that and isn't installed." >&2; exit 1; }
${COMMANDS[tool]}`;
	let said = "";
	const ran = await env.exec(
		["/bin/sh", "-c", script, "sh", folderName(language), ...packages],
		{
			cwd: folder,
			timeout: TIMEOUT_S,
			onOutput: (text) => {
				said = (said + text).slice(-4_000);
			},
		},
		context,
	);
	if (!ran.ok) throw ran.error;
	if (ran.value.exitCode !== 0)
		throw new Error(said.trim().split("\n").slice(-4).join("\n").slice(-600) || `${tool} failed.`);
}
