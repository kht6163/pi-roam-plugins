import { fileURLToPath } from "node:url";

export const server = async () => ({
	options: { plugins: [fileURLToPath(new URL("../../../test/kurowire", import.meta.url))] },
});
