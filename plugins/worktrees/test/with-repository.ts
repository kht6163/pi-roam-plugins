// What the page test starts with: a repository where the page, which can't make one, knows it to be.
import { rmSync } from "node:fs";
import { repository } from "./repository.ts";

const FOLDER = "/tmp/pi-roam-worktrees-test";

export const server = async () => {
	rmSync(FOLDER, { recursive: true, force: true });
	repository(FOLDER);
	return {};
};
