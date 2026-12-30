// VS Code on this device (`Editor`): one object for the Pi, held for the plugin's life. While switched on it keeps
// `code serve-web` and its proxy running, starts them again when they end, and keeps a private port forward to the
// proxy where the Pi can forward (Radius). The port and the token are kept, so a bookmark survives a restart.
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import {
	arr,
	bool,
	type Context,
	contribute,
	type FacetHost,
	int,
	invalid,
	method,
	nul,
	obj,
	PersonId,
	type PiRoamPrincipal,
	reportError,
	str,
	union,
	until,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { MachineForwards } from "@earendil-works/pi-roam/v1/ports";
import { Http, OneThing, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { ForwardCarriers } from "@earendil-works/pi-roam/v1/server/ports";
import { Address, Status } from "./contract.ts";
import { originOf } from "./links.ts";
import { messages } from "./messages.ts";
import { vscodePlugin } from "./plugin.ts";
import { buildOf, findCode, shareExtensions, shellEnv, startCode } from "./program.ts";
import { openProxy } from "./proxy.ts";

const FIRST_PORT = 48_740;
const RETRY_MS = [2_000, 10_000, 60_000, 300_000] as const;
/** A run this long was a good one: the next failure waits the shortest time again. */
const STEADY_MS = 60_000;

export const Editor = vscodePlugin.local("editor-process", {
	version: 1,
	params: {},
	members: {
		on: bool(),
		address: Address,
		status: Status,
		device: str(),
		/** Where the Pi's page finds VS Code for a frame, as CSP sources. */
		frames: arr(str()),
		setOn: method(obj({ on: bool(), person: PersonId })),
		setAddress: method(obj({ address: Address })),
	},
});

const Kept = vscodePlugin.document("editor", {
	schema: obj({
		on: bool(),
		address: str(),
		port: int(),
		token: str(),
		/** Who switched it on: the forward's opener. */
		person: union([PersonId, nul()]),
	}),
	version: 1,
	initial: () => ({ on: false, address: "", port: FIRST_PORT, token: "", person: null }),
	persist: true,
	checkpointWhen: () => true,
});

type Phase =
	| { readonly kind: "starting" }
	| { readonly kind: "failed"; readonly why: "notInstalled" | "stopped" | "windows"; readonly details: string }
	| { readonly kind: "running"; readonly port: number };

const STARTING: Phase = { kind: "starting" };
const NO_FORWARDS: MachineForwards = { status: { kind: "none" }, forwards: [] };

export function serveEditor(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Editor, (_params, self) => {
		const kept = self.document(Kept);
		const phase = self.writable<Phase>(STARTING);
		const device = self.get(OneThing, { kind: ThisDevice.name }).thing;
		const runtime = self.registry(ServerRuntime);
		const carriers = self.registry(ForwardCarriers);
		const carrier = () => carriers.value.get(ThisDevice.name)?.value;
		const forwards = self.follow(carriers, async (table, observer, ctx) => {
			const own = table.get(ThisDevice.name)?.value;
			return own === undefined
				? { value: NO_FORWARDS, detach: () => {} }
				: own.follow(device.value as MachineId, observer, ctx);
		});
		self.retryOn(carriers);
		const on = self.derive([kept], ([now]) => now.on);
		const canForward = self.derive([forwards], ([now]) => now.status.kind === "ready");

		const forward = async (ctx: Context) => {
			const { person } = kept.value;
			const now = phase.value;
			if (!on.value || now.kind !== "running" || !canForward.value || person === null) return;
			await carrier()?.open(
				device.value as MachineId,
				{ port: now.port, name: "VS Code", public: false, opened: { kind: "person", person } },
				ctx,
			);
		};
		const closeForward = async (ctx: Context) => {
			const found = forwards.value.forwards.find(({ port }) => port === kept.value.port);
			if (found !== undefined) await carrier()?.close(device.value as MachineId, found.forward, ctx);
		};

		/** The Pi's own pages: on this device at its port, and at the host name of the owner's address. */
		const framers = () => {
			const port = runtime.value.listening()?.port;
			const { address } = kept.value;
			return [
				...(port === undefined ? [] : [`http://localhost:${port}`, `http://127.0.0.1:${port}`]),
				...(address === "" ? [] : [`${new URL(address).protocol}//${new URL(address).hostname}:*`]),
			];
		};

		/** One run, until it ends or `signal` does. */
		const run = async (signal: AbortSignal, ctx: Context): Promise<Phase> => {
			if (process.platform === "win32") return { kind: "failed", why: "windows", details: "" };
			const env = await shellEnv(process.env, signal);
			const code = await findCode(env);
			if (code === undefined) return { kind: "failed", why: "notInstalled", details: "" };
			let { token } = kept.value;
			if (token === "") {
				token = randomBytes(24).toString("hex");
				await kept.change((draft) => {
					draft.token = token;
				}, ctx);
			}
			const data = join(runtime.value.dataDir, vscodePlugin.name);
			await shareExtensions(data, env);
			const build = await buildOf(code, env, signal);
			const running = await startCode({ code, token, env, data, build }, signal);
			try {
				const proxy = await openProxy(running.socket, kept.value.port, framers);
				try {
					if (proxy.port !== kept.value.port)
						await kept.change((draft) => {
							draft.port = proxy.port;
						}, ctx);
					phase.set({ kind: "running", port: proxy.port });
					const stopped = new Promise<void>((resolve) => {
						if (signal.aborted) resolve();
						signal.addEventListener("abort", () => resolve(), { once: true });
					});
					const details = await Promise.race([running.ended, stopped]);
					return { kind: "failed", why: "stopped", details: details ?? "" };
				} finally {
					await proxy.close();
				}
			} finally {
				await running.stop();
			}
		};

		/** Runs it again and again until `signal` ends. */
		const keep = async (signal: AbortSignal, ctx: Context) => {
			for (let failures = 0; !signal.aborted; failures++) {
				phase.set(STARTING);
				const started = Date.now();
				const end = await run(signal, ctx).catch(
					(error: unknown): Phase => ({
						kind: "failed",
						why: "stopped",
						details: error instanceof Error ? error.message : String(error),
					}),
				);
				if (signal.aborted) return;
				phase.set(end);
				if (Date.now() - started > STEADY_MS) failures = 0;
				await pause(RETRY_MS[Math.min(failures, RETRY_MS.length - 1)]!, signal);
			}
		};

		// Opened when VS Code starts and when the Pi can forward again, never because a person closed it.
		self.on(phase, (_now, ctx) => forward(ctx).catch((error: unknown) => reportForward(error, ctx)));
		self.on(canForward, (_now, ctx) => forward(ctx).catch((error: unknown) => reportForward(error, ctx)));
		self.onLive(async (ctx) => {
			try {
				for (;;) {
					await until(on, (now) => now, ctx);
					const stop = new AbortController();
					const running = keep(stop.signal, ctx);
					try {
						await until(on, (now) => !now, ctx);
						await closeForward(ctx).catch((error: unknown) => reportForward(error, ctx));
					} finally {
						stop.abort();
						await running;
					}
				}
			} catch (error) {
				// The object ended; anything else is a fault of this file.
				if (!ctx.abortSignal?.aborted) throw error;
			}
		});

		return {
			on,
			address: self.derive([kept], ([now]) => now.address),
			device,
			frames: self.derive([kept], ([{ port, address }]) => [
				`http://localhost:${port}`,
				`http://127.0.0.1:${port}`,
				...(address === "" ? [] : [address]),
			]),
			status: self.derive([kept, phase, forwards], ([own, now, given]) => statusOf(own, now, given)),
			setOn: async ({ on: next, person }, ctx) => {
				await kept.change((draft) => {
					draft.on = next;
					if (next) draft.person = person;
				}, ctx);
				return null;
			},
			setAddress: async ({ address }, ctx) => {
				const origin = originOf(address);
				if (origin === undefined)
					throw invalid("args", "vscode: not an http(s) address", { message: messages.message("badAddress") });
				await kept.change((draft) => {
					draft.address = origin;
				}, ctx);
				return null;
			},
		};
	});
	contribute(host, vscodePlugin.id("editor-holder"), (self) => {
		const { frames } = self.get(Editor, {});
		self.contribute(
			Http,
			self.derive([frames], ([sources]) => ({ csp: { "frame-src": sources } })),
		);
	});
}

export function statusOf(
	{ on, token }: { readonly on: boolean; readonly token: string },
	phase: Phase,
	{ status, forwards }: MachineForwards,
): Status {
	if (!on) return { kind: "off" };
	if (phase.kind === "starting") return { kind: "starting" };
	if (phase.kind === "failed")
		return { kind: "failed", problem: { message: messages.message(phase.why), details: phase.details } };
	return {
		kind: "ready",
		token,
		local: `http://127.0.0.1:${phase.port}`,
		remote: forwards.find(({ port }) => port === phase.port)?.url ?? null,
		problem: status.kind === "unavailable" ? status.problem : null,
	};
}

/** The forward is an extra way in: without it VS Code runs on, and the log says why. */
function reportForward(error: unknown, ctx: Context): void {
	if (!ctx.abortSignal?.aborted) reportError("vscode: the port forward", error, ctx);
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		if (signal.aborted) return resolve();
		const timer = setTimeout(done, ms);
		signal.addEventListener("abort", done, { once: true });
		function done() {
			clearTimeout(timer);
			signal.removeEventListener("abort", done);
			resolve();
		}
	});
}
