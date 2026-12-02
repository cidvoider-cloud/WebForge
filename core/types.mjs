/**
 * WebForge v2 Core — Shared Contracts, Enums & Schema Validators
 * Strictly stack-agnostic: contains zero framework, bundler, or package-manager references.
 */

export const PIPELINE_STAGES = Object.freeze({
  PLAN: 'PLAN',
  ASSEMBLE: 'ASSEMBLE',
  FILL: 'FILL',
  GATE: 'GATE',
  REPAIR: 'REPAIR',
  VERIFY: 'VERIFY',
  COMMIT: 'COMMIT',
  ABORT: 'ABORT',
});

export const STAGE_ORDER = Object.freeze([
  PIPELINE_STAGES.PLAN,
  PIPELINE_STAGES.ASSEMBLE,
  PIPELINE_STAGES.FILL,
  PIPELINE_STAGES.GATE,
  PIPELINE_STAGES.REPAIR,
  PIPELINE_STAGES.VERIFY,
  PIPELINE_STAGES.COMMIT,
]);

export const ABORT_CAUSES = Object.freeze({
  USER_ABORT: 'user_abort',
  STAGE_TIMEOUT: 'stage_timeout',
  IDLE_STREAM_TIMEOUT: 'idle_stream_timeout',
  THINKING_BUDGET_EXCEEDED: 'thinking_budget_exceeded',
  PROVIDER_HTTP_ERROR: 'provider_http_error',
  NETWORK_ERROR: 'network_error',
  CAP_EXCEEDED: 'cap_exceeded',
  INTERNAL_ERROR: 'internal_error',
});

export const SEVERITIES = Object.freeze({
  ERROR: 'error',
  WARNING: 'warning',
});

export const MODEL_TIERS = Object.freeze({
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
});

export const THINKING_LEVELS = Object.freeze([
  'auto',
  'off',
  'low',
  'medium',
  'high',
  'xhigh',
]);

export const CONTEXT_BUDGET_MODES = Object.freeze({
  AUTO: 'auto',
  PRESET: 'preset',
  CUSTOM: 'custom',
});

export const RUNTIME_KINDS = Object.freeze([
  'browser-transform',
  'local-process',
  'static',
]);

export const DIAGNOSTIC_SOURCES = Object.freeze([
  'gate',
  'preview',
  'qa',
  'merge',
  'runtime',
]);

/**
 * Typed abort error so aborted operations always carry a machine-readable cause.
 */
export class StageAbortError extends Error {
  constructor(cause = ABORT_CAUSES.INTERNAL_ERROR, message = '', meta = {}) {
    const validCause = Object.values(ABORT_CAUSES).includes(cause)
      ? cause
      : ABORT_CAUSES.INTERNAL_ERROR;
    super(message || `Stage aborted (${validCause})`);
    this.name = 'StageAbortError';
    this.cause = validCause;
    this.meta = meta && typeof meta === 'object' ? { ...meta } : {};
    this.isAbort = true;
  }
}

export function isValidId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value);
}

export function createNormalizedDiagnostic({
  file = '<unknown>',
  line = 0,
  col = 0,
  code = 'UNKNOWN_ERROR',
  message = 'Unknown diagnostic error',
  severity = SEVERITIES.ERROR,
  excerpt = '',
  source = 'gate',
} = {}) {
  return {
    file: String(file || '<unknown>'),
    line: Math.max(0, Number.isFinite(Number(line)) ? Math.floor(Number(line)) : 0),
    col: Math.max(0, Number.isFinite(Number(col)) ? Math.floor(Number(col)) : 0),
    code: String(code || 'UNKNOWN_ERROR').trim() || 'UNKNOWN_ERROR',
    message: String(message || 'Unknown diagnostic error')
      .split(/\r?\n/)[0]
      .trim()
      .slice(0, 320),
    severity: severity === SEVERITIES.WARNING ? SEVERITIES.WARNING : SEVERITIES.ERROR,
    excerpt: String(excerpt || '').slice(0, 600),
    source: DIAGNOSTIC_SOURCES.includes(source) ? source : 'gate',
  };
}

export function validateBuildPlan(plan) {
  const errors = [];
  if (!plan || typeof plan !== 'object') {
    return { valid: false, errors: ['Plan must be an object'] };
  }
  if (!plan.stackId || typeof plan.stackId !== 'string') {
    errors.push('Plan requires a non-empty stackId');
  }
  if (!['slot-assembled', 'hybrid', 'freeform'].includes(plan.mode)) {
    errors.push(`Unsupported plan mode: ${String(plan.mode)}`);
  }
  if (!Array.isArray(plan.sections)) {
    errors.push('Plan sections must be an array');
  } else {
    plan.sections.forEach((sec, idx) => {
      if (!sec || typeof sec !== 'object') {
        errors.push(`Section[${idx}] must be an object`);
        return;
      }
      if (!sec.slot || typeof sec.slot !== 'string') {
        errors.push(`Section[${idx}] missing slot`);
      }
      if (!sec.componentId || typeof sec.componentId !== 'string') {
        errors.push(`Section[${idx}] missing componentId`);
      }
    });
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Validates that a Stack Profile plugin implements the full required contract.
 */
export function assertStackProfile(profile) {
  if (!profile || typeof profile !== 'object') {
    throw new TypeError('Stack profile must be an object');
  }
  const requiredStrings = ['id', 'label', 'version'];
  for (const key of requiredStrings) {
    if (typeof profile[key] !== 'string' || !profile[key].trim()) {
      throw new TypeError(`Stack profile missing required string "${key}"`);
    }
  }
  if (typeof profile.detect !== 'function') {
    throw new TypeError(`Stack profile "${profile.id}" missing detect(project) function`);
  }
  if (typeof profile.scaffold !== 'function') {
    throw new TypeError(`Stack profile "${profile.id}" missing scaffold(plan) function`);
  }
  if (!profile.runtime || !RUNTIME_KINDS.includes(profile.runtime.kind)) {
    throw new TypeError(`Stack profile "${profile.id}" has invalid runtime.kind`);
  }
  if (!profile.packageManager || typeof profile.packageManager.id !== 'string') {
    throw new TypeError(`Stack profile "${profile.id}" missing packageManager descriptor`);
  }
  if (!profile.commands || typeof profile.commands !== 'object') {
    throw new TypeError(`Stack profile "${profile.id}" missing commands descriptor`);
  }
  if (
    !profile.gate ||
    typeof profile.gate.parse !== 'function' ||
    typeof profile.gate.resolveImports !== 'function' ||
    !profile.gate.fileConventions ||
    typeof profile.gate.fileConventions.oneStackCheck !== 'function'
  ) {
    throw new TypeError(`Stack profile "${profile.id}" missing complete gate contract`);
  }
  if (!profile.autofixers || typeof profile.autofixers !== 'object') {
    throw new TypeError(`Stack profile "${profile.id}" missing autofixers map`);
  }
  if (
    !profile.preview ||
    typeof profile.preview.start !== 'function' ||
    typeof profile.preview.stop !== 'function' ||
    typeof profile.preview.reload !== 'function' ||
    typeof profile.preview.health !== 'function' ||
    typeof profile.preview.captureConsoleErrors !== 'function'
  ) {
    throw new TypeError(`Stack profile "${profile.id}" missing complete preview contract`);
  }
  if (
    !profile.libraryAdapter ||
    typeof profile.libraryAdapter.isCompatible !== 'function' ||
    typeof profile.libraryAdapter.assembleFromPlan !== 'function'
  ) {
    throw new TypeError(`Stack profile "${profile.id}" missing libraryAdapter contract`);
  }
  if (!profile.promptPack || typeof profile.promptPack.syntaxRules !== 'string') {
    throw new TypeError(`Stack profile "${profile.id}" missing promptPack`);
  }
  if (
    !profile.exportLayout ||
    typeof profile.exportLayout.buildZipEntries !== 'function' ||
    typeof profile.exportLayout.runInstructions !== 'string'
  ) {
    throw new TypeError(`Stack profile "${profile.id}" missing exportLayout`);
  }
  return profile;
}

/**
 * Validates that a StorageAdapter implements the required persistence contract.
 */
export function assertStorageAdapter(adapter) {
  if (!adapter || typeof adapter !== 'object') {
    throw new TypeError('StorageAdapter must be an object');
  }
  const requiredFns = [
    'appendLogEvent',
    'readLogEvents',
    'putReasoningBlob',
    'getReasoningBlob',
    'saveGreenCheckpoint',
    'listGreenCheckpoints',
    'getGreenCheckpoint',
    'getLatestGreenCheckpoint',
    'saveProjectMeta',
    'listProjects',
  ];
  for (const fn of requiredFns) {
    if (typeof adapter[fn] !== 'function') {
      throw new TypeError(`StorageAdapter missing required method "${fn}"`);
    }
  }
  return adapter;
}
