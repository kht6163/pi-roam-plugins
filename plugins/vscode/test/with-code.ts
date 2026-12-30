// What the page tests start with: a login shell that finds the stand-in `code`, and forwards carried in memory.
import { fileURLToPath } from "node:url";
import { fakeCode } from "./fake-code.ts";

export const server = async () => {
	const { shell } = await fakeCode();
	return {
		options: { plugins: [fileURLToPath(new URL("../../../test/forwards", import.meta.url))], leaveOut: ["radius"] },
		env: { SHELL: shell },
	};
};
