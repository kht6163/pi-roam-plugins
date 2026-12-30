// This device's port forwards in memory, in place of Radius's.
import { contribute, defineFacet, type FollowObserver } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { Forward, ForwardId, MachineForwards } from "@earendil-works/pi-roam/v1/ports";
import { type ForwardCarrier, ForwardCarriers } from "@earendil-works/pi-roam/v1/server/ports";
import { forwardsPlugin } from "./plugin.ts";

export default defineFacet((host) => {
	contribute(host, forwardsPlugin.id("carrier"), (self) => {
		const forwards = self.writable<readonly Forward[]>([]);
		const all = self.derive(
			[forwards],
			([now]): MachineForwards => ({ status: { kind: "ready" }, forwards: [...now] }),
		);
		const carrier: ForwardCarrier = {
			kind: ThisDevice.name,
			follow: async (_machine, observer: FollowObserver<unknown>, context) => {
				const watch = await all.watch(context);
				watch.start(async (call, ctx) => observer.advance(call, ctx));
				return { value: watch.value, detach: () => void watch.stop() };
			},
			read: async () => all.value,
			open: async (_machine, { port, name = "", public: open = false, opened }) => {
				const forward = `p${port}` as ForwardId;
				const url = `https://${forward}.example`;
				const made: Forward = { forward, port, name, public: open, opened, url, publicUrl: open ? url : null };
				forwards.set([...forwards.value.filter((one) => one.port !== port), made]);
				return made;
			},
			setPublic: async () => {
				throw new Error("not in the tests");
			},
			close: async (_machine, forward) => {
				forwards.set(forwards.value.filter((one) => one.forward !== forward));
			},
		};
		self.contribute(ForwardCarriers, [carrier]);
	});
});
