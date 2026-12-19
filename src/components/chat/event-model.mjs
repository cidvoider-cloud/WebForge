/**
 * WebForge Workspace Chat — Normalized Event View-Model & Turn Store (Phase 1)
 *
 * Pure ES module with zero DOM dependencies. Both legacy v1 (via V1StreamEventAdapter)
 * and Pipeline v2 (natively) emit into this store so workspace UI renders strictly
 * from normalized Turn -> Attempt[] -> ChatEvent[] records.
 */

export const TURN_MODES = Object.freeze({
  BUILD: 'build',
  PLAN: 'plan',
  FIX: 'fix',
});

export const TURN_STATUSES = Object.freeze({
  QUEUED: 'queued',
  THINKING: 'thinking',
  WORKING: 'working',
  DONE: 'done',
  FAILED: 'failed',
  STOPPED: 'stopped',
});

export const TURN_STATUS_LABELS = Object.freeze({
  queued: 'Queued',
  thinking: 'Thinking',
  working: 'Working',
  done: 'Done',
  failed: 'Failed',
  stopped: 'Stopped',
});

export const TURN_MODE_LABELS = Object.freeze({
  build: 'Build',
  plan: 'Plan',
  fix: 'Fix',
});

export const CHAT_EVENT_TYPES = Object.freeze({
  USER_MESSAGE: 'user_message',
  BRIEF: 'brief',
  THINKING: 'thinking',
  STEP: 'step',
  TOOL_CALL: 'tool_call',
  FILE_EDIT: 'file_edit',
  SUB_AGENT: 'sub_agent',
  WEB_SOURCE: 'web_source',
  ERROR: 'error',
  CHECKPOINT: 'checkpoint',
  USAGE: 'usage',
});

export const ERROR_CODES = Object.freeze({
  NO_PROVIDER_KEY: 'NO_PROVIDER_KEY',
  LOCAL_RUNTIME_OFFLINE: 'LOCAL_RUNTIME_OFFLINE',
  NO_FILE_BLOCKS: 'NO_FILE_BLOCKS',
  TRUNCATED_OUTPUT: 'TRUNCATED_OUTPUT',
  COMPILE_GATE_FAILED: 'COMPILE_GATE_FAILED',
  QA_GATE_FAILED: 'QA_GATE_FAILED',
  STAGE_TIMEOUT: 'STAGE_TIMEOUT',
  THINKING_BUDGET_EXCEEDED: 'THINKING_BUDGET_EXCEEDED',
  CONTEXT_OVERFLOW: 'CONTEXT_OVERFLOW',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
});

export const MAX_REASONING_STORE_CHARS = 131072;

let _idCounter = 0;
export function nextEventId(prefix = 'ev') {
  _idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${_idCounter.toString(36)}`;
}

/**
 * Strips raw JS stack frames and internal runtime paths so diagnostics stay clean.
 */
export function stripStackNoise(raw = '') {
  const lines = String(raw || '').replace(/\r\n/g, '\n').split('\n');
  const kept = [];
  for (const line of lines) {
    if (/^\s+at\s+\S+\s*\(/.test(line)) continue;
    if (/^\s+at\s+(?:file:\/\/|https?:\/\/|node:internal|async\s+)/.test(line)) continue;
    if (/node:internal\//.test(line)) continue;
    kept.push(line);
  }
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function formatDurationMs(ms = 0) {
  const safe = Math.max(0, Number(ms) || 0);
  if (safe < 1000) return `${Math.round(safe)}ms`;
  const totalSec = safe / 1000;
  if (totalSec < 60) return `${totalSec.toFixed(1)}s`;
  const mins = Math.floor(totalSec / 60);
  const remSec = Math.round(totalSec % 60);
  return remSec > 0 ? `${mins}m ${remSec}s` : `${mins}m`;
}

/**
 * Maps raw legacy or pipeline error strings/objects to the Phase 0 Error Taxonomy.
 * Never returns raw stack traces in humanMessage or diagnostics.
 */
export function classifyChatError(errOrMessage, context = {}) {
  const rawMessage =
    typeof errOrMessage === 'string'
      ? errOrMessage
      : String(errOrMessage?.message || errOrMessage?.abortMessage || errOrMessage || 'Unexpected error');
  const cleanMsg = stripStackNoise(rawMessage) || 'Unexpected error';
  const explicitCode = String(errOrMessage?.code || errOrMessage?.cause || '').trim();
  const providerName = String(context.providerName || 'your provider');
  const modelId = String(context.modelId || 'the active model');
  const endpointUrl = String(context.endpointUrl || 'http://localhost:1234');
  const failedFile = String(context.failedFile || 'the active file');
  const rawDiags = Array.isArray(context.diagnostics) ? context.diagnostics : [];

  const cleanDiags = rawDiags.map((d) => ({
    file: d?.file ? String(d.file) : undefined,
    line: Number.isFinite(Number(d?.line)) ? Number(d.line) : undefined,
    code: d?.code ? String(d.code) : undefined,
    message: stripStackNoise(d?.message || String(d || '')),
  })).filter((d) => d.message);

  let code = ERROR_CODES.INTERNAL_ERROR;
  let humanMessage = 'Something went wrong while running this turn. Your previous files are safe.';
  let actions = [
    { id: 'retry', label: 'Retry', primary: true },
    { id: 'copy_diagnostics', label: 'Copy diagnostics' },
  ];

  if (
    explicitCode === ERROR_CODES.NO_PROVIDER_KEY ||
    /api key|missing key|unauthorized|401|not configured/i.test(cleanMsg)
  ) {
    code = ERROR_CODES.NO_PROVIDER_KEY;
    humanMessage = `Add an API key for ${providerName} to run builds.`;
    actions = [
      { id: 'connect_provider', label: `Connect ${providerName}`, primary: true },
    ];
  } else if (
    explicitCode === ERROR_CODES.LOCAL_RUNTIME_OFFLINE ||
    /econnrefused|failed to fetch|networkerror|cannot reach|connection refused|localhost:1234|11434/i.test(cleanMsg)
  ) {
    code = ERROR_CODES.LOCAL_RUNTIME_OFFLINE;
    humanMessage = `Cannot reach ${providerName} at ${endpointUrl}. Start the local server and try again.`;
    actions = [
      { id: 'connect_provider', label: 'Check connection', primary: true },
      { id: 'retry', label: 'Retry' },
    ];
  } else if (
    explicitCode === ERROR_CODES.NO_FILE_BLOCKS ||
    /did not contain complete ### FILE:|<wf-write>|no complete file blocks/i.test(cleanMsg)
  ) {
    code = ERROR_CODES.NO_FILE_BLOCKS;
    humanMessage = 'The model replied with notes instead of complete code files. Retry or switch to a stronger coding model.';
    if (!cleanDiags.length) {
      cleanDiags.push({
        code,
        message: '0 complete code file blocks detected in model output. Previous workspace files remain intact.',
      });
    }
    actions = [
      { id: 'retry', label: 'Retry', primary: true },
      { id: 'stronger_model', label: 'Try stronger model' },
      { id: 'copy_diagnostics', label: 'Copy diagnostics' },
    ];
  } else if (
    explicitCode === ERROR_CODES.TRUNCATED_OUTPUT ||
    /truncated|max_tokens|cut off mid-file/i.test(cleanMsg)
  ) {
    code = ERROR_CODES.TRUNCATED_OUTPUT;
    humanMessage = `The response stopped before finishing ${failedFile}. Increase output tokens or retry.`;
    actions = [
      { id: 'retry', label: 'Retry', primary: true },
      { id: 'copy_diagnostics', label: 'Copy diagnostics' },
    ];
  } else if (
    explicitCode === ERROR_CODES.COMPILE_GATE_FAILED ||
    explicitCode === 'cap_exceeded' && /compile|syntax|import|esbuild/i.test(cleanMsg) ||
    /pre-commit gate failed|compile failed|syntax error/i.test(cleanMsg)
  ) {
    code = ERROR_CODES.COMPILE_GATE_FAILED;
    const count = cleanDiags.length || 1;
    humanMessage = `Build did not compile cleanly (${count} issue${count === 1 ? '' : 's'}). Your last working preview is untouched.`;
    actions = [
      { id: 'retry', label: 'Retry', primary: true },
      { id: 'restore_green', label: 'Restore last green' },
      { id: 'open_inspector', label: 'Inspect details' },
      { id: 'copy_diagnostics', label: 'Copy diagnostics' },
    ];
  } else if (
    explicitCode === ERROR_CODES.QA_GATE_FAILED ||
    /preview verification failed|contrast|overflow|qa failed/i.test(cleanMsg)
  ) {
    code = ERROR_CODES.QA_GATE_FAILED;
    humanMessage = 'Preview checks failed. Rolled back to your last working version.';
    actions = [
      { id: 'retry', label: 'Retry', primary: true },
      { id: 'restore_green', label: 'Restore last green' },
      { id: 'copy_diagnostics', label: 'Copy diagnostics' },
    ];
  } else if (
    explicitCode === ERROR_CODES.THINKING_BUDGET_EXCEEDED ||
    explicitCode === 'thinking_budget_exceeded' ||
    /reasoning safety cap|thinking budget/i.test(cleanMsg)
  ) {
    code = ERROR_CODES.THINKING_BUDGET_EXCEEDED;
    humanMessage = 'The model spent its budget thinking without writing code. Try lowering thinking effort or retrying.';
    actions = [
      { id: 'retry', label: 'Retry with lower effort', primary: true },
      { id: 'copy_diagnostics', label: 'Copy diagnostics' },
    ];
  } else if (
    explicitCode === ERROR_CODES.STAGE_TIMEOUT ||
    explicitCode === 'stage_timeout' ||
    explicitCode === 'idle_stream_timeout' ||
    /timed out|timeout|stalled/i.test(cleanMsg)
  ) {
    code = ERROR_CODES.STAGE_TIMEOUT;
    humanMessage = 'The model stopped responding in time. Local models may need a smaller prompt or shorter thinking budget.';
    actions = [
      { id: 'retry', label: 'Retry', primary: true },
      { id: 'copy_diagnostics', label: 'Copy diagnostics' },
    ];
  } else if (
    explicitCode === ERROR_CODES.CONTEXT_OVERFLOW ||
    /context length|maximum context|too many tokens|context window/i.test(cleanMsg)
  ) {
    code = ERROR_CODES.CONTEXT_OVERFLOW;
    const ctxNote =
      context.ctxUsed && context.ctxMax
        ? ` (${Number(context.ctxUsed).toLocaleString()}/${Number(context.ctxMax).toLocaleString()} tok)`
        : '';
    humanMessage = `This conversation exceeds ${modelId}'s context window${ctxNote}. Compact history to continue.`;
    actions = [
      { id: 'retry', label: 'Compact & retry', primary: true },
      { id: 'copy_diagnostics', label: 'Copy diagnostics' },
    ];
  } else if (
    explicitCode === ERROR_CODES.RATE_LIMITED ||
    /429|rate limit|too many requests/i.test(cleanMsg)
  ) {
    code = ERROR_CODES.RATE_LIMITED;
    humanMessage = `${providerName} rate limit reached. Wait a moment and retry, or switch models.`;
    actions = [
      { id: 'retry', label: 'Retry', primary: true },
      { id: 'stronger_model', label: 'Switch model' },
    ];
  }

  if (!cleanDiags.length && cleanMsg && cleanMsg !== humanMessage) {
    cleanDiags.push({ code, message: cleanMsg.slice(0, 280) });
  }

  return {
    type: CHAT_EVENT_TYPES.ERROR,
    id: nextEventId('err'),
    ts: Number(context.now) || Date.now(),
    code,
    humanMessage,
    diagnostics: cleanDiags,
    recoverable: true,
    actions,
  };
}

/**
 * Bounded, virtualizable reasoning store keeping raw 50k+ traces out of the main chat DOM.
 */
export class BoundedReasoningStore {
  constructor({ maxChars = MAX_REASONING_STORE_CHARS } = {}) {
    this.maxChars = Math.max(4096, Number(maxChars) || MAX_REASONING_STORE_CHARS);
    this._traces = new Map();
  }

  _materialize(entry) {
    if (!entry) return { text: '', originalLength: 0, truncated: false, _lines: null };
    if (entry._chunks && entry._chunks.length) {
      const appended = entry._chunks.join('');
      entry._chunks.length = 0;
      const combined = entry.text ? entry.text + appended : appended;
      if (combined.length > this.maxChars) {
        entry.text = `${combined.slice(0, this.maxChars)}\n\n[Reasoning trace truncated at ${this.maxChars.toLocaleString()} chars]`;
        entry.truncated = true;
      } else {
        entry.text = combined;
      }
      entry._lines = null;
    }
    return entry;
  }

  set(rawRef, text = '') {
    const str = String(text || '');
    const truncated = str.length > this.maxChars;
    const stored = truncated
      ? `${str.slice(0, this.maxChars)}\n\n[Reasoning trace truncated at ${this.maxChars.toLocaleString()} chars]`
      : str;
    const entry = {
      text: stored,
      originalLength: str.length,
      truncated,
      _chunks: [],
      _lines: null,
    };
    this._traces.set(rawRef, entry);
    return entry;
  }

  append(rawRef, chunk = '') {
    const piece = String(chunk || '');
    const existing = this._traces.get(rawRef);
    if (!existing) {
      return this.set(rawRef, piece);
    }
    existing.originalLength += piece.length;
    if (existing.truncated || !piece) {
      return existing;
    }
    const pendingChars = existing.text.length + existing._chunks.reduce((acc, c) => acc + c.length, 0);
    if (pendingChars >= this.maxChars) {
      this._materialize(existing);
      if (!existing.truncated) {
        existing.text = `${existing.text.slice(0, this.maxChars)}\n\n[Reasoning trace truncated at ${this.maxChars.toLocaleString()} chars]`;
        existing.truncated = true;
        existing._lines = null;
      }
      return existing;
    }
    existing._chunks.push(piece);
    existing._lines = null;
    if (pendingChars + piece.length > this.maxChars) {
      this._materialize(existing);
    }
    return existing;
  }

  get(rawRef) {
    const entry = this._traces.get(rawRef);
    if (!entry) return { text: '', originalLength: 0, truncated: false };
    this._materialize(entry);
    return {
      text: entry.text,
      originalLength: entry.originalLength,
      truncated: entry.truncated,
    };
  }

  /**
   * Returns a virtualized window of lines for smooth rendering of 51k+ char traces.
   */
  getSlice(rawRef, { startLine = 0, lineCount = 40, query = '' } = {}) {
    const rawEntry = this._traces.get(rawRef);
    const entry = rawEntry ? this._materialize(rawEntry) : { text: '', originalLength: 0, truncated: false, _lines: [] };
    if (!entry._lines) {
      entry._lines = entry.text ? entry.text.split('\n') : [];
    }
    const allLines = entry._lines;
    const q = String(query || '').trim().toLowerCase();
    const safeCount = Math.max(1, Math.min(200, Number(lineCount) || 40));

    let totalLines;
    let safeStart;
    let lines;
    if (!q) {
      totalLines = allLines.length;
      safeStart = Math.max(0, Math.min(Number(startLine) || 0, Math.max(0, totalLines - 1)));
      lines = [];
      const end = Math.min(totalLines, safeStart + safeCount);
      for (let i = safeStart; i < end; i += 1) {
        lines.push({ lineNo: i + 1, text: allLines[i] });
      }
    } else {
      const matched = [];
      for (let i = 0; i < allLines.length; i += 1) {
        if (allLines[i].toLowerCase().includes(q)) {
          matched.push({ lineNo: i + 1, text: allLines[i] });
        }
      }
      totalLines = matched.length;
      safeStart = Math.max(0, Math.min(Number(startLine) || 0, Math.max(0, totalLines - 1)));
      lines = matched.slice(safeStart, safeStart + safeCount);
    }

    return {
      lines,
      startLine: safeStart,
      endLine: safeStart + lines.length,
      totalLines,
      originalLength: entry.originalLength,
      truncated: entry.truncated,
      query: q,
    };
  }

  /**
   * Distills a 1-line calm summary from raw reasoning text (never scans past 512 chars).
   */
  summarize(rawText = '') {
    const sample = String(rawText || '').slice(0, 512);
    const cleaned = sample
      .replace(/\s+/g, ' ')
      .replace(/^[#>*`-\s]+/, '')
      .trim();
    if (!cleaned) return 'Planning structure and verifying constraints';
    const firstSentence = cleaned.split(/(?<=[.!?])\s+/)[0] || cleaned;
    return firstSentence.length > 96 ? `${firstSentence.slice(0, 93)}…` : firstSentence;
  }
}

/**
 * Detects long structured build specs so they render as a compact Brief card
 * instead of a 500-word wall of text in the chat timeline.
 */
export function detectStructuredBrief(rawText = '') {
  const text = String(rawText || '').trim();
  if (!text) return null;
  const lines = text.split(/\r?\n/);
  const wordCount = text.split(/\s+/).filter(Boolean).length;

  const hasSpecHeadings = /(?:^|\n)\s*(?:#{1,3}\s+|\*\*)?(?:brand|app type|project type|website type|target audience|ui library|component library|palette|freedom level|ai freedom|sections|design brief|requirements|scope)\s*[:—-]/i.test(text);
  if (!hasSpecHeadings || (lines.length <= 4 && wordCount < 60)) {
    return null;
  }

  const pickField = (pattern, fallback = '') => {
    const m = text.match(pattern);
    return m && m[1] ? m[1].replace(/\*+/g, '').trim().slice(0, 64) : fallback;
  };

  const brand = pickField(/(?:^|\n)\s*(?:[-*]\s*)?(?:\*\*)?(?:brand(?:\s+name)?|product(?:\s+name)?|company)\s*[:—-]\s*([^\n]+)/i, '');
  const appType = pickField(/(?:^|\n)\s*(?:[-*]\s*)?(?:\*\*)?(?:app\s+type|project\s+type|website\s+type|category|type)\s*[:—-]\s*([^\n]+)/i, 'Web application');
  const library = pickField(/(?:^|\n)\s*(?:[-*]\s*)?(?:\*\*)?(?:ui\s+library|component\s+library|library|design\s+system)\s*[:—-]\s*([^\n]+)/i, 'Default tokens');
  const freedomLevel = pickField(/(?:^|\n)\s*(?:[-*]\s*)?(?:\*\*)?(?:ai\s+freedom|freedom(?:\s+level)?|adherence)\s*[:—-]\s*([^\n]+)/i, 'Balanced');

  const firstHeading = lines
    .map((l) => l.replace(/^[#>*\-\s]+/, '').trim())
    .find((l) => l.length > 4);
  const title = brand ? `${brand} — ${appType}` : (firstHeading || 'Project Brief').slice(0, 72);

  return {
    type: CHAT_EVENT_TYPES.BRIEF,
    id: nextEventId('brief'),
    ts: Date.now(),
    title,
    appType,
    brand: brand || undefined,
    library,
    freedomLevel,
    rawText: text,
  };
}

/**
 * Normalized Chat Turn Store: manages Turn[] + Attempt[] + Message Queue.
 */
export class ChatTurnStore {
  constructor({ reasoningStore = null } = {}) {
    this.reasoningStore = reasoningStore || new BoundedReasoningStore();
    this.turns = [];
    this.queue = [];
    this._listeners = new Set();
  }

  subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emit() {
    for (const fn of this._listeners) {
      try {
        fn(this.getSnapshot());
      } catch {}
    }
  }

  getSnapshot() {
    return {
      turns: this.turns,
      queue: this.queue,
    };
  }

  getTurn(turnId) {
    return this.turns.find((t) => t.id === turnId) || null;
  }

  getLatestAttempt(turnOrId) {
    const turn = typeof turnOrId === 'string' ? this.getTurn(turnOrId) : turnOrId;
    if (!turn || !turn.attempts.length) return null;
    return turn.attempts[turn.attempts.length - 1];
  }

  /**
   * Returns at most ONE active error event for a turn — ONLY if the latest attempt failed.
   * Ensures retries never leave stale error cards stacked above a live run.
   */
  getActiveError(turnOrId) {
    const turn = typeof turnOrId === 'string' ? this.getTurn(turnOrId) : turnOrId;
    if (!turn || turn.status !== TURN_STATUSES.FAILED) return null;
    const latest = this.getLatestAttempt(turn);
    if (!latest) return null;
    for (let i = latest.events.length - 1; i >= 0; i -= 1) {
      if (latest.events[i].type === CHAT_EVENT_TYPES.ERROR) {
        return latest.events[i];
      }
    }
    return null;
  }

  createTurn({
    id = '',
    projectId = 'default',
    mode = TURN_MODES.BUILD,
    model = { id: 'unconfigured', provider: '' },
    prompt = '',
    attachments = [],
    pinnedPaths = [],
    startedAt = Date.now(),
  } = {}) {
    const turnId = id || nextEventId('turn');
    const normalizedMode = Object.values(TURN_MODES).includes(mode) ? mode : TURN_MODES.BUILD;
    const briefEvent = detectStructuredBrief(prompt);
    const inputEvent = briefEvent
      ? { ...briefEvent, ts: startedAt }
      : {
          type: CHAT_EVENT_TYPES.USER_MESSAGE,
          id: nextEventId('user'),
          ts: startedAt,
          text: String(prompt || ''),
          attachments: Array.isArray(attachments) ? attachments : [],
          pinnedPaths: Array.isArray(pinnedPaths) ? pinnedPaths : [],
        };

    const turn = {
      id: turnId,
      projectId: String(projectId || 'default'),
      mode: normalizedMode,
      model: {
        id: String(model?.id || 'unconfigured'),
        name: String(model?.name || ''),
        provider: String(model?.provider || ''),
        effort: model?.effort || 'auto',
      },
      startedAt: Number(startedAt) || Date.now(),
      endedAt: null,
      status: TURN_STATUSES.THINKING,
      rating: null,
      attempts: [
        {
          index: 1,
          startedAt: Number(startedAt) || Date.now(),
          endedAt: null,
          status: TURN_STATUSES.THINKING,
          events: [inputEvent],
        },
      ],
    };

    this.turns.push(turn);
    this._emit();
    return turn;
  }

  /**
   * Folds a retry into a new Attempt inside the SAME Turn (never duplicates turns or stacks errors).
   */
  startRetryAttempt(turnId, { startedAt = Date.now(), model = null } = {}) {
    const turn = this.getTurn(turnId);
    if (!turn) return null;
    if (model) {
      turn.model = {
        id: String(model.id || turn.model.id),
        name: String(model.name || turn.model.name || ''),
        provider: String(model.provider ?? turn.model.provider),
        effort: model.effort || turn.model.effort || 'auto',
      };
    }
    const nextIdx = turn.attempts.length + 1;
    const attempt = {
      index: nextIdx,
      startedAt: Number(startedAt) || Date.now(),
      endedAt: null,
      status: TURN_STATUSES.THINKING,
      events: [],
    };
    turn.attempts.push(attempt);
    turn.status = TURN_STATUSES.THINKING;
    turn.endedAt = null;
    this._emit();
    return attempt;
  }

  appendEvent(turnId, event) {
    const turn = this.getTurn(turnId);
    const attempt = this.getLatestAttempt(turn);
    if (!turn || !attempt || !event?.type) return null;

    const normalized = {
      id: event.id || nextEventId(event.type),
      ts: Number(event.ts) || Date.now(),
      ...event,
    };

    // Enforce single active error event per attempt (dedupe)
    if (normalized.type === CHAT_EVENT_TYPES.ERROR) {
      attempt.events = attempt.events.filter((e) => e.type !== CHAT_EVENT_TYPES.ERROR);
    }

    attempt.events.push(normalized);

    if (
      (normalized.type === CHAT_EVENT_TYPES.STEP ||
        normalized.type === CHAT_EVENT_TYPES.TOOL_CALL ||
        normalized.type === CHAT_EVENT_TYPES.FILE_EDIT) &&
      turn.status === TURN_STATUSES.THINKING
    ) {
      turn.status = TURN_STATUSES.WORKING;
      attempt.status = TURN_STATUSES.WORKING;
    }

    this._emit();
    return normalized;
  }

  /**
   * Updates an existing event in the latest attempt by matching key (e.g. step id, file_edit path, thinking, usage),
   * or appends if not yet present.
   */
  upsertEvent(turnId, event, matchFn = null) {
    const turn = this.getTurn(turnId);
    const attempt = this.getLatestAttempt(turn);
    if (!turn || !attempt || !event?.type) return null;

    const matcher =
      typeof matchFn === 'function'
        ? matchFn
        : (existing) => {
            if (existing.type !== event.type) return false;
            if (event.type === CHAT_EVENT_TYPES.THINKING || event.type === CHAT_EVENT_TYPES.USAGE) return true;
            if (event.type === CHAT_EVENT_TYPES.FILE_EDIT) return existing.path === event.path;
            return Boolean(event.id && existing.id === event.id);
          };

    const idx = attempt.events.findIndex(matcher);
    if (idx !== -1) {
      attempt.events[idx] = {
        ...attempt.events[idx],
        ...event,
        id: attempt.events[idx].id,
      };
      if (
        (event.type === CHAT_EVENT_TYPES.STEP ||
          event.type === CHAT_EVENT_TYPES.TOOL_CALL ||
          event.type === CHAT_EVENT_TYPES.FILE_EDIT) &&
        turn.status === TURN_STATUSES.THINKING
      ) {
        turn.status = TURN_STATUSES.WORKING;
        attempt.status = TURN_STATUSES.WORKING;
      }
      this._emit();
      return attempt.events[idx];
    }

    return this.appendEvent(turnId, event);
  }

  setTurnStatus(turnId, status, endedAt = null) {
    const turn = this.getTurn(turnId);
    const attempt = this.getLatestAttempt(turn);
    if (!turn || !Object.values(TURN_STATUSES).includes(status)) return null;
    turn.status = status;
    if (attempt && status !== TURN_STATUSES.QUEUED) {
      attempt.status = status;
    }
    const isTerminal =
      status === TURN_STATUSES.DONE ||
      status === TURN_STATUSES.FAILED ||
      status === TURN_STATUSES.STOPPED;
    if (isTerminal) {
      const doneTs = Number(endedAt) || Date.now();
      turn.endedAt = doneTs;
      if (attempt) {
        attempt.endedAt = doneTs;
        // Close any lingering active thinking/step indicators cleanly
        for (const ev of attempt.events) {
          if (ev.type === CHAT_EVENT_TYPES.THINKING) ev.active = false;
          if (ev.type === CHAT_EVENT_TYPES.STEP && ev.status === 'running') {
            ev.status = status === TURN_STATUSES.FAILED ? 'failed' : 'done';
          }
          if (ev.type === CHAT_EVENT_TYPES.TOOL_CALL && ev.status === 'running') {
            ev.status = status === TURN_STATUSES.FAILED ? 'failed' : 'done';
          }
        }
      }
    }
    this._emit();
    return turn;
  }

  setFileEditStatus(turnId, filePath, nextStatus) {
    const turn = this.getTurn(turnId);
    const attempt = this.getLatestAttempt(turn);
    if (!turn || !attempt) return null;
    const target = attempt.events.find(
      (e) => e.type === CHAT_EVENT_TYPES.FILE_EDIT && e.path === filePath
    );
    if (!target) return null;
    target.status = nextStatus;
    this._emit();
    return target;
  }

  setTurnRating(turnId, rating) {
    const turn = this.getTurn(turnId);
    if (!turn) return null;
    turn.rating = rating === 'up' || rating === 'down' ? rating : null;
    this._emit();
    return turn;
  }

  // ── Message Queue (AI-24) ──
  enqueueMessage({ id = '', text = '', mode = TURN_MODES.BUILD } = {}) {
    const clean = String(text || '').trim();
    if (!clean) return null;
    const item = {
      id: id || nextEventId('q'),
      text: clean,
      mode,
      createdAt: Date.now(),
    };
    this.queue.push(item);
    this._emit();
    return item;
  }

  moveQueuedMessage(itemId, direction = -1) {
    const idx = this.queue.findIndex((q) => q.id === itemId);
    if (idx === -1) return false;
    const target = idx + (direction < 0 ? -1 : 1);
    if (target < 0 || target >= this.queue.length) return false;
    const [item] = this.queue.splice(idx, 1);
    this.queue.splice(target, 0, item);
    this._emit();
    return true;
  }

  updateQueuedMessage(itemId, nextText) {
    const item = this.queue.find((q) => q.id === itemId);
    if (!item) return null;
    item.text = String(nextText || '').trim();
    this._emit();
    return item;
  }

  removeQueuedMessage(itemId) {
    const idx = this.queue.findIndex((q) => q.id === itemId);
    if (idx === -1) return null;
    const [removed] = this.queue.splice(idx, 1);
    this._emit();
    return removed;
  }

  shiftQueuedMessage() {
    if (!this.queue.length) return null;
    const next = this.queue.shift();
    this._emit();
    return next;
  }

  /**
   * Produces a clean, stack-frame-noise-free diagnostics report for any Turn.
   */
  formatTurnDiagnostics(turnOrId) {
    const turn = typeof turnOrId === 'string' ? this.getTurn(turnOrId) : turnOrId;
    if (!turn) return '';
    const latest = this.getLatestAttempt(turn);
    const elapsedMs = Math.max(0, (turn.endedAt || Date.now()) - turn.startedAt);
    const usage = latest?.events.find((e) => e.type === CHAT_EVENT_TYPES.USAGE);
    const thinking = latest?.events.find((e) => e.type === CHAT_EVENT_TYPES.THINKING);
    const steps = (latest?.events || []).filter((e) => e.type === CHAT_EVENT_TYPES.STEP);
    const files = (latest?.events || []).filter((e) => e.type === CHAT_EVENT_TYPES.FILE_EDIT);
    const activeErr = this.getActiveError(turn);

    const lines = [
      'WebForge Turn Diagnostics',
      '=========================',
      `Turn ID:     ${turn.id}`,
      `Status:      ${TURN_STATUS_LABELS[turn.status] || turn.status}`,
      `Mode:        ${TURN_MODE_LABELS[turn.mode] || turn.mode}`,
      `Model:       ${turn.model.provider ? `${turn.model.provider} / ` : ''}${turn.model.id} (effort: ${turn.model.effort || 'auto'})`,
      `Attempts:    ${turn.attempts.length}`,
      `Elapsed:     ${formatDurationMs(elapsedMs)}`,
    ];

    if (usage) {
      lines.push(
        `Throughput:  ${usage.tps ? `${usage.tps.toFixed(1)} tok/s` : 'n/a'} · out=${usage.outTok} tok · ctx=${usage.ctxUsed}/${usage.ctxMax}`
      );
    }
    if (thinking) {
      lines.push(`Reasoning:   ${thinking.charCount.toLocaleString()} chars (~${thinking.estTokens.toLocaleString()} tok)`);
    }
    if (steps.length) {
      lines.push(`Steps:       ${steps.map((s) => `${s.label} [${s.status}]`).join(' -> ')}`);
    }
    if (files.length) {
      lines.push(`Files:       ${files.map((f) => `${f.path} (+${f.added}/-${f.removed} ${f.status})`).join(', ')}`);
    }
    if (activeErr) {
      lines.push(`Error Code:  ${activeErr.code}`);
      lines.push(`Summary:     ${stripStackNoise(activeErr.humanMessage)}`);
      for (const d of activeErr.diagnostics || []) {
        const loc = d.file ? `${d.file}${d.line ? `:${d.line}` : ''} — ` : '';
        lines.push(`  • ${loc}${stripStackNoise(d.message)}`);
      }
    } else {
      lines.push('Errors:      None');
    }

    return lines.join('\n');
  }
}
