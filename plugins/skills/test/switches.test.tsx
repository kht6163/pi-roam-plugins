// The switches in rows as Pi's list draws them, in a real browser on a real Pi, which has the plugin on its page.
import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { RowList, TextRow } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";

function List() {
	return (
		<RowList>
			<TextRow data={{ "data-skills-skill": "alpha" }} empty="" text="@alpha" whole />
			<TextRow data={{ "data-skills-skill": "beta" }} empty="" text="@beta" whole />
			<TextRow
				data={{ "data-skills-skill": "named", "data-skills-mention-only": "" }}
				empty=""
				text="@named"
				whole
			/>
			<TextRow empty="" text="No skill" whole />
		</RowList>
	);
}

const states = () =>
	[...document.querySelectorAll("[data-skill-switch]")].map(
		(one) => `${one.getAttribute("data-skill-switch")} ${one.getAttribute("aria-checked")}`,
	);

it("puts a switch on each skill the agent may use by itself, and keeps what is chosen", async () => {
	const page = await componentPage({ as: "owner" });
	page.render(<List />);
	await waitFor(() => assert.deepEqual(states(), ["alpha true", "beta true"]));
	await page.user.click(document.querySelector('[data-skill-switch="alpha"]')!);
	await waitFor(() => assert.deepEqual(states(), ["alpha false", "beta true"]));
	await page.user.click(document.querySelector('[data-skill-switch="alpha"]')!);
	await waitFor(() => assert.deepEqual(states(), ["alpha true", "beta true"]));
});

it("shows none to who is no owner", async () => {
	const page = await componentPage({ as: "editor" });
	page.render(<List />);
	await page.screen.findByText("@alpha");
	await page.loaded();
	assert.deepEqual(states(), []);
});
