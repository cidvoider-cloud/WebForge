import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  ChatTurnStore,
  BoundedReasoningStore,
  TURN_MODES,
  TURN_STATUSES,
  CHAT_EVENT_TYPES,
  ERROR_CODES,
  classifyChatError,
  detectStructuredBrief,
  stripStackNoise,
} from '../src/components/chat/event-model.mjs';
import {
  mapLegacyMode,
  extractCompleteHeaderPaths,
  V1StreamEventAdapter,
} from '../src/components/chat/v1-adapter.mjs';
import {
  createGalleryFixtures,
  build51kReasoningTrace,
} from '../src/components/chat/fixtures.mjs';
import {
  renderEmptyState,
  renderNormalizedTurn,
  renderComposerShell,
  renderStatusIsland,
} from '../src/components/chat/wrappers.mjs';

test('Phase 1 — extractCompleteHeaderPaths emits zero partial path fragments', () => {
  assert.deepEqual(extractCompleteHeaderPaths('### FILE: src'), []);
  assert.deepEqual(extractCompleteHeaderPaths('### FILE: src/App'), []);
  assert.deepEqual(extractCompleteHeaderPaths('### FILE: src/App.jsx'), []);
  assert.deepEqual(extractCompleteHeaderPaths('### FILE: src/App.jsx\n'), ['src/App.jsx']);
  assert.deepEqual(extractCompleteHeaderPaths('<wf-write path="src/components/Hero'), []);
  assert.deepEqual(
    extractCompleteHeaderPaths('<wf-write path="src/components/Hero.jsx">export default 1;</wf-write>'),
    ['src/components/Hero.jsx']
  );
});

test('Phase 1 — V1StreamEventAdapter streams partial headers without partial steps and computes honest tps', () => {
  const store = new ChatTurnStore();
  const adapter = new V1StreamEventAdapter(store, { tpsWindowMs: 3000 });
  const t0 = 1764180000000;

  const turn = adapter.beginTurn({
    turnId: 'turn-stream-1',
    legacyMode: 'EDIT',
    model: { id: 'qwen2.5-coder:7b', provider: 'ollama', effort: 'low' },
    prompt: 'Add a toggle switch',
    startedAt: t0,
  });

  assert.equal(turn.mode, TURN_MODES.BUILD);
  assert.equal(mapLegacyMode('DEBUG'), TURN_MODES.FIX);
  assert.equal(mapLegacyMode('DISCUSS'), TURN_MODES.PLAN);

  // Partial headers must NOT create steps
  adapter.ingestChunk(turn.id, { fullText: '### FILE: src', now: t0 + 500 });
  adapter.ingestChunk(turn.id, { fullText: '### FILE: src/App', now: t0 + 1000 });
  let steps = store.getLatestAttempt(turn).events.filter((e) => e.type === CHAT_EVENT_TYPES.STEP);
  assert.equal(steps.some((s) => /Writing src(?:\/App)?$/.test(s.label)), false);

  // Completed newline header creates exactly 1 write step
  const chunkRes = adapter.ingestChunk(turn.id, {
    fullText: '### FILE: src/App.jsx\n' + 'const x = 1;\n'.repeat(12),
    now: t0 + 2500,
  });
  steps = store.getLatestAttempt(turn).events.filter((e) => e.type === CHAT_EVENT_TYPES.STEP);
  const writeSteps = steps.filter((s) => s.kind === 'write');
  assert.equal(writeSteps.length, 1);
  assert.equal(writeSteps[0].label, 'Writing src/App.jsx');
  assert.ok(chunkRes.tps > 0, `expected positive tps, got ${chunkRes.tps}`);

  adapter.completeTurn(turn.id, {
    fileDiffs: [{ path: 'src/App.jsx', added: 12, removed: 0 }],
    checkpoint: { id: 'cp-1', label: 'Checkpoint saved' },
    now: t0 + 3000,
  });

  const finishedSteps = store.getLatestAttempt(turn).events.filter((e) => e.type === CHAT_EVENT_TYPES.STEP);
  assert.equal(finishedSteps.find((s) => s.kind === 'write')?.label, 'Wrote src/App.jsx');
  assert.equal(turn.status, TURN_STATUSES.DONE);
});

test('Phase 1 — retries fold into ONE turn with single active error and zero stale alerts while running', () => {
  const store = new ChatTurnStore();
  const adapter = new V1StreamEventAdapter(store);
  const t0 = 1764180000000;

  const turn = adapter.beginTurn({
    turnId: 'turn-retry-check',
    legacyMode: 'BUILD',
    model: { id: 'qwen2.5-coder:7b', provider: 'lmstudio' },
    prompt: 'Build an invoice tracker',
    startedAt: t0,
  });

  adapter.failTurn(
    turn.id,
    new Error('Model response did not contain complete ### FILE: or <wf-write> blocks.\n    at parseStream (file:///app/studio.mjs:3674:17)'),
    { now: t0 + 5000 }
  );
  assert.equal(store.turns.length, 1);
  assert.equal(turn.attempts.length, 1);
  assert.equal(store.getActiveError(turn)?.code, ERROR_CODES.NO_FILE_BLOCKS);

  // Start Attempt 2 -> active error must clear immediately while running
  adapter.beginRetry(turn.id, { startedAt: t0 + 6000 });
  assert.equal(store.turns.length, 1);
  assert.equal(turn.attempts.length, 2);
  assert.equal(turn.status, TURN_STATUSES.THINKING);
  assert.equal(store.getActiveError(turn), null);

  // Fail Attempt 2 and Attempt 3
  adapter.failTurn(turn.id, new Error('Model response did not contain complete ### FILE: or <wf-write> blocks.'), { now: t0 + 11000 });
  adapter.beginRetry(turn.id, { startedAt: t0 + 12000 });
  adapter.failTurn(turn.id, new Error('Model response did not contain complete ### FILE: or <wf-write> blocks.'), { now: t0 + 18000 });

  assert.equal(store.turns.length, 1);
  assert.equal(turn.attempts.length, 3);
  assert.equal(turn.status, TURN_STATUSES.FAILED);

  // Render turn HTML: exactly ONE inline alert and ONE primary Retry button
  const html = renderNormalizedTurn(turn, {}, store.reasoningStore);
  const alertMatches = html.match(/class="wf-inline-alert"/g) || [];
  const retryMatches = html.match(/data-alert-action="retry"/g) || [];
  assert.equal(alertMatches.length, 1);
  assert.equal(retryMatches.length, 1);
  assert.equal(/\bat\s+\w+\s*\(/.test(html), false, 'Rendered HTML must never leak JS stack frames');
});

test('Phase 1 — classifyChatError strips stack traces and maps legacy raw errors cleanly', () => {
  const raw = 'Model response did not contain complete ### FILE: or <wf-write> blocks.\n    at sendChatMessage (file:///app/js/modules/studio.mjs:3674:15)\n    at async HTMLButtonElement.onClick (http://localhost:3000/js/main.mjs:92:5)';
  const err = classifyChatError(new Error(raw), { providerName: 'LM Studio', modelId: 'qwen2.5-coder:7b' });

  assert.equal(err.code, ERROR_CODES.NO_FILE_BLOCKS);
  assert.ok(!err.humanMessage.includes('### FILE:'));
  assert.ok(!err.humanMessage.includes('at sendChatMessage'));
  for (const d of err.diagnostics) {
    assert.ok(!/\bat\s+\S+\s*\(/.test(d.message), `Stack frame leaked into diagnostic: ${d.message}`);
  }

  const offlineErr = classifyChatError('TypeError: Failed to fetch http://localhost:1234', {
    providerName: 'LM Studio',
    endpointUrl: 'http://localhost:1234',
  });
  assert.equal(offlineErr.code, ERROR_CODES.LOCAL_RUNTIME_OFFLINE);
  assert.equal(stripStackNoise('Boom\n    at fn (file:///x.mjs:1:1)'), 'Boom');
});

test('Phase 1 — detectStructuredBrief converts long build specs and keeps short prompts plain', () => {
  assert.equal(detectStructuredBrief('Make the header sticky and smaller.'), null);

  const longSpec = [
    '## Design Brief — Nova CRM',
    'Brand: Nova CRM',
    'App Type: B2B Pipeline Dashboard',
    'UI Library: WebForge Token Kit',
    'Freedom Level: Balanced',
    '',
    'Requirements: '.concat('Build clean deal tracking views with fast keyboard filtering. '.repeat(20)),
  ].join('\n');

  const brief = detectStructuredBrief(longSpec);
  assert.ok(brief);
  assert.equal(brief.type, CHAT_EVENT_TYPES.BRIEF);
  assert.equal(brief.brand, 'Nova CRM');
  assert.equal(brief.appType, 'B2B Pipeline Dashboard');
  assert.equal(brief.library, 'WebForge Token Kit');
  assert.equal(brief.freedomLevel, 'Balanced');
});

test('Phase 1 — BoundedReasoningStore handles 51,110-char trace, caps >131k, and filters slices', () => {
  const rs = new BoundedReasoningStore();
  const trace51k = build51kReasoningTrace();
  assert.equal(trace51k.length, 51110);

  rs.set('t51', trace51k);
  const page1 = rs.getSlice('t51', { startLine: 0, lineCount: 30 });
  assert.equal(page1.lines.length, 30);
  assert.equal(page1.truncated, false);
  assert.ok(page1.totalLines > 200);

  const filtered = rs.getSlice('t51', { startLine: 0, lineCount: 30, query: 'Section3.jsx' });
  assert.ok(filtered.totalLines > 0 && filtered.totalLines < page1.totalLines);
  assert.ok(filtered.lines.every((l) => l.text.includes('Section3.jsx')));

  // Cap enforcement above 131,072 chars
  const huge = 'x'.repeat(140000);
  const stored = rs.set('huge', huge);
  assert.equal(stored.truncated, true);
  assert.equal(stored.originalLength, 140000);
  assert.ok(stored.text.length < 132000);
});

test('Phase 1 — wrapper boundary: only wrappers.mjs may import from vendor/kokonut/', () => {
  const chatDir = path.resolve(process.cwd(), 'src/components/chat');
  const files = fs.readdirSync(chatDir).filter((f) => f.endsWith('.mjs'));
  assert.ok(files.includes('wrappers.mjs'));

  for (const file of files) {
    if (file === 'wrappers.mjs') continue;
    const src = fs.readFileSync(path.join(chatDir, file), 'utf8');
    assert.equal(
      /(?:from|import)\s*\(?['"][^'"]*vendor\/kokonut/.test(src),
      false,
      `${file} must not import directly from vendor/kokonut/`
    );
  }
});

test('Phase 1 — all 8 gallery fixtures render cleanly with zero raw stack traces', () => {
  const { reasoningStore, fixtures } = createGalleryFixtures();
  assert.equal(fixtures.length, 8);

  const expectedIds = [
    'empty',
    'long-brief',
    'working-local-6tps',
    '3-attempts-with-errors',
    '20-file-diff',
    '51k-char-reasoning',
    'sub-agents',
    'offline-model',
  ];
  assert.deepEqual(
    fixtures.map((f) => f.id),
    expectedIds
  );

  for (const fx of fixtures) {
    if (fx.kind === 'empty') {
      const html = renderEmptyState(fx.emptyProps) + renderComposerShell(fx.composerProps);
      assert.ok(html.includes('Orbital Cloud'));
      assert.ok(html.includes('wf-starter-btn'));
    } else {
      const turn = fx.store.getTurn(fx.turnId);
      const html = renderNormalizedTurn(turn, {}, reasoningStore);
      assert.ok(html.includes(`data-turn-id="${fx.turnId}"`));
      assert.equal(/\bat\s+\w+\s*\(/.test(html), false, `Fixture ${fx.id} leaked stack frame`);
      if (fx.id === 'working-local-6tps') {
        const island = renderStatusIsland(turn);
        assert.ok(island.includes('6.2 tok/s'));
      }
      if (fx.id === '51k-char-reasoning') {
        // Collapsed by default -> raw 51k lines must NOT appear in initial DOM
        assert.equal(html.includes('[Step 001]'), false);
        const expanded = renderNormalizedTurn(
          turn,
          { expandedReasoning: new Set([fx.turnId]) },
          reasoningStore
        );
        assert.ok(expanded.includes('[Step 001]'));
      }
    }
  }
});
