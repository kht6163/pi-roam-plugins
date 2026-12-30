// Finding a session to message. Pi's Agent to agent decides whom an agent may message and lists those sessions, with
// neither their projects nor a search. Data only: every facet imports it.
import {
	arr,
	EpochMs,
	int,
	method,
	obj,
	oneOf,
	opt,
	Server,
	SessionId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { MessagesId } from "@earendil-works/pi-roam/v1/agent-to-agent";
import { messagesPlugin } from "./plugin.ts";

export const FOUND_MAX = 100;

export const SessionState = oneOf("working", "needs-you", "failed", "none");
/** `reply`: only an answer to a message it sent. */
export const May = oneOf("start", "reply");

export const FoundSession = obj({
	session: SessionId,
	name: str(),
	/** The place it is in, left out for one right in Pi. */
	project: opt(str()),
	state: SessionState,
	touchedAt: EpochMs,
	may: May,
});
export type FoundSession = Static<typeof FoundSession>;

export const Find = obj({ query: opt(str({ max: 500 })), limit: opt(int({ min: 1, max: FOUND_MAX })) });

/** `total`: how many match, also those past the limit. */
export const Found = obj({ sessions: arr(FoundSession), total: int() });

/** For the agents of `session` alone: the sessions Agent to agent thing `thing` lets them message. */
export const Directory = messagesPlugin.remote("directory", {
	version: 1,
	params: { session: SessionId, thing: MessagesId },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: { find: method(Find, Found) },
});
