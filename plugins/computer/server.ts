import { defineFacet, method, nul, obj, sleep, str } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { admitOwner, OneThing, thingServer } from "@earendil-works/pi-roam/v1/server";
import { ComputerKind, ComputerSetup, Doing, Driver, type Permissions, Status } from "./contract.ts";
import { allow, CAN_INSTALL, driverFile, install, look, NO_DRIVER, permissionsNow, stampOf, whyOf } from "./driver.ts";
import { computerPlugin } from "./plugin.ts";

const LOOK_EVERY_MS = 30_000;
/** While someone has the settings open. */
const PERMISSIONS_EVERY_MS = 5_000;

/** The driver of this machine, looked at while anyone may use it. */
const Installed = computerPlugin.local("installed", {
	version: 1,
	params: {},
	members: {
		status: Status,
		driver: Driver,
		doing: Doing,
		problem: str(),
		install: method(obj({}), nul()),
		allow: method(obj({}), nul()),
	},
});

export default defineFacet((host) => {
	host.serve(Installed, (_params, self) => {
		const status = self.writable<Status>({ kind: "checking" });
		const driver = self.writable<Driver>({ ...NO_DRIVER, known: false });
		const doing = self.writable<Doing>("nothing");
		const problem = self.writable("");
		let stamp: string | undefined;
		const refresh = async () => {
			const file = driverFile();
			const now = stampOf(file);
			if (now === stamp) return;
			const found = await look(file);
			// One that didn't answer is asked again.
			stamp = found.status.kind === "broken" ? undefined : now;
			driver.set(found.driver);
			status.set(found.status);
		};
		self.onLive(async (ctx) => {
			for (;;) {
				// Replaced this very moment: the next look sees it.
				await refresh().catch(() => {});
				await sleep(LOOK_EVERY_MS, ctx);
			}
		});
		const start = (what: Doing, work: () => Promise<void>) => {
			if (doing.value !== "nothing") return null;
			doing.set(what);
			problem.set("");
			void work()
				.then(() => {
					stamp = undefined;
					return refresh();
				})
				.catch((error: unknown) => problem.set(whyOf(error)))
				.finally(() => doing.set("nothing"));
			return null;
		};
		return {
			status: self.derive([status], ([now]) => now),
			driver: self.derive([driver], ([now]) => now),
			doing: self.derive([doing], ([now]) => now),
			problem: self.derive([problem], ([now]) => now),
			install: async () => (CAN_INSTALL ? start("installing", install) : null),
			allow: async () => {
				const file = driverFile();
				return file === undefined ? null : start("allowing", () => allow(file));
			},
		};
	});
	host.serve(
		ComputerSetup,
		(_params, _principal, _admitted, self) => {
			const installed = self.get(Installed, {});
			const permissions = self.writable<Permissions>("unknown");
			self.onLive(async (ctx) => {
				for (;;) {
					permissions.set(await permissionsNow(driverFile()));
					await sleep(PERMISSIONS_EVERY_MS, ctx);
				}
			});
			return {
				permissions: self.derive([permissions], ([now]) => now),
				canInstall: self.derive([permissions], () => CAN_INSTALL),
				doing: installed.doing,
				problem: installed.problem,
				install: (args, ctx) => installed.install(args, ctx),
				allow: (args, ctx) => installed.allow(args, ctx),
			};
		},
		{ admit: admitOwner },
	);
	thingServer(host, ComputerKind, {
		implement: ({ self }) => {
			const { status, driver } = self.get(Installed, {});
			const { thing: device } = self.get(OneThing, { kind: ThisDevice.name });
			return { status: () => status, driver: () => driver, device: () => device };
		},
	});
});
