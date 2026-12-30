import { defineFacet, sleep } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing, thingServer } from "@earendil-works/pi-roam/v1/server";
import { HindsightKind, Status } from "./contract.ts";
import { look } from "./installed.ts";
import { hindsightPlugin } from "./plugin.ts";

const LOOK_EVERY_MS = 30_000;

/** The connection, looked at while someone has it open. */
const Connection = hindsightPlugin.local("connection", { version: 1, params: {}, members: { status: Status } });

export default defineFacet((host) => {
	host.serve(Connection, (_params, self) => {
		const status = self.writable<Status>({ kind: "checking" });
		self.onLive(async (ctx) => {
			for (;;) {
				status.set(await look());
				await sleep(LOOK_EVERY_MS, ctx);
			}
		});
		return { status: self.derive([status], ([now]) => now) };
	});
	thingServer(host, HindsightKind, {
		implement: ({ self }) => {
			const { status } = self.get(Connection, {});
			const { thing: device } = self.get(OneThing, { kind: ThisDevice.name });
			return { status: () => status, device: () => device };
		},
	});
});
