/**
 * WebForge v2 Core — Model Reliability Profiles, Industry Thinking Budget & Context Budget
 * Strictly stack-agnostic: zero framework, bundler, or package-manager references.
 *
 * Implements R5 & R8:
 *   - Infers model reliability tier (`low` | `medium` | `high`) with user override
 *   - Per-stage thinking budget + industry thinking levels (`auto`, `off`, `low`, `medium`, `high`, `xhigh`)
 *   - Per-endpoint parameter rejection memory (capability safety)
 *   - Context budget resolution: custom -> preset -> provider-reported -> `auto` (model native)
 */

import {
  MODEL_TIERS,
  THINKING_LEVELS,
  CONTEXT_BUDGET_MODES,
  PIPELINE_STAGES,
} from './types.mjs';

export const RELIABILITY_PROFILES = Object.freeze({
  [MODEL_TIERS.LOW]: Object.freeze({
    tier: MODEL_TIERS.LOW,
    label: 'Low (Strict Slot Mode)',
    strictSlotMode: true,
    allowCustomSections: false,
    allowParallelAgents: false,
    promptTokenTarget: 1800,
    stageThinking: Object.freeze({
      [PIPELINE_STAGES.PLAN]: 'low',
      [PIPELINE_STAGES.FILL]: 'off',
      [PIPELINE_STAGES.REPAIR]: 'off',
    }),
    timeoutsMs: Object.freeze({
      [PIPELINE_STAGES.PLAN]: 90000,
      [PIPELINE_STAGES.FILL]: 120000,
      [PIPELINE_STAGES.REPAIR]: 60000,
      idle: 30000,
    }),
  }),
  [MODEL_TIERS.MEDIUM]: Object.freeze({
    tier: MODEL_TIERS.MEDIUM,
    label: 'Medium (Hybrid)',
    strictSlotMode: false,
    allowCustomSections: true,
    allowParallelAgents: false,
    promptTokenTarget: 3500,
    stageThinking: Object.freeze({
      [PIPELINE_STAGES.PLAN]: 'medium',
      [PIPELINE_STAGES.FILL]: 'low',
      [PIPELINE_STAGES.REPAIR]: 'low',
    }),
    timeoutsMs: Object.freeze({
      [PIPELINE_STAGES.PLAN]: 120000,
      [PIPELINE_STAGES.FILL]: 180000,
      [PIPELINE_STAGES.REPAIR]: 90000,
      idle: 45000,
    }),
  }),
  [MODEL_TIERS.HIGH]: Object.freeze({
    tier: MODEL_TIERS.HIGH,
    label: 'High (Frontier)',
    strictSlotMode: false,
    allowCustomSections: true,
    allowParallelAgents: true,
    promptTokenTarget: 6000,
    stageThinking: Object.freeze({
      [PIPELINE_STAGES.PLAN]: 'high',
      [PIPELINE_STAGES.FILL]: 'auto',
      [PIPELINE_STAGES.REPAIR]: 'auto',
    }),
    timeoutsMs: Object.freeze({
      [PIPELINE_STAGES.PLAN]: 180000,
      [PIPELINE_STAGES.FILL]: 300000,
      [PIPELINE_STAGES.REPAIR]: 120000,
      idle: 60000,
    }),
  }),
});

export const THINKING_BUDGET_SPECS = Object.freeze({
  auto: Object.freeze({
    id: 'auto',
    index: 0,
    label: 'Auto',
    description: 'Uses per-stage reliability defaults',
    tokenBudget: null,
    reasoningEffort: null,
    maxReasoningChars: 0,
  }),
  off: Object.freeze({
    id: 'off',
    index: 1,
    label: 'Off',
    description: 'Disables thinking where supported',
    tokenBudget: 0,
    reasoningEffort: 'none',
    maxReasoningChars: 512,
  }),
  low: Object.freeze({
    id: 'low',
    index: 2,
    label: 'Low',
    description: 'Fast compact reasoning (~1K tok)',
    tokenBudget: 1024,
    reasoningEffort: 'low',
    maxReasoningChars: 6000,
  }),
  medium: Object.freeze({
    id: 'medium',
    index: 3,
    label: 'Medium',
    description: 'Balanced reasoning (~4K tok)',
    tokenBudget: 4096,
    reasoningEffort: 'medium',
    maxReasoningChars: 20000,
  }),
  high: Object.freeze({
    id: 'high',
    index: 4,
    label: 'High',
    description: 'Deep reasoning (~12K tok)',
    tokenBudget: 12000,
    reasoningEffort: 'high',
    maxReasoningChars: 60000,
  }),
  xhigh: Object.freeze({
    id: 'xhigh',
    index: 5,
    label: 'Extra High',
    description: 'Maximum extended reasoning (~24K+ tok, timeout-bounded)',
    tokenBudget: 24576,
    reasoningEffort: 'xhigh',
    maxReasoningChars: 0,
  }),
});

export const CONTEXT_BUDGET_PRESETS = Object.freeze([
  Object.freeze({ id: 'auto', label: 'Auto', tokens: null }),
  Object.freeze({ id: '8k', label: '8K', tokens: 8192 }),
  Object.freeze({ id: '16k', label: '16K', tokens: 16384 }),
  Object.freeze({ id: '32k', label: '32K', tokens: 32768 }),
  Object.freeze({ id: '64k', label: '64K', tokens: 65536 }),
  Object.freeze({ id: '128k', label: '128K', tokens: 131072 }),
  Object.freeze({ id: '200k', label: '200K', tokens: 204800 }),
]);

export const MIN_CONTEXT_WINDOW = 2048;
export const MAX_CONTEXT_WINDOW = 2097152;

const LOCAL_PROVIDER_IDS = new Set([
  'strata',
  'ollama',
  'lmstudio',
  'unsloth',
  'omlx',
  'rapid-mlx',
  'gpustack',
  'litellm',
]);

const CHAT_TEMPLATE_THINK_PROVIDERS = new Set([
  'strata',
  'lmstudio',
  'unsloth',
  'gpustack',
  'litellm',
  'vllm',
]);

function extractParamBillions(modelId = '') {
  const m = String(modelId || '').match(/(?:^|[^0-9])(\d{1,3}(?:\.\d+)?)\s*b(?:[^a-z0-9]|$)/i);
  if (!m) return null;
  const val = parseFloat(m[1]);
  return Number.isFinite(val) ? val : null;
}

/**
 * Infers a model's reliability tier (`low` | `medium` | `high`),
 * honoring an explicit user override first.
 */
export function inferModelReliabilityTier({
  modelId = '',
  providerId = '',
  isLocal = false,
  parameterCountB = null,
  userOverride = 'auto',
} = {}) {
  if (userOverride && Object.values(MODEL_TIERS).includes(userOverride)) {
    return userOverride;
  }

  const id = String(modelId || '').toLowerCase().trim();
  const prov = String(providerId || '').toLowerCase().trim();
  const local = Boolean(isLocal || LOCAL_PROVIDER_IDS.has(prov));
  const paramsB =
    parameterCountB !== null && parameterCountB !== undefined && Number.isFinite(Number(parameterCountB))
      ? Number(parameterCountB)
      : extractParamBillions(id);

  if (!id) return MODEL_TIERS.LOW;

  // Frontier cloud models -> HIGH
  if (
    !local &&
    /(claude-(?:3\.5|3\.7|4|sonnet|opus)|gpt-4o(?!-mini)|gpt-5|o1(?!-mini)|o3|o4|gemini-(?:2\.5-pro|3|4)|grok-3|grok-4)/.test(id)
  ) {
    return MODEL_TIERS.HIGH;
  }

  // Capable 30B+ local (e.g. Qwen3/4 32B/35B, 70B+) or strong mid-tier cloud models -> MEDIUM
  if (paramsB !== null && paramsB >= 30) {
    return MODEL_TIERS.MEDIUM;
  }
  if (
    !local &&
    /(deepseek-(?:v3|r1|chat|coder)|qwen.*(?:72b|110b|235b|max|plus|coder-plus)|gemini.*flash|gpt-4o-mini|haiku|mistral-large|codestral|llama-3\.3-70b|llama-4)/.test(id)
  ) {
    return MODEL_TIERS.MEDIUM;
  }

  // Smaller local/unknown models (<=24B, Ollama 7B/14B, gyro-s, etc.) -> LOW
  if (local || (paramsB !== null && paramsB <= 24)) {
    return MODEL_TIERS.LOW;
  }

  return MODEL_TIERS.LOW;
}

export function getReliabilityProfile(tier = MODEL_TIERS.LOW) {
  return RELIABILITY_PROFILES[tier] || RELIABILITY_PROFILES[MODEL_TIERS.LOW];
}

export function normalizeThinkingLevel(level = 'auto') {
  const clean = String(level || 'auto').toLowerCase().trim();
  return THINKING_LEVELS.includes(clean) ? clean : 'auto';
}

export function thinkingLevelFromSliderIndex(index = 0) {
  const idx = Math.max(0, Math.min(THINKING_LEVELS.length - 1, Math.round(Number(index) || 0)));
  return THINKING_LEVELS[idx] || 'auto';
}

export function thinkingSliderIndexFromLevel(level = 'auto') {
  const norm = normalizeThinkingLevel(level);
  return Math.max(0, THINKING_LEVELS.indexOf(norm));
}

/**
 * Resolves the effective thinking budget and watchdog timeouts for a specific stage.
 */
export function resolveStageThinkingConfig({
  stage = PIPELINE_STAGES.PLAN,
  modelTier = MODEL_TIERS.LOW,
  userThinkingLevel = 'auto',
  disableThinking = false,
} = {}) {
  const profile = getReliabilityProfile(modelTier);
  const normUser = normalizeThinkingLevel(userThinkingLevel);

  let effectiveLevel;
  if (disableThinking) {
    effectiveLevel = 'off';
  } else if (normUser !== 'auto') {
    effectiveLevel = normUser;
  } else {
    effectiveLevel = profile.stageThinking[stage] || 'auto';
  }

  const spec = THINKING_BUDGET_SPECS[effectiveLevel] || THINKING_BUDGET_SPECS.auto;
  const wallTimeoutMs = profile.timeoutsMs[stage] || profile.timeoutsMs[PIPELINE_STAGES.FILL] || 120000;
  const idleTimeoutMs = profile.timeoutsMs.idle || 30000;

  // High profile in unrestricted/auto mode is bounded only by timeouts
  const maxReasoningChars =
    modelTier === MODEL_TIERS.HIGH && effectiveLevel === 'auto'
      ? 0
      : spec.maxReasoningChars;

  return {
    stage,
    modelTier: profile.tier,
    level: effectiveLevel,
    spec,
    tokenBudget: spec.tokenBudget,
    reasoningEffort: spec.reasoningEffort,
    wallTimeoutMs,
    idleTimeoutMs,
    maxReasoningChars,
  };
}

/**
 * Builds protocol-specific request body parameters for thinking / reasoning control.
 * Respects per-endpoint capability rejection memory so unsupported servers never crash.
 */
export function buildThinkingWireParams({
  protocol = 'openai-chat',
  providerId = '',
  thinkingLevel = 'auto',
  supportsThinkingParam = true,
  downgradeXhigh = false,
} = {}) {
  if (!supportsThinkingParam) return {};
  const level = normalizeThinkingLevel(thinkingLevel);
  if (level === 'auto') return {};

  const spec = THINKING_BUDGET_SPECS[level];
  if (!spec) return {};

  const prov = String(providerId || '').toLowerCase().trim();
  const effort = level === 'xhigh' && downgradeXhigh ? 'high' : spec.reasoningEffort;

  if (protocol === 'anthropic-messages') {
    if (level === 'off') return {};
    return {
      thinking: {
        type: 'enabled',
        budget_tokens: spec.tokenBudget,
      },
    };
  }

  if (protocol === 'openai-responses') {
    if (level === 'off') return { reasoning: { effort: 'none' } };
    return { reasoning: { effort } };
  }

  // Standard OpenAI-compatible Chat Completions (including Strata, Ollama, LM Studio, vLLM, OpenRouter)
  if (level === 'off') {
    if (prov === 'ollama') return { think: false };
    if (CHAT_TEMPLATE_THINK_PROVIDERS.has(prov)) {
      return { chat_template_kwargs: { enable_thinking: false } };
    }
    return { reasoning_effort: 'none' };
  }

  const out = { reasoning_effort: effort };
  if (CHAT_TEMPLATE_THINK_PROVIDERS.has(prov)) {
    out.chat_template_kwargs = { enable_thinking: true };
  }
  return out;
}

/**
 * Detects whether an HTTP 400/422 error indicates a server rejected thinking/reasoning parameters.
 */
export function isThinkingParamRejection(statusCode, errorText = '') {
  const status = Number(statusCode || 0);
  if (status !== 400 && status !== 422) return false;
  const txt = String(errorText || '').toLowerCase();
  return /(reasoning_effort|chat_template_kwargs|enable_thinking|thinking|reasoning|unsupported parameter|unknown field|extra inputs are not permitted|invalid.*effort|xhigh)/.test(txt);
}

/**
 * Per-(providerId, modelId) memory of rejected thinking parameters so we retry cleanly once
 * and never re-send unsupported fields on subsequent turns.
 */
export class EndpointCapabilityMemory {
  constructor() {
    this._state = new Map();
  }

  _key(providerId = '', modelId = '') {
    return `${String(providerId || '').toLowerCase()}::${String(modelId || '').toLowerCase()}`;
  }

  get(providerId, modelId) {
    return this._state.get(this._key(providerId, modelId)) || {
      supportsThinkingParam: true,
      downgradeXhigh: false,
    };
  }

  recordRejection(providerId, modelId, errorText = '') {
    const key = this._key(providerId, modelId);
    const prev = this.get(providerId, modelId);
    const lower = String(errorText || '').toLowerCase();
    if (/xhigh/.test(lower) && !prev.downgradeXhigh) {
      const next = { ...prev, downgradeXhigh: true };
      this._state.set(key, next);
      return next;
    }
    const next = { ...prev, supportsThinkingParam: false };
    this._state.set(key, next);
    return next;
  }

  reset(providerId, modelId) {
    if (providerId || modelId) {
      this._state.delete(this._key(providerId, modelId));
    } else {
      this._state.clear();
    }
  }
}

export function clampContextTokens(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < MIN_CONTEXT_WINDOW) return null;
  return Math.max(MIN_CONTEXT_WINDOW, Math.min(MAX_CONTEXT_WINDOW, Math.round(num)));
}

export function formatContextKLabel(tokens) {
  if (!tokens || !Number.isFinite(Number(tokens))) return 'Auto';
  const k = Math.round(Number(tokens) / 1024);
  return k >= 1024 ? `${(k / 1024).toFixed(1).replace(/\.0$/, '')}M` : `${k}K`;
}

/**
 * Resolves the active Context Budget according to user priority:
 *   1. Explicit Custom override
 *   2. Explicit Preset (8K / 16K / 32K / 64K / 128K / 200K)
 *   3. Provider-reported context length when in `auto` mode
 *   4. `auto` (model native — NO hardcoded 32768 cap!)
 */
export function resolveContextBudget({
  mode = CONTEXT_BUDGET_MODES.AUTO,
  customContextWindow = null,
  providerReportedLimit = null,
} = {}) {
  const normMode = Object.values(CONTEXT_BUDGET_MODES).includes(mode)
    ? mode
    : CONTEXT_BUDGET_MODES.AUTO;

  if (normMode === CONTEXT_BUDGET_MODES.CUSTOM) {
    const clamped = clampContextTokens(customContextWindow);
    if (clamped) {
      return {
        mode: CONTEXT_BUDGET_MODES.CUSTOM,
        effectiveTokens: clamped,
        source: 'custom',
        label: `${formatContextKLabel(clamped)} (Custom)`,
        isUnlimitedAuto: false,
      };
    }
  }

  if (normMode === CONTEXT_BUDGET_MODES.PRESET) {
    const clamped = clampContextTokens(customContextWindow);
    if (clamped) {
      return {
        mode: CONTEXT_BUDGET_MODES.PRESET,
        effectiveTokens: clamped,
        source: 'preset',
        label: formatContextKLabel(clamped),
        isUnlimitedAuto: false,
      };
    }
  }

  // Default: Auto -> provider-reported context length if available, else model-native Auto
  const reported = clampContextTokens(providerReportedLimit);
  if (reported) {
    return {
      mode: CONTEXT_BUDGET_MODES.AUTO,
      effectiveTokens: reported,
      source: 'provider',
      label: `Auto (${formatContextKLabel(reported)} from provider)`,
      isUnlimitedAuto: false,
    };
  }

  return {
    mode: CONTEXT_BUDGET_MODES.AUTO,
    effectiveTokens: null,
    source: 'model-native',
    label: 'Auto (Model native)',
    isUnlimitedAuto: true,
  };
}
