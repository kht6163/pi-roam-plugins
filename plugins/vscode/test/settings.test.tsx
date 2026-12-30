// The switch, the link and the address in a page of a real browser on a real Pi, over a stand-in `code`.
// roam-test: server plugins/vscode/test/with-code.ts
import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { useHeld } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { VsCode } from "../contract.ts";
import { LINK_READ, OpenLink } from "../open-link.tsx";
import { VsCodeSettingRow } from "../settings.tsx";

const link = () => document.querySelector<HTMLAnchorElement>("[data-vscode-open]");

function Folder() {
	const hold = useHeld(VsCode, {}, LINK_READ);
	return hold.kind === "ready" ? <OpenLink folder="/work/한글 a&b" held={hold.held} /> : null;
}

it("turns on from Settings, opens this device's port, keeps an address, and turns off", async () => {
	const page = await componentPage({ as: "owner" });
	page.render(<VsCodeSettingRow />);
	await page.user.click(await page.screen.findByText("VS Code"));
	await page.user.click(await page.screen.findByRole("switch"));
	const opens = await waitFor(() => {
		assert.ok(link());
		return new URL(link()!.href);
	});
	assert.equal(opens.hostname, "127.0.0.1");
	assert.match(opens.searchParams.get("tkn") ?? "", /^[0-9a-f]{48}$/);
	assert.equal(opens.searchParams.has("folder"), false);

	const address = document.querySelector<HTMLInputElement>("[data-vscode-address] input, input[data-vscode-address]")!;
	await page.user.type(address, "a b");
	await page.user.click(await page.screen.findByRole("button", { name: "Save" }));
	await page.screen.findByText(/Enter an address such as/);
	await page.user.clear(address);
	await page.user.type(address, "mac.tail.ts.net:8443/x");
	await page.user.keyboard("{Enter}");
	await waitFor(() => assert.equal(address.value, "https://mac.tail.ts.net:8443"));

	await page.user.click(page.screen.getByRole("switch"));
	await waitFor(() => assert.equal(link(), null));
});

it("offers to turn on where a folder would open, then opens that folder", async () => {
	const page = await componentPage({ as: "owner" });
	page.render(<Folder />);
	await page.user.click(await page.screen.findByRole("button", { name: "Turn on" }));
	await waitFor(() => assert.equal(new URL(link()!.href).searchParams.get("folder"), "/work/한글 a&b"));
	assert.equal(link()!.target, "_blank");
});

it("shows nothing to who is no owner", async () => {
	const page = await componentPage({ as: "editor" });
	page.render(<VsCodeSettingRow />);
	await page.loaded();
	assert.equal(document.querySelector("[data-vscode-row]"), null);
});
