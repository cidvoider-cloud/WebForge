/**
 * WebForge Workspace Chat — Deterministic Fixture Library for /dev/chat Gallery (Phase 1)
 *
 * Covers every edge case required by the spec:
 *  1. empty                  — Fresh workspace empty state + starter chips
 *  2. long-brief             — 500-word structured build spec collapsed to Brief card
 *  3. working-local-6tps     — Slow local model (~6.2 tok/s) with Thinking + Steps + Queue
 *  4. 3-attempts-with-errors — 3 retries folded into ONE turn, single Inline Alert, 1 Retry
 *  5. 20-file-diff           — 20-file Diff Review with per-file Accept / Revert / Undo
 *  6. 51k-char-reasoning     — 51,110-char reasoning trace collapsed + virtualized Details search
 *  7. sub-agents             — Sub-agent lanes + web grounding sources
 *  8. offline-model          — Offline LM Studio Connect card with Reconnect & resume
 */

import {
  ChatTurnStore,
  BoundedReasoningStore,
  TURN_MODES,
  TURN_STATUSES,
  CHAT_EVENT_TYPES,
  ERROR_CODES,
} from './event-model.mjs';
import { V1StreamEventAdapter } from './v1-adapter.mjs';

const LONG_SPEC_TEXT = [
  '## Design Brief — Orbital Cloud Fleet Telemetry',
  'Brand: Orbital Cloud',
  'App Type: SaaS Observability Console',
  'UI Library: WebForge Token Kit',
  'Freedom Level: Balanced',
  '',
  'Overview:',
  'Build an operational fleet telemetry console for distributed edge nodes across North America, Europe, and Asia-Pacific. Operators monitor real-time cluster health, queue backlog, regional p95 latency, and deployment rollbacks from one calm screen without visual clutter.',
  '',
  'Key Sections & Requirements:',
  '1. Top navigation bar with workspace breadcrumb, region selector, and one primary deployment action.',
  '2. KPI strip showing Active Nodes, Global p95 Latency, Queue Depth, and 30-Day Uptime SLA with strict tabular numerals.',
  '3. Interactive cluster filter table with instant client-side search, region filter tabs, and status labels pairing icons with text for WCAG AA contrast.',
  '4. Slide-over node inspector showing recent deployments, memory headroom, and one-click rollback with undo toast confirmation.',
  '5. Full dark and light theme fidelity derived exclusively from semantic design tokens with zero hardcoded hex values and zero horizontal overflow at 375px mobile width.',
  '6. Pricing and quota panel documenting exact cluster limits, retention windows, and alert webhook throughput.',
  '7. Keyboard shortcuts for search focus, region switching, and refreshing live telemetry snapshots.',
  '8. Calm micro-interactions settled within 180ms using transform and opacity only, honoring prefers-reduced-motion.',
].join('\n');

export function build51kReasoningTrace() {
  const blocks = [];
  let len = 0;
  let step = 1;
  while (len < 51110) {
    const line = `[Step ${String(step).padStart(3, '0')}] Evaluating layout grid, token contrast ratio (target >= 4.5:1), responsive breakpoint 375px, and module imports for src/components/Section${(step % 8) + 1}.jsx — verifying zero circular deps and valid JSX syntax.`;
    blocks.push(line);
    len += line.length + 1;
    step += 1;
  }
  return blocks.join('\n').slice(0, 51110);
}

export function createGalleryFixtures() {
  const reasoningStore = new BoundedReasoningStore();
  const baseTime = 1764180000000;

  // 1. Empty workspace
  const emptyFixture = {
    id: 'empty',
    label: 'Empty workspace',
    description: 'Fresh project with structured Empty State and 4 starter suggestions.',
    kind: 'empty',
    emptyProps: {
      projectName: 'Orbital Cloud',
      summary: 'Start from a design brief, describe what you want to build, or pick a direction below.',
      starters: [
        { label: 'Build a SaaS landing page with pricing & FAQ', hint: 'Build' },
        { label: 'Create an interactive fleet telemetry dashboard', hint: 'Build' },
        { label: 'Draft an architecture plan before writing code', hint: 'Plan' },
        { label: 'Audit contrast and mobile overflow at 375px', hint: 'Fix' },
      ],
    },
    composerProps: {
      mode: 'build',
      modelLabel: 'qwen2.5-coder:7b · Low',
      skillsActive: 2,
      skillsTotal: 14,
      ctxPct: 8,
      isRunning: false,
      queue: [],
    },
  };

  // 2. Long structured brief (~500 words -> compact Brief card)
  const briefStore = new ChatTurnStore({ reasoningStore });
  const briefTurn = briefStore.createTurn({
    id: 'turn-brief-1',
    projectId: 'gallery',
    mode: TURN_MODES.BUILD,
    model: { id: 'qwen2.5-coder:14b', provider: 'lmstudio', effort: 'medium' },
    prompt: LONG_SPEC_TEXT,
    startedAt: baseTime,
  });
  briefStore.appendEvent(briefTurn.id, {
    type: CHAT_EVENT_TYPES.STEP,
    label: 'Assembled 6 verified sections',
    kind: 'assemble',
    status: 'done',
    durationMs: 42,
  });
  briefStore.appendEvent(briefTurn.id, {
    type: CHAT_EVENT_TYPES.STEP,
    label: 'Compiled preview with offline esbuild',
    kind: 'gate',
    status: 'done',
    durationMs: 95,
  });
  briefStore.appendEvent(briefTurn.id, {
    type: CHAT_EVENT_TYPES.FILE_EDIT,
    path: 'src/App.jsx',
    status: 'proposed',
    added: 84,
    removed: 12,
    hunks: [
      {
        header: '@@ -1,4 +1,6 @@',
        lines: [
          { kind: 'ctx', text: "import React from 'react';" },
          { kind: 'del', text: 'export default function App() { return <div>Starter</div>; }' },
          { kind: 'add', text: "import { FleetConsole } from './components/FleetConsole.jsx';" },
          { kind: 'add', text: 'export default function App() { return <FleetConsole />; }' },
        ],
      },
    ],
  });
  briefStore.appendEvent(briefTurn.id, {
    type: CHAT_EVENT_TYPES.CHECKPOINT,
    checkpointId: 'cp-brief-01',
    label: 'Checkpoint saved · Orbital Cloud v1',
    restorable: true,
  });
  briefStore.setTurnStatus(briefTurn.id, TURN_STATUSES.DONE, baseTime + 134000);

  // 3. Slow local model working at ~6.2 tok/s + Message Queue
  const localStore = new ChatTurnStore({ reasoningStore });
  const localTurn = localStore.createTurn({
    id: 'turn-local-6tps',
    projectId: 'gallery',
    mode: TURN_MODES.BUILD,
    model: { id: 'qwen2.5-coder:7b', provider: 'ollama', effort: 'low' },
    prompt: 'Add a keyboard-accessible region switcher and live p95 latency table to the dashboard.',
    startedAt: Date.now() - 48000,
  });
  reasoningStore.set('local-ref-1', 'Reviewing existing App.jsx layout and designing accessible tablist for North America, Europe, and APAC regions.');
  localStore.appendEvent(localTurn.id, {
    type: CHAT_EVENT_TYPES.THINKING,
    summary: 'Reviewing existing layout and designing accessible region tabs',
    charCount: 1420,
    estTokens: 374,
    durationMs: 11800,
    active: false,
    rawRef: 'local-ref-1',
  });
  localStore.appendEvent(localTurn.id, {
    type: CHAT_EVENT_TYPES.STEP,
    label: 'Prepared workspace context',
    kind: 'plan',
    status: 'done',
    durationMs: 28,
  });
  localStore.appendEvent(localTurn.id, {
    type: CHAT_EVENT_TYPES.STEP,
    label: 'Wrote src/components/RegionTabs.jsx',
    kind: 'write',
    status: 'done',
    durationMs: 19400,
  });
  localStore.appendEvent(localTurn.id, {
    type: CHAT_EVENT_TYPES.STEP,
    label: 'Writing src/components/LatencyTable.jsx',
    kind: 'write',
    status: 'running',
    durationMs: 16200,
  });
  localStore.appendEvent(localTurn.id, {
    type: CHAT_EVENT_TYPES.TOOL_CALL,
    name: 'esbuild gate',
    summary: 'Waiting for file block completion',
    status: 'running',
    durationMs: 0,
  });
  localStore.appendEvent(localTurn.id, {
    type: CHAT_EVENT_TYPES.USAGE,
    inTok: 4120,
    outTok: 312,
    tps: 6.2,
    ctxUsed: 4432,
    ctxMax: 8192,
  });
  localStore.enqueueMessage({ text: 'Also add a CSV export button to the latency table header' });
  localStore.enqueueMessage({ text: 'Switch accent token to warm amber in light mode' });

  // 4. 3 attempts folded into ONE turn with single Inline Alert & single Retry
  const retryStore = new ChatTurnStore({ reasoningStore });
  const retryAdapter = new V1StreamEventAdapter(retryStore);
  const retryTurn = retryAdapter.beginTurn({
    turnId: 'turn-retry-3',
    projectId: 'gallery',
    legacyMode: 'BUILD',
    model: { id: 'qwen2.5-coder:7b', provider: 'lmstudio', effort: 'low' },
    prompt: 'Build an invoice tracker with PDF preview and overdue status reminders.',
    startedAt: baseTime,
  });
  retryAdapter.failTurn(
    retryTurn.id,
    new Error('Model response did not contain complete ### FILE: or <wf-write> blocks.\n    at parseStream (file:///app/studio.mjs:3674:17)'),
    { now: baseTime + 24000 }
  );
  retryAdapter.beginRetry(retryTurn.id, { startedAt: baseTime + 26000 });
  retryAdapter.failTurn(
    retryTurn.id,
    new Error('Model response did not contain complete ### FILE: or <wf-write> blocks.'),
    { now: baseTime + 52000 }
  );
  retryAdapter.beginRetry(retryTurn.id, { startedAt: baseTime + 54000 });
  retryAdapter.failTurn(
    retryTurn.id,
    new Error('Model response did not contain complete ### FILE: or <wf-write> blocks.\n    at sendChatMessage (file:///app/studio.mjs:3674:11)'),
    { now: baseTime + 83000 }
  );

  // 5. 20-file Diff Review
  const diffStore = new ChatTurnStore({ reasoningStore });
  const diffTurn = diffStore.createTurn({
    id: 'turn-diff-20',
    projectId: 'gallery',
    mode: TURN_MODES.BUILD,
    model: { id: 'claude-sonnet-4', provider: 'openrouter', effort: 'medium' },
    prompt: 'Scaffold the full multi-page storefront with cart drawer, checkout validation, and design tokens.',
    startedAt: baseTime,
  });
  diffStore.appendEvent(diffTurn.id, {
    type: CHAT_EVENT_TYPES.STEP,
    label: 'Generated 20 files and passed offline esbuild gate',
    kind: 'gate',
    status: 'done',
    durationMs: 412,
  });
  const sampleFiles = [
    'src/App.jsx', 'src/main.jsx', 'src/styles/ui-tokens.css', 'src/index.css',
    'src/components/Navbar.jsx', 'src/components/Hero.jsx', 'src/components/ProductGrid.jsx',
    'src/components/ProductCard.jsx', 'src/components/CartDrawer.jsx', 'src/components/CartItem.jsx',
    'src/components/CategoryFilter.jsx', 'src/components/SearchBar.jsx', 'src/components/CheckoutForm.jsx',
    'src/components/OrderSummary.jsx', 'src/components/Footer.jsx', 'src/data/products.js',
    'src/data/categories.js', 'src/hooks/useCart.js', 'src/utils/currency.js', 'src/utils/validation.js',
  ];
  sampleFiles.forEach((p, idx) => {
    diffStore.appendEvent(diffTurn.id, {
      type: CHAT_EVENT_TYPES.FILE_EDIT,
      path: p,
      status: idx === 0 ? 'accepted' : 'proposed',
      added: 18 + (idx * 7) % 64,
      removed: idx % 4 === 0 ? 6 : 0,
      hunks: [
        {
          header: `@@ -1,3 +1,6 @@ ${p}`,
          lines: [
            { kind: 'ctx', text: `// Module: ${p}` },
            { kind: 'del', text: 'export const version = 1;' },
            { kind: 'add', text: 'export const version = 2;' },
            { kind: 'add', text: 'export const tokenSafe = true;' },
          ],
        },
      ],
    });
  });
  diffStore.appendEvent(diffTurn.id, {
    type: CHAT_EVENT_TYPES.CHECKPOINT,
    checkpointId: 'cp-diff-20',
    label: 'Checkpoint saved · 20 files verified',
    restorable: true,
  });
  diffStore.setTurnStatus(diffTurn.id, TURN_STATUSES.DONE, baseTime + 41000);

  // 6. 51,110-char Reasoning Trace (collapsed by default, virtualized on expand)
  const reasonStore = new ChatTurnStore({ reasoningStore });
  const raw51k = build51kReasoningTrace();
  reasoningStore.set('trace-51k', raw51k);
  const reasonTurn = reasonStore.createTurn({
    id: 'turn-51k-reason',
    projectId: 'gallery',
    mode: TURN_MODES.FIX,
    model: { id: 'deepseek-r1:14b', provider: 'ollama', effort: 'high' },
    prompt: 'Fix the white-on-white contrast issue on the pricing card and verify 375px mobile overflow.',
    startedAt: baseTime,
  });
  reasonStore.appendEvent(reasonTurn.id, {
    type: CHAT_EVENT_TYPES.THINKING,
    summary: 'Audited contrast tokens across 8 sections and verified 375px mobile width',
    charCount: raw51k.length,
    estTokens: Math.ceil(raw51k.length / 3.8),
    durationMs: 92400,
    active: false,
    rawRef: 'trace-51k',
  });
  reasonStore.appendEvent(reasonTurn.id, {
    type: CHAT_EVENT_TYPES.STEP,
    label: 'Patched token contrast in src/styles/ui-tokens.css',
    kind: 'repair',
    status: 'done',
    durationMs: 120,
  });
  reasonStore.appendEvent(reasonTurn.id, {
    type: CHAT_EVENT_TYPES.TOOL_CALL,
    name: 'QA contrast & 375px probe',
    summary: 'PASS · 7.4:1 min contrast · +0px overflow',
    status: 'done',
    durationMs: 380,
  });
  reasonStore.appendEvent(reasonTurn.id, {
    type: CHAT_EVENT_TYPES.CHECKPOINT,
    checkpointId: 'cp-51k-green',
    label: 'Checkpoint saved · QA passed',
    restorable: true,
  });
  reasonStore.setTurnStatus(reasonTurn.id, TURN_STATUSES.DONE, baseTime + 96000);

  // 7. Sub-Agents + Web Grounding Sources (AI-22 + AI-17)
  const subStore = new ChatTurnStore({ reasoningStore });
  const subTurn = subStore.createTurn({
    id: 'turn-subagents',
    projectId: 'gallery',
    mode: TURN_MODES.BUILD,
    model: { id: 'gpt-4.1', provider: 'openai', effort: 'medium' },
    prompt: 'Build a clean developer documentation hub using the latest Tailwind v4 token conventions.',
    startedAt: baseTime,
  });
  subStore.appendEvent(subTurn.id, {
    type: CHAT_EVENT_TYPES.SUB_AGENT,
    id: 'lane-tokens',
    role: 'Design Tokens Lane',
    status: 'done',
    targetPaths: ['src/styles/ui-tokens.css'],
    durationMs: 3200,
    detail: 'Emitted light/dark CSS variables and tabular numeral rules',
    mode: 'Parallel · 2 lanes',
  });
  subStore.appendEvent(subTurn.id, {
    type: CHAT_EVENT_TYPES.SUB_AGENT,
    id: 'lane-shell',
    role: 'Navigation & Docs Shell',
    status: 'done',
    targetPaths: ['src/App.jsx', 'src/components/Sidebar.jsx'],
    durationMs: 5400,
    detail: 'Built keyboard-accessible sidebar and sticky TOC',
    mode: 'Parallel · 2 lanes',
  });
  subStore.appendEvent(subTurn.id, {
    type: CHAT_EVENT_TYPES.WEB_SOURCE,
    title: 'Tailwind CSS v4 Theme Variables Documentation',
    url: 'https://tailwindcss.com/docs/theme',
    snippet: 'Define design tokens with @theme and @custom-variant dark so every semantic color pairs cleanly across light and dark surfaces.',
    engine: 'DuckDuckGo',
  });
  subStore.appendEvent(subTurn.id, {
    type: CHAT_EVENT_TYPES.WEB_SOURCE,
    title: 'WCAG 2.1 Contrast (Minimum) Understanding',
    url: 'https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html',
    snippet: 'Normal text requires a contrast ratio of at least 4.5:1 against its background surface; large text and UI components require 3:1.',
    engine: 'DuckDuckGo',
  });
  subStore.appendEvent(subTurn.id, {
    type: CHAT_EVENT_TYPES.STEP,
    label: 'Merged 2 sub-agent contracts & passed compile gate',
    kind: 'commit',
    status: 'done',
    durationMs: 145,
  });
  subStore.setTurnStatus(subTurn.id, TURN_STATUSES.DONE, baseTime + 9400);

  // 8. Offline Model / Connect Card
  const offlineStore = new ChatTurnStore({ reasoningStore });
  const offlineTurn = offlineStore.createTurn({
    id: 'turn-offline-lm',
    projectId: 'gallery',
    mode: TURN_MODES.BUILD,
    model: { id: 'qwen2.5-coder:7b', provider: 'lmstudio', effort: 'low' },
    prompt: 'Add an interactive filterable changelog section.',
    startedAt: baseTime,
  });
  offlineStore.appendEvent(offlineTurn.id, {
    type: CHAT_EVENT_TYPES.ERROR,
    code: ERROR_CODES.LOCAL_RUNTIME_OFFLINE,
    humanMessage: 'Cannot reach LM Studio at http://localhost:1234. Start the local server and try again.',
    diagnostics: [{ code: ERROR_CODES.LOCAL_RUNTIME_OFFLINE, message: 'http://localhost:1234/v1/chat/completions' }],
    recoverable: true,
    actions: [
      { id: 'connect_provider', label: 'Reconnect & resume', primary: true },
      { id: 'stronger_model', label: 'Switch model' },
    ],
  });
  offlineStore.setTurnStatus(offlineTurn.id, TURN_STATUSES.FAILED, baseTime + 1200);

  return {
    reasoningStore,
    fixtures: [
      emptyFixture,
      {
        id: 'long-brief',
        label: 'Long Brief (~500w)',
        description: 'Structured 500-word spec collapsed to a compact Brief card with expand toggle.',
        kind: 'turn',
        store: briefStore,
        turnId: briefTurn.id,
      },
      {
        id: 'working-local-6tps',
        label: 'Local Model (6.2 tok/s)',
        description: 'Live Working turn with real tok/s, complete-only steps, Status Island, and Message Queue.',
        kind: 'turn',
        store: localStore,
        turnId: localTurn.id,
        showComposer: true,
        composerProps: {
          mode: 'build',
          modelLabel: 'qwen2.5-coder:7b · Low',
          skillsActive: 2,
          skillsTotal: 14,
          ctxPct: 54,
          isRunning: true,
          queue: localStore.queue,
        },
      },
      {
        id: '3-attempts-with-errors',
        label: '3 Attempts + Single Alert',
        description: 'Three failed attempts folded into one Turn: single Inline Alert, Retry appears once, zero stack frames.',
        kind: 'turn',
        store: retryStore,
        turnId: retryTurn.id,
      },
      {
        id: '20-file-diff',
        label: '20-File Diff Review',
        description: '20 edited files with expandable unified hunks, Accept/Revert/Undo, and checkpoint restore.',
        kind: 'turn',
        store: diffStore,
        turnId: diffTurn.id,
      },
      {
        id: '51k-char-reasoning',
        label: '51k-Char Reasoning',
        description: '51,110-char reasoning trace collapsed by default with virtualized search & paging on Details.',
        kind: 'turn',
        store: reasonStore,
        turnId: reasonTurn.id,
      },
      {
        id: 'sub-agents',
        label: 'Sub-Agents & Sources',
        description: 'Multi-lane sub-agent progress and web grounding sources.',
        kind: 'turn',
        store: subStore,
        turnId: subTurn.id,
      },
      {
        id: 'offline-model',
        label: 'Offline Model (Connect)',
        description: 'Inline AI-09 Connect card when local runtime is offline or key is missing.',
        kind: 'turn',
        store: offlineStore,
        turnId: offlineTurn.id,
      },
    ],
  };
}
