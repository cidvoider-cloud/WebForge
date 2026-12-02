/**
 * WebForge Workspace Chat — Phase 2 Live Timeline Helpers & Controllers
 *
 * Bridges Phase 1 token-wrapped components into WebForge's live workspace:
 *  - Chat pane width clamping (340-560px, default 420px) + collapse support
 *  - Project-grounded Empty State starter suggestions (FB-04)
 *  - Structured Brief card & <=4-line clamped User Message rendering
 *  - Unboxed Assistant turn header (WebForge · Mode · Model · Elapsed)
 *  - Sticky-bottom scroll controller with "Jump to latest" pill
 *  - Delegated click handlers (Expand brief, Show more/less, Copy code, Starter pick)
 *
 * Architecture rule: Never imports from `vendor/kokonut/` directly.
 */

import {
  detectStructuredBrief,
  TURN_MODE_LABELS,
  TURN_MODES,
  CHAT_EVENT_TYPES,
  nextEventId,
} from './event-model.mjs';
import { mapLegacyMode } from './v1-adapter.mjs';
import { escapeHtml, renderEmptyState } from './wrappers.mjs';

export const CHAT_PANE_MIN_WIDTH = 340;
export const CHAT_PANE_MAX_WIDTH = 560;
export const CHAT_PANE_DEFAULT_WIDTH = 420;
export const STICKY_BOTTOM_THRESHOLD_PX = 48;

export function clampChatPaneWidth(rawWidth) {
  const num = Number(rawWidth);
  if (!Number.isFinite(num) || num <= 0) return CHAT_PANE_DEFAULT_WIDTH;
  return Math.max(CHAT_PANE_MIN_WIDTH, Math.min(CHAT_PANE_MAX_WIDTH, Math.round(num)));
}

export function isNearBottom({ scrollTop = 0, clientHeight = 0, scrollHeight = 0 } = {}, thresholdPx = STICKY_BOTTOM_THRESHOLD_PX) {
  const distance = Number(scrollHeight) - (Number(scrollTop) + Number(clientHeight));
  return distance <= Math.max(0, Number(thresholdPx) || STICKY_BOTTOM_THRESHOLD_PX);
}

/**
 * Generates 3-4 project-grounded starter suggestion chips for a fresh workspace.
 */
export function buildProjectStarters(project = {}, vfs = {}) {
  const name = String(project?.name || 'this project').trim();
  const instructions = String(project?.customInstructions || '').trim();
  const filePaths = Object.keys(vfs || {});
  const hasApp = filePaths.some((p) => /App\.(jsx|tsx|js)$/i.test(p));
  const brief = instructions ? detectStructuredBrief(instructions) : null;

  if (brief) {
    const labelTarget = brief.brand || brief.appType || name;
    return [
      {
        label: `Build the first complete version of ${labelTarget}`,
        hint: 'Build',
        mode: TURN_MODES.BUILD,
        prompt: `Build the first complete version of ${labelTarget} following the project brief with responsive dark/light tokens.`,
      },
      {
        label: `Draft a section-by-section architecture plan for ${labelTarget}`,
        hint: 'Plan',
        mode: TURN_MODES.PLAN,
        prompt: `Draft a concise section-by-section architecture and visual hierarchy plan for ${labelTarget} before writing code.`,
      },
      {
        label: 'Add interactive filters, search, and clean empty states',
        hint: 'Build',
        mode: TURN_MODES.BUILD,
        prompt: `Add interactive client-side filtering, keyboard-accessible controls, and clear empty states for ${labelTarget}.`,
      },
      {
        label: 'Verify WCAG AA contrast and 375px mobile layout',
        hint: 'Fix',
        mode: TURN_MODES.FIX,
        prompt: 'Audit contrast ratios, focus visibility, and 375px mobile overflow across every section and fix any issues.',
      },
    ];
  }

  return [
    {
      label: `Design a polished landing page for ${name}`,
      hint: 'Build',
      mode: TURN_MODES.BUILD,
      prompt: `Build a polished, responsive landing page for ${name} with a clear hero, interactive feature showcase, pricing, and FAQ.`,
    },
    {
      label: 'Build an interactive dashboard with filters and metrics',
      hint: 'Build',
      mode: TURN_MODES.BUILD,
      prompt: `Turn ${name} into a clean interactive workspace dashboard with KPI metrics, filterable table rows, and detail drawer.`,
    },
    {
      label: 'Plan the layout and component structure first',
      hint: 'Plan',
      mode: TURN_MODES.PLAN,
      prompt: `Draft an editable architecture and visual plan for ${name} before modifying any files.`,
    },
    {
      label: hasApp ? 'Refine typography, spacing, and mobile responsiveness' : 'Audit contrast and 375px mobile layout',
      hint: 'Fix',
      mode: TURN_MODES.FIX,
      prompt: 'Audit typography hierarchy, contrast ratios, and 375px mobile responsiveness in the current project and refine any rough edges.',
    },
  ];
}

/**
 * Renders the project Empty State (FB-04) inside the live workspace chat timeline.
 */
export function renderWorkspaceEmptyState(project = {}, vfs = {}) {
  const starters = buildProjectStarters(project, vfs);
  const projectName = String(project?.name || 'Untitled Project').trim() || 'Untitled Project';
  const instructions = String(project?.customInstructions || '').trim();
  const brief = instructions ? detectStructuredBrief(instructions) : null;
  const summary = brief
    ? `${brief.appType}${brief.library ? ` · ${brief.library}` : ''}. Pick a starter below or describe your first change.`
    : 'Describe what you want to build, paste a spec, attach a mockup, or pick a starting direction below.';

  return {
    starters,
    html: `<div class="wf-workspace-empty" data-wf-empty-state="1">${renderEmptyState({
      projectName,
      summary,
      starters,
    })}</div>`,
  };
}

/**
 * Builds the inner markup for a user turn:
 *  - Structured specs (>4 lines + spec headings) -> compact Brief Card with Expand toggle
 *  - Standard prompts -> right-aligned subtle bubble clamped to <= 4 lines with Show more toggle
 */
export function buildUserMessageHtml({
  rawText = '',
  attachmentsHtml = '',
  componentsHtml = '',
  bubbleId = '',
} = {}) {
  const text = String(rawText || '');
  const brief = detectStructuredBrief(text);
  const eventId = bubbleId || nextEventId('user');

  if (brief) {
    const metaParts = [brief.appType, brief.brand, brief.library, brief.freedomLevel].filter(Boolean);
    return {
      isBrief: true,
      html: `
        <div class="wf-brief-card" data-event-id="${escapeHtml(eventId)}">
          ${attachmentsHtml}${componentsHtml}
          <div class="wf-brief-top">
            <h3 class="wf-brief-title">${escapeHtml(brief.title || 'Project Brief')}</h3>
            <div class="wf-actions-row" style="gap:8px;flex-wrap:nowrap">
              <button type="button" class="wf-text-link-btn" data-chat-action="toggle-brief-dom" aria-expanded="false">Expand brief</button>
              <button type="button" class="wf-text-link-btn" data-copy-msg-id="${escapeHtml(eventId)}" title="Copy full brief">Copy</button>
            </div>
          </div>
          <div class="wf-brief-meta">
            ${metaParts.map((part) => `<span>${escapeHtml(part)}</span>`).join('')}
          </div>
          <pre class="wf-brief-raw hidden" data-wf-brief-raw>${escapeHtml(brief.rawText)}</pre>
        </div>
      `,
    };
  }

  const lineCount = text.split('\n').length;
  const isLong = lineCount > 4 || text.length > 260;

  return {
    isBrief: false,
    html: `
      <div class="wf-user-row">
        <div class="wf-user-bubble">
          ${attachmentsHtml}${componentsHtml}
          <p class="wf-user-text ${isLong ? 'is-clamped' : ''}" data-wf-user-text>${escapeHtml(text)}</p>
          <div class="wf-user-bubble-foot">
            ${
              isLong
                ? `<button type="button" class="wf-text-link-btn" data-chat-action="toggle-user-clamp" aria-expanded="false">Show more</button>`
                : '<span></span>'
            }
            <button type="button" class="wf-text-link-btn wf-user-copy-btn" data-copy-msg-id="${escapeHtml(eventId)}" title="Copy prompt">Copy</button>
          </div>
        </div>
      </div>
    `,
  };
}

/**
 * Builds the calm unboxed assistant turn header showing WebForge · Mode · Model · Elapsed.
 */
export function buildAssistantTurnHeaderHtml({
  mode = 'BUILD',
  model = '',
  elapsed = '',
} = {}) {
  const normalizedMode = Object.values(TURN_MODES).includes(String(mode || '').toLowerCase())
    ? String(mode).toLowerCase()
    : mapLegacyMode(mode);
  const modeLabel = TURN_MODE_LABELS[normalizedMode] || 'Build';
  const modelLabel = String(model || '').trim() || 'unconfigured';

  const metaParts = [
    `<span class="wf-turn-mode-label" data-mode="${escapeHtml(normalizedMode)}">${escapeHtml(modeLabel)}</span>`,
    `<span class="wf-tabular">${escapeHtml(modelLabel)}</span>`,
  ];
  if (elapsed) {
    metaParts.push(`<span class="wf-tabular" data-wf-turn-elapsed>${escapeHtml(elapsed)}</span>`);
  }

  return `
    <header class="wf-assistant-head">
      <span class="wf-assistant-avatar" aria-hidden="true">W</span>
      <span class="wf-assistant-brand">WebForge</span>
      ${metaParts.map((part) => `<span class="wf-meta-sep" aria-hidden="true">·</span>${part}`).join('')}
    </header>
  `;
}

/**
 * Attaches sticky-bottom scroll management + "Jump to latest" pill controller.
 */
export function attachStickyScrollController(scrollEl, jumpBtnEl) {
  if (!scrollEl) {
    return {
      isPinned: () => true,
      scrollToBottom: () => {},
      syncButton: () => {},
      destroy: () => {},
    };
  }

  let pinned = true;

  const syncButton = () => {
    const canScroll = scrollEl.scrollHeight - scrollEl.clientHeight > STICKY_BOTTOM_THRESHOLD_PX;
    const showJump = canScroll && !pinned;
    if (jumpBtnEl) {
      jumpBtnEl.classList.toggle('hidden', !showJump);
      jumpBtnEl.setAttribute('aria-hidden', showJump ? 'false' : 'true');
    }
  };

  const onScroll = () => {
    pinned = isNearBottom(scrollEl, STICKY_BOTTOM_THRESHOLD_PX);
    syncButton();
  };

  const scrollToBottom = ({ force = false, smooth = true } = {}) => {
    if (!force && !pinned) {
      syncButton();
      return;
    }
    pinned = true;
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    try {
      scrollEl.scrollTo({
        top: scrollEl.scrollHeight,
        behavior: smooth && !reduced ? 'smooth' : 'auto',
      });
    } catch {
      scrollEl.scrollTop = scrollEl.scrollHeight;
    }
    syncButton();
  };

  const onJumpClick = () => scrollToBottom({ force: true, smooth: true });

  scrollEl.addEventListener('scroll', onScroll, { passive: true });
  jumpBtnEl?.addEventListener('click', onJumpClick);

  return {
    isPinned: () => pinned,
    scrollToBottom,
    syncButton,
    destroy: () => {
      scrollEl.removeEventListener('scroll', onScroll);
      jumpBtnEl?.removeEventListener('click', onJumpClick);
    },
  };
}

/**
 * Delegated click handlers for Phase 2 chat interactions (brief toggle, user clamp,
 * code block copy, and empty-state starter chip selection).
 */
export function bindWorkspaceChatInteractions(containerEl, { onUseStarter = null, onCopySuccess = null } = {}) {
  if (!containerEl || containerEl.dataset.wfPhase2Bound === '1') return;
  containerEl.dataset.wfPhase2Bound = '1';

  containerEl.addEventListener('click', async (e) => {
    const btn = e.target.closest?.('[data-chat-action]');
    if (!btn) return;
    const action = btn.getAttribute('data-chat-action');

    if (action === 'toggle-brief-dom') {
      const card = btn.closest('.wf-brief-card');
      const rawEl = card?.querySelector('[data-wf-brief-raw]');
      if (!rawEl) return;
      const expanded = rawEl.classList.contains('hidden');
      rawEl.classList.toggle('hidden', !expanded);
      btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      btn.textContent = expanded ? 'Hide brief' : 'Expand brief';
      return;
    }

    if (action === 'toggle-user-clamp') {
      const bubble = btn.closest('.wf-user-bubble');
      const textEl = bubble?.querySelector('[data-wf-user-text]');
      if (!textEl) return;
      const expanded = textEl.classList.contains('is-clamped');
      textEl.classList.toggle('is-clamped', !expanded);
      btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      btn.textContent = expanded ? 'Show less' : 'Show more';
      return;
    }

    if (action === 'copy-code') {
      const raw = btn.getAttribute('data-code-raw') || '';
      let decoded = '';
      try {
        decoded = decodeURIComponent(raw);
      } catch {
        decoded = raw;
      }
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(decoded);
        } catch {}
      }
      const prev = btn.textContent;
      btn.textContent = 'Copied';
      setTimeout(() => {
        btn.textContent = prev || 'Copy';
      }, 1600);
      if (typeof onCopySuccess === 'function') onCopySuccess();
      return;
    }

    if (action === 'use-starter') {
      const idx = Number(btn.getAttribute('data-starter-index'));
      if (typeof onUseStarter === 'function' && Number.isFinite(idx)) {
        onUseStarter(idx);
      }
    }
  });
}

/**
 * BT-05: Attaches accessible Hold-to-Confirm pointer + keyboard (Enter/Space)
 * interaction to a `.wf-hold-btn` button. Uses compositor-only `scaleX()` fill
 * and cancels cleanly on early release, pointer leave, blur, or Escape.
 */
export function attachHoldToConfirm(buttonEl, {
  durationMs = 1200,
  statusEl = null,
  onConfirm = null,
  onCancel = null,
} = {}) {
  if (!buttonEl) return { destroy: () => {} };
  const resolvedDuration = Math.max(
    400,
    Number(buttonEl.getAttribute('data-hold-duration')) || Number(durationMs) || 1200
  );
  const fillEl = buttonEl.querySelector('.wf-hold-fill');
  const timerEl = buttonEl.querySelector('.wf-hold-timer');
  const baseSecText = `${(resolvedDuration / 1000).toFixed(1)}s`;

  let active = false;
  let completed = false;
  let startTs = 0;
  let rafId = 0;

  const setProgress = (ratio, remainingMs = resolvedDuration) => {
    const clamped = Math.max(0, Math.min(1, ratio));
    if (fillEl) {
      fillEl.style.transform = `scaleX(${clamped})`;
    }
    if (timerEl) {
      timerEl.textContent = clamped <= 0
        ? baseSecText
        : clamped >= 1
          ? 'Confirmed'
          : `${(Math.max(0, remainingMs) / 1000).toFixed(1)}s`;
    }
  };

  const reset = (notifyCancel = false) => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    const wasActive = active;
    active = false;
    buttonEl.classList.remove('is-holding');
    if (!completed) {
      setProgress(0, resolvedDuration);
      if (wasActive && statusEl) {
        statusEl.textContent = 'Released early — hold the full duration to confirm.';
      }
      if (wasActive && notifyCancel && typeof onCancel === 'function') {
        onCancel();
      }
    }
  };

  const tick = (now) => {
    if (!active || completed) return;
    const elapsed = now - startTs;
    const ratio = Math.min(1, elapsed / resolvedDuration);
    const remaining = Math.max(0, resolvedDuration - elapsed);
    setProgress(ratio, remaining);
    if (ratio >= 1) {
      completed = true;
      active = false;
      buttonEl.classList.remove('is-holding');
      buttonEl.classList.add('is-confirmed');
      if (statusEl) statusEl.textContent = 'Confirmed.';
      if (typeof onConfirm === 'function') onConfirm();
      return;
    }
    rafId = requestAnimationFrame(tick);
  };

  const beginHold = (e) => {
    if (completed || active || buttonEl.disabled) return;
    if (e?.type === 'pointerdown' && e.button !== 0) return;
    active = true;
    startTs = performance.now();
    buttonEl.classList.add('is-holding');
    if (statusEl) statusEl.textContent = 'Keep holding to confirm…';
    if (e?.type === 'pointerdown' && typeof buttonEl.setPointerCapture === 'function') {
      try { buttonEl.setPointerCapture(e.pointerId); } catch {}
    }
    rafId = requestAnimationFrame(tick);
  };

  const onPointerUp = () => reset(true);
  const onPointerCancel = () => reset(true);
  const onPointerLeave = () => {
    if (active) reset(true);
  };
  const onKeyDown = (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (!e.repeat) beginHold(e);
    } else if (e.key === 'Escape' && active) {
      reset(true);
    }
  };
  const onKeyUp = (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      reset(true);
    }
  };
  const onBlur = () => reset(true);

  buttonEl.addEventListener('pointerdown', beginHold);
  buttonEl.addEventListener('pointerup', onPointerUp);
  buttonEl.addEventListener('pointercancel', onPointerCancel);
  buttonEl.addEventListener('pointerleave', onPointerLeave);
  buttonEl.addEventListener('keydown', onKeyDown);
  buttonEl.addEventListener('keyup', onKeyUp);
  buttonEl.addEventListener('blur', onBlur);

  return {
    reset: () => {
      completed = false;
      buttonEl.classList.remove('is-confirmed');
      reset(false);
    },
    destroy: () => {
      if (rafId) cancelAnimationFrame(rafId);
      buttonEl.removeEventListener('pointerdown', beginHold);
      buttonEl.removeEventListener('pointerup', onPointerUp);
      buttonEl.removeEventListener('pointercancel', onPointerCancel);
      buttonEl.removeEventListener('pointerleave', onPointerLeave);
      buttonEl.removeEventListener('keydown', onKeyDown);
      buttonEl.removeEventListener('keyup', onKeyUp);
      buttonEl.removeEventListener('blur', onBlur);
    },
  };
}

export { CHAT_EVENT_TYPES };
