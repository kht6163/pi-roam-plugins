// The tabs around a grid on a real Pi, and that other views are drawn as Pi draws them. Kurowire itself isn't here.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { SessionId, ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { HostedView } from "@earendil-works/pi-roam/v1/web";
import { GridScreen } from "../grid-screen.tsx";

type Page = Awaited<ReturnType<typeof componentPage>>;

async function project(page: Page) {
	const by = { kind: "person", person: page.person } as const;
	const make = (workspace: WorkspaceId, kind: string, name: string, input: object) =>
		page.things.makeWorkspace({ workspace, kind, name, input, by } as never) as Promise<WorkspaceId>;
	const workspace = await make(page.team, Project.name, "Project", { folder: "/usr" });
	const session = (await make(workspace, SessionWorkspace.name, "Echo", {})) as string as SessionId;
	return { workspace, session };
}

it("opens a conversation and its files in tabs beside the grid, and closes them", async () => {
	const page = await componentPage({ as: "owner" });
	const { workspace } = await project(page);
	page.render(
		<div style={{ display: "flex", height: 600 }}>
			<GridScreen grid={"01a2c560-0fca-773d-99cb-3bce5fe99ce6" as ThingId} workspace={workspace}>
				<p>the grid</p>
			</GridScreen>
		</div>,
	);
	const { screen, user } = page;
	const tabs = () => screen.getAllByRole("tab").map((tab) => tab.textContent);
	const add = async (name: string) => {
		await user.click(screen.getAllByRole("button", { name: "Add a view" }).at(-1)!);
		await user.click(await screen.findByRole("menuitem", { name }));
	};
	await screen.findByText("the grid");
	assert.deepEqual(tabs(), ["Grid"]);
	await add("Echo");
	await screen.findByRole("textbox", { name: "Message" });
	await add("Files");
	await screen.findByRole("tab", { name: "Files · Echo" });
	assert.deepEqual(tabs(), ["Grid", "Echo", "Files · Echo"]);
	assert.ok(screen.getByText("the grid"));
	await user.click(screen.getByRole("button", { name: "Close Files · Echo" }));
	assert.deepEqual(tabs(), ["Grid", "Echo"]);
});

it("leaves any other view as it is", async () => {
	const page = await componentPage({ as: "owner" });
	const { session } = await project(page);
	page.render(<HostedView onPiece={() => {}} piece={[]} target={{ kind: "workspace", workspace: session }} />);
	await page.screen.findByRole("textbox", { name: "Message" });
	assert.equal(document.querySelector("[data-grid-tabs]"), null);
});
