/**
 * WebForge Workspace Chat — Token-Wrapped Kokonut UI Pattern Components (Phase 1)
 *
 * Architecture rule: Feature code NEVER imports from `vendor/kokonut/` directly.
 * All workspace UI renders through these wrappers, which read `--chat-*` tokens
 * and accept ONLY our normalized Turn / Attempt / ChatEvent view-model.
 */

import { getKokonutPattern } from './vendor/kokonut/patterns.mjs';
import {
  TURN_STATUSES,
  TURN_STATUS_LABELS,
  TURN_MODE_LABELS,
  CHAT_EVENT_TYPES,
  ERROR_CODES,
  formatDurationMs,
} from './event-model.mjs';
import {
  MEMORY_CATEGORIES,
  HOLD_CONFIRM_DURATION_MS,
  normalizeSubAgentLanes,
  summarizeSubAgentLanes,
  normalizeWebCitations,
} from './advanced-agent.mjs';

export function escapeHtml(str = '') {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * FB-04: Empty State with 3-4 brief-grounded starter suggestion chips.
 */
export function renderEmptyState({
  projectName = 'Untitled Project',
  summary = 'Describe a feature, paste a design brief, or pick a starting direction below.',
  starters = [],
} = {}) {
  const pattern = getKokonutPattern('empty-state');
  const capped = (Array.isArray(starters) ? starters : []).slice(0, pattern?.starterChipCount?.[1] || 4);

  return `
    <section class="wf-empty-state" data-pattern="${escapeHtml(pattern?.code || 'FB-04')}" aria-label="Workspace starter suggestions">
      <div>
        <h2 class="wf-empty-title">${escapeHtml(projectName)}</h2>
        <p class="wf-empty-copy">${escapeHtml(summary)}</p>
      </div>
      <div class="wf-starter-list" role="list">
        ${capped
          .map(
            (s, i) => `
          <button type="button" class="wf-starter-btn" data-chat-action="use-starter" data-starter-index="${i}">
            <span>${escapeHtml(s.label)}</span>
            ${s.hint ? `<span class="wf-starter-meta">${escapeHtml(s.hint)}</span>` : ''}
          </button>`
          )
          .join('')}
      </div>
    </section>
  `;
}

/**
 * User Message (clamped <= 4 lines) OR structured Brief Card.
 */
export function renderUserInputEvent(event, { expanded = false } = {}) {
  if (!event) return '';
  if (event.type === CHAT_EVENT_TYPES.BRIEF) {
    const metaParts = [event.appType, event.brand, event.library, event.freedomLevel].filter(Boolean);
    return `
      <div class="wf-brief-card" data-event-id="${escapeHtml(event.id)}">
        <div class="wf-brief-top">
          <h3 class="wf-brief-title">${escapeHtml(event.title || 'Project Brief')}</h3>
          <button type="button" class="wf-text-link-btn" data-chat-action="toggle-brief" data-event-id="${escapeHtml(event.id)}" aria-expanded="${expanded ? 'true' : 'false'}">
            ${expanded ? 'Hide brief' : 'Expand brief'}
          </button>
        </div>
        <div class="wf-brief-meta">
          ${metaParts.map((part) => `<span>${escapeHtml(part)}</span>`).join('')}
        </div>
        ${expanded ? `<pre class="wf-brief-raw">${escapeHtml(event.rawText || '')}</pre>` : ''}
      </div>
    `;
  }

  const text = String(event.text || '');
  const lineCount = text.split('\n').length;
  const isLong = lineCount > 4 || text.length > 260;

  return `
    <div class="wf-user-row" data-event-id="${escapeHtml(event.id)}">
      <div class="wf-user-bubble">
        <p class="wf-user-text ${isLong && !expanded ? 'is-clamped' : ''}">${escapeHtml(text)}</p>
        ${
          isLong
            ? `<button type="button" class="wf-text-link-btn" data-chat-action="toggle-user-msg" data-event-id="${escapeHtml(event.id)}" aria-expanded="${expanded ? 'true' : 'false'}">
                 ${expanded ? 'Show less' : 'Show more'}
               </button>`
            : ''
        }
      </div>
    </div>
  `;
}

/**
 * AI-04: Thinking Row (collapsed by default) + Virtualized Reasoning Details Viewer.
 */
export function renderThinkingBlock(event, {
  turnId = '',
  showDetails = false,
  reasoningSlice = null,
  searchQuery = '',
  allowAnimation = true,
} = {}) {
  if (!event) return '';
  const pattern = getKokonutPattern('ai-text-loading');
  const durationMs = Number(event.durationMs) || 0;
  const durationText = durationMs > 0 ? formatDurationMs(durationMs) : '';
  const label = event.active
    ? `Thinking · ${event.summary || 'Analyzing request…'}`
    : durationText
      ? `Thought for ${durationText} · ${event.summary || 'Plan verified'}`
      : `Thought · ${event.summary || 'Plan verified'}`;

  let detailsHtml = '';
  if (showDetails && reasoningSlice) {
    const startDisplay = reasoningSlice.totalLines ? reasoningSlice.startLine + 1 : 0;
    const endDisplay = reasoningSlice.endLine;
    const hasPrev = reasoningSlice.startLine > 0;
    const hasNext = reasoningSlice.endLine < reasoningSlice.totalLines;

    detailsHtml = `
      <div class="wf-reasoning-panel" data-turn-id="${escapeHtml(turnId)}" data-raw-ref="${escapeHtml(event.rawRef || '')}">
        <div class="wf-reasoning-toolbar">
          <input
            type="search"
            class="wf-reasoning-search"
            data-chat-input="reasoning-search"
            data-turn-id="${escapeHtml(turnId)}"
            data-raw-ref="${escapeHtml(event.rawRef || '')}"
            value="${escapeHtml(searchQuery)}"
            placeholder="Search reasoning trace…"
            aria-label="Search reasoning trace"
          />
          <span class="wf-reasoning-meta wf-tabular">
            ${Number(event.charCount || 0).toLocaleString()} chars · ~${Number(event.estTokens || 0).toLocaleString()} tok
          </span>
          <button type="button" class="wf-btn wf-btn-xs" data-chat-action="copy-reasoning" data-raw-ref="${escapeHtml(event.rawRef || '')}">
            Copy
          </button>
        </div>
        <div class="wf-reasoning-viewport" role="region" aria-label="Virtualized reasoning trace">
          ${
            reasoningSlice.lines.length
              ? reasoningSlice.lines
                  .map(
                    (row) => `
                <div class="wf-reasoning-line">
                  <span class="wf-reasoning-ln wf-tabular">${row.lineNo}</span>
                  <span class="wf-reasoning-text">${escapeHtml(row.text)}</span>
                </div>`
                  )
                  .join('')
              : `<div class="wf-reasoning-text">No matching lines in reasoning trace.</div>`
          }
        </div>
        <div class="wf-reasoning-pager wf-tabular">
          <span>Lines ${startDisplay}–${endDisplay} of ${reasoningSlice.totalLines.toLocaleString()}${reasoningSlice.truncated ? ' (capped)' : ''}</span>
          <div class="wf-actions-row">
            <button type="button" class="wf-btn wf-btn-xs" data-chat-action="reasoning-page" data-dir="prev" data-turn-id="${escapeHtml(turnId)}" ${hasPrev ? '' : 'disabled'}>Prev</button>
            <button type="button" class="wf-btn wf-btn-xs" data-chat-action="reasoning-page" data-dir="next" data-turn-id="${escapeHtml(turnId)}" ${hasNext ? '' : 'disabled'}>Next</button>
          </div>
        </div>
      </div>
    `;
  }

  return `
    <div class="wf-thinking-block" data-pattern="${escapeHtml(pattern?.code || 'AI-04')}">
      <button
        type="button"
        class="wf-disclosure-row"
        data-chat-action="toggle-reasoning"
        data-turn-id="${escapeHtml(turnId)}"
        aria-expanded="${showDetails ? 'true' : 'false'}"
      >
        <span class="wf-disclosure-left">
          <span class="wf-step-glyph" aria-hidden="true">${showDetails ? '▾' : '▸'}</span>
          <span class="wf-disclosure-label ${event.active && allowAnimation ? 'wf-shimmer-text' : ''}">${escapeHtml(label)}</span>
        </span>
        <span class="wf-tabular">${showDetails ? 'Hide' : 'Details'}</span>
      </button>
      ${detailsHtml}
    </div>
  `;
}

/**
 * AI-03: State Loading Steps (complete labels only; zero fake percentages).
 */
export function renderStepsBlock(steps = [], {
  turnId = '',
  turnStatus = TURN_STATUSES.WORKING,
  elapsedMs = 0,
  fileCount = 0,
  hasCheckpoint = false,
  expanded = false,
} = {}) {
  if (!Array.isArray(steps) || !steps.length) return '';
  const pattern = getKokonutPattern('ai-loading');
  const isDone = turnStatus === TURN_STATUSES.DONE;

  if (isDone && !expanded) {
    const parts = [`Built in ${formatDurationMs(elapsedMs)}`];
    if (fileCount > 0) parts.push(`${fileCount} file${fileCount === 1 ? '' : 's'}`);
    if (hasCheckpoint) parts.push('Checkpoint saved');
    return `
      <div class="wf-steps-wrap" data-pattern="${escapeHtml(pattern?.code || 'AI-03')}">
        <button
          type="button"
          class="wf-disclosure-row"
          data-chat-action="toggle-steps"
          data-turn-id="${escapeHtml(turnId)}"
          aria-expanded="false"
        >
          <span class="wf-disclosure-left">
            <span class="wf-step-glyph" aria-hidden="true">▸</span>
            <span class="wf-disclosure-label wf-tabular">${escapeHtml(parts.join(' · '))}</span>
          </span>
          <span class="wf-tabular">${steps.length} step${steps.length === 1 ? '' : 's'}</span>
        </button>
      </div>
    `;
  }

  const glyphFor = (st) => (st === 'done' ? '✓' : st === 'failed' ? '×' : st === 'running' ? '○' : '·');

  return `
    <div class="wf-steps-wrap" data-pattern="${escapeHtml(pattern?.code || 'AI-03')}">
      ${
        isDone
          ? `<button type="button" class="wf-disclosure-row" data-chat-action="toggle-steps" data-turn-id="${escapeHtml(turnId)}" aria-expanded="true">
               <span class="wf-disclosure-left"><span class="wf-step-glyph" aria-hidden="true">▾</span><span>Hide ${steps.length} step${steps.length === 1 ? '' : 's'}</span></span>
               <span class="wf-tabular">${formatDurationMs(elapsedMs)}</span>
             </button>`
          : ''
      }
      <div class="wf-steps-list" role="list">
        ${steps
          .map(
            (s) => `
          <div class="wf-step-row" role="listitem" data-status="${escapeHtml(s.status || 'done')}">
            <span class="wf-step-left">
              <span class="wf-step-glyph" aria-hidden="true">${glyphFor(s.status)}</span>
              <span class="wf-disclosure-label">${escapeHtml(s.label)}</span>
            </span>
            ${s.durationMs ? `<span class="wf-mono">${escapeHtml(formatDurationMs(s.durationMs))}</span>` : ''}
          </div>`
          )
          .join('')}
      </div>
    </div>
  `;
}

/**
 * AI-07: Tool Calls (stream with timers, fold into 1 line when Done).
 */
export function renderToolCallsBlock(toolCalls = [], {
  turnId = '',
  turnStatus = TURN_STATUSES.WORKING,
  expanded = false,
} = {}) {
  if (!Array.isArray(toolCalls) || !toolCalls.length) return '';
  const pattern = getKokonutPattern('ai-tool-calls');
  const isDone = turnStatus === TURN_STATUSES.DONE;
  const totalMs = toolCalls.reduce((sum, t) => sum + (Number(t.durationMs) || 0), 0);

  if (isDone && !expanded) {
    return `
      <div class="wf-tools-wrap" data-pattern="${escapeHtml(pattern?.code || 'AI-07')}">
        <button type="button" class="wf-disclosure-row" data-chat-action="toggle-tools" data-turn-id="${escapeHtml(turnId)}" aria-expanded="false">
          <span class="wf-disclosure-left">
            <span class="wf-step-glyph" aria-hidden="true">▸</span>
            <span>${toolCalls.length} tool call${toolCalls.length === 1 ? '' : 's'} completed</span>
          </span>
          <span class="wf-mono">${escapeHtml(formatDurationMs(totalMs))}</span>
        </button>
      </div>
    `;
  }

  return `
    <div class="wf-tools-wrap" data-pattern="${escapeHtml(pattern?.code || 'AI-07')}">
      ${
        isDone
          ? `<button type="button" class="wf-disclosure-row" data-chat-action="toggle-tools" data-turn-id="${escapeHtml(turnId)}" aria-expanded="true">
               <span class="wf-disclosure-left"><span class="wf-step-glyph" aria-hidden="true">▾</span><span>Tool calls (${toolCalls.length})</span></span>
               <span class="wf-mono">${escapeHtml(formatDurationMs(totalMs))}</span>
             </button>`
          : ''
      }
      <div class="wf-tools-list" role="list">
        ${toolCalls
          .map(
            (t) => `
          <div class="wf-tool-row" role="listitem" data-status="${escapeHtml(t.status || 'done')}">
            <span class="wf-step-left">
              <span class="wf-step-glyph" aria-hidden="true">${t.status === 'done' ? '✓' : t.status === 'failed' ? '×' : '○'}</span>
              <span class="wf-disclosure-label">${escapeHtml(t.name)}${t.summary ? ` · ${escapeHtml(t.summary)}` : ''}</span>
            </span>
            <span class="wf-mono">${escapeHtml(formatDurationMs(t.durationMs || 0))}</span>
          </div>`
          )
          .join('')}
      </div>
    </div>
  `;
}

/**
 * AI-18 + BT-13: Inline Per-File Diff Review with expandable unified hunks,
 * instant Accept / Revert / Undo per file, Files Changed summary, and Code/Diff deep links.
 */
export function renderDiffReviewBlock(fileEdits = [], {
  turnId = '',
  expandedPaths = new Set(),
  showAllFiles = false,
  checkpointId = 'latest',
  showStageLinks = true,
} = {}) {
  if (!Array.isArray(fileEdits) || !fileEdits.length) return '';
  const pattern = getKokonutPattern('ai-diff-review');
  const totalAdded = fileEdits.reduce((s, f) => s + (Number(f.added) || 0), 0);
  const totalRemoved = fileEdits.reduce((s, f) => s + (Number(f.removed) || 0), 0);
  const streamingCount = fileEdits.filter((f) => f.status === 'streaming').length;
  const proposedCount = fileEdits.filter((f) => (f.status || 'proposed') === 'proposed').length;
  const acceptedCount = fileEdits.filter((f) => f.status === 'accepted').length;
  const revertedCount = fileEdits.filter((f) => f.status === 'reverted' || f.status === 'rejected').length;

  const maxVisible = showAllFiles ? fileEdits.length : 6;
  const visible = fileEdits.slice(0, maxVisible);
  const hiddenCount = Math.max(0, fileEdits.length - visible.length);

  const headTitle =
    streamingCount > 0
      ? `Writing files (${fileEdits.length})`
      : `Files changed (${fileEdits.length})`;

  const reviewSummaryParts = [];
  if (acceptedCount > 0) reviewSummaryParts.push(`${acceptedCount} accepted`);
  if (revertedCount > 0) reviewSummaryParts.push(`${revertedCount} reverted`);

  return `
    <div class="wf-diff-block" data-pattern="${escapeHtml(pattern?.code || 'AI-18')}" data-turn-id="${escapeHtml(turnId)}">
      <div class="wf-diff-head">
        <div class="wf-diff-head-left">
          <span class="wf-diff-head-title">${escapeHtml(headTitle)}</span>
          ${
            totalAdded > 0 || totalRemoved > 0
              ? `<span class="wf-diff-stats wf-mono">
                   ${totalAdded > 0 ? `<span class="wf-stat-add">+${totalAdded}</span>` : ''}
                   ${totalRemoved > 0 ? `<span class="wf-stat-del">-${totalRemoved}</span>` : ''}
                 </span>`
              : ''
          }
          ${
            reviewSummaryParts.length
              ? `<span class="wf-diff-head-review wf-tabular">${escapeHtml(reviewSummaryParts.join(' · '))}</span>`
              : ''
          }
        </div>
        ${
          proposedCount > 1 && streamingCount === 0
            ? `<div class="wf-diff-head-actions">
                 <button type="button" class="wf-btn wf-btn-xs" data-chat-action="files-accept-all" data-turn-id="${escapeHtml(turnId)}">Accept all</button>
               </div>`
            : ''
        }
      </div>
      <div class="wf-diff-list" role="list">
        ${visible
          .map((f) => {
            const isOpen = expandedPaths.has(`${turnId}:${f.path}`);
            const status = f.status || 'proposed';
            const isStreaming = status === 'streaming';
            const isResolved = status === 'accepted' || status === 'rejected' || status === 'reverted';
            const statusText =
              isStreaming
                ? 'Writing'
                : status === 'accepted'
                  ? 'Accepted'
                  : status === 'rejected' || status === 'reverted'
                    ? 'Reverted'
                    : '';
            const kindTag =
              f.changeKind === 'added'
                ? 'New'
                : f.changeKind === 'deleted'
                  ? 'Deleted'
                  : '';

            let hunksHtml = '';
            if (isOpen) {
              if (Array.isArray(f.hunks) && f.hunks.length) {
                hunksHtml = `
                  <div class="wf-diff-hunks" role="region" aria-label="Diff hunks for ${escapeHtml(f.path)}">
                    ${f.hunks
                      .map((h) => {
                        const hasLineNums = (h.lines || []).some((l) => l.oldNo != null || l.newNo != null);
                        const rows = (h.lines || [])
                          .map((l) => {
                            const kindCls = l.kind === 'add' ? 'is-add' : l.kind === 'del' ? 'is-del' : '';
                            const sign = l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' ';
                            const gutterHtml = hasLineNums
                              ? `<span class="wf-hunk-ln wf-tabular" aria-hidden="true">${escapeHtml(l.oldNo != null ? String(l.oldNo) : '')}</span><span class="wf-hunk-ln wf-tabular" aria-hidden="true">${escapeHtml(l.newNo != null ? String(l.newNo) : '')}</span>`
                              : '';
                            return `<div class="wf-hunk-line ${kindCls}">${gutterHtml}<span class="wf-hunk-sign" aria-hidden="true">${sign}</span><span class="wf-hunk-code">${escapeHtml(l.text)}</span></div>`;
                          })
                          .join('');
                        const omitted =
                          Number(h.omittedLines) > 0
                            ? `<div class="wf-hunk-omitted wf-tabular">… ${Number(h.omittedLines)} more line${Number(h.omittedLines) === 1 ? '' : 's'} — open Diff tab for full file</div>`
                            : '';
                        return `<div class="wf-hunk-header">${escapeHtml(h.header || '@@')}</div>${rows}${omitted}`;
                      })
                      .join('')}
                  </div>`;
              } else {
                hunksHtml = `
                  <div class="wf-diff-hunks wf-diff-hunks-empty">
                    ${isStreaming ? 'Streaming file changes…' : 'Open the Diff tab to inspect full file changes.'}
                  </div>`;
              }
            }

            const stageLinksHtml =
              showStageLinks && !isStreaming
                ? `<div class="wf-diff-stage-links">
                     <button type="button" class="wf-diff-link-btn" data-turn-action="open" data-file-path="${escapeHtml(f.path)}" title="Open ${escapeHtml(f.path)} in Code tab">Code</button>
                     <span class="wf-meta-sep" aria-hidden="true">·</span>
                     <button type="button" class="wf-diff-link-btn" data-turn-action="diff" data-file-path="${escapeHtml(f.path)}" data-cp-id="${escapeHtml(checkpointId || 'latest')}" title="Inspect ${escapeHtml(f.path)} in Diff tab">Diff</button>
                   </div>`
                : '';

            const decisionControlsHtml = !isStreaming
              ? `<div class="wf-diff-subbar">
                   <div class="wf-diff-decision-group">
                     ${
                       status === 'proposed'
                         ? `<button type="button" class="wf-btn wf-btn-xs" data-chat-action="file-accept" data-turn-id="${escapeHtml(turnId)}" data-file-path="${escapeHtml(f.path)}" aria-label="Accept changes to ${escapeHtml(f.path)}">Accept</button>
                            <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-chat-action="file-reject" data-turn-id="${escapeHtml(turnId)}" data-file-path="${escapeHtml(f.path)}" aria-label="Revert changes to ${escapeHtml(f.path)}">Revert</button>`
                         : isResolved
                           ? `<button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-pattern="BT-13" data-chat-action="file-undo" data-turn-id="${escapeHtml(turnId)}" data-file-path="${escapeHtml(f.path)}" aria-label="Undo review decision for ${escapeHtml(f.path)}">Undo</button>`
                           : ''
                     }
                   </div>
                   ${stageLinksHtml}
                 </div>`
              : '';

            const fileAdded = Number(f.added) || 0;
            const fileRemoved = Number(f.removed) || 0;

            return `
              <div class="wf-diff-item" role="listitem" data-file-path="${escapeHtml(f.path)}" data-file-status="${escapeHtml(status)}">
                <div class="wf-diff-row">
                  <button
                    type="button"
                    class="wf-diff-path-btn"
                    data-chat-action="toggle-diff"
                    data-turn-id="${escapeHtml(turnId)}"
                    data-file-path="${escapeHtml(f.path)}"
                    aria-expanded="${isOpen ? 'true' : 'false'}"
                    aria-label="Toggle diff for ${escapeHtml(f.path)}"
                  >
                    <span class="wf-diff-chevron" aria-hidden="true">${isOpen ? '▾' : '▸'}</span>
                    <span class="wf-diff-path">${escapeHtml(f.path)}</span>
                    ${kindTag ? `<span class="wf-diff-kind-tag">${escapeHtml(kindTag)}</span>` : ''}
                  </button>
                  <div class="wf-diff-meta-right">
                    ${
                      !isStreaming && (fileAdded > 0 || fileRemoved > 0)
                        ? `<span class="wf-diff-stats wf-mono">
                             ${fileAdded > 0 ? `<span class="wf-stat-add">+${fileAdded}</span>` : ''}
                             ${fileRemoved > 0 ? `<span class="wf-stat-del">-${fileRemoved}</span>` : ''}
                           </span>`
                        : ''
                    }
                    ${
                      statusText
                        ? `<span class="wf-diff-status" data-status="${escapeHtml(status)}">${escapeHtml(statusText)}</span>`
                        : ''
                    }
                  </div>
                </div>
                ${decisionControlsHtml}
                ${hunksHtml}
              </div>
            `;
          })
          .join('')}
      </div>
      ${
        fileEdits.length > 6 && (hiddenCount > 0 || showAllFiles)
          ? `<div class="wf-diff-foot">
               <button type="button" class="wf-text-link-btn wf-diff-more-btn" data-chat-action="toggle-all-files" data-turn-id="${escapeHtml(turnId)}">
                 ${showAllFiles ? 'Show fewer files' : `Show ${hiddenCount} more file${hiddenCount === 1 ? '' : 's'}`}
               </button>
             </div>`
          : ''
      }
    </div>
  `;
}

/**
 * AI-09: Inline Connect Card for missing API key or offline local runtime.
 */
export function renderConnectCard({
  turnId = '',
  providerName = 'LM Studio',
  endpointUrl = '',
  reason = 'Start the local server or pick another configured model to continue this turn.',
  needsKey = false,
} = {}) {
  const pattern = getKokonutPattern('ai-connect');
  const endpointHtml = endpointUrl && !needsKey && !String(reason || '').includes(endpointUrl)
    ? ` <span class="wf-mono">${escapeHtml(endpointUrl)}</span>`
    : '';
  return `
    <div class="wf-connect-card" role="alert" data-pattern="${escapeHtml(pattern?.code || 'AI-09')}" data-error-code="${needsKey ? ERROR_CODES.NO_PROVIDER_KEY : ERROR_CODES.LOCAL_RUNTIME_OFFLINE}">
      <div class="wf-connect-head">
        <h4 class="wf-connect-title">${escapeHtml(needsKey ? `Connect ${providerName}` : `${providerName} is offline`)}</h4>
        <span class="wf-connect-status wf-tabular">${needsKey ? 'Action needed' : 'Unreachable'}</span>
      </div>
      <p class="wf-connect-desc">${escapeHtml(reason)}${endpointHtml}</p>
      <div class="wf-actions-row">
        <button type="button" class="wf-btn wf-btn-primary" data-chat-action="connect-resume" data-turn-id="${escapeHtml(turnId)}">
          ${escapeHtml(needsKey ? 'Add API key & resume' : 'Reconnect & resume')}
        </button>
        <button type="button" class="wf-btn" data-chat-action="switch-model" data-turn-id="${escapeHtml(turnId)}">
          Switch model
        </button>
        ${
          turnId
            ? `<button type="button" class="wf-btn wf-btn-ghost" data-chat-action="alert-action" data-alert-action="copy_diagnostics" data-turn-id="${escapeHtml(turnId)}">Copy diagnostics</button>`
            : ''
        }
      </div>
    </div>
  `;
}

/**
 * FB-02 (Resolved State): Quiet green confirmation banner when a retried turn succeeds.
 */
export function renderResolvedAlertBanner({ turnId = '', attemptCount = 2 } = {}) {
  const pattern = getKokonutPattern('inline-alert');
  return `
    <div class="wf-inline-alert is-resolved" role="status" data-pattern="${escapeHtml(pattern?.code || 'FB-02')}" data-resolved="true" data-turn-id="${escapeHtml(turnId)}">
      <div class="wf-inline-alert-head">
        <span>✓ Recovered on attempt ${Number(attemptCount) || 2}</span>
        <span class="wf-tabular">Checks passed</span>
      </div>
    </div>
  `;
}

/**
 * FB-02: Single Deduplicated Inline Alert for failed turns (Retry appears ONCE).
 */
export function renderInlineAlert(
  errorEvent,
  { turnId = '', attemptCount = 1, providerName = '', endpointUrl = '' } = {}
) {
  if (!errorEvent) return '';
  if (
    errorEvent.code === ERROR_CODES.NO_PROVIDER_KEY ||
    errorEvent.code === ERROR_CODES.LOCAL_RUNTIME_OFFLINE
  ) {
    const resolvedProvider =
      errorEvent.providerName ||
      providerName ||
      (errorEvent.code === ERROR_CODES.NO_PROVIDER_KEY ? 'Provider' : 'LM Studio');
    const resolvedEndpoint =
      errorEvent.endpointUrl ||
      endpointUrl ||
      (errorEvent.code === ERROR_CODES.LOCAL_RUNTIME_OFFLINE ? 'http://localhost:1234' : '');
    return renderConnectCard({
      turnId,
      providerName: resolvedProvider,
      endpointUrl: resolvedEndpoint,
      reason: errorEvent.humanMessage,
      needsKey: errorEvent.code === ERROR_CODES.NO_PROVIDER_KEY,
    });
  }

  const pattern = getKokonutPattern('inline-alert');
  const actions = Array.isArray(errorEvent.actions) ? errorEvent.actions : [];

  return `
    <div class="wf-inline-alert" role="alert" data-pattern="${escapeHtml(pattern?.code || 'FB-02')}" data-error-code="${escapeHtml(errorEvent.code || '')}">
      <div class="wf-inline-alert-head">
        <span>Build could not complete</span>
        <span class="wf-tabular">${attemptCount > 1 ? `After ${attemptCount} attempts` : 'Attempt 1'}</span>
      </div>
      <p class="wf-inline-alert-msg">${escapeHtml(errorEvent.humanMessage)}</p>
      ${
        Array.isArray(errorEvent.diagnostics) && errorEvent.diagnostics.length
          ? `<ul class="wf-inline-alert-diags">
              ${errorEvent.diagnostics
                .slice(0, 4)
                .map((d) => `<li>${d.file ? `<span class="wf-mono">${escapeHtml(d.file)}${d.line ? `:${d.line}` : ''}</span> — ` : ''}${escapeHtml(d.message)}</li>`)
                .join('')}
            </ul>`
          : ''
      }
      <div class="wf-actions-row">
        ${actions
          .map(
            (a) => `
          <button
            type="button"
            class="wf-btn ${a.primary ? 'wf-btn-primary' : ''}"
            data-chat-action="alert-action"
            data-alert-action="${escapeHtml(a.id)}"
            data-turn-id="${escapeHtml(turnId)}"
          >
            ${escapeHtml(a.label)}
          </button>`
          )
          .join('')}
      </div>
    </div>
  `;
}

/**
 * AI-22: Interactive Sub-Agent Lanes (parallel/sequential multi-lane contract progress).
 */
export function renderSubAgentLanes(
  subAgents = [],
  {
    turnId = '',
    executionMode = '',
    fallbackReason = '',
    expanded = true,
    allowStageLinks = true,
  } = {}
) {
  const lanes = normalizeSubAgentLanes(subAgents);
  if (!lanes.length) return '';
  const pattern = getKokonutPattern('ai-agent-lanes');
  const summary = summarizeSubAgentLanes(lanes, { executionMode });
  const glyphFor = (st) => (st === 'done' ? '✓' : st === 'failed' ? '×' : st === 'running' ? '○' : '·');
  const labelFor = (st) =>
    st === 'done' ? 'Done' : st === 'failed' ? 'Failed' : st === 'running' ? 'Working' : 'Queued';

  return `
    <div class="wf-lanes-block" data-pattern="${escapeHtml(pattern?.code || 'AI-22')}" data-turn-id="${escapeHtml(turnId)}" aria-label="Sub-agent lanes">
      <div class="wf-lanes-head">
        <button
          type="button"
          class="wf-lanes-toggle"
          data-chat-action="toggle-lanes"
          data-turn-id="${escapeHtml(turnId)}"
          aria-expanded="${expanded ? 'true' : 'false'}"
        >
          <span class="wf-step-glyph" aria-hidden="true">${expanded ? '▾' : '▸'}</span>
          <span class="wf-lanes-title">${escapeHtml(summary.modeLabel)}</span>
          <span class="wf-meta-sep" aria-hidden="true">·</span>
          <span class="wf-lanes-meta wf-tabular">${escapeHtml(summary.statusText)}</span>
        </button>
        ${summary.maxDurationLabel ? `<span class="wf-mono wf-lanes-elapsed">${escapeHtml(summary.maxDurationLabel)}</span>` : ''}
      </div>
      ${
        fallbackReason
          ? `<div class="wf-lanes-note">${escapeHtml(fallbackReason)}</div>`
          : ''
      }
      ${
        expanded
          ? `<div class="wf-lanes-grid" role="list">
              ${lanes
                .map((lane) => {
                  const pathsHtml = lane.targetPaths.length
                    ? `<div class="wf-lane-paths">
                        ${lane.targetPaths
                          .map((p) =>
                            allowStageLinks && lane.status === 'done'
                              ? `<button type="button" class="wf-lane-path-btn wf-mono" data-turn-action="open" data-file-path="${escapeHtml(p)}" title="Open ${escapeHtml(p)} in Code tab">${escapeHtml(p)}</button>`
                              : `<span class="wf-lane-path-text wf-mono">${escapeHtml(p)}</span>`
                          )
                          .join('<span class="wf-meta-sep" aria-hidden="true">·</span>')}
                      </div>`
                    : '';
                  return `
                    <div class="wf-lane-card" role="listitem" data-lane-id="${escapeHtml(lane.id)}" data-status="${escapeHtml(lane.status)}">
                      <div class="wf-lane-top">
                        <span class="wf-lane-role-wrap">
                          <span class="wf-step-glyph" aria-hidden="true">${glyphFor(lane.status)}</span>
                          <strong class="wf-lane-role">${escapeHtml(lane.role)}</strong>
                        </span>
                        <span class="wf-lane-status wf-tabular" data-status="${escapeHtml(lane.status)}">
                          ${escapeHtml(labelFor(lane.status))}${lane.durationMs > 0 ? ` · ${escapeHtml(formatDurationMs(lane.durationMs))}` : ''}
                        </span>
                      </div>
                      ${pathsHtml}
                      ${lane.detail ? `<div class="wf-lane-detail">${escapeHtml(lane.detail)}</div>` : ''}
                    </div>`;
                })
                .join('')}
            </div>`
          : ''
      }
    </div>
  `;
}

/**
 * AI-17 + AI-02: Clickable Inline Citations & Source Detail Card for web-grounded turns.
 */
export function renderInlineCitations(
  webSources = [],
  {
    turnId = '',
    activeIndex = null,
    showAllSources = false,
  } = {}
) {
  const citations = normalizeWebCitations(webSources);
  if (!citations.length) return '';
  const pattern = getKokonutPattern('ai-citations');
  const activeCite = citations.find((c) => c.index === Number(activeIndex)) || null;
  const visible = showAllSources ? citations : citations.slice(0, 6);

  return `
    <div class="wf-citations-block" data-pattern="${escapeHtml(pattern?.code || 'AI-17')}" data-turn-id="${escapeHtml(turnId)}" aria-label="Grounded citations">
      <div class="wf-citations-head">
        <span class="wf-citations-label wf-tabular">Sources · ${citations.length} grounded</span>
        <div class="wf-citations-index" role="list" aria-label="Citation markers">
          ${visible
            .map((c) => {
              const isActive = activeCite && activeCite.index === c.index;
              return `
                <button
                  type="button"
                  class="wf-cite-btn ${isActive ? 'is-active' : ''}"
                  role="listitem"
                  data-chat-action="toggle-citation"
                  data-turn-id="${escapeHtml(turnId)}"
                  data-cite-index="${c.index}"
                  aria-expanded="${isActive ? 'true' : 'false'}"
                  title="${escapeHtml(c.title)} (${escapeHtml(c.hostname)})"
                >
                  <span class="wf-cite-num wf-tabular">[${c.index}]</span>
                  <span class="wf-cite-host truncate">${escapeHtml(c.hostname || c.title)}</span>
                </button>`;
            })
            .join('')}
        </div>
      </div>
      ${
        activeCite
          ? `<div class="wf-cite-detail" role="region" aria-label="Citation ${activeCite.index} details">
               <div class="wf-cite-detail-head">
                 <span class="wf-cite-detail-title"><span class="wf-mono">[${activeCite.index}]</span> ${escapeHtml(activeCite.title)}</span>
                 <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-chat-action="close-citation" data-turn-id="${escapeHtml(turnId)}" aria-label="Close source preview">×</button>
               </div>
               ${activeCite.snippet ? `<p class="wf-cite-snippet">${escapeHtml(activeCite.snippet)}</p>` : ''}
               <div class="wf-cite-detail-foot">
                 <span class="wf-cite-meta">${escapeHtml(activeCite.hostname)} · ${escapeHtml(activeCite.engine)}</span>
                 <a class="wf-source-link" href="${escapeHtml(activeCite.url)}" target="_blank" rel="noopener noreferrer">Open source ↗</a>
               </div>
             </div>`
          : ''
      }
    </div>
  `;
}

/**
 * AI-22 + AI-17: Sub-Agent Lanes & Web Grounding Inline Citations wrapper.
 */
export function renderSubAgentsAndSources(
  subAgents = [],
  webSources = [],
  {
    turnId = '',
    executionMode = '',
    fallbackReason = '',
    lanesExpanded = true,
    activeCitationIndex = null,
    allowStageLinks = true,
  } = {}
) {
  const parts = [];
  if (Array.isArray(subAgents) && subAgents.length) {
    parts.push(
      renderSubAgentLanes(subAgents, {
        turnId,
        executionMode,
        fallbackReason,
        expanded: lanesExpanded,
        allowStageLinks,
      })
    );
  }
  if (Array.isArray(webSources) && webSources.length) {
    parts.push(
      renderInlineCitations(webSources, {
        turnId,
        activeIndex: activeCitationIndex,
      })
    );
  }
  return parts.join('');
}

/**
 * AI-24: Message Queue stack above the composer.
 */
export function renderMessageQueue(queueItems = []) {
  if (!Array.isArray(queueItems) || !queueItems.length) return '';
  const pattern = getKokonutPattern('ai-message-queue');
  return `
    <div class="wf-queue-stack" data-pattern="${escapeHtml(pattern?.code || 'AI-24')}" aria-label="Queued messages">
      <div class="wf-queue-head wf-tabular">Queued (${queueItems.length})</div>
      ${queueItems
        .map(
          (item, idx) => `
        <div class="wf-queue-item" data-queue-id="${escapeHtml(item.id)}">
          <span class="wf-disclosure-label">${escapeHtml(item.text)}</span>
          <div class="wf-actions-row">
            <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-chat-action="queue-up" data-queue-id="${escapeHtml(item.id)}" ${idx === 0 ? 'disabled' : ''} aria-label="Move queued message up">↑</button>
            <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-chat-action="queue-send-now" data-queue-id="${escapeHtml(item.id)}">Send now</button>
            <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-chat-action="queue-remove" data-queue-id="${escapeHtml(item.id)}" aria-label="Remove queued message">×</button>
          </div>
        </div>`
        )
        .join('')}
    </div>
  `;
}

/**
 * NV-09: Compact Top-Bar Status Island for active/background runs.
 */
export function renderStatusIsland(turn) {
  if (!turn) return '';
  const latest = turn.attempts[turn.attempts.length - 1];
  const usage = latest?.events.find((e) => e.type === CHAT_EVENT_TYPES.USAGE);
  const elapsedMs = Math.max(0, (turn.endedAt || Date.now()) - turn.startedAt);
  const statusLabel = TURN_STATUS_LABELS[turn.status] || turn.status;
  const parts = [statusLabel, formatDurationMs(elapsedMs)];
  if (usage?.tps > 0) parts.push(`${usage.tps.toFixed(1)} tok/s`);
  return `
    <div class="wf-status-island wf-tabular" data-pattern="NV-09" aria-live="polite">
      <span>${escapeHtml(parts.join(' · '))}</span>
    </div>
  `;
}

/**
 * AI-01 + AI-19 + AI-16 + BT-06: Clean Composer Preview (<= 6 visible footer controls).
 */
export function renderComposerShell({
  mode = 'build',
  modelLabel = 'qwen2.5-coder:7b · Low',
  skillsActive = 2,
  skillsTotal = 14,
  ctxPct = 34,
  isRunning = false,
  queue = [],
} = {}) {
  return `
    <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
      ${renderMessageQueue(queue)}
      <div class="wf-composer-shell" data-pattern="AI-01">
        <textarea class="wf-composer-input" rows="2" placeholder="Describe a change or type / for commands…" aria-label="Workspace chat composer"></textarea>
        <div class="wf-composer-footer">
          <div class="wf-composer-group">
            <button type="button" class="wf-btn wf-btn-xs" title="Attach image, pin files, UI library, or prompt builder" aria-label="Add attachment or tool">+</button>
            <button type="button" class="wf-btn wf-btn-xs" title="Model and thinking effort">${escapeHtml(modelLabel)}</button>
            <div class="wf-seg-switch" role="group" aria-label="Turn mode">
              <button type="button" class="wf-seg-btn ${mode === 'build' ? 'is-active' : ''}">Build</button>
              <button type="button" class="wf-seg-btn ${mode === 'plan' ? 'is-active' : ''}">Plan</button>
            </div>
          </div>
          <div class="wf-composer-group">
            <button type="button" class="wf-btn wf-btn-xs wf-tabular" title="${skillsActive} of ${skillsTotal} skills enabled">Skills ${skillsActive}/${skillsTotal}</button>
            <button type="button" class="wf-btn wf-btn-xs wf-tabular" title="Context window usage — click for breakdown and Compact">Ctx ${ctxPct}%</button>
            ${
              isRunning
                ? `<button type="button" class="wf-btn wf-btn-xs wf-btn-primary">Stop <kbd class="wf-kbd">Esc</kbd></button>`
                : `<button type="button" class="wf-btn wf-btn-xs wf-btn-primary">Send <kbd class="wf-kbd">↵</kbd></button>`
            }
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * Full Normalized Turn Renderer — Fixed Vertical Block Order:
 *  User Input / Brief -> Assistant Header -> Thinking -> Steps -> Tool Calls ->
 *  Diff Review -> Sub-Agents & Sources -> Summary / Single Inline Alert -> Footer Actions
 */
export function renderNormalizedTurn(turn, uiState = {}, reasoningStore = null) {
  if (!turn) return '';
  const firstAttempt = turn.attempts[0];
  const latestAttempt = turn.attempts[turn.attempts.length - 1];
  const inputEvent = firstAttempt?.events.find(
    (e) => e.type === CHAT_EVENT_TYPES.USER_MESSAGE || e.type === CHAT_EVENT_TYPES.BRIEF
  );

  const events = latestAttempt?.events || [];
  const thinking = events.find((e) => e.type === CHAT_EVENT_TYPES.THINKING);
  const steps = events.filter((e) => e.type === CHAT_EVENT_TYPES.STEP);
  const toolCalls = events.filter((e) => e.type === CHAT_EVENT_TYPES.TOOL_CALL);
  const fileEdits = events.filter((e) => e.type === CHAT_EVENT_TYPES.FILE_EDIT);
  const subAgents = events.filter((e) => e.type === CHAT_EVENT_TYPES.SUB_AGENT);
  const webSources = events.filter((e) => e.type === CHAT_EVENT_TYPES.WEB_SOURCE);
  const checkpoint = events.find((e) => e.type === CHAT_EVENT_TYPES.CHECKPOINT);
  const usage = events.find((e) => e.type === CHAT_EVENT_TYPES.USAGE);
  const activeError =
    turn.status === TURN_STATUSES.FAILED
      ? events.find((e) => e.type === CHAT_EVENT_TYPES.ERROR) || null
      : null;

  const elapsedMs = Math.max(0, (turn.endedAt || Date.now()) - turn.startedAt);
  const modeLabel = TURN_MODE_LABELS[turn.mode] || 'Build';
  const statusLabel = TURN_STATUS_LABELS[turn.status] || turn.status;
  const isRunning = turn.status === TURN_STATUSES.THINKING || turn.status === TURN_STATUSES.WORKING;

  const showReasoning = Boolean(uiState.expandedReasoning?.has(turn.id));
  const searchQuery = uiState.reasoningSearch?.get(turn.id) || '';
  const pageOffset = uiState.reasoningPage?.get(turn.id) || 0;
  const reasoningSlice =
    showReasoning && thinking?.rawRef && reasoningStore
      ? reasoningStore.getSlice(thinking.rawRef, { startLine: pageOffset, lineCount: 30, query: searchQuery })
      : null;

  const inputExpanded = Boolean(inputEvent && uiState.expandedInputs?.has(inputEvent.id));
  const stepsExpanded = Boolean(uiState.expandedSteps?.has(turn.id));
  const toolsExpanded = Boolean(uiState.expandedTools?.has(turn.id));
  const showAllFiles = Boolean(uiState.expandedAllFiles?.has(turn.id));

  const headerParts = [
    modeLabel,
    turn.model?.name || turn.model?.id || 'unconfigured',
    formatDurationMs(elapsedMs),
  ];
  if (isRunning && usage?.tps > 0) {
    headerParts.push(`${usage.tps.toFixed(1)} tok/s`);
  }
  if (turn.attempts.length > 1) {
    headerParts.push(`Attempt ${turn.attempts.length}`);
  }

  return `
    <article class="wf-turn" data-turn-id="${escapeHtml(turn.id)}" data-status="${escapeHtml(turn.status)}">
      ${renderUserInputEvent(inputEvent, { expanded: inputExpanded })}

      <div class="wf-assistant">
        <header class="wf-assistant-head">
          <span class="wf-assistant-avatar" aria-hidden="true">W</span>
          <span class="wf-assistant-brand">WebForge</span>
          <span class="wf-meta-sep" aria-hidden="true">·</span>
          <span class="wf-status-text" data-status="${escapeHtml(turn.status)}">${escapeHtml(statusLabel)}</span>
          ${headerParts
            .map((p) => `<span class="wf-meta-sep" aria-hidden="true">·</span><span class="wf-tabular">${escapeHtml(p)}</span>`)
            .join('')}
        </header>

        ${renderThinkingBlock(thinking, {
          turnId: turn.id,
          showDetails: showReasoning,
          reasoningSlice,
          searchQuery,
          allowAnimation: isRunning,
        })}

        ${renderStepsBlock(steps, {
          turnId: turn.id,
          turnStatus: turn.status,
          elapsedMs,
          fileCount: fileEdits.length,
          hasCheckpoint: Boolean(checkpoint),
          expanded: stepsExpanded,
        })}

        ${renderToolCallsBlock(toolCalls, {
          turnId: turn.id,
          turnStatus: turn.status,
          expanded: toolsExpanded,
        })}

        ${renderDiffReviewBlock(fileEdits, {
          turnId: turn.id,
          expandedPaths: uiState.expandedDiffs || new Set(),
          showAllFiles,
        })}

        ${renderSubAgentsAndSources(subAgents, webSources, {
          turnId: turn.id,
          lanesExpanded: !(uiState.collapsedLanes?.has(turn.id)),
          activeCitationIndex: uiState.activeCitations?.get(turn.id) ?? null,
          allowStageLinks: false,
        })}

        ${activeError ? renderInlineAlert(activeError, { turnId: turn.id, attemptCount: turn.attempts.length }) : ''}

        ${
          turn.status === TURN_STATUSES.STOPPED
            ? `<div class="wf-turn-footer">
                 <span>Stopped at ${escapeHtml(formatDurationMs(elapsedMs))}.</span>
                 <div class="wf-actions-row">
                   <button type="button" class="wf-btn wf-btn-xs wf-btn-primary" data-chat-action="retry-turn" data-turn-id="${escapeHtml(turn.id)}">Resume</button>
                 </div>
               </div>`
            : ''
        }

        ${
          turn.status === TURN_STATUSES.DONE
            ? `<footer class="wf-turn-footer">
                 <span>${checkpoint ? escapeHtml(checkpoint.label || 'Checkpoint saved') : 'Completed'}</span>
                 <div class="wf-actions-row">
                   ${
                     checkpoint?.restorable
                       ? `<button type="button" class="wf-btn wf-btn-xs" data-chat-action="restore-checkpoint" data-turn-id="${escapeHtml(turn.id)}" data-cp-id="${escapeHtml(checkpoint.checkpointId)}">Restore checkpoint</button>`
                       : ''
                   }
                   <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-chat-action="rate-turn" data-rating="up" data-turn-id="${escapeHtml(turn.id)}" aria-pressed="${turn.rating === 'up' ? 'true' : 'false'}" aria-label="Helpful response">${turn.rating === 'up' ? 'Helpful ✓' : 'Helpful'}</button>
                   <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-chat-action="rate-turn" data-rating="down" data-turn-id="${escapeHtml(turn.id)}" aria-pressed="${turn.rating === 'down' ? 'true' : 'false'}" aria-label="Not helpful">${turn.rating === 'down' ? 'Not helpful ✓' : 'Not helpful'}</button>
                 </div>
               </footer>`
            : ''
        }
      </div>
    </article>
  `;
}

/**
 * FB-03: Quiet, unboxed Save Status indicator beside the workspace project title.
 */
export function renderSaveStatus({ state = 'saved', label = 'Saved', detail = '' } = {}) {
  const pattern = getKokonutPattern('save-status');
  const safeState = ['saved', 'saving', 'unsaved', 'error'].includes(state) ? state : 'saved';
  const glyph = safeState === 'saved' ? '✓' : safeState === 'error' ? '!' : safeState === 'unsaved' ? '•' : '…';
  return `
    <span
      class="wf-save-status wf-tabular"
      data-pattern="${escapeHtml(pattern?.code || 'FB-03')}"
      data-save-state="${escapeHtml(safeState)}"
      title="${escapeHtml(detail || label)}"
    >
      <span class="wf-save-status-glyph" aria-hidden="true">${glyph}</span>
      <span class="wf-save-status-label">${escapeHtml(label)}</span>
    </span>
  `;
}

/**
 * AI-23: Inline Edit Word-Level Diff Card for inspected live preview elements.
 */
export function renderInlineEditCard({
  element = null,
  originalText = '',
  draftText = '',
  wordDiff = null,
  matchInfo = null,
} = {}) {
  const pattern = getKokonutPattern('ai-inline-edit');
  const selectorLabel = element?.label || 'element';
  const canApplyDirect = Boolean(matchInfo?.matched && matchInfo?.filePath && wordDiff?.changed);
  const diffTokens = Array.isArray(wordDiff?.tokens) ? wordDiff.tokens : [];

  const diffPreviewHtml = wordDiff?.changed
    ? `<div class="wf-inline-edit-diff" aria-label="Word-level diff preview">
         <div class="wf-inline-edit-diff-head wf-tabular">
           <span>Word diff</span>
           <span class="wf-diff-stats wf-mono">
             ${wordDiff.addedWords > 0 ? `<span class="wf-stat-add">+${wordDiff.addedWords}w</span>` : ''}
             ${wordDiff.removedWords > 0 ? `<span class="wf-stat-del">-${wordDiff.removedWords}w</span>` : ''}
           </span>
         </div>
         <div class="wf-inline-edit-diff-body">
           ${diffTokens
             .map((t) => {
               if (t.kind === 'del') return `<del class="wf-wdiff-del">${escapeHtml(t.text)}</del>`;
               if (t.kind === 'add') return `<ins class="wf-wdiff-add">${escapeHtml(t.text)}</ins>`;
               return `<span class="wf-wdiff-eq">${escapeHtml(t.text)}</span>`;
             })
             .join('')}
         </div>
       </div>`
    : `<div class="wf-inline-edit-hint">Edit text above to preview word-level changes.</div>`;

  const matchMetaHtml = matchInfo?.matched && matchInfo?.filePath
    ? `<span class="wf-inline-edit-target wf-mono" title="Direct file patch target">${escapeHtml(matchInfo.filePath)}</span>`
    : `<span class="wf-inline-edit-target">Dynamic copy · send edit to AI</span>`;

  return `
    <div class="wf-inline-edit-card" data-pattern="${escapeHtml(pattern?.code || 'AI-23')}">
      <div class="wf-inline-edit-head">
        <code class="wf-inline-edit-sel">${escapeHtml(selectorLabel)}</code>
        ${matchMetaHtml}
      </div>
      <label class="sr-only" for="wfInlineEditInput">Edit element text</label>
      <textarea
        id="wfInlineEditInput"
        class="wf-inline-edit-input"
        rows="2"
        placeholder="Update element copy…"
      >${escapeHtml(draftText)}</textarea>
      <div id="wfInlineEditDiffSlot">${diffPreviewHtml}</div>
      <div class="wf-inline-edit-actions">
        <div class="wf-inline-edit-actions-left">
          ${
            matchInfo?.matched
              ? `<button type="button" class="wf-btn wf-btn-xs wf-btn-primary" id="btnInlineEditApply" ${canApplyDirect ? '' : 'disabled'}>Apply edit</button>`
              : ''
          }
          <button type="button" class="wf-btn wf-btn-xs ${matchInfo?.matched ? '' : 'wf-btn-primary'}" id="btnInlineEditSendAi">Edit with AI</button>
        </div>
        <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" id="btnInlineEditCancel">Cancel <kbd class="wf-kbd">Esc</kbd></button>
      </div>
    </div>
  `;
}

/**
 * NV-05: Grouped, keyboard-first Command Palette results list.
 */
export function renderCommandPaletteResults(groupedItems = [], { activeIndex = 0, query = '' } = {}) {
  const pattern = getKokonutPattern('action-search-bar');
  if (!Array.isArray(groupedItems) || !groupedItems.length) {
    return `<div class="wf-palette-empty" data-pattern="${escapeHtml(pattern?.code || 'NV-05')}">No matching commands or files${query ? ` for “${escapeHtml(query)}”` : ''}.</div>`;
  }

  return groupedItems
    .map(
      (group) => `
      <div class="wf-palette-group" role="group" aria-label="${escapeHtml(group.name)}">
        <div class="wf-palette-group-head">${escapeHtml(group.name)}</div>
        ${group.items
          .map((item) => {
            const isActive = item.flatIndex === activeIndex;
            return `
              <button
                type="button"
                class="palette-row ${isActive ? 'active' : ''}"
                role="option"
                aria-selected="${isActive ? 'true' : 'false'}"
                data-pal-idx="${item.flatIndex}"
              >
                <i data-lucide="${escapeHtml(item.icon || 'chevron-right')}"></i>
                <span class="palette-label truncate">${escapeHtml(item.label)}</span>
                <span class="palette-hint">${escapeHtml(item.hint || '')}</span>
                ${item.shortcut ? `<kbd class="wf-kbd">${escapeHtml(item.shortcut)}</kbd>` : ''}
              </button>`;
          })
          .join('')}
      </div>`
    )
    .join('');
}

/**
 * AI-21: Conversation Branches switcher bar anchored to atomic checkpoints.
 */
export function renderBranchBar(branches = [], { compact = false } = {}) {
  const pattern = getKokonutPattern('ai-branches');
  if (!Array.isArray(branches) || !branches.length) return '';
  const active = branches.find((b) => b.isActive) || branches[0];

  return `
    <div class="wf-branch-bar ${compact ? 'is-compact' : ''}" data-pattern="${escapeHtml(pattern?.code || 'AI-21')}" aria-label="Conversation branches">
      <div class="wf-branch-tabs" role="tablist" aria-label="Switch conversation branch">
        ${branches
          .map((b) => `
            <button
              type="button"
              class="wf-branch-tab ${b.isActive ? 'is-active' : ''}"
              role="tab"
              aria-selected="${b.isActive ? 'true' : 'false'}"
              data-branch-action="switch"
              data-branch-id="${escapeHtml(b.id)}"
              title="${escapeHtml(b.checkpointLabel ? `${b.name} · anchored to ${b.checkpointLabel}` : `${b.name} · ${b.fileCount} files`)}"
            >
              <span class="wf-branch-name truncate">${escapeHtml(b.name)}</span>
              ${b.checkpointId && !b.isMain ? `<span class="wf-branch-cp-mark" aria-hidden="true">· cp</span>` : ''}
            </button>`)
          .join('')}
      </div>
      <div class="wf-branch-actions">
        <button
          type="button"
          class="wf-btn wf-btn-xs wf-btn-ghost"
          data-branch-action="fork-current"
          title="Fork a new conversation branch from current checkpoint"
        >Fork</button>
        ${
          active && !active.isMain
            ? `<button
                 type="button"
                 class="wf-btn wf-btn-xs wf-btn-ghost"
                 data-branch-action="delete"
                 data-branch-id="${escapeHtml(active.id)}"
                 aria-label="Delete branch ${escapeHtml(active.name)}"
                 title="Delete branch ${escapeHtml(active.name)} (Hold to confirm)"
               >Delete</button>`
            : ''
        }
      </div>
    </div>
  `;
}

/**
 * AI-26: Editable Project Memory Panel (Brand, Palette, Tone, Locked constraints).
 */
export function renderProjectMemoryPanel(
  items = [],
  {
    editingId = '',
    selectedCategory = 'locked',
    hasBrief = false,
  } = {}
) {
  const pattern = getKokonutPattern('ai-memory');
  const list = Array.isArray(items) ? items : [];
  const activeCount = list.filter((i) => i.enabled !== false).length;
  const catMeta = MEMORY_CATEGORIES.find((c) => c.id === selectedCategory) || MEMORY_CATEGORIES[3];
  const catLabels = Object.fromEntries(MEMORY_CATEGORIES.map((c) => [c.id, c.label]));

  return `
    <div class="wf-memory-panel" data-pattern="${escapeHtml(pattern?.code || 'AI-26')}" aria-label="Project memory">
      <div class="wf-memory-head">
        <div class="wf-memory-head-copy">
          <h3 class="wf-memory-title">Project Memory</h3>
          <span class="wf-memory-meta wf-tabular">${activeCount} active of ${list.length} · injected into every prompt</span>
        </div>
        ${
          hasBrief
            ? `<button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-memory-action="extract-brief" title="Extract brand, palette, and tone constraints from project brief">Extract from brief</button>`
            : ''
        }
      </div>

      <form class="wf-memory-form" data-memory-form="add">
        <input type="hidden" id="wfMemoryCategory" name="category" value="${escapeHtml(catMeta.id)}" />
        <div class="wf-memory-cat-select wf-kokonut-root" data-memory-cat-host="${escapeHtml(catMeta.id)}"></div>
        <label class="sr-only" for="wfMemoryTextInput">Memory constraint</label>
        <input
          id="wfMemoryTextInput"
          type="text"
          name="text"
          class="wf-memory-input"
          placeholder="${escapeHtml(catMeta.placeholder)}"
          maxlength="280"
          autocomplete="off"
        />
        <button type="submit" class="wf-btn wf-btn-xs wf-btn-primary">Add</button>
      </form>

      ${
        list.length
          ? `<div class="wf-memory-list" role="list">
              ${list
                .map((item) => {
                  const isEditing = editingId === item.id;
                  const isEnabled = item.enabled !== false;
                  if (isEditing) {
                    return `
                      <div class="wf-memory-row is-editing" role="listitem" data-memory-id="${escapeHtml(item.id)}">
                        <input
                          type="text"
                          class="wf-memory-edit-input"
                          data-memory-edit-input="${escapeHtml(item.id)}"
                          value="${escapeHtml(item.text)}"
                          aria-label="Edit project memory rule"
                          maxlength="280"
                        />
                        <div class="wf-actions-row">
                          <button type="button" class="wf-btn wf-btn-xs wf-btn-primary" data-memory-action="save-edit" data-memory-id="${escapeHtml(item.id)}">Save</button>
                          <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-memory-action="cancel-edit" data-memory-id="${escapeHtml(item.id)}">Cancel</button>
                        </div>
                      </div>`;
                  }
                  return `
                    <div class="wf-memory-row ${isEnabled ? '' : 'is-disabled'}" role="listitem" data-memory-id="${escapeHtml(item.id)}" data-category="${escapeHtml(item.category)}">
                      <label class="wf-memory-check-wrap" title="${isEnabled ? 'Disable memory item' : 'Enable memory item'}">
                        <input
                          type="checkbox"
                          class="wf-memory-check"
                          data-memory-action="toggle"
                          data-memory-id="${escapeHtml(item.id)}"
                          ${isEnabled ? 'checked' : ''}
                          aria-label="Toggle memory: ${escapeHtml(item.text)}"
                        />
                        <span class="wf-memory-cat-label">${escapeHtml(catLabels[item.category] || 'Locked')}</span>
                        <span class="wf-meta-sep" aria-hidden="true">·</span>
                        <span class="wf-memory-text">${escapeHtml(item.text)}</span>
                      </label>
                      <div class="wf-memory-row-actions">
                        <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-memory-action="edit" data-memory-id="${escapeHtml(item.id)}" aria-label="Edit memory: ${escapeHtml(item.text)}">Edit</button>
                        <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-memory-action="remove" data-memory-id="${escapeHtml(item.id)}" aria-label="Remove memory: ${escapeHtml(item.text)}">×</button>
                      </div>
                    </div>`;
                })
                .join('')}
            </div>`
          : `<div class="wf-memory-empty">No saved memory rules yet. Add brand, palette, tone, or locked layout constraints to keep every build consistent.</div>`
      }
    </div>
  `;
}

/**
 * BT-05: Accessible Hold-to-Confirm Button (pointer or Enter/Space hold with smooth scaleX progress).
 */
export function renderHoldButton({
  id = 'btnToolApprovalHold',
  label = 'Hold to confirm',
  durationMs = HOLD_CONFIRM_DURATION_MS,
  danger = true,
  actionAttr = 'hold-confirm',
  approvalId = '',
} = {}) {
  const pattern = getKokonutPattern('hold-button');
  const secLabel = `${(Math.max(400, Number(durationMs) || HOLD_CONFIRM_DURATION_MS) / 1000).toFixed(1)}s`;
  return `
    <button
      type="button"
      id="${escapeHtml(id)}"
      class="wf-hold-btn ${danger ? 'is-danger' : ''}"
      data-pattern="${escapeHtml(pattern?.code || 'BT-05')}"
      data-hold-action="${escapeHtml(actionAttr)}"
      data-hold-duration="${Math.max(400, Number(durationMs) || HOLD_CONFIRM_DURATION_MS)}"
      data-approval-id="${escapeHtml(approvalId)}"
      aria-label="${escapeHtml(label)} (hold for ${secLabel})"
      aria-describedby="${escapeHtml(id)}Hint"
    >
      <span class="wf-hold-fill" aria-hidden="true"></span>
      <span class="wf-hold-content">
        <span class="wf-hold-label">${escapeHtml(label)}</span>
        <span class="wf-hold-timer wf-tabular" id="${escapeHtml(id)}Hint">${escapeHtml(secLabel)}</span>
      </span>
    </button>
  `;
}

/**
 * AI-06 + BT-05: Tool Approval Gate Card for high-risk or destructive workspace actions.
 */
export function renderToolApprovalCard(spec = {}, { inline = false } = {}) {
  const pattern = getKokonutPattern('ai-tool-approval');
  const riskLabel =
    spec.riskLevel === 'destructive'
      ? 'Destructive action'
      : spec.riskLevel === 'medium'
        ? 'Review required'
        : 'High-risk action';
  const holdId = inline ? `btnInlineHold-${spec.id || 'approval'}` : 'btnToolApprovalHold';

  return `
    <div
      class="wf-approval-card ${inline ? 'is-inline' : ''}"
      role="alertdialog"
      aria-modal="${inline ? 'false' : 'true'}"
      aria-labelledby="wfApprovalTitle-${escapeHtml(spec.id || 'main')}"
      data-pattern="${escapeHtml(pattern?.code || 'AI-06')}"
      data-risk="${escapeHtml(spec.riskLevel || 'high')}"
      data-approval-id="${escapeHtml(spec.id || '')}"
    >
      <div class="wf-approval-head">
        <div class="wf-approval-title-wrap">
          <h3 class="wf-approval-title" id="wfApprovalTitle-${escapeHtml(spec.id || 'main')}">${escapeHtml(spec.title || 'Confirm action')}</h3>
          <span class="wf-approval-meta">${escapeHtml(spec.toolName || 'Workspace')} · ${escapeHtml(riskLabel)}</span>
        </div>
      </div>
      ${spec.summary ? `<p class="wf-approval-summary">${escapeHtml(spec.summary)}</p>` : ''}
      ${
        Array.isArray(spec.impactItems) && spec.impactItems.length
          ? `<ul class="wf-approval-impacts">
               ${spec.impactItems.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
             </ul>`
          : ''
      }
      <div class="wf-approval-actions">
        ${renderHoldButton({
          id: holdId,
          label: spec.confirmLabel || 'Hold to confirm',
          durationMs: spec.holdDurationMs || HOLD_CONFIRM_DURATION_MS,
          danger: spec.riskLevel !== 'medium',
          approvalId: spec.id || '',
        })}
        <button type="button" class="wf-btn wf-btn-ghost" data-approval-action="cancel" data-approval-id="${escapeHtml(spec.id || '')}">
          ${escapeHtml(spec.cancelLabel || 'Cancel')} <kbd class="wf-kbd">Esc</kbd>
        </button>
      </div>
      <div class="wf-approval-hint" aria-live="polite" data-hold-status="${escapeHtml(spec.id || '')}">
        Press and hold button (or hold Enter/Space) to confirm. Release early to cancel.
      </div>
    </div>
  `;
}


