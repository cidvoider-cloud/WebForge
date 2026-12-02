/**
 * WebForge v2 — Phase 6 Tests:
 *   1. Model reliability tier inference + user overrides (R5, R8)
 *   2. Industry thinking budget levels/slider + per-stage defaults + Disable Thinking
 *   3. Wire protocol params + per-endpoint rejection memory (`EndpointCapabilityMemory`)
 *   4. Context budget resolution (Custom -> Preset -> Provider-reported -> Model-native Auto)
 *   5. Web-grounding gate + hard <= 1,500-char bounded fact formatter (R6)
 *   6. AIProvider persistence round-trip & effective helpers
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MODEL_TIERS,
  THINKING_LEVELS,
  CONTEXT_BUDGET_MODES,
  PIPELINE_STAGES,
} from '../core/types.mjs';
import {
  RELIABILITY_PROFILES,
  THINKING_BUDGET_SPECS,
  CONTEXT_BUDGET_PRESETS,
  inferModelReliabilityTier,
  getReliabilityProfile,
  normalizeThinkingLevel,
  thinkingLevelFromSliderIndex,
  thinkingSliderIndexFromLevel,
  resolveStageThinkingConfig,
  buildThinkingWireParams,
  isThinkingParamRejection,
  EndpointCapabilityMemory,
  resolveContextBudget,
  formatContextKLabel,
} from '../core/model-profiles.mjs';
import {
  HARD_MAX_GROUNDING_CHARS,
  shouldUseWebGrounding,
  formatBoundedWebFacts,
} from '../core/web-grounding.mjs';
import { AIProvider } from '../js/modules/providers.mjs';

function createMemoryLocalStorage() {
  const store = new Map();
  return {
    get length() {
      return store.size;
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(String(k), String(v));
    },
    removeItem(k) {
      store.delete(String(k));
    },
    clear() {
      store.clear();
    },
  };
}

test('Phase 6: inferModelReliabilityTier classifies local/small, mid-tier, frontier, and user overrides', () => {
  // Local / weak / unknown -> LOW
  assert.equal(inferModelReliabilityTier({ modelId: 'gyro-gyro-s', providerId: 'strata', isLocal: true }), MODEL_TIERS.LOW);
  assert.equal(inferModelReliabilityTier({ modelId: 'qwen2.5-coder:14b', providerId: 'ollama', isLocal: true }), MODEL_TIERS.LOW);
  assert.equal(inferModelReliabilityTier({ modelId: 'llama-3.1-8b-instruct', providerId: 'openrouter' }), MODEL_TIERS.LOW);
  assert.equal(inferModelReliabilityTier({ modelId: '' }), MODEL_TIERS.LOW);

  // Large 70B+ local or strong mid-tier cloud -> MEDIUM
  assert.equal(inferModelReliabilityTier({ modelId: 'qwen2.5-72b-instruct', providerId: 'strata', isLocal: true }), MODEL_TIERS.MEDIUM);
  assert.equal(inferModelReliabilityTier({ modelId: 'deepseek-v3', providerId: 'deepseek' }), MODEL_TIERS.MEDIUM);
  assert.equal(inferModelReliabilityTier({ modelId: 'gemini-2.5-flash', providerId: 'gemini' }), MODEL_TIERS.MEDIUM);

  // Frontier cloud -> HIGH
  assert.equal(inferModelReliabilityTier({ modelId: 'claude-3.7-sonnet', providerId: 'anthropic' }), MODEL_TIERS.HIGH);
  assert.equal(inferModelReliabilityTier({ modelId: 'gpt-5', providerId: 'openai' }), MODEL_TIERS.HIGH);
  assert.equal(inferModelReliabilityTier({ modelId: 'gemini-2.5-pro', providerId: 'gemini' }), MODEL_TIERS.HIGH);

  // Explicit user override always wins
  assert.equal(
    inferModelReliabilityTier({ modelId: 'gyro-gyro-s', providerId: 'strata', userOverride: MODEL_TIERS.HIGH }),
    MODEL_TIERS.HIGH
  );
  assert.equal(
    inferModelReliabilityTier({ modelId: 'claude-3.7-sonnet', providerId: 'anthropic', userOverride: MODEL_TIERS.LOW }),
    MODEL_TIERS.LOW
  );

  // Low profile enforces strict slot mode + sequential execution
  const lowProfile = getReliabilityProfile(MODEL_TIERS.LOW);
  assert.equal(lowProfile.strictSlotMode, true);
  assert.equal(lowProfile.allowCustomSections, false);
  assert.equal(lowProfile.allowParallelAgents, false);
  assert.equal(RELIABILITY_PROFILES[MODEL_TIERS.HIGH].allowParallelAgents, true);
});

test('Phase 6: thinking budget slider levels, per-stage defaults, and Disable Thinking toggle', () => {
  // All 6 industry levels round-trip cleanly with slider indices
  assert.deepEqual(THINKING_LEVELS, ['auto', 'off', 'low', 'medium', 'high', 'xhigh']);
  THINKING_LEVELS.forEach((lvl, idx) => {
    assert.equal(thinkingSliderIndexFromLevel(lvl), idx);
    assert.equal(thinkingLevelFromSliderIndex(idx), lvl);
    assert.ok(THINKING_BUDGET_SPECS[lvl]);
  });
  assert.equal(normalizeThinkingLevel('XHIGH'), 'xhigh');
  assert.equal(normalizeThinkingLevel('unknown-level'), 'auto');

  // Low reliability tier: Plan -> low, Fill -> off, Repair -> off
  const lowPlan = resolveStageThinkingConfig({ stage: PIPELINE_STAGES.PLAN, modelTier: MODEL_TIERS.LOW });
  const lowFill = resolveStageThinkingConfig({ stage: PIPELINE_STAGES.FILL, modelTier: MODEL_TIERS.LOW });
  const lowRepair = resolveStageThinkingConfig({ stage: PIPELINE_STAGES.REPAIR, modelTier: MODEL_TIERS.LOW });
  assert.equal(lowPlan.level, 'low');
  assert.equal(lowFill.level, 'off');
  assert.equal(lowRepair.level, 'off');
  assert.ok(lowFill.wallTimeoutMs > 0 && lowFill.idleTimeoutMs > 0);

  // High reliability tier: unrestricted in auto Fill/Repair (bounded only by timeouts)
  const highFill = resolveStageThinkingConfig({ stage: PIPELINE_STAGES.FILL, modelTier: MODEL_TIERS.HIGH });
  assert.equal(highFill.level, 'auto');
  assert.equal(highFill.maxReasoningChars, 0);

  // Explicit user xhigh overrides tier default
  const xhighPlan = resolveStageThinkingConfig({
    stage: PIPELINE_STAGES.PLAN,
    modelTier: MODEL_TIERS.LOW,
    userThinkingLevel: 'xhigh',
  });
  assert.equal(xhighPlan.level, 'xhigh');
  assert.equal(xhighPlan.tokenBudget, 24576);

  // Disable thinking toggle forces 'off' even if user previously chose xhigh
  const disabled = resolveStageThinkingConfig({
    stage: PIPELINE_STAGES.PLAN,
    modelTier: MODEL_TIERS.HIGH,
    userThinkingLevel: 'xhigh',
    disableThinking: true,
  });
  assert.equal(disabled.level, 'off');
});

test('Phase 6: buildThinkingWireParams & EndpointCapabilityMemory handle protocols and HTTP 400 rejections', () => {
  // Anthropic Messages
  assert.deepEqual(
    buildThinkingWireParams({ protocol: 'anthropic-messages', providerId: 'anthropic', thinkingLevel: 'medium' }),
    { thinking: { type: 'enabled', budget_tokens: 4096 } }
  );
  assert.deepEqual(
    buildThinkingWireParams({ protocol: 'anthropic-messages', providerId: 'anthropic', thinkingLevel: 'off' }),
    {}
  );

  // OpenAI Responses
  assert.deepEqual(
    buildThinkingWireParams({ protocol: 'openai-responses', providerId: 'openai', thinkingLevel: 'xhigh' }),
    { reasoning: { effort: 'xhigh' } }
  );

  // Local OpenAI Chat: Strata & Ollama off-mode
  assert.deepEqual(
    buildThinkingWireParams({ protocol: 'openai-chat', providerId: 'strata', thinkingLevel: 'off' }),
    { chat_template_kwargs: { enable_thinking: false } }
  );
  assert.deepEqual(
    buildThinkingWireParams({ protocol: 'openai-chat', providerId: 'ollama', thinkingLevel: 'off' }),
    { think: false }
  );

  // Rejection detection & capability memory
  assert.equal(isThinkingParamRejection(400, 'Invalid reasoning_effort value: xhigh is not supported'), true);
  assert.equal(isThinkingParamRejection(422, 'extra inputs are not permitted: chat_template_kwargs'), true);
  assert.equal(isThinkingParamRejection(500, 'Internal server error'), false);

  const mem = new EndpointCapabilityMemory();
  // First rejection mentioning xhigh -> downgrades xhigh to high
  const cap1 = mem.recordRejection('openai', 'o3', 'Invalid effort: xhigh');
  assert.equal(cap1.downgradeXhigh, true);
  assert.equal(cap1.supportsThinkingParam, true);
  assert.deepEqual(
    buildThinkingWireParams({
      protocol: 'openai-responses',
      providerId: 'openai',
      thinkingLevel: 'xhigh',
      ...cap1,
    }),
    { reasoning: { effort: 'high' } }
  );

  // Second rejection on same endpoint -> disables thinking params cleanly
  const cap2 = mem.recordRejection('openai', 'o3', 'unknown field reasoning');
  assert.equal(cap2.supportsThinkingParam, false);
  assert.deepEqual(
    buildThinkingWireParams({
      protocol: 'openai-responses',
      providerId: 'openai',
      thinkingLevel: 'high',
      ...cap2,
    }),
    {}
  );
});

test('Phase 6: resolveContextBudget honors Custom -> Preset -> Provider-reported -> Model-native Auto (no hardcoded 32K cap)', () => {
  assert.ok(CONTEXT_BUDGET_PRESETS.some((p) => p.id === 'auto' && p.tokens === null));
  assert.ok(CONTEXT_BUDGET_PRESETS.some((p) => p.id === '64k' && p.tokens === 65536));
  assert.equal(formatContextKLabel(131072), '128K');
  assert.equal(formatContextKLabel(1048576), '1M');

  // Default Auto with provider-reported 128K -> uses provider-reported 131072
  const fromProvider = resolveContextBudget({
    mode: CONTEXT_BUDGET_MODES.AUTO,
    providerReportedLimit: 131072,
  });
  assert.equal(fromProvider.source, 'provider');
  assert.equal(fromProvider.effectiveTokens, 131072);
  assert.equal(fromProvider.isUnlimitedAuto, false);

  // Default Auto with NO provider limit -> model-native Auto (effectiveTokens: null, NO hardcoded 32768!)
  const modelNative = resolveContextBudget({
    mode: CONTEXT_BUDGET_MODES.AUTO,
    providerReportedLimit: null,
  });
  assert.equal(modelNative.source, 'model-native');
  assert.equal(modelNative.effectiveTokens, null);
  assert.equal(modelNative.isUnlimitedAuto, true);

  // Explicit Preset (64K) overrides provider-reported limit
  const preset64k = resolveContextBudget({
    mode: CONTEXT_BUDGET_MODES.PRESET,
    customContextWindow: 65536,
    providerReportedLimit: 131072,
  });
  assert.equal(preset64k.source, 'preset');
  assert.equal(preset64k.effectiveTokens, 65536);

  // Explicit Custom overrides both preset and provider-reported limit
  const custom = resolveContextBudget({
    mode: CONTEXT_BUDGET_MODES.CUSTOM,
    customContextWindow: 96000,
    providerReportedLimit: 131072,
  });
  assert.equal(custom.source, 'custom');
  assert.equal(custom.effectiveTokens, 96000);
});

test('Phase 6: web-grounding gate blocks blueprint/opt-out builds and caps facts strictly <= 1,500 chars (R6)', () => {
  // Blocked when opt-in is false
  const noOptIn = shouldUseWebGrounding({
    userPrompt: 'Build an app showing the latest 2026 release notes for Bun',
    userOptIn: false,
    isBlueprintBuild: false,
    buildMode: 'freeform',
  });
  assert.equal(noOptIn.allowed, false);
  assert.equal(noOptIn.reason, 'USER_OPT_IN_OFF');

  // Blocked on blueprint builds even when user opted in
  const blueprintBlocked = shouldUseWebGrounding({
    userPrompt: 'Build a SaaS landing page with 2026 pricing statistics',
    userOptIn: true,
    isBlueprintBuild: true,
    buildMode: 'slot-assembled',
  });
  assert.equal(blueprintBlocked.allowed, false);
  assert.equal(blueprintBlocked.reason, 'BLUEPRINT_BUILD_EXCLUDED');

  // Blocked when prompt has no factual/current intent
  const noFactualIntent = shouldUseWebGrounding({
    userPrompt: 'Create a minimalist dark portfolio website for a photographer',
    userOptIn: true,
    isBlueprintBuild: false,
    buildMode: 'freeform',
  });
  assert.equal(noFactualIntent.allowed, false);

  // Allowed when user opted in + non-blueprint + real-world factual query
  const allowed = shouldUseWebGrounding({
    userPrompt: 'Look up the latest 2026 benchmark statistics for local inference engines',
    userOptIn: true,
    isBlueprintBuild: false,
    buildMode: 'freeform',
  });
  assert.equal(allowed.allowed, true);
  assert.equal(allowed.reason, 'OPT_IN_FACTUAL_QUERY');

  // Format 11,000+ chars of noisy search results -> strictly <= 1,500 chars
  const noisyResults = Array.from({ length: 12 }, (_, idx) => ({
    title: `Result ${idx + 1} with very long noisy headline `.repeat(3),
    snippet: `Huge scraped webpage body text `.repeat(40),
    url: `https://example.com/article-${idx + 1}/long-path`,
  }));
  const formatted = formatBoundedWebFacts(noisyResults, { maxChars: 99999 });
  assert.ok(formatted.chars <= HARD_MAX_GROUNDING_CHARS, `Expected <= 1500 chars, got ${formatted.chars}`);
  assert.ok(formatted.text.length <= HARD_MAX_GROUNDING_CHARS);
  assert.equal(formatted.truncated, true);
  assert.ok(formatted.itemCount >= 1);
});

test('Phase 6: AIProvider persists reliabilityTier, thinkingBudget, disableThinking, and contextBudgetMode cleanly', () => {
  const originalLS = globalThis.localStorage;
  globalThis.localStorage = createMemoryLocalStorage();

  try {
    const p1 = new AIProvider();
    p1.updateProvider('strata', {
      enabled: true,
      models: [{ id: 'gyro-gyro-s', name: 'Gyro S', contextLength: 131072 }],
    });
    p1.configure({
      type: 'strata',
      model: 'gyro-gyro-s',
      reliabilityTier: 'auto',
      thinkingBudget: 'xhigh',
      disableThinking: false,
      contextBudgetMode: CONTEXT_BUDGET_MODES.AUTO,
      customContextWindow: null,
    });

    // Auto mode detects provider-reported 131072 context and LOW tier for Strata local model
    assert.equal(p1.getEffectiveReliabilityTier(), MODEL_TIERS.LOW);
    assert.equal(p1.getEffectiveContextBudget().effectiveTokens, 131072);
    assert.equal(p1.getEffectiveContextBudget().source, 'provider');

    // Switch to Custom 49152 + Disable Thinking, reload into fresh AIProvider instance
    p1.configure({
      reliabilityTier: MODEL_TIERS.MEDIUM,
      thinkingBudget: 'low',
      disableThinking: true,
      contextBudgetMode: CONTEXT_BUDGET_MODES.CUSTOM,
      customContextWindow: 49152,
    });

    const p2 = new AIProvider();
    assert.equal(p2.type, 'strata');
    assert.equal(p2.model, 'gyro-gyro-s');
    assert.equal(p2.reliabilityTier, MODEL_TIERS.MEDIUM);
    assert.equal(p2.getEffectiveReliabilityTier(), MODEL_TIERS.MEDIUM);
    assert.equal(p2.thinkingBudget, 'low');
    assert.equal(p2.disableThinking, true);
    assert.equal(p2.contextBudgetMode, CONTEXT_BUDGET_MODES.CUSTOM);
    assert.equal(p2.customContextWindow, 49152);
    assert.equal(p2.getEffectiveContextBudget().effectiveTokens, 49152);
    assert.equal(p2.getEffectiveContextBudget().source, 'custom');

    // Model without provider contextLength in Auto mode -> model-native Auto (null, not 32768)
    p2.updateProvider('strata', {
      enabled: true,
      models: [{ id: 'custom-local', name: 'Custom Local' }],
    });
    p2.configure({
      model: 'custom-local',
      contextBudgetMode: CONTEXT_BUDGET_MODES.AUTO,
      customContextWindow: null,
    });
    assert.equal(p2.getEffectiveContextBudget().effectiveTokens, null);
    assert.equal(p2.getEffectiveContextBudget().isUnlimitedAuto, true);
  } finally {
    globalThis.localStorage = originalLS;
  }
});
