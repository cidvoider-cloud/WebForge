/**
 * WebForge Workspace Chat — Legacy v1 Stream-to-Event Adapter (Phase 1)
 *
 * Maps today's v1 streaming output into the normalized Turn -> Attempt -> ChatEvent
 * view-model WITHOUT touching generation behavior.
 *
 * Key guarantees:
 *  - Step labels emit ONLY from complete header lines / complete events (never "Writing src", "Writing src/App").
 *  - Honest sliding-window tokens/s (tps) and real elapsed time; zero fake progress percentages.
 *  - Retries fold into attempts[] on the SAME Turn so old errors never stack above live runs.
 *  - Raw <think> reasoning stays isolated in BoundedReasoningStore behind rawRef.
 */

import {
  TURN_MODES,
  TURN_STATUSES,
  CHAT_EVENT_TYPES,
  classifyChatError,
  nextEventId,
} from './event-model.mjs';
import { splitReasoningContent, sanitizeVfsPath } from '../../../js/modules/stream-parser.mjs';
import { enrichFileDiffForReview } from './diff-review.mjs';

export function mapLegacyMode(rawMode = 'BUILD') {
  const upper = String(rawMode || 'BUILD').trim().toUpperCase();
  if (upper === 'PLAN' || upper === 'DISCUSS') return TURN_MODES.PLAN;
  if (upper === 'DEBUG' || upper === 'FIX') return TURN_MODES.FIX;
  return TURN_MODES.BUILD;
}

/**
 * Extracts ONLY fully terminated file header paths from streamed content.
 * A header line is considered complete ONLY when followed by a newline (`\n`)
 * or a closed `<wf-write path="...">` tag—guaranteeing partial paths like
 * "src" or "src/App" can NEVER be emitted as steps.
 */
export function extractCompleteHeaderPaths(codeText = '') {
  const raw = String(codeText || '');
  const src = raw.includes('\r') ? raw.replace(/\r\n/g, '\n') : raw;
  const paths = [];
  const seen = new Set();

  const pushUnique = (rawPath) => {
    const clean = sanitizeVfsPath(rawPath);
    if (!clean) return;
    // Require a file extension or known filename so half-typed folder prefixes never appear
    if (!/[./][a-zA-Z0-9_-]+$/.test(clean) && !/^(Dockerfile|Makefile|LICENSE)$/i.test(clean)) {
      return;
    }
    if (!seen.has(clean)) {
      seen.add(clean);
      paths.push(clean);
    }
  };

  // 1. Complete lines only (terminated by \n)
  const completeLineRe = /^([^\n]+)\n/gm;
  let m;
  while ((m = completeLineRe.exec(src)) !== null) {
    const line = m[1].trim();
    const std = line.match(/^(?:#{1,6}\s*|\*\*)?FILE:\s*(.+?)(?:\*\*)?\s*$/i);
    if (std) {
      pushUnique(std[1]);
      continue;
    }
    const fenceAttr = line.match(/^```[a-z0-9_-]*\s+(?:file(?:name)?|path)\s*=\s*["']?([^"'\s`]+)["']?/i);
    if (fenceAttr) {
      pushUnique(fenceAttr[1]);
      continue;
    }
    const fenceBare = line.match(/^```(?:[a-z0-9_-]+)?\s+([A-Za-z0-9_./-]+\.(?:jsx|tsx|js|ts|mjs|css|html|json|svg|md))\s*$/i);
    if (fenceBare) {
      pushUnique(fenceBare[1]);
    }
  }

  // 2. Complete <wf-write path="..."> opening tags (must have closing >)
  const wfRe = /<wf-write\s+path=["']([^"']+)["']\s*>/gi;
  while ((m = wfRe.exec(src)) !== null) {
    pushUnique(m[1]);
  }

  return paths;
}

export class V1StreamEventAdapter {
  constructor(store, { tpsWindowMs = 3000 } = {}) {
    if (!store) throw new TypeError('V1StreamEventAdapter requires a ChatTurnStore');
    this.store = store;
    this.tpsWindowMs = Math.max(500, Number(tpsWindowMs) || 3000);
    this._turnState = new Map();
  }

  _initTracker(turnId, { startedAt = Date.now(), ctxUsed = 0, ctxMax = 32768 } = {}) {
    const state = {
      startedAt: Number(startedAt) || Date.now(),
      thinkingStartedAt: null,
      thinkingEndedAt: null,
      emittedPaths: new Set(),
      stepStartedAt: new Map(),
      samples: [], // Array<{ ts, tokens }>
      lastReasoningLen: 0,
      ctxUsed: Number(ctxUsed) || 0,
      ctxMax: Number(ctxMax) || 32768,
    };
    this._turnState.set(turnId, state);
    return state;
  }

  beginTurn({
    turnId = '',
    projectId = 'default',
    legacyMode = 'BUILD',
    model = { id: 'unconfigured', provider: '', effort: 'auto' },
    prompt = '',
    attachments = [],
    pinnedPaths = [],
    ctxUsed = 0,
    ctxMax = 32768,
    startedAt = Date.now(),
  } = {}) {
    const mode = mapLegacyMode(legacyMode);
    const turn = this.store.createTurn({
      id: turnId,
      projectId,
      mode,
      model,
      prompt,
      attachments,
      pinnedPaths,
      startedAt,
    });
    this._initTracker(turn.id, { startedAt, ctxUsed, ctxMax });
    this.store.appendEvent(turn.id, {
      id: 'step-context',
      type: CHAT_EVENT_TYPES.STEP,
      label: 'Prepared workspace context',
      kind: 'plan',
      status: 'done',
      durationMs: 0,
      ts: startedAt,
    });
    return turn;
  }

  beginRetry(turnId, { startedAt = Date.now(), model = null, ctxUsed = 0, ctxMax = 32768 } = {}) {
    const attempt = this.store.startRetryAttempt(turnId, { startedAt, model });
    if (!attempt) return null;
    this._initTracker(turnId, { startedAt, ctxUsed, ctxMax });
    return attempt;
  }

  _computeTps(tracker, totalOutTokens, now) {
    tracker.samples.push({ ts: now, tokens: totalOutTokens });
    const cutoff = now - this.tpsWindowMs;
    while (tracker.samples.length > 2 && tracker.samples[0].ts < cutoff) {
      tracker.samples.shift();
    }
    if (tracker.samples.length < 2) return 0;
    const oldest = tracker.samples[0];
    const newest = tracker.samples[tracker.samples.length - 1];
    const dtSec = (newest.ts - oldest.ts) / 1000;
    if (dtSec <= 0.05) return 0;
    const dTok = Math.max(0, newest.tokens - oldest.tokens);
    return Number((dTok / dtSec).toFixed(1));
  }

  /**
   * Ingests a legacy streaming snapshot (fullText + optional explicit provider reasoning).
   */
  ingestChunk(
    turnId,
    {
      fullText = '',
      explicitReasoning = '',
      now = Date.now(),
      ctxUsed = null,
      ctxMax = null,
    } = {}
  ) {
    const turn = this.store.getTurn(turnId);
    if (!turn) return null;
    const tracker = this._turnState.get(turnId) || this._initTracker(turnId, { startedAt: turn.startedAt });
    if (ctxUsed !== null) tracker.ctxUsed = Number(ctxUsed) || 0;
    if (ctxMax !== null) tracker.ctxMax = Number(ctxMax) || 32768;

    const split = splitReasoningContent(fullText);
    const combinedReasoning = [explicitReasoning, split.reasoning].filter(Boolean).join('\n\n').trim();
    const attempt = this.store.getLatestAttempt(turn);
    const rawRef = `${turnId}:a${attempt?.index || 1}:reasoning`;

    if (combinedReasoning.length > 0) {
      if (!tracker.thinkingStartedAt) tracker.thinkingStartedAt = now;
      this.store.reasoningStore.set(rawRef, combinedReasoning);
      const isActivelyThinking = split.isThinking || !split.content.trim();
      if (!isActivelyThinking && !tracker.thinkingEndedAt) {
        tracker.thinkingEndedAt = now;
      }
      const effectiveEnd = isActivelyThinking ? now : (tracker.thinkingEndedAt || now);
      this.store.upsertEvent(turnId, {
        id: `thinking-a${attempt?.index || 1}`,
        type: CHAT_EVENT_TYPES.THINKING,
        ts: now,
        summary: this.store.reasoningStore.summarize(combinedReasoning),
        charCount: combinedReasoning.length,
        estTokens: Math.ceil(combinedReasoning.length / 3.8),
        durationMs: Math.max(0, effectiveEnd - tracker.thinkingStartedAt),
        active: isActivelyThinking,
        rawRef,
      });
    }

    // Emit complete-line file steps ONLY (zero partial path fragments)
    const completePaths = extractCompleteHeaderPaths(split.content);
    for (const filePath of completePaths) {
      if (!tracker.emittedPaths.has(filePath)) {
        // Mark previous writing step done with honest elapsed duration
        for (const prevPath of tracker.emittedPaths) {
          const prevKey = `step-write-${prevPath}`;
          const prevStart = tracker.stepStartedAt.get(prevKey);
          const prevDuration = prevStart ? Math.max(1, now - prevStart) : undefined;
          tracker.stepStartedAt.delete(prevKey);
          this.store.upsertEvent(turnId, {
            id: prevKey,
            type: CHAT_EVENT_TYPES.STEP,
            label: `Wrote ${prevPath}`,
            kind: 'write',
            status: 'done',
            ...(prevDuration !== undefined ? { durationMs: prevDuration } : {}),
            ts: now,
          });
        }
        tracker.emittedPaths.add(filePath);
        const stepId = `step-write-${filePath}`;
        tracker.stepStartedAt.set(stepId, now);
        this.store.upsertEvent(turnId, {
          id: stepId,
          type: CHAT_EVENT_TYPES.STEP,
          label: `Writing ${filePath}`,
          kind: 'write',
          status: 'running',
          ts: now,
        });
        this.store.upsertEvent(turnId, {
          id: `edit-${filePath}`,
          type: CHAT_EVENT_TYPES.FILE_EDIT,
          path: filePath,
          status: 'streaming',
          added: 0,
          removed: 0,
          hunks: [],
          ts: now,
        });
      }
    }

    // Honest sliding-window token throughput
    const totalOutChars = String(fullText || '').length + String(explicitReasoning || '').length;
    const outTok = Math.ceil(totalOutChars / 3.8);
    const tps = this._computeTps(tracker, outTok, now);

    this.store.upsertEvent(turnId, {
      id: `usage-a${attempt?.index || 1}`,
      type: CHAT_EVENT_TYPES.USAGE,
      ts: now,
      inTok: tracker.ctxUsed,
      outTok,
      tps,
      ctxUsed: tracker.ctxUsed,
      ctxMax: tracker.ctxMax,
    });

    return {
      completePaths,
      outTok,
      tps,
      reasoningChars: combinedReasoning.length,
    };
  }

  recordStep(turnId, { id = '', label = '', kind = 'verify', status = 'done', durationMs = undefined, ts = Date.now() } = {}) {
    if (!label) return null;
    const tracker = this._turnState.get(turnId);
    const stepId = id || nextEventId('step');
    let resolvedDuration = durationMs;
    if (tracker) {
      if (status === 'running') {
        tracker.stepStartedAt.set(stepId, ts);
      } else if (resolvedDuration === undefined && tracker.stepStartedAt.has(stepId)) {
        resolvedDuration = Math.max(1, ts - tracker.stepStartedAt.get(stepId));
        tracker.stepStartedAt.delete(stepId);
      }
    }
    return this.store.upsertEvent(turnId, {
      id: stepId,
      type: CHAT_EVENT_TYPES.STEP,
      label: String(label),
      kind,
      status,
      ...(resolvedDuration !== undefined ? { durationMs: Math.max(0, Number(resolvedDuration) || 0) } : {}),
      ts,
    });
  }

  recordToolCall(turnId, { id = '', name = 'Tool', summary = '', status = 'running', durationMs = 0, ts = Date.now() } = {}) {
    const tracker = this._turnState.get(turnId);
    if (tracker?.thinkingStartedAt && !tracker.thinkingEndedAt) {
      tracker.thinkingEndedAt = ts;
      const turn = this.store.getTurn(turnId);
      const attempt = turn ? this.store.getLatestAttempt(turn) : null;
      const thinkingEvt = attempt?.events?.find((e) => e.type === CHAT_EVENT_TYPES.THINKING);
      if (thinkingEvt) {
        this.store.upsertEvent(turnId, {
          ...thinkingEvt,
          durationMs: Math.max(0, tracker.thinkingEndedAt - tracker.thinkingStartedAt),
          active: false,
          ts,
        });
      }
    }
    return this.store.upsertEvent(turnId, {
      id: id || nextEventId('tool'),
      type: CHAT_EVENT_TYPES.TOOL_CALL,
      name: String(name),
      summary: String(summary),
      status,
      durationMs: Math.max(0, Number(durationMs) || 0),
      ts,
    });
  }

  recordWebSources(turnId, sources = [], engine = 'Web', ts = Date.now()) {
    for (const s of Array.isArray(sources) ? sources : []) {
      if (!s?.url) continue;
      this.store.appendEvent(turnId, {
        type: CHAT_EVENT_TYPES.WEB_SOURCE,
        title: String(s.title || s.url),
        url: String(s.url),
        snippet: String(s.snippet || '').slice(0, 180),
        engine,
        ts,
      });
    }
  }

  recordSubAgentPlan(turnId, lanes = [], { mode = 'Parallel', ts = Date.now() } = {}) {
    for (const lane of Array.isArray(lanes) ? lanes : []) {
      if (!lane) continue;
      this.recordSubAgent(turnId, {
        id: lane.id || nextEventId('sa'),
        role: lane.role || 'Sub-Agent',
        status: lane.status || 'running',
        targetPaths: Array.isArray(lane.targetPaths)
          ? lane.targetPaths
          : Array.isArray(lane.targetFiles)
            ? lane.targetFiles
            : typeof lane.targetFiles === 'string' && lane.targetFiles.trim()
              ? lane.targetFiles.split(',').map((p) => p.trim()).filter(Boolean)
              : [],
        durationMs: Number(lane.durationMs) || 0,
        detail: lane.detail || lane.meta || '',
        mode,
        ts,
      });
    }
  }

  recordSubAgent(
    turnId,
    {
      id = '',
      role = 'Sub-Agent',
      status = 'running',
      targetPaths = [],
      durationMs = 0,
      detail = '',
      mode = '',
      ts = Date.now(),
    } = {}
  ) {
    const laneId = String(id || `sa-${String(role).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
    const normStatus =
      status === 'done'
        ? 'done'
        : status === 'failed' || status === 'error'
          ? 'failed'
          : status === 'queued'
            ? 'queued'
            : 'running';
    return this.store.upsertEvent(
      turnId,
      {
        id: laneId,
        type: CHAT_EVENT_TYPES.SUB_AGENT,
        role: String(role || 'Sub-Agent'),
        status: normStatus,
        targetPaths: Array.isArray(targetPaths) ? targetPaths.filter(Boolean) : [],
        durationMs: Math.max(0, Number(durationMs) || 0),
        detail: String(detail || ''),
        ...(mode ? { mode: String(mode) } : {}),
        ts,
      },
      (existing) => existing.type === CHAT_EVENT_TYPES.SUB_AGENT && existing.id === laneId
    );
  }

  completeTurn(
    turnId,
    {
      fileDiffs = [],
      checkpoint = null,
      now = Date.now(),
    } = {}
  ) {
    const tracker = this._turnState.get(turnId);
    if (tracker) {
      if (tracker.thinkingStartedAt && !tracker.thinkingEndedAt) {
        tracker.thinkingEndedAt = now;
        const turn = this.store.getTurn(turnId);
        const attempt = turn ? this.store.getLatestAttempt(turn) : null;
        const thinkingEvt = attempt?.events?.find((e) => e.type === CHAT_EVENT_TYPES.THINKING);
        if (thinkingEvt && thinkingEvt.active) {
          this.store.upsertEvent(turnId, {
            ...thinkingEvt,
            durationMs: Math.max(0, tracker.thinkingEndedAt - tracker.thinkingStartedAt),
            active: false,
            ts: now,
          });
        }
      }
      for (const p of tracker.emittedPaths) {
        const key = `step-write-${p}`;
        const started = tracker.stepStartedAt?.get(key);
        const dur = started ? Math.max(1, now - started) : undefined;
        tracker.stepStartedAt?.delete(key);
        this.store.upsertEvent(turnId, {
          id: key,
          type: CHAT_EVENT_TYPES.STEP,
          label: `Wrote ${p}`,
          kind: 'write',
          status: 'done',
          ...(dur !== undefined ? { durationMs: dur } : {}),
          ts: now,
        });
      }
    }

    for (const rawDiff of Array.isArray(fileDiffs) ? fileDiffs : []) {
      const enriched = enrichFileDiffForReview(rawDiff);
      if (!enriched?.path) continue;
      this.store.upsertEvent(turnId, {
        id: `edit-${enriched.path}`,
        type: CHAT_EVENT_TYPES.FILE_EDIT,
        path: enriched.path,
        changeKind: enriched.changeKind,
        beforeExists: enriched.beforeExists,
        afterExists: enriched.afterExists,
        status: rawDiff.status === 'accepted' || rawDiff.status === 'reverted' || rawDiff.status === 'rejected'
          ? rawDiff.status
          : 'proposed',
        added: enriched.added,
        removed: enriched.removed,
        hunks: enriched.hunks,
        beforeContent: enriched.beforeContent,
        afterContent: enriched.afterContent,
        ts: now,
      });
    }

    if (checkpoint?.id) {
      this.store.appendEvent(turnId, {
        type: CHAT_EVENT_TYPES.CHECKPOINT,
        checkpointId: String(checkpoint.id),
        label: String(checkpoint.label || 'Checkpoint saved'),
        restorable: true,
        ts: now,
      });
    }

    this.store.setTurnStatus(turnId, TURN_STATUSES.DONE, now);
    return this.store.getTurn(turnId);
  }

  failTurn(turnId, errOrMessage, { context = {}, now = Date.now() } = {}) {
    const turn = this.store.getTurn(turnId);
    const providerName = context.providerName || turn?.model?.provider || 'your provider';
    const endpointUrl = context.endpointUrl || '';
    const errEvent = {
      ...classifyChatError(errOrMessage, {
        providerName,
        modelId: context.modelId || turn?.model?.id || 'the active model',
        endpointUrl: endpointUrl || 'http://localhost:1234',
        now,
        ...context,
      }),
      providerName,
      endpointUrl,
    };
    this.store.appendEvent(turnId, errEvent);
    this.store.setTurnStatus(turnId, TURN_STATUSES.FAILED, now);
    return errEvent;
  }

  stopTurn(turnId, { now = Date.now() } = {}) {
    return this.store.setTurnStatus(turnId, TURN_STATUSES.STOPPED, now);
  }
}
