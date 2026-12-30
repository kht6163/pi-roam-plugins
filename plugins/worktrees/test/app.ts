// The whole app on a real Pi, driven as a person does.
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { openPage, owner, type Viewport } from "@earendil-works/pi-roam/v1/testing";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

export async function appPage(viewport: Viewport) {
	const page = await openPage({ plugins: [ROOT], as: owner, viewport }, context);
	const { browser, server } = page;
	const principal = await owner(server, context);
	const asOwner = <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		server.host.root(work, context, { principal });
	const press = async (selector: string) => {
		await browser.wait(`document.querySelector(${JSON.stringify(selector)})`);
		await browser.evaluate(
			`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: "nearest" })`,
		);
		await browser.settled(selector);
		await browser.click(selector);
	};
	/** Shows the rail: a phone's drawer. */
	const rail = async () => {
		if (!viewport.phone) return;
		await press("[data-coding-rail-open]");
		// Its rows move until it is in.
		await browser.wait("document.querySelector('[data-coding-drawer]')");
		await browser.wait(
			"!document.getAnimations().some((each) => each.playState === 'running' && each.effect?.target?.contains(document.querySelector('[data-coding-drawer]')))",
		);
		await browser.settled("[data-coding-drawer]");
	};
	return {
		page,
		browser,
		asOwner,
		press,
		project: (name: string, folder: string) =>
			asOwner(async (ctx) => {
				const pi = withTicks(await ctx.get(Workspace, { workspace: PI_WORKSPACE }), "make")!;
				return (await pi.makeWorkspace({ kind: Project.name, name, input: { folder } }, ctx)).workspace;
			}),
		rail,
		/** Opens the menu of the rail's row of `workspace`. */
		menu: async (workspace: WorkspaceId) => {
			await rail();
			if (viewport.phone) {
				await press(`:has(> [data-coding-row="${workspace}"]) [data-coding-more]`);
				return;
			}
			const row = `[data-coding-row="${workspace}"]`;
			await browser.wait(`document.querySelector('${row}')`);
			await browser.evaluate(`document.querySelector('${row}').focus()`);
			await browser.evaluate(
				`document.querySelector('${row}').dispatchEvent(new KeyboardEvent("keydown", { key: "F10", code: "F10", shiftKey: true, bubbles: true, cancelable: true }))`,
			);
		},
	};
}
