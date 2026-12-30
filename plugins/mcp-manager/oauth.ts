// The sign-in (OAuth) of an address that is to know Pi by another name than "Pi", which Pi Roam's own sign-in can't
// give: each such server is signed in through a source of this plugin (`McpSignInSources`), whose tokens are in this
// user's files. Pi Roam connects to it as to any other.
import { type Ctx, isLoopback, type JsonValue, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import type { FlowName } from "@earendil-works/pi-roam/v1/auth";
import { McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import {
	completeMcpSignIn,
	createMcpAuthProvider,
	listenForLoopbackSignIn,
	type McpOAuthServerStore,
	type McpOAuthState,
	McpSignInCancelledError,
	OAuthError,
	parseWwwAuthenticate,
	runBlock,
	startMcpSignIn,
	ThingBlocks,
	waitForLoopbackSignIn,
} from "@earendil-works/pi-roam/v1/server";
import {
	type CredentialFlow,
	type CredentialInteraction,
	returnPageHtml,
} from "@earendil-works/pi-roam/v1/server/auth";
import type { McpSignInSource } from "@earendil-works/pi-roam/v1/server/mcp";
import { type Entry, FLOW, type Named, namedOf } from "./contract.ts";
import type { Files } from "./files.ts";
import { messages } from "./messages.ts";
import { mcpManager } from "./plugin.ts";

/** The name of server `id`'s source. */
export const sourceOf = (id: string): string => mcpManager.id(`server-${id}`);

/** A finished sign-in, and what it was for: the server may have been changed meanwhile. */
export type Credential = Named & { readonly state: McpOAuthState };

const clientOf = ({ url, clientName }: Named, store: McpOAuthServerStore) => ({
	serverUrl: url,
	store,
	// Named in the settings, it always registers by that name.
	settings: { clientName },
	clientName,
});

/** The source of server `id`, which is `named`. `unchanging`: it is another source once anything about it changes. */
export function source(
	id: string,
	named: Named,
	files: Files,
	unchanging: McpSignInSource["changes"],
): McpSignInSource {
	const { settings, ...client } = clientOf(named, files.signInOf(id, named.url));
	// A token the server refuses before its time is up asks for a new sign-in: a source hears of no 401.
	const auth = createMcpAuthProvider({ ...client, settings: () => settings, onChallenge: () => {} });
	return {
		source: sourceOf(id),
		maker: mcpManager.name,
		label: messages.message("signedInAs", named.clientName),
		signedOut: messages.message("signedOut"),
		url: () => named.url,
		token: async () => auth.token(),
		changes: unchanging,
		// Its entry stays, as any whose server is removed in Pi Roam.
		gone: async () => {},
	};
}

/** Words for the person, who gets no others: a server's own may repeat what it was sent. */
class Refusal extends Error {}

function failure(error: unknown, clientName: string): Error {
	if (error instanceof Refusal || error instanceof McpSignInCancelledError) return error;
	if (error instanceof OAuthError) return new Error(`Signing in to the server failed (${error.code}).`);
	if (error instanceof Error && error.name === "OAuthRegistrationError" && "status" in error)
		return new Error(`The server doesn't take an app named "${clientName}" (${error.status}).`);
	return new Error("Pi couldn't finish signing in to the server.");
}

/** What the server says to who isn't signed in: where to, and for what. */
async function challengeOf(url: string, signal: AbortSignal) {
	const answer = await fetch(url, {
		method: "POST",
		headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method: "initialize",
			params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "pi", version: "1" } },
		}),
		redirect: "manual",
		signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
	});
	await answer.body?.cancel();
	return answer.status === 401 ? parseWwwAuthenticate(answer.headers.get("www-authenticate")) : {};
}

async function signIn(named: Named, { signal, notify, prompt }: CredentialInteraction): Promise<McpOAuthState> {
	let state: McpOAuthState | undefined;
	const client = clientOf(named, {
		load: () => structuredClone(state),
		save: (next) => {
			state = structuredClone(next);
		},
		withRefreshLock: (work) => work(),
	});
	const challenge = await challengeOf(named.url, signal);
	const { callback, redirectUrl } = await listenForLoopbackSignIn({
		...client,
		renderPage: ({ ok }) => returnPageHtml(ok ? "received" : "failed"),
	});
	try {
		const options = { ...client, challenge, redirectUrl, signal };
		const authorization = await startMcpSignIn(options);
		if (authorization.kind === "redirect") {
			notify({
				type: "auth_url",
				url: authorization.authorizationUrl,
				instructions: "If your browser then shows a page that can't be opened, copy that page's address.",
			});
			const response = await waitForLoopbackSignIn({
				callback,
				authorization,
				// For a browser on another machine than Pi's.
				promptForRedirectUrl: (answered) =>
					prompt({
						type: "manual_code",
						message: "Paste the address your browser ended on.",
						placeholder: authorization.redirectUrl,
						signal: answered,
					}),
				signal,
			});
			await completeMcpSignIn({ ...options, authorization, response });
		}
	} finally {
		await callback.close();
	}
	if (state?.tokens === undefined) throw new Refusal("The server gave Pi no tokens.");
	return state;
}

/** The sign-in of the servers with a name of their own; `entries`: all there are now. */
export const signInFlow = (entries: () => readonly Entry[]): CredentialFlow => ({
	flow: FLOW as FlowName,
	failures: "own",
	methods: [{ method: "oauth", label: messages.message("signInAction"), browser: true }],
	run: async (interaction, { thing }, ctx: Ctx<PiRoamPrincipal>) => {
		const entry = entries().find((each) => thing !== null && each.thing === thing);
		const named = entry === undefined ? undefined : namedOf(entry.transport);
		if (named === undefined || thing === null) throw new Refusal("Sign in from the server's settings.");
		const url = new URL(named.url);
		if (url.protocol !== "https:" && !isLoopback(url))
			throw new Refusal("Signing in needs the server's address to start with https://.");
		const { judged } = await ctx.get(ThingBlocks, { thing, kind: McpServerKind.name });
		if (runBlock(judged.value, { kind: "url", url: named.url }) !== undefined)
			throw new Refusal("Device policy doesn't let this server be reached now.");
		try {
			const credential: Credential = { ...named, state: await signIn(named, interaction) };
			return credential as unknown as JsonValue;
		} catch (error) {
			throw failure(error, named.clientName);
		}
	},
});
