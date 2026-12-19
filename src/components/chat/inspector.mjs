/**
 * WebForge Workspace Chat — Phase 3 Live Turn Body & Docked Inspector Renderer
 *
 * Replaces the legacy preview-occluding Activity overlay drawer and fake-percentage
 * Lovable card with:
 *  - Unboxed inline live/completed assistant turn body (Thinking -> Steps -> Tool Calls -> Files -> Footer)
 *  - Unified 6-word status vocabulary (Queued, Thinking, Working, Done, Failed, Stopped)
 *  - Honest elapsed time & sliding-window tok/s (zero fake percentages)
 *  - Docked right-stage Inspector tab with virtualized 51k+ reasoning search, steps, tool calls,
 *    modified files, and stack-free diagnostics
 *
 * Architecture rule: Never imports from `vendor/kokonut/` directly.
 */

import {
  TURN_STATUSES,
  TURN_STATUS_LABELS,
  TURN_MODE_LABELS,
  CHAT_EVENT_TYPES,
  ERROR_CODES,
  formatDurationMs,
} from './event-model.mjs';
import {
  escapeHtml,
  renderThinkingBlock,
  renderStepsBlock,
  renderToolCallsBlock,
  renderDiffReviewBlock,
  renderSubAgentsAndSources,
  renderStatusIsland,
  renderBranchBar,
  renderProjectMemoryPanel,
} from './wrappers.mjs';
import { linkInlineCitationsInHtml } from './advanced-agent.mjs';
import { renderTurnRecoveryAlert } from './error-recovery.mjs';

export const INSPECTOR_REASONING_PAGE_SIZE = 40;
export const INLINE_REASONING_PAGE_SIZE = 24;

function extractTurnParts(turn) {
  const latestAttempt = turn?.attempts?.[turn.attempts.length - 1] || null;
  const firstAttempt = turn?.attempts?.[0] || null;
  const events = latestAttempt?.events || [];
  const inputEvent = firstAttempt?.events?.find(
    (e) => e.type === CHAT_EVENT_TYPES.USER_MESSAGE || e.type === CHAT_EVENT_TYPES.BRIEF
  );
  return {
    latestAttempt,
    inputEvent,
    thinking: events.find((e) => e.type === CHAT_EVENT_TYPES.THINKING) || null,
    steps: events.filter((e) => e.type === CHAT_EVENT_TYPES.STEP),
    toolCalls: events.filter((e) => e.type === CHAT_EVENT_TYPES.TOOL_CALL),
    fileEdits: events.filter((e) => e.type === CHAT_EVENT_TYPES.FILE_EDIT),
    subAgents: events.filter((e) => e.type === CHAT_EVENT_TYPES.SUB_AGENT),
    webSources: events.filter((e) => e.type === CHAT_EVENT_TYPES.WEB_SOURCE),
    checkpoint: events.find((e) => e.type === CHAT_EVENT_TYPES.CHECKPOINT) || null,
    usage: events.find((e) => e.type === CHAT_EVENT_TYPES.USAGE) || null,
    error: turn?.status === TURN_STATUSES.FAILED
      ? events.find((e) => e.type === CHAT_EVENT_TYPES.ERROR) || null
      : null,
  };
}

/**
 * Builds the canonical unboxed Assistant Turn header for a live/completed normalized Turn.
 * Displays: WebForge · Status · Mode · Model · Elapsed [· Attempt N]
 */
export function renderTurnHeaderFromModel(turn, { now = Date.now() } = {}) {
  if (!turn) return '';
  const elapsedMs = Math.max(0, (turn.endedAt || now) - turn.startedAt);
  const modeLabel = TURN_MODE_LABELS[turn.mode] || 'Build';
  const statusLabel = TURN_STATUS_LABELS[turn.status] || 'Working';
  const rawModelId = String(turn.model?.id || 'unconfigured').trim() || 'unconfigured';
  const customModelName = String(turn.model?.name || '').trim();
  const fullModelLabel = customModelName || rawModelId;
  const shortModelLabel = customModelName
    ? customModelName
    : (rawModelId.includes('/') ? rawModelId.split('/').pop() || rawModelId : rawModelId);

  const metaParts = [
    `<span class="wf-status-text" data-status="${escapeHtml(turn.status)}">${escapeHtml(statusLabel)}</span>`,
    `<span class="wf-turn-mode-label" data-mode="${escapeHtml(turn.mode)}">${escapeHtml(modeLabel)}</span>`,
    `<span class="wf-tabular" title="${escapeHtml(rawModelId)}">${escapeHtml(shortModelLabel)}</span>`,
    `<span class="wf-tabular" data-wf-turn-elapsed>${escapeHtml(formatDurationMs(elapsedMs))}</span>`,
  ];

  if (turn.attempts?.length > 1) {
    metaParts.push(`<span class="wf-tabular">Attempt ${turn.attempts.length}</span>`);
  }

  return `
    <header class="wf-assistant-head" data-turn-id="${escapeHtml(turn.id)}" data-status="${escapeHtml(turn.status)}">
      <span class="wf-assistant-avatar" aria-hidden="true">W</span>
      <span class="wf-assistant-brand">WebForge</span>
      ${metaParts.map((part) => `<span class="wf-meta-sep" aria-hidden="true">·</span>${part}`).join('')}
    </header>
  `;
}

/**
 * Renders the unboxed inline live/completed turn body inside `#chatMessages`.
 * Fixed vertical block order:
 *  Thinking (collapsed) -> Steps (complete-only) -> Tool calls -> Sub-agents & sources ->
 *  Compact file list (Phase 3; replaced by full Diff Review in Phase 6) -> Quiet footer actions.
 *
 * Guarantees:
 *  - Zero fake percentages
 *  - Max 1 animated element while active (Thinking shimmer OR active step marker)
 *  - Never dumps raw 51k reasoning into the default timeline view
 */
export function renderLiveTurnInlineBody(
  turn,
  {
    uiState = {},
    reasoningStore = null,
    now = Date.now(),
    proseHtml = '',
    skipKokonutActivity = false,
  } = {}
) {
  if (!turn) return '';
  const {
    thinking,
    steps,
    toolCalls,
    fileEdits,
    subAgents,
    webSources,
    checkpoint,
    usage,
    error,
  } = extractTurnParts(turn);

  const elapsedMs = Math.max(0, (turn.endedAt || now) - turn.startedAt);
  const isRunning = turn.status === TURN_STATUSES.THINKING || turn.status === TURN_STATUSES.WORKING;
  const isDone = turn.status === TURN_STATUSES.DONE;
  const isStopped = turn.status === TURN_STATUSES.STOPPED;

  // Single active animation budget: if Thinking is actively shimmering, steps stay static;
  // once writing steps begin (thinking.active === false), the active step carries the single indicator.
  const thinkingShimmers = Boolean(isRunning && thinking?.active);

  const showReasoning = Boolean(uiState.expandedReasoning?.has(turn.id));
  const searchQuery = uiState.reasoningSearch?.get(turn.id) || '';
  const pageOffset = uiState.reasoningPage?.get(turn.id) || 0;
  const reasoningSlice =
    showReasoning && thinking?.rawRef && reasoningStore
      ? reasoningStore.getSlice(thinking.rawRef, {
          startLine: pageOffset,
          lineCount: INLINE_REASONING_PAGE_SIZE,
          query: searchQuery,
        })
      : null;

  const stepsExpanded = Boolean(uiState.expandedSteps?.has(turn.id));
  const toolsExpanded = Boolean(uiState.expandedTools?.has(turn.id));
  const showAllFiles = Boolean(uiState.expandedAllFiles?.has(turn.id));

  // If no thinking or steps exist yet right as the request starts, show a calm single Working line
  const waitingLineHtml =
    isRunning && !thinking && steps.length === 0
      ? `<div class="wf-live-wait-row" data-status="thinking">
           <span class="wf-disclosure-label wf-shimmer-text">Thinking · Preparing response…</span>
           ${usage?.tps > 0 ? `<span class="wf-mono">${escapeHtml(`${usage.tps.toFixed(1)} tok/s`)}</span>` : ''}
         </div>`
      : '';

  const liveMetricsHtml =
    isRunning && (usage?.outTok > 0 || usage?.tps > 0)
      ? `<div class="wf-live-telemetry wf-tabular">
           <span>${escapeHtml(TURN_STATUS_LABELS[turn.status] || 'Working')}</span>
           <span class="wf-meta-sep" aria-hidden="true">·</span>
           <span>${escapeHtml(formatDurationMs(elapsedMs))}</span>
           ${usage?.tps > 0 ? `<span class="wf-meta-sep" aria-hidden="true">·</span><span>${escapeHtml(`${usage.tps.toFixed(1)} tok/s`)}</span>` : ''}
           ${usage?.outTok > 0 ? `<span class="wf-meta-sep" aria-hidden="true">·</span><span>${usage.outTok.toLocaleString()} tok</span>` : ''}
         </div>`
      : '';

  // Block 4: Inline Per-File Diff Review (AI-18 + BT-13) — streaming rows while running,
  // expandable unified hunks + Accept/Revert/Undo + Code/Diff links when done.
  const diffReviewHtml = fileEdits.length > 0
    ? renderDiffReviewBlock(fileEdits, {
        turnId: turn.id,
        expandedPaths: uiState.expandedDiffs || new Set(),
        showAllFiles,
        checkpointId: checkpoint?.checkpointId || 'latest',
        showStageLinks: true,
      })
    : '';

  const stoppedFooterHtml = isStopped
    ? `<div class="wf-turn-footer wf-stopped-footer">
         <span class="wf-tabular">Stopped at ${escapeHtml(formatDurationMs(elapsedMs))}.</span>
         <div class="wf-actions-row">
           <button type="button" class="wf-btn wf-btn-xs wf-btn-primary" data-chat-action="resume-stopped-turn" data-turn-id="${escapeHtml(turn.id)}">Resume</button>
           <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-open-activity-turn="${escapeHtml(turn.id)}">Inspector</button>
         </div>
       </div>`
    : '';

  const doneFooterHtml = isDone
    ? `<footer class="wf-turn-footer">
         <span>${checkpoint ? escapeHtml(checkpoint.label || 'Checkpoint saved') : 'Done'}</span>
         <div class="wf-actions-row">
           ${
             checkpoint?.restorable && checkpoint.checkpointId
               ? `<button type="button" class="wf-btn wf-btn-xs wf-checkpoint-chip" data-pattern="BT-13" data-chat-action="restore-checkpoint" data-turn-id="${escapeHtml(turn.id)}" data-cp-id="${escapeHtml(checkpoint.checkpointId)}" title="Instantly restore workspace to before this turn (8s Undo toast)">Restore checkpoint</button>`
               : ''
           }
           <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-pattern="AI-21" data-chat-action="fork-branch" data-turn-id="${escapeHtml(turn.id)}" data-cp-id="${escapeHtml(checkpoint?.checkpointId || '')}" title="Fork a conversation branch anchored to this turn's checkpoint">Fork</button>
           <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-open-activity-turn="${escapeHtml(turn.id)}">Inspector</button>
           <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-chat-action="rate-turn" data-rating="up" data-turn-id="${escapeHtml(turn.id)}" aria-pressed="${turn.rating === 'up' ? 'true' : 'false'}" aria-label="Mark response helpful">${turn.rating === 'up' ? 'Helpful ✓' : 'Helpful'}</button>
           <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-chat-action="rate-turn" data-rating="down" data-turn-id="${escapeHtml(turn.id)}" aria-pressed="${turn.rating === 'down' ? 'true' : 'false'}" aria-label="Mark response not helpful">${turn.rating === 'down' ? 'Not helpful ✓' : 'Not helpful'}</button>
         </div>
       </footer>`
    : '';

  const runningFooterHtml = isRunning
    ? `<div class="wf-turn-footer">
         ${liveMetricsHtml || '<span></span>'}
         <div class="wf-actions-row">
           <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-open-activity-turn="${escapeHtml(turn.id)}">Open Inspector</button>
         </div>
       </div>`
    : '';

  const isConnectFailure = Boolean(
    error &&
      (error.code === ERROR_CODES.NO_PROVIDER_KEY ||
        error.code === ERROR_CODES.LOCAL_RUNTIME_OFFLINE)
  );
  const recoveryAlertHtml =
    skipKokonutActivity && isConnectFailure ? '' : renderTurnRecoveryAlert(turn);
  const activeCitationIndex = uiState.activeCitations?.get(turn.id) ?? null;
  const linkedProse = proseHtml && webSources.length
    ? linkInlineCitationsInHtml(proseHtml, webSources, { turnId: turn.id, activeIndex: activeCitationIndex }).html
    : proseHtml;

  return `
    <div class="wf-live-turn-body" data-turn-id="${escapeHtml(turn.id)}" data-status="${escapeHtml(turn.status)}" data-single-anim="${thinkingShimmers ? 'thinking' : isRunning ? 'step' : 'none'}">
      ${skipKokonutActivity ? '' : waitingLineHtml}
      ${
        skipKokonutActivity
          ? ''
          : renderThinkingBlock(thinking, {
              turnId: turn.id,
              showDetails: showReasoning,
              reasoningSlice,
              searchQuery,
              allowAnimation: thinkingShimmers,
            })
      }
      ${
        skipKokonutActivity
          ? ''
          : renderStepsBlock(steps, {
              turnId: turn.id,
              turnStatus: turn.status,
              elapsedMs,
              fileCount: fileEdits.length,
              hasCheckpoint: Boolean(checkpoint),
              expanded: stepsExpanded,
            })
      }
      ${
        skipKokonutActivity
          ? ''
          : renderToolCallsBlock(toolCalls, {
              turnId: turn.id,
              turnStatus: turn.status,
              expanded: toolsExpanded,
            })
      }
      ${diffReviewHtml}
      ${renderSubAgentsAndSources(subAgents, webSources, {
        turnId: turn.id,
        lanesExpanded: !(uiState.collapsedLanes?.has(turn.id)),
        activeCitationIndex,
        allowStageLinks: true,
      })}
      ${linkedProse ? `<div class="ai-prose">${linkedProse}</div>` : ''}
      ${recoveryAlertHtml}
      ${runningFooterHtml}
      ${stoppedFooterHtml}
      ${doneFooterHtml}
    </div>
  `;
}

/**
 * Renders the top-bar Status Island (NV-09) button HTML for active or recently completed turns.
 */
export function renderTopbarStatusIslandHtml(turn, { now = Date.now() } = {}) {
  if (!turn) return '';
  const { usage } = extractTurnParts(turn);
  const elapsedMs = Math.max(0, (turn.endedAt || now) - turn.startedAt);
  const statusLabel = TURN_STATUS_LABELS[turn.status] || 'Working';
  const modeLabel = TURN_MODE_LABELS[turn.mode] || 'Build';
  const parts = [statusLabel, modeLabel, formatDurationMs(elapsedMs)];
  if ((turn.status === TURN_STATUSES.THINKING || turn.status === TURN_STATUSES.WORKING) && usage?.tps > 0) {
    parts.push(`${usage.tps.toFixed(1)} tok/s`);
  }
  return `
    <span class="wf-island-dot" data-status="${escapeHtml(turn.status)}" aria-hidden="true"></span>
    <span class="wf-tabular">${escapeHtml(parts.join(' · '))}</span>
  `;
}

/**
 * Renders the docked right-stage Inspector tab (`#viewport-inspector`).
 * Never covers `#previewFrameWrap` — sits cleanly as a sibling stage tab alongside Preview, Code, Diff.
 */
export function renderDockedInspector(
  turn,
  {
    turns = [],
    reasoningStore = null,
    uiState = {},
    diagnosticsText = '',
    legacyTurn = null,
    memoryItems = [],
    memoryEditingId = '',
    memorySelectedCategory = 'locked',
    hasProjectBrief = false,
    branches = [],
    now = Date.now(),
  } = {}
) {
  const memorySectionHtml = `
    <section class="wf-inspector-section" id="inspectorMemorySection" aria-label="Editable project memory">
      ${renderProjectMemoryPanel(memoryItems, {
        editingId: memoryEditingId,
        selectedCategory: memorySelectedCategory,
        hasBrief: hasProjectBrief,
      })}
    </section>
  `;

  const branchesSectionHtml =
    Array.isArray(branches) && branches.length
      ? `<section class="wf-inspector-section" id="inspectorBranchesSection" aria-label="Conversation branches">
           <div class="wf-inspector-section-head">
             <h3>Conversation Branches</h3>
             <span class="wf-tabular">${branches.length} branch${branches.length === 1 ? '' : 'es'}</span>
           </div>
           ${renderBranchBar(branches)}
         </section>`
      : '';

  if (!turn) {
    return `
      <div class="wf-inspector-shell wf-chat-root">
        <header class="wf-inspector-head">
          <div class="wf-inspector-title-group">
            <div class="wf-inspector-title-row">
              <h2 class="wf-inspector-title">Workspace Inspector</h2>
              <span class="wf-meta-sep" aria-hidden="true">·</span>
              <span class="wf-inspector-meta-text">Memory, branches &amp; turn telemetry</span>
            </div>
          </div>
          <div class="wf-actions-row">
            <button type="button" class="wf-btn wf-btn-xs" data-inspector-action="back-preview">Back to Preview</button>
          </div>
        </header>
        <div class="wf-inspector-body">
          ${memorySectionHtml}
          ${branchesSectionHtml}
          <section class="wf-inspector-section" aria-label="Turn activity">
            <div class="wf-inspector-section-head">
              <h3>Turn Activity</h3>
            </div>
            <p class="wf-inspector-muted">Run a build or select Inspector on any turn to inspect execution steps, sub-agent lanes, inline citations, searchable reasoning traces, and stack-free diagnostics — without covering your preview.</p>
          </section>
        </div>
      </div>
    `;
  }

  const {
    inputEvent,
    thinking,
    steps,
    toolCalls,
    fileEdits,
    subAgents,
    webSources,
    checkpoint,
    usage,
    error,
  } = extractTurnParts(turn);

  const elapsedMs = Math.max(0, (turn.endedAt || now) - turn.startedAt);
  const statusLabel = TURN_STATUS_LABELS[turn.status] || 'Working';
  const modeLabel = TURN_MODE_LABELS[turn.mode] || 'Build';
  const modelDisplay = String(turn.model?.name || turn.model?.id || 'unconfigured');
  const modelLabel = turn.model?.provider
    ? `${turn.model.provider} / ${modelDisplay}`
    : modelDisplay;

  const inspectorReasoningOpen = uiState.inspectorReasoningOpen?.has(turn.id) ?? Boolean(thinking);
  const searchQuery = uiState.reasoningSearch?.get(turn.id) || '';
  const pageOffset = uiState.reasoningPage?.get(turn.id) || 0;
  const reasoningSlice =
    thinking?.rawRef && reasoningStore
      ? reasoningStore.getSlice(thinking.rawRef, {
          startLine: pageOffset,
          lineCount: INSPECTOR_REASONING_PAGE_SIZE,
          query: searchQuery,
        })
      : null;

  const promptText = inputEvent?.rawText || inputEvent?.text || legacyTurn?.prompt || '';
  const rep = legacyTurn?.observabilityReport || null;
  const stageChipsHtml = rep?.stageTimings
    ? Object.entries(rep.stageTimings)
        .map(([st, ms]) => `<span class="wf-inspector-stage-chip wf-mono">${escapeHtml(st)} ${escapeHtml(String(ms))}ms</span>`)
        .join('')
    : '';

  const turnSwitcherHtml =
    Array.isArray(turns) && turns.length > 1
      ? `<div class="wf-inspector-select-wrap wf-kokonut-root" data-inspector-select-host="turn" data-active-turn-id="${escapeHtml(turn.id)}"></div>`
      : '';

  return `
    <div class="wf-inspector-shell wf-chat-root" data-turn-id="${escapeHtml(turn.id)}" data-status="${escapeHtml(turn.status)}">
      <header class="wf-inspector-head">
        <div class="wf-inspector-title-group">
          <div class="wf-inspector-title-row">
            <h2 class="wf-inspector-title">Turn Inspector</h2>
            <span class="wf-meta-sep" aria-hidden="true">·</span>
            <span class="wf-status-text" data-status="${escapeHtml(turn.status)}">${escapeHtml(statusLabel)}</span>
            <span class="wf-meta-sep" aria-hidden="true">·</span>
            <span class="wf-turn-mode-label">${escapeHtml(modeLabel)}</span>
            <span class="wf-meta-sep" aria-hidden="true">·</span>
            <span class="wf-tabular wf-inspector-meta-text">${escapeHtml(modelLabel)}</span>
            <span class="wf-meta-sep" aria-hidden="true">·</span>
            <span class="wf-tabular wf-inspector-meta-text">${escapeHtml(formatDurationMs(elapsedMs))}</span>
            ${usage?.tps > 0 ? `<span class="wf-meta-sep" aria-hidden="true">·</span><span class="wf-tabular wf-inspector-meta-text">${escapeHtml(`${usage.tps.toFixed(1)} tok/s`)}</span>` : ''}
          </div>
          ${promptText ? `<p class="wf-inspector-prompt">${escapeHtml(promptText.slice(0, 220))}${promptText.length > 220 ? '…' : ''}</p>` : ''}
        </div>
        <div class="wf-actions-row">
          ${turnSwitcherHtml}
          <button type="button" class="wf-btn wf-btn-xs" data-inspector-action="back-preview">Back to Preview</button>
        </div>
      </header>

      <div class="wf-inspector-body">
        <section class="wf-inspector-section" aria-label="Execution steps">
          <div class="wf-inspector-section-head">
            <h3>Execution Steps</h3>
            <span class="wf-tabular">${steps.length} step${steps.length === 1 ? '' : 's'}</span>
          </div>
          ${
            steps.length
              ? renderStepsBlock(steps, {
                  turnId: turn.id,
                  turnStatus: TURN_STATUSES.WORKING, // Always expanded inside docked Inspector
                  elapsedMs,
                  fileCount: fileEdits.length,
                  hasCheckpoint: Boolean(checkpoint),
                  expanded: true,
                })
              : `<p class="wf-inspector-muted">No completed steps recorded yet.</p>`
          }
        </section>

        ${
          toolCalls.length
            ? `<section class="wf-inspector-section" aria-label="Tool calls">
                 <div class="wf-inspector-section-head">
                   <h3>Tool Calls</h3>
                   <span class="wf-tabular">${toolCalls.length}</span>
                 </div>
                 ${renderToolCallsBlock(toolCalls, {
                   turnId: turn.id,
                   turnStatus: TURN_STATUSES.WORKING, // Expanded inside docked Inspector
                   expanded: true,
                 })}
               </section>`
            : ''
        }

        ${
          thinking
            ? `<section class="wf-inspector-section" aria-label="Reasoning trace">
                 <div class="wf-inspector-section-head">
                   <h3>Reasoning Trace</h3>
                   <span class="wf-tabular">${Number(thinking.charCount || 0).toLocaleString()} chars · ~${Number(thinking.estTokens || 0).toLocaleString()} tok</span>
                 </div>
                 ${renderThinkingBlock(thinking, {
                   turnId: turn.id,
                   showDetails: inspectorReasoningOpen,
                   reasoningSlice,
                   searchQuery,
                   allowAnimation: false,
                 })}
               </section>`
            : ''
        }

        ${
          subAgents.length || webSources.length
            ? `<section class="wf-inspector-section" aria-label="Sub-agents and grounding">
                 <div class="wf-inspector-section-head">
                   <h3>Sub-Agent Lanes &amp; Citations</h3>
                 </div>
                 ${renderSubAgentsAndSources(subAgents, webSources, {
                   turnId: turn.id,
                   executionMode: legacyTurn?.subAgentMode || '',
                   fallbackReason: legacyTurn?.subAgentFallback || '',
                   lanesExpanded: true,
                   activeCitationIndex: uiState.activeCitations?.get(turn.id) ?? (webSources.length ? 1 : null),
                   allowStageLinks: true,
                 })}
               </section>`
            : ''
        }

        ${memorySectionHtml}
        ${branchesSectionHtml}

        ${
          fileEdits.length
            ? `<section class="wf-inspector-section" aria-label="Modified files">
                 <div class="wf-inspector-section-head">
                   <h3>Modified Files &amp; Diff Review</h3>
                   <span class="wf-tabular">${fileEdits.length} file${fileEdits.length === 1 ? '' : 's'}</span>
                 </div>
                 ${renderDiffReviewBlock(fileEdits, {
                   turnId: turn.id,
                   expandedPaths: uiState.expandedDiffs || new Set(),
                   showAllFiles: true,
                   checkpointId: checkpoint?.checkpointId || 'latest',
                   showStageLinks: true,
                 })}
               </section>`
            : ''
        }

        ${
          legacyTurn?.blindAudit
            ? (() => {
                const ba = legacyTurn.blindAudit;
                const included = Array.isArray(ba.includedVfsPaths) ? ba.includedVfsPaths : [];
                const omitted = Array.isArray(ba.omittedVfsPaths) ? ba.omittedVfsPaths : [];
                const injected = Array.isArray(ba.injectedLibraryComponents) ? ba.injectedLibraryComponents : [];
                const warnings = Array.isArray(ba.auditWarnings) ? ba.auditWarnings : [];
                const recovery = Array.isArray(ba.recoverySteps) ? ba.recoverySteps : [];
                return `
                  <section class="wf-inspector-section" id="inspectorBlindAuditSection" aria-label="Blind-model prompt and payload audit">
                    <div class="wf-inspector-section-head">
                      <h3>Prompt &amp; Payload Audit</h3>
                      <span class="wf-tabular">${escapeHtml(ba.requestMode || 'BUILD')} · ~${Number((ba.systemPromptTokens || 0) + (ba.userPayloadTokens || 0)).toLocaleString()} tok</span>
                    </div>
                    <div class="wf-inspector-kv-grid">
                      <div class="wf-inspector-kv">
                        <span class="wf-inspector-k">Transport &amp; Scenario</span>
                        <span class="wf-inspector-v wf-tabular">${ba.isSimulated ? `Simulated (${escapeHtml(ba.scenario || 'clean')})` : 'Live Provider'}${ba.injectedFault ? ` · fault: ${escapeHtml(ba.injectedFault)}` : ''}</span>
                      </div>
                      <div class="wf-inspector-kv">
                        <span class="wf-inspector-k">Prompt Breakdown</span>
                        <span class="wf-inspector-v wf-tabular">Sys ${Number(ba.systemPromptTokens || 0).toLocaleString()} · Usr ${Number(ba.userPayloadTokens || 0).toLocaleString()} tok</span>
                      </div>
                      <div class="wf-inspector-kv">
                        <span class="wf-inspector-k">Workspace Context</span>
                        <span class="wf-inspector-v wf-tabular">${included.length} sent · ${omitted.length} omitted</span>
                      </div>
                      <div class="wf-inspector-kv">
                        <span class="wf-inspector-k">UI Library Blocks</span>
                        <span class="wf-inspector-v wf-tabular">${injected.length ? `${injected.length} attached (${escapeHtml(ba.adherence || 'adapt')})` : 'None attached'}</span>
                      </div>
                    </div>
                    ${
                      included.length
                        ? `<p class="wf-inspector-muted wf-mono" style="font-size:11px;margin-top:8px;">Included: ${escapeHtml(included.join(', '))}${omitted.length ? ` · Omitted: ${escapeHtml(omitted.join(', '))}` : ''}</p>`
                        : ''
                    }
                    ${
                      recovery.length
                        ? `<p class="wf-inspector-muted" style="font-size:12px;margin-top:6px;">Recovery path: ${escapeHtml(recovery.join(' -> '))}</p>`
                        : ''
                    }
                    ${
                      warnings.length
                        ? `<div class="wf-inspector-error-note" style="margin-top:8px;"><strong>Audit findings:</strong> ${escapeHtml(warnings.join(' | '))}</div>`
                        : ''
                    }
                    <details style="margin-top:10px;">
                      <summary class="wf-btn wf-btn-xs" style="display:inline-flex;cursor:pointer;">Inspect raw system &amp; user prompt</summary>
                      <div style="margin-top:8px;display:grid;gap:8px;">
                        <pre class="wf-inspector-diag-pre" style="max-height:180px;">${escapeHtml(ba.rawSystemPrompt || '')}</pre>
                        <pre class="wf-inspector-diag-pre" style="max-height:220px;">${escapeHtml(ba.rawUserPayload || '')}</pre>
                      </div>
                    </details>
                    <div class="wf-actions-row" style="margin-top:8px;">
                      <button type="button" class="wf-btn wf-btn-xs" data-turn-action="copy-blind-payload" data-turn-id="${escapeHtml(turn.id)}">Copy raw prompt payload</button>
                    </div>
                  </section>
                `;
              })()
            : ''
        }

        <section class="wf-inspector-section" id="activityObservabilitySection" aria-label="Observability and diagnostics">
          <div class="wf-inspector-section-head">
            <h3>Observability &amp; Diagnostics</h3>
            <span class="wf-tabular">${escapeHtml(formatDurationMs(elapsedMs))}</span>
          </div>
          <div class="wf-inspector-kv-grid">
            <div class="wf-inspector-kv">
              <span class="wf-inspector-k">Status &amp; Attempts</span>
              <span class="wf-inspector-v wf-tabular">${escapeHtml(statusLabel)} · ${turn.attempts.length} attempt${turn.attempts.length === 1 ? '' : 's'}</span>
            </div>
            <div class="wf-inspector-kv">
              <span class="wf-inspector-k">Mode &amp; Model</span>
              <span class="wf-inspector-v">${escapeHtml(modeLabel)} · ${escapeHtml(modelLabel)}</span>
            </div>
            <div class="wf-inspector-kv">
              <span class="wf-inspector-k">Throughput &amp; Output</span>
              <span class="wf-inspector-v wf-tabular">${usage?.tps > 0 ? `${usage.tps.toFixed(1)} tok/s` : 'n/a'} · ${Number(usage?.outTok || 0).toLocaleString()} tok</span>
            </div>
            <div class="wf-inspector-kv">
              <span class="wf-inspector-k">Context Window</span>
              <span class="wf-inspector-v wf-tabular">${usage?.ctxMax ? `${Number(usage.ctxUsed || 0).toLocaleString()} / ${Number(usage.ctxMax).toLocaleString()} tok` : 'n/a'}</span>
            </div>
          </div>
          ${stageChipsHtml ? `<div class="wf-inspector-stage-list">${stageChipsHtml}</div>` : ''}
          ${error ? `<div class="wf-inspector-error-note"><strong>${escapeHtml(error.code)}:</strong> ${escapeHtml(error.humanMessage)}</div>` : ''}
          ${diagnosticsText ? `<pre class="wf-inspector-diag-pre" id="activityDiagnosticsPre">${escapeHtml(diagnosticsText)}</pre>` : ''}
          <div class="wf-actions-row">
            <button type="button" class="wf-btn wf-btn-xs" id="btnCopyTurnDiagnostics" data-turn-action="copy-diagnostics" data-turn-id="${escapeHtml(turn.id)}">Copy diagnostics</button>
            ${
              turn.status === TURN_STATUSES.FAILED || turn.status === TURN_STATUSES.STOPPED
                ? `<button type="button" class="wf-btn wf-btn-xs wf-btn-primary" id="btnRetryTurnActivity" data-turn-action="retry-turn" data-turn-id="${escapeHtml(turn.id)}">${turn.status === TURN_STATUSES.STOPPED ? 'Resume' : 'Retry'}</button>`
                : ''
            }
            ${
              legacyTurn?.v2CheckpointId || rep?.checkpoint?.committedId || rep?.checkpoint?.baseCheckpointId
                ? `<button type="button" class="wf-btn wf-btn-xs" id="btnRestoreLastGreen" data-turn-action="restore-v2-checkpoint">Restore last green</button>`
                : ''
            }
          </div>
        </section>
      </div>
    </div>
  `;
}

export { renderStatusIsland };
