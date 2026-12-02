import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  ChatTurnStore,
  ERROR_CODES,
  TURN_STATUSES,
} from '../src/components/chat/event-model.mjs';
import { V1StreamEventAdapter } from '../src/components/chat/v1-adapter.mjs';
import { renderLiveTurnInlineBody, renderTurnHeaderFromModel } from '../src/components/chat/inspector.mjs';
import {
  resolveProviderMeta,
  inspectProviderReadiness,
  renderComposerConnectBanner,
  didPreviousAttemptFail,
  renderTurnRecoveryAlert,
  createNormalizedFailure,
} from '../src/components/chat/error-recovery.mjs';

test('Phase 4: raw parser errors map cleanly to NO_FILE_BLOCKS with zero raw parser jargon and single primary Retry', () => {
  const store = new ChatTurnStore();
  const adapter = new V1StreamEventAdapter(store);
  adapter.beginTurn({
    turnId: 't-nofiles',
    legacyMode: 'BUILD',
    model: { id: 'qwen3-coder-30b', provider: 'LM Studio' },
    prompt: 'Build Sola Ceramic Studio',
    startedAt: 1000,
  });

  const rawErr = new Error(
    'Model response did not contain complete ### FILE: or <wf-write> blocks.\n    at parseStreamedVFS (file:///js/modules/stream-parser.mjs:142:11)'
  );
  const errEv = adapter.failTurn('t-nofiles', rawErr, {
    context: { providerName: 'LM Studio', modelId: 'qwen3-coder-30b', endpointUrl: 'http://localhost:1234' },
    now: 4200,
  });

  assert.equal(errEv.code, ERROR_CODES.NO_FILE_BLOCKS);
  assert.equal(errEv.humanMessage.includes('### FILE:'), false);
  assert.equal(errEv.humanMessage.includes('<wf-write>'), false);
  assert.equal(errEv.humanMessage.includes('at parseStreamedVFS'), false);

  const turn = store.getTurn('t-nofiles');
  const html = renderLiveTurnInlineBody(turn, { reasoningStore: store.reasoningStore, now: 4200 });
  assert.equal((html.match(/class="wf-inline-alert"/g) || []).length, 1);
  assert.equal(html.includes('data-error-code="NO_FILE_BLOCKS"'), true);
  assert.equal((html.match(/wf-btn-primary/g) || []).length, 1);
  assert.equal(html.includes('gen-error-card'), false);
});

test('Phase 4: in-place retry folds into Attempt 2, clears stale error while running, and turns green when Done', () => {
  const store = new ChatTurnStore();
  const adapter = new V1StreamEventAdapter(store);
  adapter.beginTurn({
    turnId: 't-retry',
    legacyMode: 'BUILD',
    model: { id: 'qwen3-coder-30b', provider: 'LM Studio' },
    prompt: 'Refine hero layout',
    startedAt: 1000,
  });

  adapter.failTurn('t-retry', 'Model response did not contain complete ### FILE: or <wf-write> blocks.', { now: 2500 });
  assert.equal(store.getTurn('t-retry').status, TURN_STATUSES.FAILED);
  assert.equal(renderTurnRecoveryAlert(store.getTurn('t-retry')).includes('wf-inline-alert'), true);

  // Start Attempt 2 in-place on the SAME turn
  adapter.beginRetry('t-retry', { startedAt: 3000 });
  const liveTurn = store.getTurn('t-retry');
  assert.equal(liveTurn.attempts.length, 2);
  assert.equal(liveTurn.status, TURN_STATUSES.THINKING);
  assert.equal(renderTurnRecoveryAlert(liveTurn), '', 'No stale error alert may render above a live retry');
  const liveHeader = renderTurnHeaderFromModel(liveTurn, { now: 3500 });
  assert.equal(liveHeader.includes('Attempt 2'), true);

  // Complete Attempt 2 cleanly -> turns green!
  adapter.ingestChunk('t-retry', {
    fullText: '### FILE: src/App.jsx\nexport default function App(){ return <main>Ok</main>; }\n',
    now: 4000,
  });
  adapter.completeTurn('t-retry', {
    fileDiffs: [{ path: 'src/App.jsx', added: 1, removed: 0 }],
    checkpoint: { id: 'cp-2', label: 'Checkpoint saved' },
    now: 4500,
  });

  const doneTurn = store.getTurn('t-retry');
  assert.equal(doneTurn.status, TURN_STATUSES.DONE);
  assert.equal(didPreviousAttemptFail(doneTurn), true);
  const doneHtml = renderLiveTurnInlineBody(doneTurn, { reasoningStore: store.reasoningStore, now: 4500 });
  assert.equal(doneHtml.includes('wf-inline-alert is-resolved'), true);
  assert.equal(doneHtml.includes('Recovered on attempt 2'), true);
});

test('Phase 4: LOCAL_RUNTIME_OFFLINE and NO_PROVIDER_KEY render AI-09 Connect Card with real provider name & endpoint', () => {
  const store = new ChatTurnStore();
  const adapter = new V1StreamEventAdapter(store);

  // 1. Offline local runtime (Ollama on custom port)
  adapter.beginTurn({
    turnId: 't-offline',
    legacyMode: 'BUILD',
    model: { id: 'qwen2.5-coder:7b', provider: 'Ollama' },
    prompt: 'Build portfolio',
    startedAt: 1000,
  });
  adapter.failTurn('t-offline', new Error('Failed to fetch: ECONNREFUSED 127.0.0.1:11434'), {
    context: { providerName: 'Ollama', endpointUrl: 'http://localhost:11434' },
    now: 1800,
  });
  const offlineHtml = renderTurnRecoveryAlert(store.getTurn('t-offline'));
  assert.equal(offlineHtml.includes('data-pattern="AI-09"'), true);
  assert.equal(offlineHtml.includes('Ollama is offline'), true);
  assert.equal(offlineHtml.includes('http://localhost:11434'), true);
  assert.equal(offlineHtml.includes('Reconnect &amp; resume'), true);

  // Verify endpointUrl is NOT duplicated in AI-09 Connect Card when reason already includes it
  const endpointMatches = offlineHtml.match(/http:\/\/localhost:11434/g) || [];
  assert.equal(endpointMatches.length, 1, 'Endpoint URL should appear only once in AI-09 Connect Card');

  // 2. Cloud provider missing API key (should NOT display localhost endpoint)
  adapter.beginTurn({
    turnId: 't-nokey',
    legacyMode: 'BUILD',
    model: { id: 'claude-sonnet-4', provider: 'OpenRouter' },
    prompt: 'Build dashboard',
    startedAt: 2000,
  });
  adapter.failTurn('t-nokey', new Error('401 Unauthorized: API key not configured'), {
    context: { providerName: 'OpenRouter', endpointUrl: '' },
    now: 2500,
  });
  const nokeyHtml = renderTurnRecoveryAlert(store.getTurn('t-nokey'));
  assert.equal(nokeyHtml.includes('data-pattern="AI-09"'), true);
  assert.equal(nokeyHtml.includes('Connect OpenRouter'), true);
  assert.equal(nokeyHtml.includes('Add API key &amp; resume'), true);
  assert.equal(nokeyHtml.includes('localhost:1234'), false);
});

test('Phase 4: inspectProviderReadiness and composer Connect banner accurately detect missing key, missing model, and ready state', () => {
  const presets = {
    openrouter: { name: 'OpenRouter', requiresKey: true, group: 'cloud', isLocal: false, baseUrl: 'https://openrouter.ai/api/v1' },
    lmstudio: { name: 'LM Studio', requiresKey: false, group: 'local', isLocal: true, baseUrl: 'http://localhost:1234/v1' },
  };

  // Cloud without key (using real PROVIDER_PRESETS requiresKey schema)
  const missingKey = inspectProviderReadiness({ type: 'openrouter', apiKey: '', model: 'anthropic/claude-sonnet' }, presets);
  assert.equal(missingKey.ready, false);
  assert.equal(missingKey.code, ERROR_CODES.NO_PROVIDER_KEY);
  const keyBanner = renderComposerConnectBanner(missingKey);
  assert.equal(keyBanner.includes('Connect OpenRouter'), true);

  // Local without model
  const localNoModel = inspectProviderReadiness({ type: 'lmstudio', apiKey: '', model: '' }, presets);
  assert.equal(localNoModel.ready, false);
  assert.equal(localNoModel.code, ERROR_CODES.LOCAL_RUNTIME_OFFLINE);
  const localBanner = renderComposerConnectBanner(localNoModel);
  assert.equal(localBanner.includes('LM Studio not ready'), true);
  assert.equal(localBanner.includes('http://localhost:1234/v1'), true);

  // Fully configured
  const ready = inspectProviderReadiness({ type: 'lmstudio', apiKey: '', model: 'qwen3-coder-30b' }, presets);
  assert.equal(ready.ready, true);
  assert.equal(renderComposerConnectBanner(ready), '');

  // createNormalizedFailure preserves metadata
  const normErr = createNormalizedFailure('429 Too Many Requests', {
    provider: { type: 'openrouter', apiKey: 'example-value', model: 'anthropic/claude-sonnet' },
    presets,
  });
  assert.equal(normErr.code, ERROR_CODES.RATE_LIMITED);
  assert.equal(normErr.providerName, 'OpenRouter');
  assert.equal(resolveProviderMeta({ type: 'lmstudio', model: 'm1' }, presets).isLocal, true);
});

test('Phase 4: index.html retires duplicate #btnRetryGen, mounts #wfComposerConnectSlot, and studio.mjs has zero .gen-error-card markup', () => {
  const html = readFileSync(resolve('index.html'), 'utf8');
  const studioSrc = readFileSync(resolve('js/modules/studio.mjs'), 'utf8');
  const recoverySrc = readFileSync(resolve('src/components/chat/error-recovery.mjs'), 'utf8');

  assert.equal(html.includes('id="btnRetryGen"'), false, 'Duplicate composer #btnRetryGen must be retired');
  assert.equal(html.includes('id="wfComposerConnectSlot"'), true, 'Composer dock Connect slot must exist');
  assert.equal(studioSrc.includes('gen-error-card'), false, 'Legacy .gen-error-card markup must be completely removed from studio.mjs');
  assert.equal(/\bfrom\s+['"][^'"]*vendor\/kokonut/i.test(recoverySrc), false, 'Feature code must never import vendor/kokonut directly');
});
