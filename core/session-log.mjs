/**
 * WebForge v2 Core — Append-Only Event-Sourced Session Log & Shadow Compaction
 * Strictly stack-agnostic: persists ONLY through the injected StorageAdapter.
 *
 * Design principles:
 *  - Append-only: events are never mutated or deleted.
 *  - Large reasoning traces (> INLINE_REASONING_MAX_CHARS) are externalized to blobs
 *    and referenced by blobId + size metadata so session logs stay compact.
 *  - Shadow compaction records a `compaction/summary` event carrying a `surfaceOp`
 *    projection `{ op: 'replace', startSeq, endSeq }` without losing ground-truth history.
 */

import { assertStorageAdapter } from './types.mjs';

export const INLINE_REASONING_MAX_CHARS = 4096;
export const MAX_REASONING_BLOB_CHARS = 131072;

export class SessionLog {
  constructor(storageAdapter, { inlineReasoningLimit = INLINE_REASONING_MAX_CHARS } = {}) {
    this.adapter = assertStorageAdapter(storageAdapter);
    this.inlineReasoningLimit = Math.max(256, Number(inlineReasoningLimit) || INLINE_REASONING_MAX_CHARS);
    this._seqByProject = new Map();
  }

  async _nextSeq(projectId) {
    if (!this._seqByProject.has(projectId)) {
      const existing = await this.adapter.readLogEvents(projectId);
      const maxSeq = existing.reduce((max, ev) => Math.max(max, Number(ev?.seq || 0)), 0);
      this._seqByProject.set(projectId, maxSeq);
    }
    const next = (this._seqByProject.get(projectId) || 0) + 1;
    this._seqByProject.set(projectId, next);
    return next;
  }

  async append(projectId, type, payload = {}, { turnId = '', stage = '' } = {}) {
    const seq = await this._nextSeq(projectId);
    const event = {
      schemaVersion: 2,
      seq,
      ts: Date.now(),
      projectId: String(projectId),
      turnId: String(turnId || ''),
      stage: String(stage || ''),
      type: String(type || 'event'),
      payload: payload && typeof payload === 'object' ? payload : { value: payload },
    };
    await this.adapter.appendLogEvent(projectId, event);
    return event;
  }

  /**
   * Records a reasoning trace safely: keeps tiny traces inline, externalizes large traces
   * to a separate reasoning blob (truncated cleanly if huge) and logs exact char/token metrics.
   */
  async recordReasoning(projectId, turnId, stage, rawReasoning = '') {
    const text = String(rawReasoning || '');
    const chars = text.length;
    const estTokens = chars > 0 ? Math.ceil(chars / 3.8) : 0;

    if (!chars) {
      return this.append(projectId, 'stage/reasoning', { chars: 0, estTokens: 0, stored: 'empty' }, { turnId, stage });
    }

    if (chars <= this.inlineReasoningLimit) {
      return this.append(
        projectId,
        'stage/reasoning',
        { chars, estTokens, stored: 'inline', preview: text },
        { turnId, stage }
      );
    }

    const blobMeta = await this.adapter.putReasoningBlob(
      projectId,
      `${turnId || 'turn'}-${stage || 'stage'}`,
      text.slice(0, MAX_REASONING_BLOB_CHARS)
    );
    return this.append(
      projectId,
      'stage/reasoning',
      {
        chars,
        estTokens,
        stored: 'blob',
        blobId: blobMeta.blobId,
        truncated: Boolean(blobMeta.truncated || chars > MAX_REASONING_BLOB_CHARS),
        preview: text.slice(0, 600),
      },
      { turnId, stage }
    );
  }

  /**
   * Appends a non-destructive shadow compaction event covering [startSeq..endSeq].
   * Raw history remains intact for replay, export, and diagnostics.
   */
  async recordCompaction(projectId, { startSeq, endSeq, summaryText, reason = 'context-budget' } = {}) {
    const s = Math.max(1, Number(startSeq) || 1);
    const e = Math.max(s, Number(endSeq) || s);
    return this.append(projectId, 'compaction/summary', {
      summary: String(summaryText || '').trim(),
      reason: String(reason || 'context-budget'),
      surfaceOp: {
        op: 'replace',
        startSeq: s,
        endSeq: e,
      },
    });
  }

  async readAll(projectId, opts = {}) {
    return this.adapter.readLogEvents(projectId, opts);
  }

  /**
   * Computes the model-visible projected event stream by applying shadow compaction
   * surfaceOps in order without mutating underlying events.
   */
  async readProjected(projectId) {
    const events = await this.readAll(projectId);
    return projectSessionEvents(events);
  }
}

export function projectSessionEvents(events = []) {
  const list = Array.isArray(events) ? events : [];
  const compactions = list.filter(
    (ev) => ev?.type === 'compaction/summary' && ev?.payload?.surfaceOp?.op === 'replace'
  );
  if (!compactions.length) return list.slice();

  const suppressedRanges = compactions.map((c) => ({
    startSeq: Number(c.payload.surfaceOp.startSeq || 0),
    endSeq: Number(c.payload.surfaceOp.endSeq || 0),
    compactionSeq: Number(c.seq || 0),
  }));

  return list.filter((ev) => {
    if (ev?.type === 'compaction/summary') return true;
    const seq = Number(ev?.seq || 0);
    return !suppressedRanges.some(
      (r) => seq >= r.startSeq && seq <= r.endSeq && seq < r.compactionSeq
    );
  });
}
