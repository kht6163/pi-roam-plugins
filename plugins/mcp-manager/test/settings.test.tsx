// The sheet in a page of a real browser on a real Pi, with a server that is a real program.
// roam-test: server plugins/mcp-manager/test/with-program.ts
import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { fireEvent, waitFor } from "@testing-library/dom";
import { McpSettingRow } from "../settings.tsx";

const one = <E extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<E>(selector);
const input = (name: string) => one<HTMLInputElement>(`[${name}] input, input[${name}]`)!;
const button = (name: string) => one<HTMLButtonElement>(`button[${name}], [${name}] button`)!;
/** The variables of the server's environment, for its shell to fill in. */
const from = (name: string) => `$\{${name}}`;

it("adds a program with a secret, shows its tools, keeps the secret and deletes it", async () => {
	const page = await componentPage({ as: "owner" });
	page.render(<McpSettingRow />);
	const { user, screen } = page;
	const fill = async (name: string, text: string) => {
		await waitFor(() => assert.ok(input(name)));
		fireEvent.change(input(name), { target: { value: text } });
	};
	/** Clicks `text` once it stays where it is: the sheet moves as what it shows changes. */
	const press = async (text: string) => {
		let at = Number.NaN;
		const row = await waitFor(async () => {
			const found = await screen.findByText(text);
			const { top } = found.getBoundingClientRect();
			const before = at;
			at = top;
			assert.equal(top, before);
			return found;
		});
		await user.click(row);
	};
	await waitFor(() => assert.ok(one("[data-mcp-manager]")));
	await press("MCP");
	await screen.findByText("No server yet.");

	await press("Add Figma");
	await waitFor(() => assert.equal(input("data-mcp-address").value, "http://127.0.0.1:3845/mcp"));
	await screen.findByText(/Enable desktop MCP server/);
	await fill("data-mcp-address", "https://mcp.figma.com/mcp");
	await screen.findByText(/Pi isn't one/);
	await press("Back");

	await press("Paste an mcp.json");
	const text = await waitFor(() => one<HTMLTextAreaElement>("textarea")!);
	fireEvent.change(text, { target: { value: "{ nothing" } });
	await screen.findByText(/no mcp.json/);
	const env = { HEARD: from("MCP_TEST_HEARD"), SECRET: "s3cret-value" };
	const args = [from("MCP_TEST_PROGRAM")];
	fireEvent.change(text, {
		target: { value: JSON.stringify({ mcpServers: { tool: { command: from("MCP_TEST_NODE"), args, env } } }) },
	});
	await press("Add 1");
	await screen.findByText("Connected · 1 tools");
	// Pi Roam lists its server a moment before the plugin's own list has it.
	await waitFor(() => assert.equal(screen.queryByText("Added elsewhere"), null));

	await press("tool");
	await screen.findByText("Edit");
	await waitFor(() => assert.match(document.body.textContent!, /who/));
	await press("Edit");
	await waitFor(() => assert.equal(input("data-mcp-secret=SECRET").placeholder, "Kept"));
	assert.equal(input("data-mcp-secret=SECRET").value, "");
	assert.equal(input("data-mcp-secret=SECRET").type, "password");
	assert.ok(!document.documentElement.outerHTML.includes("s3cret-value"));
	await fill("data-mcp-name", "a b");
	await user.click(button("data-mcp-form-save"));
	await screen.findByText(/at most 30/);
	await fill("data-mcp-name", "other");
	await fill("data-mcp-secret-name", "MORE");
	await user.click(button("data-mcp-secret-add"));
	await fill("data-mcp-secret=MORE", "x");
	await user.click(button("data-mcp-form-save"));

	await press("Delete");
	await press("Press again to delete it");
	await screen.findByText("No server yet.");

	// One with a name of its own for Pi has its sign-in here.
	await press("Paste an mcp.json");
	const named = { type: "http", url: "http://127.0.0.1:1/mcp", oauth: { clientName: "An App" } };
	fireEvent.change(await waitFor(() => one<HTMLTextAreaElement>("textarea")!), {
		target: { value: JSON.stringify({ mcpServers: { named } }) },
	});
	await press("Add 1");
	await press("named");
	await waitFor(() => assert.match(one("[data-mcp-sign-in]")?.textContent ?? "", /Sign in/));
	await press("Edit");
	await waitFor(() => assert.equal(input("data-mcp-client-name").value, "An App"));
	await fill("data-mcp-secret-name", "X-Key");
	await user.click(button("data-mcp-secret-add"));
	await fill("data-mcp-secret=X-Key", "x");
	await user.click(button("data-mcp-form-save"));
	await screen.findByText(/not both/);

	// A token and headers instead, the last of them not even added.
	await fill("data-mcp-client-name", "");
	await fill("data-mcp-token", "Bearer t0ken-value");
	await fill("data-mcp-secret-value", "y");
	await user.click(button("data-mcp-form-save"));
	await screen.findByText(/A name is used twice/);
	await fill("data-mcp-secret-name", "X-Team");
	await user.click(button("data-mcp-form-save"));
	// It says its address and headers, and no program.
	await waitFor(() => assert.match(one("[data-mcp-url]")?.textContent ?? "", /http:\/\/127\.0\.0\.1:1\/mcp/));
	assert.match(one("[data-mcp-headers]")!.textContent!, /Authorization, X-Key, X-Team/);
	await screen.findByText(/can't connect to the server/);
	assert.ok(!/\/bin\/sh|Program on/.test(document.body.textContent!));
	await press("Edit");
	await waitFor(() => assert.equal(input("data-mcp-token").placeholder, "Kept"));
	assert.equal(input("data-mcp-token").value, "");
	assert.equal(input("data-mcp-secret=X-Key").placeholder, "Kept");
	assert.equal(input("data-mcp-secret=X-Team").placeholder, "Kept");
	assert.equal(input("data-mcp-secret=Authorization"), null);
	assert.ok(!document.documentElement.outerHTML.includes("t0ken-value"));
	await user.click(button("data-mcp-token-remove"));
	await user.click(button("data-mcp-form-save"));
	await press("Edit");
	await waitFor(() => assert.equal(input("data-mcp-secret=X-Key").placeholder, "Kept"));
	assert.equal(input("data-mcp-token").placeholder, "");
});

it("shows nothing to who is no owner", async () => {
	const page = await componentPage({ as: "editor" });
	page.render(<McpSettingRow />);
	await page.loaded();
	assert.equal(one("[data-mcp-manager]"), null);
});
