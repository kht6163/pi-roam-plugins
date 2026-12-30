const UNITS: Readonly<Record<string, number>> = { "": 1, k: 1_000, m: 1_000_000, 만: 10_000 };

/** The tokens a person typed: `350000`, `350,000`, `350K`, `1.2M`, `35만`; `undefined`: not a whole number of them. */
export function parseTokens(text: string): number | undefined {
	const match = /^(\d+(?:\.\d+)?)(k|m|만)?$/i.exec(text.replace(/[\s,_]/g, ""));
	if (match === null) return undefined;
	// Rounded only against the float's own error (1.1 * 1e6), never a fraction of a token typed.
	const tokens = Number(match[1]) * UNITS[(match[2] ?? "").toLowerCase()]!;
	const whole = Math.round(tokens);
	return Number.isSafeInteger(whole) && Math.abs(tokens - whole) < 1e-6 ? whole : undefined;
}
