import { arr, BACKGROUND_CONTEXT, bool, defineFacet, method, nul, obj, sleep, str } from "@earendil-works/pi-roam/v1";
import { admitOwner, thingServer } from "@earendil-works/pi-roam/v1/server";
import { CodeKind, CodeServers, ServerState } from "./contract.ts";
import { install, look, remove } from "./install.ts";
import { LANGUAGES, type Language } from "./languages.ts";
import { lspPlugin } from "./plugin.ts";
import { localShell } from "./shell.ts";

const Check = lspPlugin.thingValue(CodeKind, "check", { version: 1, schema: bool(), empty: true });
const Install = lspPlugin.thingValue(CodeKind, "install", { version: 1, schema: bool(), empty: true });

/** While someone has the settings open: sessions install servers too. */
const LOOK_EVERY_MS = 10_000;

/** This machine's servers, one object for every page: two don't install the same. */
const Here = lspPlugin.local("here", {
	version: 1,
	params: {},
	members: {
		servers: arr(ServerState),
		look: method(obj({}), nul()),
		install: method(obj({ language: str() }), nul()),
		remove: method(obj({ language: str() }), nul()),
		updateAll: method(obj({}), nul()),
	},
});

export default defineFacet((host) => {
	host.serve(Here, (_params, self) => {
		const servers = self.writable<ServerState[]>([]);
		const shell = localShell();
		let isOver = false;
		const refresh = async (context: Parameters<typeof look>[2]) => {
			const found = await look(LANGUAGES, shell, context);
			if (isOver) return;
			servers.set(
				LANGUAGES.map(({ name }, index) => {
					const { doing = "nothing", problem = "" } =
						servers.value.find(({ language }) => language === name) ?? {};
					return { language: name, ...found[index]!, doing, problem };
				}),
			);
		};
		const mark = (name: string, change: Pick<ServerState, "doing" | "problem">) => {
			// The plugin was reloaded meanwhile: what comes after it looks for itself.
			if (isOver) return;
			servers.set(servers.value.map((each) => (each.language === name ? { ...each, ...change } : each)));
		};
		const run = async (language: Language, doing: ServerState["doing"], work: typeof install) => {
			mark(language.name, { doing, problem: "" });
			let problem = "";
			try {
				await work(language, shell, BACKGROUND_CONTEXT);
			} catch (error) {
				problem = (error as Error).message;
			}
			await refresh(BACKGROUND_CONTEXT).catch(() => {});
			mark(language.name, { doing: "nothing", problem });
		};
		const idle = (name: string) => {
			const language = LANGUAGES.find((each) => each.name === name && each.source !== undefined);
			const state = servers.value.find((each) => each.language === name);
			return language !== undefined && state?.doing === "nothing" ? { language, state } : undefined;
		};
		self.onLive(
			({ abortSignal: signal }) =>
				new Promise<void>((resolve) => {
					const end = () => {
						isOver = true;
						resolve();
					};
					if (signal?.aborted) end();
					signal?.addEventListener("abort", end, { once: true });
				}),
		);
		return {
			servers: self.derive([servers], ([now]) => now),
			look: async (_args, ctx) => {
				await refresh(ctx);
				return null;
			},
			install: async ({ language: name }) => {
				const found = idle(name);
				if (found !== undefined)
					void run(found.language, found.state.version === "" ? "installing" : "updating", install);
				return null;
			},
			remove: async ({ language: name }) => {
				const found = idle(name);
				if (found !== undefined) void run(found.language, "removing", remove);
				return null;
			},
			updateAll: async () => {
				for (const { language: name, version } of servers.value) {
					const found = version === "" ? undefined : idle(name);
					if (found !== undefined) void run(found.language, "updating", install);
				}
				return null;
			},
		};
	});
	host.serve(
		CodeServers,
		(_params, _principal, _admitted, self) => {
			const here = self.get(Here, {});
			self.onLive(async (ctx) => {
				for (;;) {
					await here.look({}, ctx).catch(() => {});
					await sleep(LOOK_EVERY_MS, ctx);
				}
			});
			return {
				servers: here.servers,
				install: (args, ctx) => here.install(args, ctx),
				remove: (args, ctx) => here.remove(args, ctx),
				updateAll: (args, ctx) => here.updateAll(args, ctx),
			};
		},
		{ admit: admitOwner },
	);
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
