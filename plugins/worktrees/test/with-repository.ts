// What the page test starts with: a repository where the page, which can't make one, knows it to be.
import { chmodSync, rmSync } from "node:fs";
import { join } from "node:path";
import { repository, write } from "./repository.ts";

const FOLDER = "/tmp/pi-roam-worktrees-test";

export const server = async () => {
	rmSync(FOLDER, { recursive: true, force: true });
	// Slow to start in, so a test can press again meanwhile.
	const hook = join(repository(FOLDER), ".git/hooks/post-checkout");
	write(hook, "#!/bin/sh\nsleep 1\n");
	chmodSync(hook, 0o755);
	return {};
};
