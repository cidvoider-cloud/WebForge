/**
 * WebForge Workspace Chat — Promise Toast Controller (FB-01, Phase 3)
 *
 * Renders calm, single-surface async feedback toasts with optional action buttons
 * (e.g. 8-second Undo for instant edits/restores or Retry for transient failures).
 * Architecture rule: Never imports from `vendor/kokonut/` directly.
 */

import { escapeHtml } from './wrappers.mjs';

export const DEFAULT_TOAST_DURATION_MS = 3800;
export const UNDO_TOAST_DURATION_MS = 8000;

export function buildPromiseToastMarkup({
  id = 'wf-toast',
  message = '',
  tone = 'info',
  actionLabel = '',
} = {}) {
  const safeTone = ['info', 'success', 'error', 'pending'].includes(tone) ? tone : 'info';
  const glyph =
    safeTone === 'success'
      ? '✓'
      : safeTone === 'error'
        ? '!'
        : safeTone === 'pending'
          ? '○'
          : '·';

  return `
    <div class="wf-promise-toast" data-pattern="FB-01" data-tone="${escapeHtml(safeTone)}" data-toast-id="${escapeHtml(id)}" role="status" aria-live="polite">
      <span class="wf-promise-toast-glyph" aria-hidden="true">${glyph}</span>
      <span class="wf-promise-toast-msg">${escapeHtml(message)}</span>
      ${
        actionLabel
          ? `<button type="button" class="wf-btn wf-btn-xs wf-btn-primary" data-promise-toast-action>${escapeHtml(actionLabel)}</button>`
          : ''
      }
      <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-promise-toast-dismiss aria-label="Dismiss notification">×</button>
    </div>
  `;
}

/**
 * Creates a lightweight Promise Toast controller bound to a host container element.
 * Works cleanly in both browser DOM and headless unit tests.
 */
export function createPromiseToastController(rootEl, { setTimeoutFn = setTimeout, clearTimeoutFn = clearTimeout } = {}) {
  let timer = null;
  let activeToast = null;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeoutFn(timer);
      timer = null;
    }
  };

  const dismiss = () => {
    clearTimer();
    activeToast = null;
    if (rootEl) rootEl.innerHTML = '';
  };

  const show = ({
    message = '',
    tone = 'info',
    actionLabel = '',
    onAction = null,
    durationMs = null,
  } = {}) => {
    clearTimer();
    const id = `wf-toast-${Date.now().toString(36)}`;
    const isUndo = /undo/i.test(String(actionLabel || ''));
    const timeoutMs =
      durationMs !== null && durationMs !== undefined && Number.isFinite(Number(durationMs)) && Number(durationMs) >= 0
        ? Number(durationMs)
        : tone === 'pending'
          ? 0
          : isUndo
            ? UNDO_TOAST_DURATION_MS
            : DEFAULT_TOAST_DURATION_MS;

    activeToast = { id, message: String(message || ''), tone, actionLabel: String(actionLabel || ''), onAction };

    if (rootEl) {
      rootEl.innerHTML = buildPromiseToastMarkup(activeToast);
      const actionBtn = rootEl.querySelector('[data-promise-toast-action]');
      const dismissBtn = rootEl.querySelector('[data-promise-toast-dismiss]');
      actionBtn?.addEventListener('click', async () => {
        const handler = activeToast?.onAction;
        dismiss();
        if (typeof handler === 'function') {
          await handler();
        }
      });
      dismissBtn?.addEventListener('click', () => dismiss());
    }

    if (timeoutMs > 0) {
      timer = setTimeoutFn(() => {
        dismiss();
      }, timeoutMs);
    }

    return { id, dismiss };
  };

  return {
    show,
    dismiss,
    getActive: () => activeToast,
  };
}
