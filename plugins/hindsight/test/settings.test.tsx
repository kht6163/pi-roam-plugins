// The connection in a page of a real browser on a real Pi, over a stand-in server.
// roam-test: server plugins/hindsight/test/with-server.ts
import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor } from "@testing-library/dom";
import { HindsightSettings } from "../settings.tsx";

const held = { data: { status: { kind: "checking" } } } as never;
const input = (name: string) =>
	document.querySelector<HTMLInputElement>(`[data-hindsight-${name}] input, input[data-hindsight-${name}]`);
const button = () => document.querySelector<HTMLButtonElement>("[data-hindsight-connect]");

it("connects to a server with its key, and never shows the key kept", async () => {
	const page = await componentPage({ as: "owner" });
	page.render(<HindsightSettings held={held} />);
	await waitFor(() => assert.match(input("address")?.value ?? "", /^http:\/\/127/));
	assert.equal(input("key")!.value, "");
	assert.equal(input("key")!.type, "password");
	assert.equal(input("key")!.placeholder, "Kept");
	assert.equal(button(), null);

	await page.user.type(input("key")!, "wrong");
	await page.user.click(button()!);
	await page.screen.findByText(/refused the API key/);
	await page.user.clear(input("key")!);
	await page.user.type(input("key")!, "right");
	await page.user.keyboard("{Enter}");
	await page.screen.findByText("Connected and saved.");
	await waitFor(() => assert.equal(button(), null));
	assert.equal(input("key")!.value, "");

	await page.user.clear(input("address")!);
	await page.user.type(input("address")!, "nowhere");
	assert.equal(input("key")!.placeholder, "If the server wants one");
	await page.user.click(button()!);
	await page.screen.findByText(/starts with http/);
});

it("shows the connection's form to owners alone", async () => {
	const page = await componentPage({ as: "editor" });
	page.render(<HindsightSettings held={held} />);
	await page.loaded();
	assert.equal(document.querySelector("[data-hindsight-place]"), null);
});
