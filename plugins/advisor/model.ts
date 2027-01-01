// The advisor's model on a session's worker. A worker has only the models its session's settings name, so a model no
// conversation uses is named by one of its own: empty, archived as it is made (no list shows it), kept for the next
// check.
import { type Api, type Context, type Model, sleep, withTicks } from "@earendil-works/pi-roam/v1";
import { conversationKey, type ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { chord, type TaskRuntime } from "@earendil-works/pi-roam/v1/worker";
import type { SessionObjects, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";

const NAME = "Advisor's model";
const LOAD_MS = 20_000;

/** `choice` as the worker has it, loaded when it isn't yet; `undefined`: nobody offers it here. */
export async function loadedModel<I, S, R, H extends object>(
	choice: ModelChoice,
	runtime: TaskRuntime<I, S, R, H>,
	settings: SessionSettings | null | undefined,
	objects: SessionObjects,
	context: Context,
): Promise<Model<Api> | undefined> {
	const found = () => runtime.models.getModel(choice.provider, choice.model);
	if (found() !== undefined) return found();
	const [spawn, configure, archive] = [
		withTicks(objects.agent, "spawn"),
		withTicks(objects.agent, "configure"),
		withTicks(objects.agent, "archive"),
	];
	if (spawn === undefined || configure === undefined || archive === undefined || settings?.known !== true)
		return undefined;

	const [known, own] = [...settings.conversations].find(([, { name }]) => name === NAME) ?? [];
	let conversation = known;
	if (conversation === undefined) {
		await runtime.commit(async (tx) => {
			const made = await tx.createConversation({ ownership: { kind: "task", taskId: runtime.taskId } });
			conversation = conversationKey(made.id);
			return undefined;
		}, context);
		await chord((ctx) => spawn.addAgent({ conversation: conversation!, name: NAME, model: choice }, ctx), context);
	} else if (own?.model?.provider !== choice.provider || own.model.model !== choice.model)
		await chord((ctx) => configure.setModel({ conversation: conversation!, model: choice }, ctx), context);
	if (own?.archived !== true)
		await chord((ctx) => archive.archiveAgent({ conversation: conversation!, archived: true }, ctx), context);

	for (const end = Date.now() + LOAD_MS; found() === undefined && Date.now() < end; ) await sleep(50, context);
	return found();
}
