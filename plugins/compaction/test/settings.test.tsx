// The settings in a page of a real browser on a real Pi (`CHROMIUM_BIN` names a Chrome it doesn't find by itself).
import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { useThing } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { CompactionKind } from "../contract.ts";
import { CompactionSettings, SETTINGS_READ } from "../settings.tsx";

type Page = Awaited<ReturnType<typeof componentPage>>;

async function shown(options: Parameters<typeof componentPage>[0]): Promise<Page> {
	const page = await componentPage(options);
	const thing = await page.make(CompactionKind);
	function Settings() {
		const hold = useThing(CompactionKind, page.team, thing, SETTINGS_READ);
		return hold.kind === "ready" ? <CompactionSettings held={hold.held} readOnly={false} /> : null;
	}
	page.render(<Settings />);
	return page;
}

async function pick(page: Page, row: string, option: string): Promise<void> {
	await page.loaded();
	await page.user.click(document.querySelector(`[${row}] button`) ?? document.querySelector(`[${row}]`)!);
	await page.user.click(await page.screen.findByText(option));
}

it("shows the limits, saves the one picked, and goes back to Pi Roam's default", async () => {
	const page = await shown({ as: "editor" });
	await page.screen.findByText(/Above 150,000 tokens/);
	await pick(page, "data-compaction-start", "80,000 tokens");
	await page.screen.findByText(/Above 110,000 tokens/);
	await pick(page, "data-compaction-room", "50,000 tokens");
	await page.screen.findByText(/Above 130,000 tokens/);
	await pick(page, "data-compaction-start", "Pi Roam's default");
	await page.screen.findByText("Not used with Pi Roam's default.");
});

it("offers a Viewer nothing to change, in Korean too", async () => {
	const page = await shown({ as: "viewer", language: "ko" });
	await page.screen.findByText(/150,000토큰을 넘으면/);
	await waitFor(() => assert.equal(document.querySelector("[data-compaction-start] button"), null));
});
