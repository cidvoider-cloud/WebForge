import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  ChatTurnStore,
  TURN_STATUSES,
  CHAT_EVENT_TYPES,
} from '../src/components/chat/event-model.mjs';
import { V1StreamEventAdapter } from '../src/components/chat/v1-adapter.mjs';
import {
  renderTurnHeaderFromModel,
  renderLiveTurnInlineBody,
  renderTopbarStatusIslandHtml,
  renderDockedInspector,
} from '../src/components/chat/inspector.mjs';
import {
  buildPromiseToastMarkup,
  createPromiseToastController,
  UNDO_TOAST_DURATION_MS,
  DEFAULT_TOAST_DURATION_MS,
} from '../src/components/chat/promise-toast.mjs';

test('Phase 3: V1StreamEventAdapter records honest per-step elapsed durations & zero partial-path fragments', () => {
  const store = new ChatTurnStore();
  const adapter = new V1StreamEventAdapter(store);
  const t0 = 1_700_000_000_000;

  adapter.beginTurn({
    turnId: 'turn-p3-1',
    legacyMode: 'BUILD',
    model: { id: 'qwen2.5-coder:7b', provider: 'lmstudio' },
    prompt: 'Build a pricing page',
    startedAt: t0,
  });

  // Stream incomplete path fragments — must NOT emit steps
  adapter.ingestChunk('turn-p3-1', { fullText: '### FILE: src', now: t0 + 500 });
  adapter.ingestChunk('turn-p3-1', { fullText: '### FILE: src/App', now: t0 + 1000 });
  let steps = store.getLatestAttempt('turn-p3-1').events.filter((e) => e.type === CHAT_EVENT_TYPES.STEP);
  assert.equal(steps.some((s) => /Writing src($|\/App$)/.test(s.label)), false);

  // Complete first file header
  adapter.ingestChunk('turn-p3-1', {
    fullText: '### FILE: src/App.jsx\n```jsx\nexport default function App() { return <main/>; }\n```\n',
    now: t0 + 2000,
  });
  // Complete second file header 1800ms later -> first step records real durationMs
  adapter.ingestChunk('turn-p3-1', {
    fullText:
      '### FILE: src/App.jsx\n```jsx\nexport default function App() { return <main/>; }\n```\n' +
      '### FILE: src/styles.css\n```css\nbody { margin: 0; }\n```\n',
    now: t0 + 3800,
  });

  adapter.completeTurn('turn-p3-1', {
    fileDiffs: [
      { path: 'src/App.jsx', added: 12, removed: 2 },
      { path: 'src/styles.css', added: 5, removed: 0 },
    ],
    checkpoint: { id: 'cp-1', label: 'Checkpoint saved' },
    now: t0 + 5000,
  });

  steps = store.getLatestAttempt('turn-p3-1').events.filter((e) => e.type === CHAT_EVENT_TYPES.STEP);
  const appStep = steps.find((s) => s.label === 'Wrote src/App.jsx');
  const cssStep = steps.find((s) => s.label === 'Wrote src/styles.css');
  assert.ok(appStep, 'expected completed src/App.jsx step');
  assert.equal(appStep.durationMs, 1800);
  assert.ok(cssStep, 'expected completed src/styles.css step');
  assert.equal(cssStep.durationMs, 1200);
});

test('Phase 3: live turn body enforces zero fake percentages, single animation budget, and collapsed 51k reasoning', () => {
  const store = new ChatTurnStore();
  const adapter = new V1StreamEventAdapter(store);
  const t0 = 1_700_000_100_000;

  adapter.beginTurn({
    turnId: 'turn-p3-51k',
    legacyMode: 'DEBUG',
    model: { id: 'deepseek-r1:14b', provider: 'ollama' },
    prompt: 'Fix header alignment',
    startedAt: t0,
  });

  const hugeReasoning = Array.from({ length: 850 }, (_, i) => `Reasoning line ${i + 1}: verifying layout constraints and token contrast.`).join('\n');
  assert.ok(hugeReasoning.length > 51_000, 'fixture reasoning must exceed 51k chars');

  adapter.ingestChunk('turn-p3-51k', {
    fullText: `<think>\n${hugeReasoning}\n</think>\n### FILE: src/Header.jsx\n\`\`\`jsx\nexport const Header = () => <header />;\n\`\`\`\n`,
    now: t0 + 1000,
  });
  adapter.ingestChunk('turn-p3-51k', {
    fullText: `<think>\n${hugeReasoning}\n</think>\n### FILE: src/Header.jsx\n\`\`\`jsx\nexport const Header = () => <header className="nav" />;\n\`\`\`\n`,
    now: t0 + 2500,
  });

  const turn = store.getTurn('turn-p3-51k');
  const headerHtml = renderTurnHeaderFromModel(turn, { now: t0 + 2500 });
  assert.match(headerHtml, /Working/);
  assert.match(headerHtml, /Fix/);
  assert.match(headerHtml, /deepseek-r1:14b/);
  assert.equal(headerHtml.includes('DEBUG'), false, 'must use canonical Fix mode, not DEBUG');

  const bodyHtml = renderLiveTurnInlineBody(turn, {
    uiState: {},
    reasoningStore: store.reasoningStore,
    now: t0 + 2500,
  });
  // Zero fake percentages
  assert.equal(/\b(33%|50%|94%)\b/.test(bodyHtml), false, 'must never render fake progress percentages');
  assert.equal(bodyHtml.includes('lovable-island-pct'), false);
  // Raw 51k reasoning is NOT dumped into default timeline DOM
  assert.equal(bodyHtml.includes('Reasoning line 850'), false, '51k reasoning must remain collapsed by default');
  assert.ok(bodyHtml.length < 10_000, 'default inline turn HTML should remain compact');
  // Single animation budget (writing active -> thinking shimmer off, step active)
  assert.match(bodyHtml, /data-single-anim="step"/);

  // Top-bar Status Island shows unified vocabulary + elapsed
  const islandHtml = renderTopbarStatusIslandHtml(turn, { now: t0 + 2500 });
  assert.match(islandHtml, /Working · Fix · 2\.5s/);
});

test('Phase 3: docked Inspector virtualizes 51k reasoning with search & exposes stack-free diagnostics', () => {
  const store = new ChatTurnStore();
  const adapter = new V1StreamEventAdapter(store);
  const t0 = 1_700_000_200_000;

  adapter.beginTurn({
    turnId: 'turn-p3-insp',
    legacyMode: 'BUILD',
    model: { id: 'qwen2.5-coder:7b', provider: 'lmstudio' },
    prompt: 'Build analytics dashboard',
    startedAt: t0,
  });
  const lines = Array.from({ length: 900 }, (_, i) =>
    i === 420 ? 'Line 421: UNIQUE_CONTRAST_TOKEN check passed' : `Line ${i + 1}: checking component hierarchy and responsive spacing`
  ).join('\n');
  adapter.ingestChunk('turn-p3-insp', {
    fullText: `<think>\n${lines}\n</think>\n### FILE: src/App.jsx\n\`\`\`jsx\nexport default function App(){return <div/>}\n\`\`\`\n`,
    now: t0 + 1500,
  });
  adapter.recordToolCall('turn-p3-insp', {
    id: 'tool-1',
    name: 'Compile Gate',
    summary: 'esbuild bundle verified',
    status: 'done',
    durationMs: 145,
    ts: t0 + 1700,
  });
  adapter.completeTurn('turn-p3-insp', {
    fileDiffs: [{ path: 'src/App.jsx', added: 24, removed: 4 }],
    checkpoint: { id: 'cp-9', label: 'Checkpoint saved' },
    now: t0 + 2000,
  });

  const turn = store.getTurn('turn-p3-insp');
  const html = renderDockedInspector(turn, {
    turns: store.turns,
    reasoningStore: store.reasoningStore,
    uiState: {
      inspectorReasoningOpen: new Set(['turn-p3-insp']),
      reasoningSearch: new Map([['turn-p3-insp', 'UNIQUE_CONTRAST_TOKEN']]),
      reasoningPage: new Map(),
    },
    diagnosticsText: store.formatTurnDiagnostics(turn),
    now: t0 + 2000,
  });

  assert.match(html, /Turn Inspector/);
  assert.match(html, /Compile Gate/);
  assert.match(html, /UNIQUE_CONTRAST_TOKEN/);
  assert.equal(html.includes('Line 899:'), false, 'virtualized search should only render matching slice');
  assert.match(html, /id="activityObservabilitySection"/);
  assert.match(html, /Back to Preview/);
});

test('Phase 3: Stopped turn renders calm single-line Resume footer & Promise Toast defaults to 8s Undo window', () => {
  const store = new ChatTurnStore();
  const adapter = new V1StreamEventAdapter(store);
  const t0 = 1_700_000_300_000;

  adapter.beginTurn({
    turnId: 'turn-p3-stop',
    legacyMode: 'BUILD',
    model: { id: 'qwen2.5-coder:7b', provider: 'lmstudio' },
    prompt: 'Build portfolio',
    startedAt: t0,
  });
  adapter.stopTurn('turn-p3-stop', { now: t0 + 3400 });

  const turn = store.getTurn('turn-p3-stop');
  assert.equal(turn.status, TURN_STATUSES.STOPPED);
  const html = renderLiveTurnInlineBody(turn, { uiState: {}, reasoningStore: store.reasoningStore, now: t0 + 3400 });
  assert.match(html, /Stopped at 3\.4s/);
  assert.match(html, /Resume/);
  assert.equal(html.includes('gen-error-card'), false);

  // Promise Toast 8s Undo contract
  const timeouts = [];
  const ctrl = createPromiseToastController(null, {
    setTimeoutFn: (fn, ms) => {
      timeouts.push({ fn, ms });
      return timeouts.length;
    },
    clearTimeoutFn: () => {},
  });
  ctrl.show({ message: 'Reverted src/App.jsx', tone: 'success', actionLabel: 'Undo' });
  assert.equal(timeouts[0].ms, UNDO_TOAST_DURATION_MS);

  ctrl.show({ message: 'Saved', tone: 'info' });
  assert.equal(timeouts[1].ms, DEFAULT_TOAST_DURATION_MS);

  const toastHtml = buildPromiseToastMarkup({ message: 'Generation stopped', tone: 'info', actionLabel: 'Resume' });
  assert.match(toastHtml, /data-pattern="FB-01"/);
  assert.match(toastHtml, /Resume/);
});

test('Phase 3: index.html retires preview-occluding overlay drawer and mounts docked Inspector + Status Island', () => {
  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  assert.equal(html.includes('id="agentActivityDrawer"'), false, 'overlay activity drawer must be retired');
  assert.ok(html.includes('id="btnViewInspector"'), 'docked Inspector tab button must exist');
  assert.ok(html.includes('id="viewport-inspector"'), 'docked Inspector tabpanel must exist');
  assert.ok(html.includes('id="wsStatusIsland"'), 'top-bar Status Island button must exist');
  assert.ok(html.includes('id="wfPromiseToastRoot"'), 'Promise Toast root must exist');
  // Preserve backwards-compat test contract for statusInfo
  assert.ok(html.includes('id="statusInfo"') && !html.includes('id="statusInfo">Ready<'));
});
