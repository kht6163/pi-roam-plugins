import { agentTool } from "@earendil-works/pi-roam/v1";
import { messagesPlugin } from "./plugin.ts";

/** What the agents' tools are named under. */
export const SESSIONS = messagesPlugin.id("sessions");

export const FIND = agentTool(SESSIONS, "find");
export const SEND = agentTool(SESSIONS, "send");
export const READ = agentTool(SESSIONS, "read");
