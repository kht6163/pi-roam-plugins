import { constant, defineFacet } from "@earendil-works/pi-roam/v1";
import { serveRequestTypes, thingServer } from "@earendil-works/pi-roam/v1/server";
import { AskKind, AskQuestions } from "./contract.ts";

export default defineFacet((host, self) => {
	serveRequestTypes(self, [AskQuestions]);
	thingServer(host, AskKind, {
		implement: () => ({ on: () => constant(true) }),
	});
});
