import test from "node:test";
import assert from "node:assert/strict";
import {
  deriveConnectBannerCopy,
  deriveProviderStatusSnapshot,
  deriveSaveStatusSnapshot,
} from "./shell-state";

test("deriveProviderStatusSnapshot reports Setup when cloud provider lacks API key", () => {
  const snap = deriveProviderStatusSnapshot({
    type: "openrouter",
    apiKey: "",
    model: "",
    connected: false,
    models: [],
    preset: { name: "OpenRouter", isLocal: false, needsKey: true, baseUrl: "https://openrouter.ai/api/v1" },
  });
  assert.equal(snap.tone, "setup");
  assert.equal(snap.pillLabel, "OpenRouter · Setup");
  assert.equal(snap.ready, false);
  assert.equal(snap.endpointHost, "openrouter.ai");
});

test("deriveProviderStatusSnapshot reports Simulated when wf-sim-local is active", () => {
  const snap = deriveProviderStatusSnapshot({
    type: "strata",
    apiKey: "wf-sim-local",
    model: "sim-qwen-2.5-coder",
    connected: true,
    models: [{ id: "sim-qwen-2.5-coder", name: "Qwen 2.5 Coder (Simulated)" }],
    preset: { name: "Strata", isLocal: true, needsKey: false },
  });
  assert.equal(snap.tone, "simulation");
  assert.equal(snap.pillLabel, "Strata · Simulated");
  assert.equal(snap.ready, true);
  assert.equal(snap.modelLabel, "Qwen 2.5 Coder (Simulated)");
});

test("deriveProviderStatusSnapshot reports Offline for unreachable local provider", () => {
  const snap = deriveProviderStatusSnapshot({
    type: "lmstudio",
    apiKey: "",
    baseUrl: "http://localhost:1234/v1",
    connected: false,
    models: [],
    preset: { name: "LM Studio", isLocal: true, needsKey: false },
  });
  assert.equal(snap.tone, "unreachable");
  assert.equal(snap.pillLabel, "LM Studio · Offline");
  assert.equal(snap.endpointHost, "localhost:1234");
  assert.match(snap.detail, /localhost:1234/);
});

test("deriveProviderStatusSnapshot reports Connected for reachable local provider", () => {
  const snap = deriveProviderStatusSnapshot({
    type: "lmstudio",
    baseUrl: "http://127.0.0.1:1234/v1",
    connected: true,
    model: "qwen3-coder",
    models: [{ id: "qwen3-coder", name: "Qwen3 Coder" }, { id: "llama3", name: "Llama 3" }],
    preset: { name: "LM Studio", isLocal: true, needsKey: false },
  });
  assert.equal(snap.tone, "connected");
  assert.equal(snap.pillLabel, "LM Studio · Connected");
  assert.equal(snap.modelsCount, 2);
  assert.equal(snap.ready, true);
});

test("deriveSaveStatusSnapshot handles saved, saving, unsaved, and error states", () => {
  assert.equal(deriveSaveStatusSnapshot({ dirtyCount: 0 }).label, "Saved");
  assert.equal(deriveSaveStatusSnapshot({ isSaving: true }).label, "Saving…");
  assert.equal(deriveSaveStatusSnapshot({ dirtyCount: 2 }).label, "2 unsaved");
  assert.equal(deriveSaveStatusSnapshot({ saveError: "Quota exceeded" }).state, "error");
});

test("deriveConnectBannerCopy produces concise setup and offline banner copy", () => {
  const cloud = deriveConnectBannerCopy({
    providerName: "OpenRouter",
    isLocal: false,
    needsKey: true,
  });
  assert.equal(cloud.tone, "setup");
  assert.equal(cloud.message, "Connect OpenRouter to build");
  assert.equal(cloud.primaryLabel, "Connect");

  const local = deriveConnectBannerCopy({
    providerName: "LM Studio",
    isLocal: true,
    endpointUrl: "http://localhost:1234/v1",
  });
  assert.equal(local.tone, "offline");
  assert.equal(local.message, "LM Studio offline (localhost:1234)");
  assert.equal(local.primaryLabel, "Retry");

  const tunnel = deriveConnectBannerCopy({
    providerName: "Strata",
    isLocal: true,
    endpointUrl: "https://english-savings-messages-accounting.trycloudflare.com/v1",
  });
  assert.equal(tunnel.tone, "offline");
  assert.equal(tunnel.message, "Strata offline");
  assert.match(tunnel.title, /english-savings-messages-accounting\.trycloudflare\.com/);
});


