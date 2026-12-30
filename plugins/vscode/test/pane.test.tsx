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
import type { ReactNode } from "react";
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

async function session(page: Page, machine: string, folder: string): Promise<SessionId> {
	const made = await page.things.makeWorkspace({
		workspace: page.team,
		kind: SessionWorkspace.name,
		name: folder,
		input: { location: { kind: "folder", location: { machine, folder: folder as FolderPath } } },
		by: { kind: "person", person: page.person },
	} as never);
	return made as string as SessionId;
}

const frames = () => [...document.querySelectorAll<HTMLIFrameElement>("[data-vscode-frame]")];
const frameOf = (folder: string) => frames().find(({ src }) => new URL(src).searchParams.get("folder") === folder);
const visible = (frame: HTMLElement) => frame.checkVisibility({ visibilityProperty: true });

it("shows the folder its conversation works in, and keeps it loaded while other sessions show", async () => {
	const page = await componentPage({ as: "owner" });
	const machine = await device(page);
	const [usr, bin] = [await session(page, machine, "/usr"), await session(page, machine, "/bin")];
	const show = (shown: SessionId | undefined) =>
		page.render(
			<div style={{ display: "flex", height: 400, width: 500 }}>
				{shown === undefined ? null : <Pane key={shown} session={shown} />}
			</div>,
		);
	show(usr);
	await page.user.click(await page.screen.findByRole("button", { name: "Turn on" }));
	const first = await waitFor(() => {
		const found = frameOf("/usr");
		assert.ok(found !== undefined && visible(found));
		return found;
	});
	assert.equal(new URL(first.src).hostname, window.location.hostname);
	assert.equal(document.querySelector<HTMLAnchorElement>("[data-vscode-tab]")?.href, first.src);
	// It lies exactly over its place.
	const place = document.querySelector("[data-vscode-slot]")!.getBoundingClientRect();
	const { left, top, width, height } = first.getBoundingClientRect();
	assert.deepEqual([left, top, width, height], [place.left, place.top, place.width, place.height]);

	await new Promise((resolve) => setTimeout(resolve, 500));
	let loads = 0;
	first.addEventListener("load", () => loads++);
	show(bin);
	await waitFor(() => {
		const second = frameOf("/bin");
		assert.ok(second !== undefined && visible(second) && !visible(first));
	});
	show(undefined);
	await waitFor(() => assert.equal(frames().filter(visible).length, 0));
	show(usr);
	await waitFor(() => assert.ok(visible(first)));
	assert.equal(frameOf("/usr"), first);
	assert.equal(loads, 0);
});

it("steps aside for what the page lays over it, not for a dialog", async () => {
	const page = await componentPage({ as: "owner" });
	const usr = await session(page, await device(page), "/usr");
	// Over the pane but, not positioned, under what is.
	const cover = <div style={{ flex: "none", width: 500, marginLeft: -500 }} />;
	const dialog = <div style={{ position: "fixed", inset: 0, zIndex: 1 }} />;
	const show = (over: ReactNode) =>
		page.render(
			<div style={{ display: "flex", height: 400, width: 500 }}>
				<div style={{ display: "flex", flex: "none", width: 500 }}>
					<Pane session={usr} />
				</div>
				{over}
			</div>,
		);
	show(null);
	// The case before may have left it on.
	const turnOn = await waitFor(() => {
		const button = page.screen.queryByRole("button", { name: "Turn on" });
		assert.ok(button ?? frameOf("/usr"));
		return button;
	});
	if (turnOn !== null) await page.user.click(turnOn);
	await waitFor(() => assert.ok(visible(frameOf("/usr")!)));
	show(cover);
	await waitFor(() => assert.ok(!visible(frameOf("/usr")!)));
	show(null);
	await waitFor(() => assert.ok(visible(frameOf("/usr")!)));
	show(dialog);
	await new Promise((resolve) => setTimeout(resolve, 500));
	assert.ok(visible(frameOf("/usr")!));
});
