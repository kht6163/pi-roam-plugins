// Whose Space is: the grid's or a field's, over a stand-in for Kurowire's stage.
import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { isGrids } from "../space.ts";

it("gives the grid Space unless something is written or a menu is open", async () => {
	const page = await componentPage({ as: "owner" });
	page.render(
		<>
			<div data-testid="stage">
				<p data-testid="card">
					<input data-testid="empty" />
					<input data-testid="full" defaultValue="hi" />
				</p>
			</div>
			<button data-testid="tool" type="button">
				Select
			</button>
			<div role="menu">
				<button data-testid="item" type="button">
					Item
				</button>
			</div>
		</>,
	);
	await page.screen.findByTestId("stage");
	const the = (id: string) => page.screen.getByTestId(id);
	const [stage, card, empty] = [the("stage"), the("card"), the("empty")];
	assert.equal(isGrids(stage, stage, null), true);
	assert.equal(isGrids(the("tool"), stage, card), true);
	assert.equal(isGrids(empty, stage, stage), true);
	assert.equal(isGrids(empty, stage, empty), false);
	assert.equal(isGrids(the("full"), stage, stage), false);
	assert.equal(isGrids(the("item"), stage, stage), false);
	// The pointer is on something else: a button there is pressed by its Space.
	assert.equal(isGrids(the("tool"), stage, the("tool")), false);
});
