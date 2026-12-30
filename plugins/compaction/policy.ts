// From a limit in tokens to what Pi Roam takes. Pi Roam counts from the end of a model's window: a request waits for a
// summary above `contextWindow - reserveTokens`, and a summary starts in the background `backgroundTokens` before that.

/** Pi Roam's own policy (Durable's `DEFAULT_COMPACTION_POLICY`, which no package exports). */
const PI_RESERVE = 16_384;
const PI_BACKGROUND = 32_768;

/** `startAt` for "leave it to Pi Roam". */
export const PI_DEFAULT = 0;

/** What a person picks, in tokens. */
export type Limits = {
	/** The context size at which a summary starts in the background; `PI_DEFAULT`: Pi Roam's own limits. */
	readonly startAt: number;
	/** How far the context may grow past `startAt` before the agent waits for the summary. */
	readonly room: number;
	/** The models with a start of their own, by model id: the same one at every provider. */
	readonly models: readonly { readonly model: string; readonly startAt: number }[];
};

export const DEFAULT_LIMITS: Limits = { startAt: 400_000, room: 30_000, models: [] };

/** What is read of a model here. */
export type SizedModel = { readonly model: string; readonly contextWindow: number };

export type Override = { readonly reserveTokens: number; readonly backgroundTokens: number };

/** Where Pi Roam itself starts to compact a model with this window. */
export function piStart(contextWindow: number): number {
	return contextWindow - PI_RESERVE - PI_BACKGROUND;
}

/** The start picked for `model`: its own, else the one for every model. */
export function startOf(model: string, limits: Limits): number {
	return limits.models.find((own) => own.model === model)?.startAt ?? limits.startAt;
}

/**
 * The override of a model with this window; `undefined` where Pi Roam starts by `startAt` anyway (a small window), so
 * the plugin never makes a model compact later than Pi Roam would.
 */
export function overrideFor({ model, contextWindow }: SizedModel, limits: Limits): Override | undefined {
	const startAt = startOf(model, limits);
	if (startAt === PI_DEFAULT || !(startAt < piStart(contextWindow))) return undefined;
	const waitAt = Math.min(startAt + limits.room, contextWindow - PI_RESERVE);
	return { reserveTokens: contextWindow - waitAt, backgroundTokens: waitAt - startAt };
}

/** The overrides of every offered model that needs one, by `<provider>/<model>` as Pi Roam keys them. */
export function overridesFor(
	providers: ReadonlyMap<string, readonly SizedModel[]>,
	limits: Limits,
): Record<string, Override> {
	const overrides: Record<string, Override> = {};
	for (const [provider, models] of providers) {
		for (const sized of models) {
			const override = overrideFor(sized, limits);
			if (override !== undefined) overrides[`${provider}/${sized.model}`] = override;
		}
	}
	return overrides;
}
