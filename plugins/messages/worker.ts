import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { defineExtension, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, HeldThings } from "@earendil-works/pi-roam/v1/worker/harness";
import { SESSIONS } from "./names.ts";
import { messagesPlugin } from "./plugin.ts";
import { NAMESPACE, sessionTools } from "./tools.ts";

export default defineFacet((host) => {
	contribute(host, messagesPlugin.id("tools"), (self) => {
		const { session } = self.registry(WorkerRuntime).value;
		const tools = sessionTools(session, self.registry(HeldThings));
		// Not as a part of Agent to agent's kind: each kind has one part, and that is Pi's.
		self.contribute(HarnessPlugins, [defineExtension({ name: SESSIONS, namespace: NAMESPACE, tools })]);
	});
});
