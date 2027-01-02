import { bool, defineFacet } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { CodeKind } from "./contract.ts";
import { lspPlugin } from "./plugin.ts";

const Check = lspPlugin.thingValue(CodeKind, "check", { version: 1, schema: bool(), empty: true });
const Install = lspPlugin.thingValue(CodeKind, "install", { version: 1, schema: bool(), empty: true });

export default defineFacet((host) => {
	thingServer(host, CodeKind, {
		values: [Check, Install],
		implement: ({ thing, self }) => {
			const check = Check.at(self, thing);
			const install = Install.at(self, thing);
			return {
				check: () => check.value,
				setCheck: ({ on }, ctx) => check.update(() => on, ctx),
				install: () => install.value,
				setInstall: ({ on }, ctx) => install.update(() => on, ctx),
			};
		},
	});
});
