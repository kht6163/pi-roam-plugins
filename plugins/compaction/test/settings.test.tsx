// The settings in a page of a real browser on a real Pi (`CHROMIUM_BIN` names a Chrome it doesn't find by itself), with
// a provider of two models of 128,000 tokens, which Pi Roam alone starts to compact at 78,848.
// roam-test: server plugins/compaction/test/with-models.ts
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
	await page.things.make({
		workspace: page.team,
		kind: "pi.test-model-provider.faux" as never,
		name: "Faux",
		input: {},
		by: { kind: "person", person: page.person },
	});
	const thing = await page.make(CompactionKind);
	function Settings() {
		const hold = useThing(CompactionKind, page.team, thing, SETTINGS_READ);
		return hold.kind === "ready" ? (
			<CompactionSettings held={hold.held} readOnly={false} workspace={page.team} />
		) : null;
	}
	page.render(<Settings />);
	return page;
}

const row = (selector: string) => document.querySelector<HTMLElement>(`[${selector}]`)!;
const MODEL = 'data-compaction-model="faux-1"';
const OTHER = 'data-compaction-model="faux-thinking"';

/** Opens the row's list, once the one before is gone, and picks `option` in it. */
async function pick(page: Page, selector: string, option: string): Promise<void> {
	await page.loaded();
	await waitFor(() => assert.equal(page.screen.queryAllByRole("option").length, 0));
	await page.user.click(row(selector).querySelector("button") ?? row(selector));
	const found = await waitFor(() => {
		const options = page.screen.getAllByRole("option", { name: option });
		assert.equal(options.length, 1);
		return options[0]!;
	});
	await page.user.click(found);
}

const says = (selector: string, words: RegExp) => waitFor(() => assert.match(row(selector)?.textContent ?? "", words));

it("changes the start of every model and the room", async () => {
	const page = await shown({ as: "editor" });
	await says("data-compaction-start", /400,000 tokens/);
	await pick(page, "data-compaction-start", "300,000 tokens");
	await says("data-compaction-start", /300,000 tokens/);
	await pick(page, "data-compaction-room", "50,000 tokens");
	await says("data-compaction-room", /50,000 tokens/);
	await pick(page, "data-compaction-start", "Pi Roam's default");
	await says("data-compaction-start", /Pi Roam's default/);
});

it("gives one model a start of its own and puts it back", async () => {
	const page = await shown({ as: "editor" });
	await says(MODEL, /Starts at 78,848 tokens: Pi Roam's default for its 128,000 token window/);
	await pick(page, "data-compaction-start", "80,000 tokens");
	await says(MODEL, /Starts at 78,848 tokens/);
	await pick(page, MODEL, "60,000 tokens");
	await says(MODEL, /Starts at 60,000 tokens\./);
	await says(OTHER, /Starts at 78,848 tokens/);
	await pick(page, MODEL, "Pi Roam's default");
	await says(MODEL, /Pi Roam's default$/);
	await says(OTHER, /Same as all models/);
	await pick(page, MODEL, "Same as all models");
	await says(MODEL, /Same as all models/);
});

it("offers a Viewer nothing to change, in Korean too", async () => {
	const page = await shown({ as: "viewer", language: "ko" });
	await says("data-compaction-start", /400,000토큰/);
	await says(MODEL, /모든 모델과 같게/);
	await page.loaded();
	assert.equal(document.querySelector(`[data-compaction-start] button, [${MODEL}] button`), null);
});
