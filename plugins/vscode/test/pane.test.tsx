// A session's VS Code view on a real Pi, over a stand-in `code`.
// roam-test: server plugins/vscode/test/with-code.ts
import assert from "node:assert/strict";
import { it } from "node:test";
import type { FolderPath, SessionId } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { useThings } from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { waitFor } from "@testing-library/dom";
import { VsCodePane } from "../pane.tsx";

type Page = Awaited<ReturnType<typeof componentPage>>;

/** The pane of `session` at its main conversation. */
function Pane({ session }: { readonly session: SessionId }) {
	const where = useConversationLocation(session, undefined);
	return where.kind === "ready" ? <View conversation={where.key} session={session} /> : null;
}

const View = (props: { readonly session: SessionId; readonly conversation: ConversationKey }) => (
	<VsCodePane {...props} route={undefined as never} />
);

async function device(page: Page): Promise<string> {
	let found: string | undefined;
	function Find() {
		const things = useThings(page.team, { kind: ThisDevice });
		found = things.kind === "ready" ? things.rows[0]?.thing : undefined;
		return null;
	}
	page.render(<Find />);
	return waitFor(() => {
		assert.ok(found);
		return found;
	});
}

it("opens the folder its conversation works in", async () => {
	const page = await componentPage({ as: "owner" });
	const machine = await device(page);
	const session = await page.things.makeWorkspace({
		workspace: page.team,
		kind: SessionWorkspace.name,
		name: "Work",
		input: { location: { kind: "folder", location: { machine, folder: "/usr" as FolderPath } } },
		by: { kind: "person", person: page.person },
	} as never);
	page.render(<Pane session={session as string as SessionId} />);
	await page.screen.findByText("/usr");
	await page.user.click(await page.screen.findByRole("button", { name: "Turn on" }));
	const frame = await waitFor(() => {
		const found = document.querySelector<HTMLIFrameElement>("[data-vscode-frame]");
		assert.ok(found);
		return found;
	});
	const src = new URL(frame.src);
	assert.equal(src.hostname, window.location.hostname);
	assert.equal(src.searchParams.get("folder"), "/usr");
	assert.equal(document.querySelector<HTMLAnchorElement>("[data-vscode-tab]")?.href, frame.src);
});
