// What is known here of Kurowire, whose code isn't imported: its grid's names, who is on a grid, and the sector shown.
import { type KindName, type SessionId, type ThingId, ThingPlace, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useHeld, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { ThingPages } from "@earendil-works/pi-roam/v1/web/kit";

const KIND = "pasevin.kurowire.grid" as KindName;

/** The grid's one view. */
export const GRID_VIEW = "pasevin.kurowire.grid";

/** The sector every grid has. */
const CORE = "core";

export type Agent = { readonly id: SessionId; readonly sector: string; readonly operator: boolean };

const READ = ["agents"] as const;
const NOBODY: readonly Agent[] = [];

/** Who is on grid `thing`; nobody while it loads, and where a later Kurowire says it otherwise. */
export function useAgents(workspace: WorkspaceId, thing: ThingId): readonly Agent[] {
	const contract = useRegistry(ThingPages)?.get(KIND)?.value.contract;
	// Its members are Kurowire's to type; what is read of them is checked below. Kurowire can be turned off meanwhile:
	// then nothing is held, of a contract that is always there.
	const [held, params, read] =
		contract === undefined ? [ThingPlace, undefined, []] : [contract, { workspace, thing }, READ];
	const hold = useHeld(held as never, params as never, read as never) as {
		readonly kind: string;
		readonly held?: { readonly data: { readonly agents?: unknown } };
	};
	const agents = hold.kind === "ready" ? hold.held?.data.agents : undefined;
	return Array.isArray(agents) ? agents.filter(isAgent) : NOBODY;
}

const isAgent = (value: unknown): value is Agent =>
	typeof value === "object" && value !== null && typeof (value as Agent).id === "string";

/** The sector grid `thing` shows, as Kurowire remembers it in this browser. */
export const sectorOf = (thing: ThingId): string => localStorage.getItem(`pasevin.kurowire.sector.${thing}`) ?? CORE;

/**
 * Whose files and terminals the "+" offers: the session of the tab in use (`recent`), else in the sector shown its
 * operator, else its first agent; with none there, any session of the project's (`others`).
 */
export function workingIn(
	agents: readonly Agent[],
	sector: string,
	recent: SessionId | undefined,
	others: readonly SessionId[],
): SessionId | undefined {
	if (recent !== undefined && others.includes(recent)) return recent;
	const here = agents.filter((agent) => agent.sector === sector);
	return (here.find(({ operator }) => operator) ?? here[0])?.id ?? others[0];
}
