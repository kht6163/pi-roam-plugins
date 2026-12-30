import { defineFacet, sleep } from "@earendil-works/pi-roam/v1";
import { admitOwner, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { GlobalFile, type Look } from "./contract.ts";
import { look, save } from "./files.ts";

const LOOK_EVERY_MS = 2_000;

export default defineFacet((host) => {
	host.serve(
		GlobalFile,
		(_params, _principal, _admitted, self) => {
			const { home } = self.registry(ServerRuntime).value;
			const shown = self.writable<Look | null>(null);
			const refresh = async () => {
				const now = await look(home);
				if (JSON.stringify(now) !== JSON.stringify(shown.value)) shown.set(now);
			};
			// While someone has it open.
			self.onLive(async (ctx) => {
				for (;;) {
					await refresh();
					await sleep(LOOK_EVERY_MS, ctx);
				}
			});
			return {
				look: self.derive([shown], ([now]) => now),
				save: async ({ text, before }) => {
					const went = await save(home, text, before);
					await refresh();
					return went;
				},
			};
		},
		{ admit: admitOwner },
	);
});
