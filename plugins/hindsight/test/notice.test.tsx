// Hindsight's notices, made for a terminal, as a page shows them.
import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { NoticeLines } from "../notice.tsx";

const shown = () => [...document.querySelectorAll("[data-hindsight-notice] p")].map((line) => line.textContent);

it("shows a banner as a sentence with its details on a line of their own", async () => {
	const page = await componentPage({ as: "owner" });
	page.render(
		<NoticeLines
			text={
				"Hindsight: Is learning this repo — ingesting its history\n  ↳ memory bank “coding-agent::a” · git in sync"
			}
		/>,
	);
	await page.loaded();
	assert.deepEqual(shown(), [
		"Hindsight is learning this repo — ingesting its history",
		"memory bank “coding-agent::a” · git in sync",
	]);
	const [headline, details] = [...document.querySelectorAll("[data-hindsight-notice] p")];
	assert.ok(details!.getBoundingClientRect().top >= headline!.getBoundingClientRect().bottom);
	const icon = document.querySelector("[data-hindsight-notice] svg")!.getBoundingClientRect();
	const line = headline!.getBoundingClientRect();
	assert.ok(icon.width > 0 && icon.top >= line.top - 1 && icon.bottom <= line.bottom + 1);
});

it("leaves a notice of one line as it is", async () => {
	const page = await componentPage({ as: "owner" });
	page.render(<NoticeLines text="Hindsight · recalled past decisions: use tabs" />);
	await page.loaded();
	assert.deepEqual(shown(), ["Hindsight · recalled past decisions: use tabs"]);
});
