// On a session's worker: the tools, and the check after each change.
import { contribute, defineFacet, withTicks } from "@earendil-works/pi-roam/v1";
import { hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { MachineProcesses } from "@earendil-works/pi-roam/v1/worker/environments";
import { SessionHarness, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { afterTool } from "./check.ts";
import { CodeKind } from "./contract.ts";
import { guide } from "./guide.ts";
import { lspPlugin } from "./plugin.ts";
import { Projects } from "./projects.ts";
import { codeTools } from "./tools.ts";

export default defineFacet((host) => {
	contribute(host, lspPlugin.id("code"), (self) => {
		const harness = self.registry(SessionHarness);
		const processes = self.registry(MachineProcesses);
		let mayInstall = () => false;
		const projects = new Projects(
			() => harness.value ?? undefined,
			() => processes.value,
			() => mayInstall(),
		);
		self.onLive((ctx) => projects.watch(ctx));
		const tools = codeTools(projects);
		let isOn = () => false;
		const hooks = [hook(ToolTask, { afterTool: afterTool(projects, () => isOn()) })];
		thingHarness(self, CodeKind, (things) => {
			const use = withTicks(things.at(-1)?.ref, "use");
			isOn = () => use?.check.value === true;
			mayInstall = () => use?.install.value === true;
			if (use === undefined) return {};
			return {
				description:
					"Code intelligence from the project's language server: where a symbol is defined, every place that uses it, " +
					"a project's symbols by name, a rename in all files at once, a file's errors without a build. More exact " +
					"than a text search.",
				prompt: [{ key: "code_intelligence", render: () => guide(use.check.value !== false) }],
				tools,
				hooks,
			};
		});
	});
});
