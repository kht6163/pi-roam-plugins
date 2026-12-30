// VS Code's start page as a phone gets it. VS Code draws a desktop's layout on any width, which leaves the code no room
// at 390 pixels. The script changes setting defaults for this visit, before VS Code reads them: a person's own settings
// win, and wider screens are left alone.

/** Runs in VS Code's page: it uses nothing outside itself. */
function phone(): void {
	if (Math.min(innerWidth, screen.width) >= 600) return;
	const meta = document.getElementById("vscode-workbench-web-configuration");
	const settings = meta?.getAttribute("data-settings");
	if (!meta || !settings) return;
	const config = JSON.parse(settings);
	config.configurationDefaults = {
		...config.configurationDefaults,
		"breadcrumbs.enabled": false,
		"chat.disableAIFeatures": true,
		"editor.folding": false,
		"editor.fontSize": 14,
		"editor.glyphMargin": false,
		"editor.lineNumbersMinChars": 2,
		"editor.minimap.enabled": false,
		"editor.stickyScroll.enabled": false,
		"editor.wordWrap": "on",
		"window.commandCenter": false,
		"workbench.activityBar.location": "top",
		"workbench.editor.showTabs": "single",
		"workbench.layoutControl.type": "toggles",
		"workbench.secondarySideBar.defaultVisibility": "hidden",
		"workbench.startupEditor": "none",
	};
	meta.setAttribute("data-settings", JSON.stringify(config));

	const press = (selector: string) => document.querySelector<HTMLElement>(`.part.titlebar ${selector}`)?.click();
	// A folder opened before keeps its layout, the chat's column too, whatever the defaults say: closed once.
	const started = Date.now();
	const closing = setInterval(() => {
		const side = ".codicon-auxiliarybar-right-layout-icon.checked";
		const found = document.querySelector(`.part.titlebar ${side}`) !== null;
		if (found) press(side);
		if (found || Date.now() - started > 20_000) clearInterval(closing);
	}, 300);

	// A file picked in the explorer folds the explorer. VS Code keeps a touch from becoming a click, so both are heard;
	// a finger that moved was scrolling.
	let from = 0;
	const picked = (event: MouseEvent | TouchEvent) => {
		const row = (event.target as Element | null)?.closest?.(".explorer-folders-view .monaco-list-row");
		if (!row || row.hasAttribute("aria-expanded")) return;
		if ("changedTouches" in event && Math.abs(event.changedTouches[0]!.clientY - from) > 10) return;
		setTimeout(() => press(".codicon-panel-left.checked"), 400);
	};
	const touched = (event: TouchEvent) => {
		from = event.touches[0]!.clientY;
	};
	document.addEventListener("touchstart", touched, { capture: true, passive: true });
	document.addEventListener("touchend", picked, true);
	document.addEventListener("click", picked, true);
}

const SETTINGS = 'id="vscode-workbench-web-configuration"';

/** `html` with the phone's script, under the page's own `policy`; unchanged where it can't be. */
export function withPhoneLayout(html: string, policy: string): string {
	const nonce = /'nonce-([\w+/=-]+)'/.exec(policy)?.[1];
	// Past VS Code's settings, which the script changes, and before the first script that reads them.
	const settings = html.indexOf(SETTINGS);
	const at = html.indexOf("<script", settings);
	if (nonce === undefined || settings < 0 || at < 0) return html;
	return `${html.slice(0, at)}<script nonce="${nonce}">(${phone})();</script>${html.slice(at)}`;
}
