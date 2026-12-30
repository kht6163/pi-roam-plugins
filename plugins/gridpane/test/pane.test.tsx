// The grid beside a conversation on a real Pi, over a stand-in for Kurowire.
// roam-test: server plugins/gridpane/test/with-kurowire.ts
import assert from "node:assert/strict";
import { it } from "node:test";
import type { SessionId, ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { useState } from "react";
import { GRID, GridPane, gridRoute } from "../pane.tsx";

type Page = Awaited<ReturnType<typeof componentPage>>;

async function project(page: Page) {
	const by = { kind: "person", person: page.person } as const;
	const make = async (workspace: WorkspaceId, kind: string, name: string, input: object) =>
		page.things.makeWorkspace({ workspace, kind, name, input, by } as never) as Promise<WorkspaceId>;
	const place = await make(page.team, Project.name, "Project", { folder: "/usr" });
	const session = (await make(place, SessionWorkspace.name, "Chat", {})) as string as SessionId;
	const grid = (name: string): Promise<ThingId> =>
		page.things.make({ workspace: place, kind: GRID.name, name, input: {}, by } as never);
	return { session, grid };
}

function Pane({ session }: { readonly session: SessionId }) {
	const [value, go] = useState<ThingId>();
	return <GridPane conversation={undefined as never} route={{ value, go } as never} session={session} />;
}

it("shows the project's grid, and asks which where there are several", async () => {
	const page = await componentPage({ as: "owner" });
	const { session, grid } = await project(page);
	page.render(<Pane session={session} />);
	await page.screen.findByText(/No grid reaches this session/);
	// The stand-in has no view, so a grid shows its own Settings, under its name.
	await grid("First");
	await page.screen.findByRole("button", { name: "Rename" });
	assert.ok(page.screen.getByText("First"));
	await grid("Second");
	await page.user.click(await page.screen.findByRole("button", { name: "Second" }));
	await page.screen.findByRole("button", { name: "Rename" });
	assert.ok(page.screen.getByText("Second"));
	assert.equal(page.screen.queryByText("First"), null);
});

it("keeps the grid's id in the address", () => {
	const id = "01a2c560-0fca-773d-99cb-3bce5fe99ce6" as ThingId;
	assert.deepEqual(gridRoute.parse([]), { value: undefined, inner: [] });
	assert.deepEqual(gridRoute.parse(gridRoute.format(id)), { value: id, inner: [] });
});
