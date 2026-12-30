// What the settings' page tests start with: a server that knows the scripted model provider.
import { TEST_MODEL_PROVIDER } from "@earendil-works/pi-roam/v1/testing";

export const server = () => ({ options: { plugins: [TEST_MODEL_PROVIDER] } });
