import { defineFacet, method, sleep } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { admitOwner, OneThing, thingServer } from "@earendil-works/pi-roam/v1/server";
import { Connect, Connected, HindsightKind, HindsightServer, Place, Status } from "./contract.ts";
import { connect, look, placeNow } from "./installed.ts";
import { hindsightPlugin } from "./plugin.ts";

const LOOK_EVERY_MS = 30_000;

/** The connection, looked at while someone has it open. */
const Connection = hindsightPlugin.local("connection", {
	version: 1,
	params: {},
	members: { status: Status, place: Place, connect: method(Connect, Connected) },
});

export default defineFacet((host) => {
	host.serve(Connection, (_params, self) => {
		const status = self.writable<Status>({ kind: "checking" });
		const place = self.writable<Place>({ mode: "cloud", address: "", hasKey: false });
		const refresh = async () => {
			place.set(await placeNow());
			status.set(await look());
		};
		self.onLive(async (ctx) => {
			for (;;) {
				await refresh();
				await sleep(LOOK_EVERY_MS, ctx);
			}
		});
		return {
			status: self.derive([status], ([now]) => now),
			place: self.derive([place], ([now]) => now),
			connect: async (args) => {
				const went = await connect(args);
				if (went === "connected") await refresh();
				return went;
			},
		};
	});
	host.serve(
		HindsightServer,
		(_params, _principal, _admitted, self) => {
			const connection = self.get(Connection, {});
			return { place: connection.place, connect: (args, ctx) => connection.connect(args, ctx) };
		},
		// Its calls carry the key.
		{ admit: admitOwner, untraced: true },
	);
	thingServer(host, HindsightKind, {
		implement: ({ self }) => {
			const { status } = self.get(Connection, {});
			const { thing: device } = self.get(OneThing, { kind: ThisDevice.name });
			return { status: () => status, device: () => device };
		},
	});
});
