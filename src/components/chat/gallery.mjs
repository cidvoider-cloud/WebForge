/**
 * WebForge Workspace Chat — /dev/chat Interactive Fixture Gallery (Phase 1)
 *
 * Mounts all 8 normalized fixtures + a live "Replay v1 Stream" simulator into a
 * width-controllable (360px / 420px / 560px) Dark/Light test bench.
 *
 * Architecture rule: Imports ONLY from `./wrappers.mjs`, `./fixtures.mjs`,
 * `./event-model.mjs`, and `./v1-adapter.mjs` — NEVER directly from `vendor/kokonut/`.
 */

import { createGalleryFixtures } from './fixtures.mjs';
import {
  ChatTurnStore,
  TURN_STATUSES,
  CHAT_EVENT_TYPES,
} from './event-model.mjs';
import { V1StreamEventAdapter } from './v1-adapter.mjs';
import {
  escapeHtml,
  renderEmptyState,
  renderNormalizedTurn,
  renderComposerShell,
  renderStatusIsland,
  renderBranchBar,
  renderProjectMemoryPanel,
  renderToolApprovalCard,
} from './wrappers.mjs';
import {
  createInitialBranchState,
  forkConversationBranch,
  switchConversationBranch,
  listConversationBranches,
  addMemoryItem,
  toggleMemoryItem,
  removeMemoryItem,
  createToolApprovalSpec,
} from './advanced-agent.mjs';
import { attachHoldToConfirm } from './workspace-chat.mjs';

const REASONING_PAGE_SIZE = 30;
const TOAST_UNDO_MS = 8000;

export function mountChatGallery(rootEl) {
  if (!rootEl) return null;

  const { reasoningStore, fixtures } = createGalleryFixtures();

  // Live v1 Stream Replay fixture backed by V1StreamEventAdapter
  const replayStore = new ChatTurnStore({ reasoningStore });
  const replayAdapter = new V1StreamEventAdapter(replayStore);
  let replayTurnId = null;
  let replayTimerIds = [];
  let replayLog = [];

  const uiState = {
    theme: document.documentElement.getAttribute('data-theme') || 'dark',
    paneWidth: 420,
    filterId: 'all',
    expandedInputs: new Set(),
    expandedReasoning: new Set(),
    reasoningSearch: new Map(),
    reasoningPage: new Map(),
    expandedSteps: new Set(),
    expandedTools: new Set(),
    expandedDiffs: new Set(),
    expandedAllFiles: new Set(),
    collapsedLanes: new Set(),
    activeCitations: new Map([['turn-subagents', 1]]),
    toast: null,
  };

  // Phase 8 interactive gallery workbench state (AI-21 Branches, AI-26 Memory, AI-06/BT-05 Hold-to-Confirm)
  let p8BranchState = forkConversationBranch(
    createInitialBranchState({ checkpointId: 'cp-main-1' }),
    { name: 'warm-editorial', checkpointId: 'cp-main-1', checkpointLabel: 'Hero v1' }
  ).state;
  let p8MemoryItems = [
    { id: 'm1', category: 'brand', text: 'Orbital Cloud — calm distributed telemetry console', enabled: true },
    { id: 'm2', category: 'palette', text: 'Neutral slate surfaces with crisp 4.5:1 AA contrast', enabled: true },
    { id: 'm3', category: 'locked', text: 'Zero horizontal overflow at 375px mobile width', enabled: true },
  ];
  let p8HoldDestroy = null;
  let p8ApprovalConfirmed = false;

  let toastTimer = null;

  function showUndoToast({ message, onUndo = null }) {
    if (toastTimer) clearTimeout(toastTimer);
    uiState.toast = { message, onUndo };
    renderToast();
    toastTimer = setTimeout(() => {
      uiState.toast = null;
      renderToast();
    }, TOAST_UNDO_MS);
  }

  function clearReplayTimers() {
    for (const id of replayTimerIds) clearTimeout(id);
    replayTimerIds = [];
  }

  function findStoreAndTurn(turnId) {
    if (replayTurnId && turnId === replayTurnId) {
      return { store: replayStore, turn: replayStore.getTurn(turnId) };
    }
    for (const fx of fixtures) {
      if (fx.store && fx.turnId === turnId) {
        return { store: fx.store, turn: fx.store.getTurn(turnId) };
      }
    }
    return { store: null, turn: null };
  }

  function startReplaySimulation() {
    clearReplayTimers();
    replayStore.turns = [];
    replayLog = [];
    const baseNow = Date.now();
    const turn = replayAdapter.beginTurn({
      turnId: `turn-replay-${Date.now().toString(36)}`,
      projectId: 'gallery-replay',
      legacyMode: 'BUILD',
      model: { id: 'qwen2.5-coder:7b', provider: 'ollama', effort: 'low' },
      prompt: 'Add a responsive pricing toggle with annual savings.',
      ctxUsed: 3200,
      ctxMax: 8192,
      startedAt: baseNow,
    });
    replayTurnId = turn.id;
    replayLog.push('0.0s · Started Attempt 1 (Mode: Build)');
    render();

    const schedule = [
      {
        delay: 120,
        run: () => {
          replayAdapter.ingestChunk(turn.id, {
            fullText: '<think>Evaluating monthly vs annual billing toggle state and accessible aria-pressed button markup.</think>\n### FILE: src',
            now: baseNow + 900,
          });
          replayLog.push('0.9s · Streamed partial "### FILE: src" -> 0 partial steps emitted');
          render();
        },
      },
      {
        delay: 260,
        run: () => {
          replayAdapter.ingestChunk(turn.id, {
            fullText: '<think>Evaluating monthly vs annual billing toggle state and accessible aria-pressed button markup.</think>\n### FILE: src/App',
            now: baseNow + 1800,
          });
          replayLog.push('1.8s · Streamed partial "### FILE: src/App" -> 0 partial steps emitted');
          render();
        },
      },
      {
        delay: 420,
        run: () => {
          replayAdapter.failTurn(
            turn.id,
            new Error('Model response did not contain complete ### FILE: or <wf-write> blocks.\n    at parseStream (file:///app/studio.mjs:3674:17)'),
            { now: baseNow + 2600 }
          );
          replayLog.push('2.6s · Attempt 1 failed -> normalized Inline Alert (0 stack frames)');
          render();
        },
      },
      {
        delay: 640,
        run: () => {
          replayAdapter.beginRetry(turn.id, { startedAt: baseNow + 3100, ctxUsed: 3420, ctxMax: 8192 });
          replayLog.push('3.1s · Started Attempt 2 (folded into same Turn; old error cleared)');
          render();
        },
      },
      {
        delay: 820,
        run: () => {
          replayAdapter.ingestChunk(turn.id, {
            fullText:
              '<think>Writing clean complete PricingToggle module with tabular numerals.</think>\n### FILE: src/App.jsx\nexport default function App() { return <main>Pricing</main>; }\n',
            now: baseNow + 4400,
          });
          replayLog.push('4.4s · Complete header "### FILE: src/App.jsx\\n" -> 1 clean step emitted');
          render();
        },
      },
      {
        delay: 1050,
        run: () => {
          replayAdapter.recordToolCall(turn.id, {
            id: 'tool-esbuild',
            name: 'esbuild compile gate',
            summary: 'PASS · 0 errors',
            status: 'done',
            durationMs: 68,
            ts: baseNow + 5200,
          });
          replayAdapter.completeTurn(turn.id, {
            fileDiffs: [
              {
                path: 'src/App.jsx',
                added: 18,
                removed: 2,
                hunks: [
                  {
                    header: '@@ -1,2 +1,4 @@ src/App.jsx',
                    lines: [
                      { kind: 'del', text: 'export default function App() { return <div>Old</div>; }' },
                      { kind: 'add', text: 'export default function App() { return <main>Pricing</main>; }' },
                    ],
                  },
                ],
              },
            ],
            checkpoint: { id: 'cp-replay-1', label: 'Checkpoint saved · Pricing toggle' },
            now: baseNow + 5400,
          });
          replayLog.push('5.4s · Done · 2 attempts folded into 1 Turn');
          render();
        },
      },
    ];

    for (const step of schedule) {
      replayTimerIds.push(setTimeout(step.run, step.delay));
    }
  }

  function renderToast() {
    let el = document.getElementById('wf-gallery-toast-slot');
    if (!el) {
      el = document.createElement('div');
      el.id = 'wf-gallery-toast-slot';
      document.body.appendChild(el);
    }
    if (!uiState.toast) {
      el.innerHTML = '';
      return;
    }
    el.innerHTML = `
      <div class="wf-promise-toast" role="status" aria-live="polite" data-pattern="FB-01">
        <span>${escapeHtml(uiState.toast.message)}</span>
        ${
          uiState.toast.onUndo
            ? `<button type="button" class="wf-btn wf-btn-xs wf-btn-primary" data-gallery-action="toast-undo">Undo</button>`
            : ''
        }
        <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-gallery-action="toast-dismiss" aria-label="Dismiss notification">×</button>
      </div>
    `;
  }

  function renderFixtureCard(fx) {
    let bodyHtml = '';
    let islandHtml = '';

    if (fx.kind === 'empty') {
      bodyHtml = `
        ${renderEmptyState(fx.emptyProps)}
        ${renderComposerShell(fx.composerProps)}
      `;
    } else {
      const turn = fx.store.getTurn(fx.turnId);
      const isRunning = turn && (turn.status === TURN_STATUSES.THINKING || turn.status === TURN_STATUSES.WORKING);
      if (isRunning) {
        islandHtml = renderStatusIsland(turn);
      }
      bodyHtml = `
        ${renderNormalizedTurn(turn, uiState, reasoningStore)}
        ${
          fx.showComposer
            ? renderComposerShell({
                ...fx.composerProps,
                queue: fx.store.queue,
              })
            : ''
        }
      `;
    }

    return `
      <section class="wf-gallery-card" data-fixture-id="${escapeHtml(fx.id)}">
        <div class="wf-gallery-card-head">
          <h2 class="wf-gallery-card-title">
            <span>${escapeHtml(fx.label)}</span>
            ${islandHtml}
          </h2>
          <p class="wf-gallery-card-desc">${escapeHtml(fx.description)}</p>
        </div>
        <div class="wf-gallery-frame wf-chat-root">
          ${bodyHtml}
        </div>
      </section>
    `;
  }

  function renderReplayCard() {
    const turn = replayTurnId ? replayStore.getTurn(replayTurnId) : null;
    const steps = turn
      ? (replayStore.getLatestAttempt(turn)?.events || []).filter((e) => e.type === CHAT_EVENT_TYPES.STEP)
      : [];
    const partialCount = steps.filter((s) => /Writing src(?:\/App)?$/.test(s.label)).length;

    return `
      <section class="wf-gallery-card" data-fixture-id="v1-replay">
        <div class="wf-gallery-card-head">
          <h2 class="wf-gallery-card-title">
            <span>Live v1 Stream Replay</span>
            <span class="wf-starter-meta wf-tabular">Partial-path steps: ${partialCount}</span>
          </h2>
          <p class="wf-gallery-card-desc">Feeds partial path chunks, raw failure + stack frames, and retry folding through V1StreamEventAdapter.</p>
        </div>
        <div class="wf-gallery-frame wf-chat-root">
          ${
            turn
              ? renderNormalizedTurn(turn, uiState, reasoningStore)
              : `<div class="wf-empty-state" style="padding:16px 4px">
                   <p class="wf-empty-copy">Click <strong>Replay v1 Stream</strong> in the toolbar to simulate partial headers, error folding, and completion.</p>
                 </div>`
          }
          ${
            replayLog.length
              ? `<div class="wf-gallery-replay-log" aria-label="Replay adapter event log">
                   ${replayLog.map((line) => `<div>${escapeHtml(line)}</div>`).join('')}
                 </div>`
              : ''
          }
        </div>
      </section>
    `;
  }

  function renderPhase8WorkbenchCard() {
    const branches = listConversationBranches(p8BranchState);
    const approvalSpec = createToolApprovalSpec({
      id: 'gallery-reset',
      title: 'Reset Workspace Files',
      toolName: 'VFS Reset',
      riskLevel: 'destructive',
      summary: 'Replace workspace files with starter boilerplate after saving an automatic restore checkpoint.',
      impactItems: ['Replaces 12 workspace files', 'Creates automatic restore snapshot first'],
      confirmLabel: p8ApprovalConfirmed ? 'Confirmed ✓' : 'Hold to reset',
      cancelLabel: 'Reset demo',
    });

    return `
      <section class="wf-gallery-card" data-fixture-id="advanced-agent">
        <div class="wf-gallery-card-head">
          <h2 class="wf-gallery-card-title">
            <span>Phase 8 · Branches, Memory &amp; Tool Approval</span>
            <span class="wf-starter-meta wf-tabular">AI-21 · AI-26 · AI-06 · BT-05</span>
          </h2>
          <p class="wf-gallery-card-desc">Checkpoint-anchored conversation branches, editable project memory rules, and Hold-to-Confirm approval gate.</p>
        </div>
        <div class="wf-gallery-frame wf-chat-root" style="display:flex;flex-direction:column;gap:14px">
          ${renderBranchBar(branches, { compact: true })}
          ${renderProjectMemoryPanel(p8MemoryItems, { selectedCategory: 'locked', hasBrief: false })}
          ${renderToolApprovalCard(approvalSpec, { inline: true })}
        </div>
      </section>
    `;
  }

  function render() {
    document.documentElement.setAttribute('data-theme', uiState.theme);
    const activeFixtures =
      uiState.filterId === 'all'
        ? fixtures
        : fixtures.filter((f) => f.id === uiState.filterId);

    const isSingle = uiState.filterId !== 'all';

    // Preserve active search input focus and cursor if user is typing in reasoning search
    const activeEl = document.activeElement;
    const preserveSearch =
      activeEl?.getAttribute?.('data-chat-input') === 'reasoning-search'
        ? {
            turnId: activeEl.getAttribute('data-turn-id'),
            start: activeEl.selectionStart,
            end: activeEl.selectionEnd,
          }
        : null;

    rootEl.innerHTML = `
      <header class="wf-gallery-topbar">
        <div class="wf-gallery-brand">
          <h1 class="wf-gallery-title">WebForge Chat UX Gallery</h1>
          <span class="wf-gallery-sub wf-tabular">Phases 1–9 · ${fixtures.length + 2} Interactive Fixtures · ${uiState.paneWidth}px pane</span>
        </div>
        <div class="wf-gallery-controls">
          <label for="wf-fixture-filter" class="wf-gallery-sub">Fixture</label>
          <select id="wf-fixture-filter" class="wf-gallery-select" data-gallery-control="filter" aria-label="Filter gallery fixture">
            <option value="all" ${uiState.filterId === 'all' ? 'selected' : ''}>All ${fixtures.length + 2} fixtures</option>
            ${fixtures
              .map(
                (f) => `<option value="${escapeHtml(f.id)}" ${uiState.filterId === f.id ? 'selected' : ''}>${escapeHtml(f.label)}</option>`
              )
              .join('')}
            <option value="v1-replay" ${uiState.filterId === 'v1-replay' ? 'selected' : ''}>Live v1 Stream Replay</option>
            <option value="advanced-agent" ${uiState.filterId === 'advanced-agent' ? 'selected' : ''}>Phase 8 · Advanced Agent UX</option>
          </select>

          <div class="wf-seg-switch" role="group" aria-label="Chat pane width">
            ${[360, 420, 560]
              .map(
                (w) => `<button type="button" class="wf-seg-btn wf-tabular ${uiState.paneWidth === w ? 'is-active' : ''}" data-gallery-action="set-width" data-width="${w}" aria-pressed="${uiState.paneWidth === w ? 'true' : 'false'}">${w}px</button>`
              )
              .join('')}
          </div>

          <div class="wf-seg-switch" role="group" aria-label="Color theme">
            <button type="button" class="wf-seg-btn ${uiState.theme === 'dark' ? 'is-active' : ''}" data-gallery-action="set-theme" data-theme-value="dark" aria-pressed="${uiState.theme === 'dark' ? 'true' : 'false'}">Dark</button>
            <button type="button" class="wf-seg-btn ${uiState.theme === 'light' ? 'is-active' : ''}" data-gallery-action="set-theme" data-theme-value="light" aria-pressed="${uiState.theme === 'light' ? 'true' : 'false'}">Light</button>
          </div>

          <button type="button" class="wf-btn wf-btn-primary" data-gallery-action="replay-v1">Replay v1 Stream</button>
        </div>
      </header>

      <main class="wf-gallery-main ${isSingle ? 'is-single' : ''}" style="--gallery-pane-width:${uiState.paneWidth}px">
        ${
          uiState.filterId === 'v1-replay'
            ? renderReplayCard()
            : uiState.filterId === 'advanced-agent'
              ? renderPhase8WorkbenchCard()
              : activeFixtures.map(renderFixtureCard).join('')
        }
        ${uiState.filterId === 'all' ? renderReplayCard() + renderPhase8WorkbenchCard() : ''}
      </main>
    `;

    if (p8HoldDestroy) {
      p8HoldDestroy();
      p8HoldDestroy = null;
    }
    const holdBtn = rootEl.querySelector('#btnInlineHold-gallery-reset');
    const holdStatus = rootEl.querySelector('[data-hold-status="gallery-reset"]');
    if (holdBtn) {
      const ctrl = attachHoldToConfirm(holdBtn, {
        statusEl: holdStatus,
        onConfirm: () => {
          p8ApprovalConfirmed = true;
          showUndoToast({
            message: 'Tool approval confirmed via 1.2s Hold-to-Confirm',
            onUndo: () => {
              p8ApprovalConfirmed = false;
              render();
            },
          });
          render();
        },
      });
      p8HoldDestroy = () => ctrl.destroy();
    }

    if (preserveSearch?.turnId) {
      const nextInput = rootEl.querySelector(
        `input[data-chat-input="reasoning-search"][data-turn-id="${CSS.escape(preserveSearch.turnId)}"]`
      );
      if (nextInput) {
        nextInput.focus();
        try {
          nextInput.setSelectionRange(preserveSearch.start, preserveSearch.end);
        } catch {}
      }
    }
    renderToast();
  }

  // Event delegation for gallery controls + interactive chat actions
  document.addEventListener('click', (e) => {
    const galleryBtn = e.target.closest?.('[data-gallery-action]');
    if (galleryBtn) {
      const action = galleryBtn.getAttribute('data-gallery-action');
      if (action === 'set-width') {
        uiState.paneWidth = Number(galleryBtn.getAttribute('data-width')) || 420;
        render();
      } else if (action === 'set-theme') {
        uiState.theme = galleryBtn.getAttribute('data-theme-value') === 'light' ? 'light' : 'dark';
        render();
      } else if (action === 'replay-v1') {
        startReplaySimulation();
      } else if (action === 'toast-undo') {
        const undoFn = uiState.toast?.onUndo;
        uiState.toast = null;
        if (toastTimer) clearTimeout(toastTimer);
        if (typeof undoFn === 'function') undoFn();
        render();
      } else if (action === 'toast-dismiss') {
        uiState.toast = null;
        if (toastTimer) clearTimeout(toastTimer);
        renderToast();
      }
      return;
    }

    const btn = e.target.closest?.('[data-chat-action]');
    if (!btn) return;

    const action = btn.getAttribute('data-chat-action');
    const turnId = btn.getAttribute('data-turn-id') || '';
    const eventId = btn.getAttribute('data-event-id') || '';
    const filePath = btn.getAttribute('data-file-path') || '';

    if (action === 'toggle-brief' || action === 'toggle-user-msg') {
      if (uiState.expandedInputs.has(eventId)) uiState.expandedInputs.delete(eventId);
      else uiState.expandedInputs.add(eventId);
      render();
      return;
    }

    if (action === 'toggle-reasoning') {
      if (uiState.expandedReasoning.has(turnId)) uiState.expandedReasoning.delete(turnId);
      else uiState.expandedReasoning.add(turnId);
      render();
      return;
    }

    if (action === 'reasoning-page') {
      const dir = btn.getAttribute('data-dir');
      const cur = uiState.reasoningPage.get(turnId) || 0;
      const next = dir === 'prev' ? Math.max(0, cur - REASONING_PAGE_SIZE) : cur + REASONING_PAGE_SIZE;
      uiState.reasoningPage.set(turnId, next);
      render();
      return;
    }

    if (action === 'copy-reasoning') {
      const rawRef = btn.getAttribute('data-raw-ref') || '';
      const trace = reasoningStore.get(rawRef);
      if (navigator.clipboard?.writeText && trace?.text) {
        navigator.clipboard.writeText(trace.text).catch(() => {});
      }
      showUndoToast({ message: `Copied ${Number(trace?.originalLength || 0).toLocaleString()} reasoning chars.` });
      return;
    }

    if (action === 'toggle-steps') {
      if (uiState.expandedSteps.has(turnId)) uiState.expandedSteps.delete(turnId);
      else uiState.expandedSteps.add(turnId);
      render();
      return;
    }

    if (action === 'toggle-tools') {
      if (uiState.expandedTools.has(turnId)) uiState.expandedTools.delete(turnId);
      else uiState.expandedTools.add(turnId);
      render();
      return;
    }

    if (action === 'toggle-diff') {
      const key = `${turnId}:${filePath}`;
      if (uiState.expandedDiffs.has(key)) uiState.expandedDiffs.delete(key);
      else uiState.expandedDiffs.add(key);
      render();
      return;
    }

    if (action === 'toggle-all-files') {
      if (uiState.expandedAllFiles.has(turnId)) uiState.expandedAllFiles.delete(turnId);
      else uiState.expandedAllFiles.add(turnId);
      render();
      return;
    }

    if (action === 'toggle-lanes') {
      if (uiState.collapsedLanes.has(turnId)) uiState.collapsedLanes.delete(turnId);
      else uiState.collapsedLanes.add(turnId);
      render();
      return;
    }

    if (action === 'toggle-citation') {
      const idx = Number(btn.getAttribute('data-cite-index'));
      if (uiState.activeCitations.get(turnId) === idx) uiState.activeCitations.delete(turnId);
      else if (Number.isFinite(idx)) uiState.activeCitations.set(turnId, idx);
      render();
      return;
    }

    if (action === 'close-citation') {
      uiState.activeCitations.delete(turnId);
      render();
      return;
    }

    if (action === 'file-accept' || action === 'file-reject' || action === 'file-undo') {
      const { store, turn } = findStoreAndTurn(turnId);
      if (!store || !turn) return;
      const latest = store.getLatestAttempt(turn);
      const edit = latest?.events.find((ev) => ev.type === CHAT_EVENT_TYPES.FILE_EDIT && ev.path === filePath);
      const prevStatus = edit?.status || 'proposed';
      const nextStatus = action === 'file-accept' ? 'accepted' : action === 'file-reject' ? 'reverted' : 'proposed';
      store.setFileEditStatus(turnId, filePath, nextStatus);
      render();
      if (action !== 'file-undo') {
        showUndoToast({
          message: `${action === 'file-accept' ? 'Accepted' : 'Reverted'} ${filePath}`,
          onUndo: () => {
            store.setFileEditStatus(turnId, filePath, prevStatus);
            render();
          },
        });
      }
      return;
    }

    if (action === 'files-accept-all') {
      const { store, turn } = findStoreAndTurn(turnId);
      if (!store || !turn) return;
      const latest = store.getLatestAttempt(turn);
      const proposed = (latest?.events || []).filter(
        (ev) => ev.type === CHAT_EVENT_TYPES.FILE_EDIT && (ev.status || 'proposed') === 'proposed'
      );
      if (!proposed.length) return;
      const snapshot = proposed.map((ev) => ({ path: ev.path, prevStatus: ev.status || 'proposed' }));
      for (const item of snapshot) {
        store.setFileEditStatus(turnId, item.path, 'accepted');
      }
      render();
      showUndoToast({
        message: `Accepted ${snapshot.length} file${snapshot.length === 1 ? '' : 's'}`,
        onUndo: () => {
          for (const item of snapshot) {
            store.setFileEditStatus(turnId, item.path, item.prevStatus);
          }
          render();
        },
      });
      return;
    }

    if (action === 'restore-checkpoint') {
      const cpId = btn.getAttribute('data-cp-id') || 'checkpoint';
      showUndoToast({
        message: `Restored ${cpId}`,
        onUndo: () => {
          showUndoToast({ message: `Undid restore of ${cpId}` });
        },
      });
      return;
    }

    if (action === 'rate-turn') {
      const rating = btn.getAttribute('data-rating');
      const { store, turn } = findStoreAndTurn(turnId);
      if (!store || !turn) return;
      store.setTurnRating(turnId, turn.rating === rating ? null : rating);
      render();
      return;
    }

    if (action === 'alert-action') {
      const alertAction = btn.getAttribute('data-alert-action');
      const { store, turn } = findStoreAndTurn(turnId);
      if (!store || !turn) return;
      if (alertAction === 'copy_diagnostics') {
        const report = store.formatTurnDiagnostics(turn);
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(report).catch(() => {});
        }
        showUndoToast({ message: 'Copied clean diagnostics report (zero stack frames).' });
      } else if (alertAction === 'retry') {
        store.startRetryAttempt(turnId, { startedAt: Date.now() });
        store.appendEvent(turnId, {
          type: CHAT_EVENT_TYPES.STEP,
          label: 'Retrying build inside existing turn',
          kind: 'plan',
          status: 'running',
        });
        render();
      } else {
        showUndoToast({ message: `Triggered action: ${alertAction}` });
      }
      return;
    }

    if (action === 'connect-resume') {
      const { store, turn } = findStoreAndTurn(turnId);
      if (!store || !turn) return;
      store.startRetryAttempt(turnId, { startedAt: Date.now() });
      store.appendEvent(turnId, {
        type: CHAT_EVENT_TYPES.STEP,
        label: 'Connected to LM Studio · Resuming turn',
        kind: 'plan',
        status: 'running',
      });
      render();
      return;
    }

    if (action === 'use-starter') {
      const idx = Number(btn.getAttribute('data-starter-index')) || 0;
      const starter = fixtures[0]?.emptyProps?.starters?.[idx];
      if (starter) {
        showUndoToast({ message: `Selected starter: "${starter.label}"` });
      }
      return;
    }

    if (action === 'queue-up' || action === 'queue-remove' || action === 'queue-send-now') {
      const qId = btn.getAttribute('data-queue-id') || '';
      const localFx = fixtures.find((f) => f.id === 'working-local-6tps');
      if (!localFx?.store) return;
      if (action === 'queue-up') localFx.store.moveQueuedMessage(qId, -1);
      if (action === 'queue-remove') {
        const removed = localFx.store.removeQueuedMessage(qId);
        if (removed) {
          showUndoToast({
            message: 'Removed queued message',
            onUndo: () => {
              localFx.store.enqueueMessage({ text: removed.text, mode: removed.mode });
              render();
            },
          });
        }
      }
      if (action === 'queue-send-now') {
        const removed = localFx.store.removeQueuedMessage(qId);
        if (removed) {
          showUndoToast({ message: `Promoted to send next: "${removed.text.slice(0, 42)}…"` });
        }
      }
      render();
    }
  });

  rootEl.addEventListener('click', (e) => {
    const branchBtn = e.target.closest?.('[data-branch-action]');
    if (branchBtn) {
      const act = branchBtn.getAttribute('data-branch-action');
      if (act === 'switch') {
        const res = switchConversationBranch(p8BranchState, branchBtn.getAttribute('data-branch-id') || '');
        if (res.ok) {
          p8BranchState = res.state;
          showUndoToast({
            message: `Switched to branch "${res.branch.name}"`,
            onUndo: () => {
              p8BranchState = switchConversationBranch(p8BranchState, res.previousBranchId).state;
              render();
            },
          });
          render();
        }
      } else if (act === 'fork-current') {
        const res = forkConversationBranch(p8BranchState, { checkpointId: 'cp-demo', checkpointLabel: 'Gallery snapshot' });
        p8BranchState = res.state;
        showUndoToast({ message: `Forked branch "${res.branch.name}"` });
        render();
      }
      return;
    }

    const memBtn = e.target.closest?.('[data-memory-action]');
    if (memBtn && memBtn.tagName === 'BUTTON') {
      const act = memBtn.getAttribute('data-memory-action');
      const id = memBtn.getAttribute('data-memory-id') || '';
      if (act === 'remove') {
        const res = removeMemoryItem(p8MemoryItems, id);
        if (res.ok) {
          p8MemoryItems = res.items;
          showUndoToast({
            message: 'Removed project memory rule',
            onUndo: () => {
              p8MemoryItems.splice(res.index, 0, res.removed);
              render();
            },
          });
          render();
        }
      }
      return;
    }

    const cancelApproval = e.target.closest?.('[data-approval-action="cancel"]');
    if (cancelApproval) {
      p8ApprovalConfirmed = false;
      render();
    }
  });

  rootEl.addEventListener('submit', (e) => {
    const form = e.target.closest?.('[data-memory-form="add"]');
    if (!form) return;
    e.preventDefault();
    const cat = form.querySelector('[name="category"]')?.value || 'locked';
    const input = form.querySelector('[name="text"]');
    const res = addMemoryItem(p8MemoryItems, { category: cat, text: input?.value || '' });
    if (res.ok) {
      p8MemoryItems = res.items;
      render();
    }
  });

  rootEl.addEventListener('change', (e) => {
    const sel = e.target.closest?.('[data-gallery-control="filter"]');
    if (sel) {
      uiState.filterId = sel.value || 'all';
      render();
      return;
    }
    const memToggle = e.target.closest?.('[data-memory-action="toggle"]');
    if (memToggle) {
      const id = memToggle.getAttribute('data-memory-id') || '';
      p8MemoryItems = toggleMemoryItem(p8MemoryItems, id, memToggle.checked).items;
      render();
    }
  });

  rootEl.addEventListener('input', (e) => {
    const inp = e.target.closest?.('[data-chat-input="reasoning-search"]');
    if (!inp) return;
    const turnId = inp.getAttribute('data-turn-id') || '';
    uiState.reasoningSearch.set(turnId, inp.value || '');
    uiState.reasoningPage.set(turnId, 0);
    render();
  });

  render();
  return { render, startReplaySimulation };
}

if (typeof document !== 'undefined') {
  const mountNode = document.getElementById('wf-chat-gallery-root');
  if (mountNode) {
    mountChatGallery(mountNode);
  }
}
