// What was typed in, but the secrets (`files.ts`).
import { arr, method, obj, str } from "@earendil-works/pi-roam/v1";
import { Entry } from "./contract.ts";
import { mcpManager } from "./plugin.ts";

export const Kept = mcpManager.document("servers", {
	schema: obj({ servers: arr(Entry) }),
	// Any change of `Entry` is a new version, or a Pi with servers refuses to load the plugin.
	version: 4,
	// 2: an address's `clientName` and a `signIn`; 3: `bearer`; 4: `direct` and `replaces`. All optional, and none had them.
	migrate: (old) => old as { servers: Entry[] },
	initial: () => ({ servers: [] }),
	persist: true,
	checkpointWhen: () => true,
});

export const Store = mcpManager.local("store", {
	version: 1,
	params: {},
	members: { servers: arr(Entry), put: method(Entry), drop: method(obj({ id: str() })) },
});
