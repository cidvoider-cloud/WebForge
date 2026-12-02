/**
 * WebForge v2 Core — Stage Watchdog & Typed Abort Controller
 * Guarantees every timeout, idle stall, thinking overflow, or user cancel
 * produces an explicit StageAbortError with a typed AbortCause (never bare abort()).
 */

import { ABORT_CAUSES, StageAbortError } from './types.mjs';

export class StageWatchdog {
  constructor({
    stage = 'STAGE',
    wallTimeoutMs = 120000,
    idleTimeoutMs = 30000,
    maxReasoningChars = 0, // 0 = unrestricted
    externalSignal = null,
    onAbort = null,
  } = {}) {
    this.stage = String(stage || 'STAGE');
    this.wallTimeoutMs = Math.max(0, Number(wallTimeoutMs) || 0);
    this.idleTimeoutMs = Math.max(0, Number(idleTimeoutMs) || 0);
    this.maxReasoningChars = Math.max(0, Number(maxReasoningChars) || 0);
    this.onAbort = typeof onAbort === 'function' ? onAbort : null;

    this.controller = new AbortController();
    this.startedAt = Date.now();
    this.lastActivityAt = this.startedAt;
    this.reasoningChars = 0;
    this.outputChars = 0;
    this.abortError = null;
    this._wallTimer = null;
    this._idleTimer = null;
    this._disposed = false;
    this._externalSignal = externalSignal || null;
    this._externalHandler = null;

    this._arm();
  }

  get signal() {
    return this.controller.signal;
  }

  get aborted() {
    return this.controller.signal.aborted;
  }

  get elapsedMs() {
    return Math.max(0, Date.now() - this.startedAt);
  }

  _arm() {
    if (this._externalSignal) {
      if (this._externalSignal.aborted) {
        this.abort(ABORT_CAUSES.USER_ABORT, `Stage ${this.stage} cancelled by user`);
        return;
      }
      this._externalHandler = () => {
        const extReason = this._externalSignal.reason;
        const cause = extReason instanceof StageAbortError
          ? extReason.cause
          : ABORT_CAUSES.USER_ABORT;
        const msg = extReason instanceof Error
          ? extReason.message
          : `Stage ${this.stage} cancelled by user`;
        this.abort(cause, msg);
      };
      this._externalSignal.addEventListener('abort', this._externalHandler, { once: true });
    }

    if (this.wallTimeoutMs > 0) {
      this._wallTimer = setTimeout(() => {
        this.abort(
          ABORT_CAUSES.STAGE_TIMEOUT,
          `Stage ${this.stage} exceeded wall-clock timeout (${Math.round(this.wallTimeoutMs / 1000)}s)`
        );
      }, this.wallTimeoutMs);
    }

    this._resetIdleTimer();
  }

  _resetIdleTimer() {
    if (this._idleTimer) clearTimeout(this._idleTimer);
    if (this._disposed || this.aborted || this.idleTimeoutMs <= 0) return;
    this._idleTimer = setTimeout(() => {
      this.abort(
        ABORT_CAUSES.IDLE_STREAM_TIMEOUT,
        `Stage ${this.stage} stalled with no stream activity for ${Math.round(this.idleTimeoutMs / 1000)}s`
      );
    }, this.idleTimeoutMs);
  }

  /**
   * Call on every received chunk (reasoning or output) to keep the idle timer alive
   * and enforce the optional reasoning-starvation safety backstop.
   */
  recordActivity({ outputCharsDelta = 0, reasoningCharsDelta = 0 } = {}) {
    if (this._disposed || this.aborted) return;
    this.lastActivityAt = Date.now();
    this.outputChars += Math.max(0, Number(outputCharsDelta) || 0);
    this.reasoningChars += Math.max(0, Number(reasoningCharsDelta) || 0);
    this._resetIdleTimer();

    if (
      this.maxReasoningChars > 0 &&
      this.outputChars === 0 &&
      this.reasoningChars > this.maxReasoningChars
    ) {
      this.abort(
        ABORT_CAUSES.THINKING_BUDGET_EXCEEDED,
        `Stage ${this.stage} exceeded reasoning safety cap (${this.reasoningChars} chars with 0 output chars)`
      );
    }
  }

  abort(cause = ABORT_CAUSES.USER_ABORT, message = '') {
    if (this.aborted) return this.abortError;
    const err = new StageAbortError(cause, message, {
      stage: this.stage,
      elapsedMs: this.elapsedMs,
      reasoningChars: this.reasoningChars,
      outputChars: this.outputChars,
    });
    this.abortError = err;
    this._clearTimers();
    this.controller.abort(err);
    this.onAbort?.(err);
    return err;
  }

  _clearTimers() {
    if (this._wallTimer) {
      clearTimeout(this._wallTimer);
      this._wallTimer = null;
    }
    if (this._idleTimer) {
      clearTimeout(this._idleTimer);
      this._idleTimer = null;
    }
  }

  dispose() {
    this._disposed = true;
    this._clearTimers();
    if (this._externalSignal && this._externalHandler) {
      this._externalSignal.removeEventListener('abort', this._externalHandler);
      this._externalHandler = null;
    }
  }
}

/**
 * Normalizes any thrown error during a watched stage into a StageAbortError when aborted.
 */
export function normalizeWatchdogError(err, watchdog) {
  if (watchdog?.abortError) return watchdog.abortError;
  if (err instanceof StageAbortError) return err;
  if (err?.name === 'AbortError') {
    const reason = watchdog?.signal?.reason;
    if (reason instanceof StageAbortError) return reason;
    return new StageAbortError(ABORT_CAUSES.USER_ABORT, err.message || 'Operation aborted');
  }
  return err;
}
