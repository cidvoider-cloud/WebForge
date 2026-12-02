import test from "node:test";
import assert from "node:assert/strict";
import {
  buildModelPickerRows,
  computeVirtualWindow,
  formatContextLength,
  fuzzyMatchModel,
  makeModelKey,
  supportsThinkingBudget,
  type ModelCatalogItem,
} from "./model-picker";

function makeItem(
  id: string,
  name: string,
  providerId = "openrouter",
  providerName = "OpenRouter",
  overrides: Partial<ModelCatalogItem> = {}
): ModelCatalogItem {
  return {
    id,
    name,
    providerId,
    providerName,
    contextLength: 128000,
    free: false,
    capabilities: { vision: false, reasoning: false, tools: true },
    ...overrides,
  };
}

test("fuzzyMatchModel ranks exact/prefix higher than substring and fuzzy subsequence", () => {
  const exact = makeItem("deepseek/deepseek-r1", "DeepSeek R1", "openrouter", "OpenRouter", {
    capabilities: { vision: false, reasoning: true, tools: true },
  });
  const sub = makeItem("meta/llama-3-r1-instruct", "Llama 3 R1 Instruct", "openrouter", "OpenRouter");
  const fuzzy = makeItem("qwen/qwen-coder-32b", "Qwen Coder 32B", "strata", "Strata");

  const s1 = fuzzyMatchModel(exact, "deepseek-r1");
  const s2 = fuzzyMatchModel(sub, "r1");
  const s3 = fuzzyMatchModel(fuzzy, "qcd");
  const miss = fuzzyMatchModel(fuzzy, "zzzzz");

  assert.ok(s1 !== null && s1 >= 95);
  assert.ok(s2 !== null && s2 > 0);
  assert.ok(s3 !== null && s3 > 0);
  assert.equal(miss, null);

  // Capability tag search works
  assert.ok(fuzzyMatchModel(exact, "reasoning") !== null);
  assert.equal(fuzzyMatchModel(fuzzy, "vision"), null);
});

test("buildModelPickerRows places Recent first, active provider first, and supports clear row", () => {
  const models: ModelCatalogItem[] = [
    makeItem("gpt-4o", "GPT-4o", "openai", "OpenAI", {
      capabilities: { vision: true, reasoning: false, tools: true },
    }),
    makeItem("claude-sonnet-4", "Claude Sonnet 4", "anthropic", "Anthropic", {
      capabilities: { vision: true, reasoning: true, tools: true },
    }),
    makeItem("strata-coder", "Strata Coder", "strata", "Strata"),
  ];

  const rows = buildModelPickerRows({
    models,
    query: "",
    recentKeys: [makeModelKey("openai", "gpt-4o")],
    activeProviderId: "strata",
    allowClear: true,
  });

  assert.equal(rows[0].kind, "clear");
  assert.equal(rows[1].kind, "header");
  if (rows[1].kind === "header") assert.equal(rows[1].label, "Recent");
  assert.equal(rows[2].kind, "model");
  if (rows[2].kind === "model") assert.equal(rows[2].item.id, "gpt-4o");

  // Active provider Strata comes before alphabetical Anthropic & OpenAI
  const headers = rows.filter((r) => r.kind === "header").map((r) => r.label);
  assert.deepEqual(headers, ["Recent", "Strata", "Anthropic", "OpenAI"]);
});

test("computeVirtualWindow slices 550 models into a compact visible window with sticky headers", () => {
  const many: ModelCatalogItem[] = [];
  for (let i = 0; i < 550; i += 1) {
    const providerId = i < 250 ? "strata" : i < 400 ? "openrouter" : "ollama";
    const providerName =
      providerId === "strata"
        ? "Strata"
        : providerId === "openrouter"
          ? "OpenRouter"
          : "Ollama";
    many.push(makeItem(`${providerId}/model-${i}`, `Model ${i}`, providerId, providerName));
  }

  const rows = buildModelPickerRows({
    models: many,
    query: "",
    activeProviderId: "strata",
  });

  assert.equal(rows.length, 553); // 550 models + 3 provider headers

  const topWin = computeVirtualWindow({
    rows,
    scrollTop: 0,
    viewportHeight: 240,
    overscan: 4,
  });
  assert.ok(topWin.visibleRows.length <= 16, `expected <= 16 rows, got ${topWin.visibleRows.length}`);
  assert.ok(topWin.totalHeight > 25000);
  assert.equal(topWin.stickyHeaderLabel, null);

  // Scroll deep into OpenRouter group
  const openRouterHeaderIdx = rows.findIndex(
    (r) => r.kind === "header" && r.label === "OpenRouter"
  );
  const scrollIntoOpenRouter = topWin.offsetByIndex[openRouterHeaderIdx] + 200;
  const midWin = computeVirtualWindow({
    rows,
    scrollTop: scrollIntoOpenRouter,
    viewportHeight: 240,
    overscan: 4,
  });
  assert.equal(midWin.stickyHeaderLabel, "OpenRouter");
  assert.ok(midWin.visibleRows.length <= 20);
});

test("supportsThinkingBudget and formatContextLength behave accurately", () => {
  const reasoningModel = makeItem("o3", "o3", "openai", "OpenAI", {
    capabilities: { vision: true, reasoning: true, tools: true },
  });
  const plainModel = makeItem("llama-8b", "Llama 8B", "ollama", "Ollama", {
    capabilities: { vision: false, reasoning: false, tools: true },
  });

  assert.equal(supportsThinkingBudget(reasoningModel), true);
  assert.equal(supportsThinkingBudget(plainModel), false);
  assert.equal(formatContextLength(32768), "33k");
  assert.equal(formatContextLength(128000), "128k");
  assert.equal(formatContextLength(1_000_000), "1M");
  assert.equal(formatContextLength(0), "");
});
