import { defineFacet } from "@earendil-works/pi-roam/v1";
import { admitOwner, callerOfPrincipal } from "@earendil-works/pi-roam/v1/server";
import { VsCode } from "./contract.ts";
import { Editor, serveEditor } from "./editor.ts";

export default defineFacet((host) => {
	serveEditor(host);
	host.serve(
		VsCode,
		(_params, principal, _admitted, self) => {
			const editor = self.get(Editor, {});
			return {
				on: editor.on,
				address: editor.address,
				status: editor.status,
				device: editor.device,
				setOn: async ({ on }, ctx) => {
					const caller = callerOfPrincipal(principal);
					// `admitOwner` lets in people alone.
					if (caller.kind !== "person") throw new Error("vscode: not a person");
					return editor.setOn({ on, person: caller.person }, ctx);
				},
				setAddress: (args, ctx) => editor.setAddress(args, ctx),
			};
		},
		{ admit: admitOwner, untraced: true },
	);
});
