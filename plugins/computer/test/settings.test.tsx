// The settings in a page of a real browser on a real Pi, over a stand-in for Cua Driver.
// roam-test: server plugins/computer/test/with-server.ts
import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor } from "@testing-library/dom";
import type { Status } from "../contract.ts";
import { ComputerSettings } from "../settings.tsx";

const held = (status: Status) => ({ data: { status } }) as never;
const button = (name: string) => document.querySelector<HTMLButtonElement>(`[data-computer-${name}]`);

it("updates a driver that is too old", async () => {
	const page = await componentPage({ as: "owner" });
	page.render(<ComputerSettings held={held({ kind: "old", version: "0.22.1" })} />);
	await waitFor(() => assert.ok(button("install")));
	assert.equal(button("install")!.textContent, "Update");
	assert.equal(button("allow"), null);
	await page.user.click(button("install")!);
	const isBusy = () => button("install")!.getAttribute("aria-busy") === "true";
	await waitFor(() => assert.ok(isBusy()));
	await waitFor(() => assert.ok(!isBusy()), { timeout: 10_000 });
	assert.equal(page.screen.queryByText(/didn't work/), null);
});

it("leaves an installation alone that outlives the plugin", async () => {
	const page = await componentPage({ as: "owner" });
	page.render(<ComputerSettings held={held({ kind: "missing" })} />);
	await waitFor(() => assert.ok(button("install")));
	await page.user.click(button("install")!);
	// The server ends with this test: an error after it fails the file.
	await waitFor(() => assert.equal(button("install")!.getAttribute("aria-busy"), "true"));
});

it("has macOS ask for the permissions, and sees them granted", async () => {
	const page = await componentPage({ as: "owner" });
	page.render(<ComputerSettings held={held({ kind: "ready", version: "0.89.0" })} />);
	await page.screen.findByText("Needed");
	assert.equal(button("install"), null);
	await page.user.click(button("allow")!);
	await page.screen.findByText("Granted", {}, { timeout: 15_000 });
	assert.equal(button("allow"), null);
});

it("shows the buttons to owners alone", async () => {
	const page = await componentPage({ as: "editor" });
	page.render(<ComputerSettings held={held({ kind: "missing" })} />);
	await page.loaded();
	assert.ok(page.screen.getByText("Not installed"));
	assert.equal(button("install"), null);
});
