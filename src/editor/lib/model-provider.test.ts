import assert from "node:assert/strict";
import test from "node:test";
import {
  filterAndGroupProviderModels,
  filterAndGroupProviders,
  formatContextWindowShort,
  formatProviderCheckStatus,
  validateManualModelInput,
  validateNewProviderInput,
  type ProviderConfigItem,
  type ProviderModelItem,
} from "./model-provider";

function makeProvider(
  overrides: Partial<ProviderConfigItem> & { id: string; name: string }
): ProviderConfigItem {
  return {
    group: "cloud",
    enabled: false,
    configured: false,
    custom: false,
    isLocal: false,
    requiresKey: true,
    apiKey: "",
    isSimulation: false,
    baseUrl: "",
    defaultBaseUrl: "https://api.example.com/v1",
    effectiveBaseUrl: "https://api.example.com/v1",
    resolvedChatUrl: "https://api.example.com/v1/chat/completions",
    resolvedModelsUrl: "https://api.example.com/v1/models",
    protocol: "openai-chat",
    supportedProtocols: ["openai-chat"],
    useProxy: "auto",
    placeholder: "sk-...",
    apiKeyUrl: "",
    docsUrl: "",
    logoCode: overrides.name.slice(0, 2).toUpperCase(),
    hint: "",
    endpointPresets: [],
    lastCheck: null,
    models: [],
    showCloudPreviewHint: false,
    ...overrides,
  };
}

const SAMPLE_PROVIDERS: ProviderConfigItem[] = [
  makeProvider({
    id: "strata",
    name: "Strata",
    group: "local",
    isLocal: true,
    enabled: true,
    effectiveBaseUrl: "http://127.0.0.1:9880/v1",
    hint: "Local Apple Silicon inference",
  }),
  makeProvider({
    id: "ollama",
    name: "Ollama",
    group: "local",
    isLocal: true,
    enabled: false,
    effectiveBaseUrl: "http://127.0.0.1:11434",
  }),
  makeProvider({
    id: "openrouter",
    name: "OpenRouter",
    group: "cloud",
    isLocal: false,
    enabled: true,
    effectiveBaseUrl: "https://openrouter.ai/api/v1",
  }),
  makeProvider({
    id: "siliconflow",
    name: "SiliconFlow",
    group: "gateway",
    isLocal: false,
    enabled: false,
    effectiveBaseUrl: "https://api.siliconflow.cn/v1",
  }),
];

test("filterAndGroupProviders preserves canonical group order and filters accurately", () => {
  const all = filterAndGroupProviders(SAMPLE_PROVIDERS);
  assert.deepEqual(
    all.map((s) => s.id),
    ["local", "cloud", "gateway"]
  );
  assert.deepEqual(
    all[0].providers.map((p) => p.id),
    ["strata", "ollama"]
  );

  const enabledOnly = filterAndGroupProviders(SAMPLE_PROVIDERS, {
    filter: "enabled",
  });
  assert.deepEqual(
    enabledOnly.flatMap((s) => s.providers.map((p) => p.id)),
    ["strata", "openrouter"]
  );

  const localOnly = filterAndGroupProviders(SAMPLE_PROVIDERS, {
    filter: "local",
  });
  assert.equal(localOnly.length, 1);
  assert.equal(localOnly[0].id, "local");

  const cloudOnly = filterAndGroupProviders(SAMPLE_PROVIDERS, {
    filter: "cloud",
  });
  assert.deepEqual(
    cloudOnly.map((s) => s.id),
    ["cloud", "gateway"]
  );

  const searchByHost = filterAndGroupProviders(SAMPLE_PROVIDERS, {
    query: "9880",
  });
  assert.deepEqual(
    searchByHost.flatMap((s) => s.providers.map((p) => p.id)),
    ["strata"]
  );
});

test("filterAndGroupProviderModels filters by capability and groups by family", () => {
  const models: ProviderModelItem[] = [
    {
      id: "anthropic/claude-sonnet-4",
      name: "Claude Sonnet 4",
      contextLength: 200000,
      free: false,
      capabilities: { vision: true, reasoning: true, tools: true },
    },
    {
      id: "openai/gpt-4o-mini",
      name: "GPT-4o Mini",
      contextLength: 128000,
      free: false,
      capabilities: { vision: true, reasoning: false, tools: true },
    },
    {
      id: "deepseek/deepseek-r1:free",
      name: "DeepSeek R1 Free",
      contextLength: 64000,
      free: true,
      capabilities: { vision: false, reasoning: true, tools: false },
    },
    {
      id: "strata-sim-coder-32b",
      name: "Strata Sim Coder 32B",
      contextLength: 32768,
      free: true,
      capabilities: { vision: true, reasoning: true, tools: true },
    },
  ];

  const all = filterAndGroupProviderModels(models);
  assert.equal(all.totalMatched, 4);
  assert.deepEqual(
    all.groups.map((g) => g.key),
    ["anthropic", "openai", "deepseek", "strata-sim"]
  );

  const freeOnly = filterAndGroupProviderModels(models, { filter: "free" });
  assert.equal(freeOnly.totalMatched, 2);
  assert.deepEqual(
    freeOnly.groups.map((g) => g.key),
    ["deepseek", "strata-sim"]
  );

  const visionOnly = filterAndGroupProviderModels(models, { filter: "vision" });
  assert.equal(visionOnly.totalMatched, 3);

  const reasoningQuery = filterAndGroupProviderModels(models, {
    filter: "reasoning",
    query: "claude",
  });
  assert.equal(reasoningQuery.totalMatched, 1);
  assert.equal(reasoningQuery.groups[0].models[0].id, "anthropic/claude-sonnet-4");
});

test("formatProviderCheckStatus handles idle, checking, connected, and error states", () => {
  assert.deepEqual(formatProviderCheckStatus(null, false), {
    tone: "idle",
    label: "",
  });
  assert.deepEqual(formatProviderCheckStatus(null, true), {
    tone: "checking",
    label: "Checking connection…",
  });
  assert.deepEqual(
    formatProviderCheckStatus({ ok: true, ms: 42.4, models: 12 }, false),
    {
      tone: "ok",
      label: "Connected · 42 ms · 12 models",
    }
  );
  assert.deepEqual(
    formatProviderCheckStatus({ ok: false, error: "401 Unauthorized" }, false),
    {
      tone: "error",
      label: "Failed: 401 Unauthorized",
    }
  );
});

test("formatContextWindowShort formats K and M token windows", () => {
  assert.equal(formatContextWindowShort(undefined), "");
  assert.equal(formatContextWindowShort(32768), "33K");
  assert.equal(formatContextWindowShort(128000), "128K");
  assert.equal(formatContextWindowShort(1000000), "1M");
  assert.equal(formatContextWindowShort(1500000), "1.5M");
});

test("validateNewProviderInput enforces required fields and URL scheme", () => {
  assert.equal(validateNewProviderInput({ name: "", baseUrl: "http://127.0.0.1:4000/v1" }).ok, false);
  assert.equal(validateNewProviderInput({ name: "Test", baseUrl: "" }).ok, false);
  assert.equal(validateNewProviderInput({ name: "Test", baseUrl: "localhost:4000" }).ok, false);

  const ok = validateNewProviderInput({
    name: "  My Gateway ",
    baseUrl: " http://127.0.0.1:4000/v1 ",
    protocol: "anthropic-messages",
    apiKey: " example-value ",
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.deepEqual(ok.normalized, {
      name: "My Gateway",
      baseUrl: "http://127.0.0.1:4000/v1",
      protocol: "anthropic-messages",
      apiKey: "example-value",
    });
  }
});

test("validateManualModelInput validates ID and minimum context window", () => {
  assert.equal(validateManualModelInput({ id: "", contextLength: 32768 }).ok, false);
  assert.equal(validateManualModelInput({ id: "my-model", contextLength: 512 }).ok, false);

  const ok = validateManualModelInput({
    id: "  qwen2.5-coder:32b ",
    name: "",
    contextLength: "65536",
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.deepEqual(ok.normalized, {
      id: "qwen2.5-coder:32b",
      name: "qwen2.5-coder:32b",
      contextLength: 65536,
    });
  }
});
