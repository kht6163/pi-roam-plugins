// Where a page opens VS Code: on this device at its port, elsewhere through the owner's address or the forward.
import type { Ready } from "./contract.ts";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The address for a page at host name `here`; `undefined`: none reaches this device from there. */
export function baseFor(here: string, ready: Ready, address: string): string | undefined {
	if (here === "localhost") return ready.local.replace("127.0.0.1", here);
	if (LOOPBACK.has(here) || here.endsWith(".localhost")) return ready.local;
	const own = address === "" ? undefined : address;
	// A page opened over the owner's own network stays on it; any other takes the forward first.
	if (own !== undefined && new URL(own).hostname === here) return own;
	return ready.remote ?? own;
}

/**
 * Whether a page at host name `here` can show `base` inside itself: only at its own host name, where the browser takes
 * VS Code's cookies for the page's own. Radius lets no page show its sign-in, so its forwards open in a tab.
 */
export function framable(here: string, base: string): boolean {
	return new URL(base).hostname === here;
}

/** `base` opening `folder` (none: where VS Code was last). VS Code takes the token off the address at once. */
export function linkTo(base: string, token: string, folder?: string): string {
	const url = new URL("/", base);
	url.searchParams.set("tkn", token);
	if (folder !== undefined) url.searchParams.set("folder", folder);
	return url.href;
}

/** What a person typed as an address, as an origin: `""` for nothing, `undefined` for no http(s) address. */
export function originOf(text: string): string | undefined {
	const typed = text.trim();
	if (typed === "") return "";
	const url = URL.parse(typed.includes("://") ? typed : `https://${typed}`);
	return url === null || !/^https?:$/.test(url.protocol) || url.username !== "" ? undefined : url.origin;
}
