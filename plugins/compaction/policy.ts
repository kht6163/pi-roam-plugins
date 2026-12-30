// From a limit in tokens to what Pi Roam takes. Pi Roam counts from the end of a model's window: a request waits for a
// summary above `contextWindow - reserveTokens`, and a summary starts in the background `backgroundTokens` before that.

/** Pi Roam's own policy (Durable's `DEFAULT_COMPACTION_POLICY`, which no package exports). */
const PI_RESERVE = 16_384;
const PI_BACKGROUND = 32_768;

/** `startAt` for "leave it to Pi Roam". */
export const PI_DEFAULT = 0;

/** The two numbers a person picks, in tokens. */
export type Limits = {
	/** The context size at which a summary starts in the background; `PI_DEFAULT`: Pi Roam's own limits. */
	readonly startAt: number;
	/** How far the context may grow past `startAt` before the agent waits for the summary. */
	readonly room: number;
};

export const DEFAULT_LIMITS: Limits = { startAt: 120_000, room: 30_000 };

/** What is read of a model here. */
export type SizedModel = { readonly model: string; readonly contextWindow: number };

export type Override = { readonly reserveTokens: number; readonly backgroundTokens: number };

/**
 * The override of a model with this window; `undefined` where Pi Roam starts by `startAt` anyway (a small window), so
 * the plugin never makes a model compact later than Pi Roam would.
 */
export function overrideFor(contextWindow: number, { startAt, room }: Limits): Override | undefined {
	const latestWait = contextWindow - PI_RESERVE;
	if (startAt === PI_DEFAULT || !(startAt < latestWait - PI_BACKGROUND)) return undefined;
	const waitAt = Math.min(startAt + room, latestWait);
	return { reserveTokens: contextWindow - waitAt, backgroundTokens: waitAt - startAt };
}

/** The overrides of every offered model that needs one, by `<provider>/<model>` as Pi Roam keys them. */
export function overridesFor(
	providers: ReadonlyMap<string, readonly SizedModel[]>,
	limits: Limits,
): Record<string, Override> {
	const overrides: Record<string, Override> = {};
	for (const [provider, models] of providers) {
		for (const { model, contextWindow } of models) {
			const override = overrideFor(contextWindow, limits);
			if (override !== undefined) overrides[`${provider}/${model}`] = override;
		}
	}
	return overrides;
}
