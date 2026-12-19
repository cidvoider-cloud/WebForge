/**
 * WebForge Workspace Chat — Phase 4 Error Recovery & Provider Readiness Module
 *
 * Pure, DOM-free helpers wrapping the normalized Event View-Model and
 * token-wrapped Kokonut UI patterns (FB-02 Inline Alert + AI-09 Connect Card).
 *
 * Architecture rule: NEVER imports from `vendor/kokonut/` directly.
 */

import {
  TURN_STATUSES,
  CHAT_EVENT_TYPES,
  ERROR_CODES,
  classifyChatError,
} from './event-model.mjs';
import {
  escapeHtml,
  renderInlineAlert,
  renderConnectCard,
  renderResolvedAlertBanner,
} from './wrappers.mjs';

const LOCAL_PROVIDER_TYPES = new Set([
  'lmstudio',
  'ollama',
  'strata',
  'unsloth-studio',
  'litellm',
  'omlx',
  'rapid-mlx',
  'gpustack',
  'comfyui',
  'local',
  'vllm',
  'llamacpp',
]);
const SIMULATION_KEY_VALUE = 'wf-sim-local';

export function isSafeHttpsUrl(urlStr = '') {
  const raw = String(urlStr || '').trim();
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Resolves a human-friendly provider label & endpoint from provider state + presets.
 */
export function resolveProviderMeta(provider = null, presets = {}) {
  const type = String(provider?.type || '').trim();
  const preset = (type && presets?.[type]) || provider?.preset || {};
  const isSimulated = String(provider?.apiKey || '').trim().toLowerCase() === SIMULATION_KEY_VALUE;
  const isLocal = Boolean(isSimulated || preset.isLocal || preset.group === 'local' || LOCAL_PROVIDER_TYPES.has(type));
  const needsKey = Boolean(!isSimulated && (preset.requiresKey ?? preset.needsKey ?? !isLocal) && !isLocal);
  const rawKeyUrl = String(preset.apiKeyUrl || '').trim();
  const apiKeyUrl = needsKey && isSafeHttpsUrl(rawKeyUrl) ? rawKeyUrl : '';
  const rawDocsUrl = String(preset.docsUrl || '').trim();
  const docsUrl = isSafeHttpsUrl(rawDocsUrl) ? rawDocsUrl : '';
  const providerName = isSimulated
    ? `${String(preset.name || type || 'Local').trim()} (Simulated)`
    : String(preset.name || type || 'AI Provider').trim();
  const endpointUrl = isSimulated
    ? 'in-app://simulation'
    : String(provider?.baseUrl || preset.baseUrl || (isLocal ? 'http://localhost:1234' : '')).trim();
  const modelId = String(provider?.model || '').trim();
  return {
    type,
    providerName,
    endpointUrl,
    modelId,
    isLocal,
    isSimulated,
    needsKey,
    requiresKey: needsKey,
    apiKeyUrl,
    docsUrl,
    hasApiKey: Boolean(String(provider?.apiKey || '').trim()),
  };
}

/**
 * Inspects whether the currently configured provider can execute a build turn.
 * Used to render the calm AI-09 Connect banner in the composer dock when no model
 * or required API key is configured.
 */
export function inspectProviderReadiness(provider = null, presets = {}) {
  const meta = resolveProviderMeta(provider, presets);

  if (!meta.type) {
    return {
      ready: false,
      code: ERROR_CODES.NO_PROVIDER_KEY,
      providerName: 'AI Provider',
      endpointUrl: '',
      needsKey: true,
      requiresKey: true,
      apiKeyUrl: '',
      isLocal: false,
      reason: 'Connect a local runtime (LM Studio, Ollama, Strata) or add a cloud API key to start building.',
    };
  }

  if (meta.needsKey && !meta.hasApiKey) {
    return {
      ready: false,
      code: ERROR_CODES.NO_PROVIDER_KEY,
      providerName: meta.providerName,
      endpointUrl: '',
      needsKey: true,
      requiresKey: true,
      apiKeyUrl: meta.apiKeyUrl,
      isLocal: false,
      reason: `Add an API key for ${meta.providerName} to run builds and edits.`,
    };
  }

  if (!meta.modelId) {
    return {
      ready: false,
      code: meta.isLocal ? ERROR_CODES.LOCAL_RUNTIME_OFFLINE : ERROR_CODES.NO_PROVIDER_KEY,
      providerName: meta.providerName,
      endpointUrl: meta.isLocal ? meta.endpointUrl : '',
      needsKey: meta.needsKey,
      requiresKey: meta.needsKey,
      apiKeyUrl: meta.apiKeyUrl,
      isLocal: meta.isLocal,
      reason: meta.isLocal
        ? `No model loaded from ${meta.providerName}. Start your local server and select a model.`
        : `Select a model for ${meta.providerName} to start building.`,
    };
  }

  return {
    ready: true,
    code: null,
    providerName: meta.providerName,
    endpointUrl: meta.endpointUrl,
    needsKey: false,
    requiresKey: meta.needsKey,
    apiKeyUrl: meta.apiKeyUrl,
    isLocal: meta.isLocal,
    reason: '',
  };
}

/**
 * Renders the compact AI-09 Connect banner for the composer dock when `!readiness.ready`.
 */
export function renderComposerConnectBanner(readiness) {
  if (!readiness || readiness.ready) return '';
  const primaryLabel = readiness.isLocal ? 'Check connection' : 'Connect provider';
  const endpointHtml = readiness.endpointUrl
    ? ` <span class="wf-mono">${escapeHtml(readiness.endpointUrl)}</span>`
    : '';
  const getKeyHtml =
    readiness.needsKey && isSafeHttpsUrl(readiness.apiKeyUrl)
      ? `<a class="wf-btn wf-btn-xs" href="${escapeHtml(readiness.apiKeyUrl)}" target="_blank" rel="noopener noreferrer" data-composer-connect="get-key">Get API key ↗</a>`
      : '';
  return `
    <div class="wf-connect-card wf-composer-connect-card" data-pattern="AI-09" data-error-code="${escapeHtml(readiness.code || '')}">
      <div class="wf-composer-connect-head">
        <span class="wf-connect-title">${escapeHtml(readiness.needsKey ? `Connect ${readiness.providerName}` : `${readiness.providerName} not ready`)}</span>
        <div class="wf-actions-row">
          <button type="button" class="wf-btn wf-btn-xs wf-btn-primary" data-composer-connect="primary">${escapeHtml(primaryLabel)}</button>
          ${getKeyHtml}
          <button type="button" class="wf-btn wf-btn-xs" data-composer-connect="simulate">Use Simulation Key</button>
          <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-composer-connect="switch-model">Switch model</button>
        </div>
      </div>
      <p class="wf-connect-desc">${escapeHtml(readiness.reason)}${endpointHtml}</p>
    </div>
  `;
}

/**
 * Returns true if any attempt BEFORE the latest attempt on this Turn failed.
 * Used to render the green "Resolved on Attempt N" banner when a retry succeeds.
 */
export function didPreviousAttemptFail(turn) {
  if (!turn || !Array.isArray(turn.attempts) || turn.attempts.length < 2) return false;
  for (let i = 0; i < turn.attempts.length - 1; i += 1) {
    const att = turn.attempts[i];
    if (
      att.status === TURN_STATUSES.FAILED ||
      (Array.isArray(att.events) && att.events.some((e) => e.type === CHAT_EVENT_TYPES.ERROR))
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Renders either:
 *  - Exactly ONE actionable FB-02 Inline Alert (or AI-09 Connect Card) if the turn's latest attempt failed
 *  - Calm green FB-02 Resolved banner if an earlier attempt failed and this retry succeeded
 *  - Empty string otherwise (guarantees ZERO stale error cards while retrying or on clean runs)
 */
export function renderTurnRecoveryAlert(turn, { providerName = '', endpointUrl = '' } = {}) {
  if (!turn) return '';
  const latest = turn.attempts?.[turn.attempts.length - 1];
  const attemptCount = Math.max(1, turn.attempts?.length || 1);

  if (turn.status === TURN_STATUSES.FAILED) {
    const errorEvent = (latest?.events || [])
      .slice()
      .reverse()
      .find((e) => e.type === CHAT_EVENT_TYPES.ERROR);
    if (!errorEvent) return '';
    return renderInlineAlert(errorEvent, {
      turnId: turn.id,
      attemptCount,
      providerName: errorEvent.providerName || providerName || turn.model?.provider || 'Provider',
      endpointUrl: errorEvent.endpointUrl || endpointUrl || '',
    });
  }

  if (turn.status === TURN_STATUSES.DONE && didPreviousAttemptFail(turn)) {
    return renderResolvedAlertBanner({
      turnId: turn.id,
      attemptCount,
    });
  }

  return '';
}

/**
 * Creates a normalized failure error event enriched with provider metadata for AI-09 Connect cards.
 */
export function createNormalizedFailure(errOrMessage, { provider = null, presets = {}, extraContext = {}, now = Date.now() } = {}) {
  const meta = resolveProviderMeta(provider, presets);
  const classified = classifyChatError(errOrMessage, {
    providerName: meta.providerName,
    modelId: meta.modelId || 'the active model',
    endpointUrl: meta.endpointUrl || 'http://localhost:1234',
    now,
    ...extraContext,
  });
  return {
    ...classified,
    providerName: extraContext.providerName || meta.providerName,
    endpointUrl: extraContext.endpointUrl ?? meta.endpointUrl,
  };
}

export { renderConnectCard, renderInlineAlert, renderResolvedAlertBanner };
