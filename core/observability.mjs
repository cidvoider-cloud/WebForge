/**
 * WebForge v2 Core — Per-Turn Observability & Clean Diagnostics Formatter (R9)
 * Strictly stack-agnostic: zero framework, bundler, or package-manager references.
 *
 * Produces:
 *   - Structured per-turn telemetry records (model id, params, stage timings, gate & QA results,
 *     repair level reached, reasoning size, abort cause)
 *   - SessionLog event replay -> per-turn summary list
 *   - Stack-frame-noise-free "Copy diagnostics" plain-text block
 */

import {
  stripStackNoise,
  formatCleanDiagnosticsSummary,
  dedupeDiagnostics,
  countErrorDiagnostics,
} from './diagnostics.mjs';

function roundMs(val) {
  const n = Number(val || 0);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

/**
 * Builds a clean, serializable per-turn observability report.
 */
export function buildTurnObservabilityReport({
  turnId = '',
  projectId = '',
  stackId = '',
  status = 'green',
  prompt = '',
  totalMs = 0,
  stageTimings = {},
  modelMeta = {},
  gateResult = null,
  repairResult = null,
  qaResult = null,
  thinkingStats = null,
  checkpointId = null,
  baseCheckpointId = null,
  abortCause = null,
  abortMessage = '',
  diagnostics = [],
  timestamp = Date.now(),
} = {}) {
  const cleanDiags = dedupeDiagnostics(diagnostics || []);
  const cleanStageTimings = {};
  for (const [k, v] of Object.entries(stageTimings || {})) {
    cleanStageTimings[k] = roundMs(v);
  }

  return {
    schemaVersion: 2,
    turnId: String(turnId || ''),
    projectId: String(projectId || ''),
    stackId: String(stackId || ''),
    timestamp: Number(timestamp) || Date.now(),
    status: String(status || 'green'),
    promptPreview: String(prompt || '').replace(/\s+/g, ' ').trim().slice(0, 180),
    totalMs: roundMs(totalMs),
    stageTimings: cleanStageTimings,
    model: {
      providerId: String(modelMeta?.providerId || ''),
      modelId: String(modelMeta?.modelId || ''),
      reliabilityTier: String(modelMeta?.reliabilityTier || 'low'),
      thinkingLevel: String(modelMeta?.thinkingLevel || 'auto'),
      disableThinking: Boolean(modelMeta?.disableThinking),
      contextBudgetLabel: String(modelMeta?.contextBudgetLabel || 'Auto'),
      temperature: modelMeta?.temperature ?? null,
      maxTokens: modelMeta?.maxTokens ?? null,
    },
    gate: {
      passed: Boolean(gateResult?.passed),
      errorCount: countErrorDiagnostics(gateResult?.diagnostics || []),
      engineKind: String(gateResult?.engineKind || ''),
    },
    repair: {
      attempted: Boolean(repairResult && (repairResult.levelReached > 0 || repairResult.iterations > 0)),
      levelReached: Number(repairResult?.levelReached || 0),
      iterations: Number(repairResult?.iterations || 0),
      autofixesApplied: Array.isArray(repairResult?.autofixesApplied)
        ? repairResult.autofixesApplied.slice(0, 12)
        : [],
      stoppedReason: String(repairResult?.stoppedReason || ''),
    },
    qa: qaResult
      ? {
          passed: Boolean(qaResult.passed),
          errorCount: Number(qaResult.errorCount || 0),
          worstContrastRatio: qaResult.checks?.contrast?.worstRatio ?? null,
          mobileOverflowPx: qaResult.checks?.mobileOverflow375?.overflowPx ?? 0,
          markersPresent: Number(qaResult.checks?.libraryFidelity?.presentCount || 0),
          markersExpected: Number(qaResult.checks?.libraryFidelity?.expectedCount || 0),
          runtimeErrors: Number(qaResult.checks?.runtimeConsole?.errorCount || 0),
        }
      : null,
    thinking: {
      chars: Math.max(0, Number(thinkingStats?.chars || 0)),
      estTokens: Math.max(0, Number(thinkingStats?.estTokens || 0)),
      budgetExceeded: Boolean(thinkingStats?.budgetExceeded),
    },
    checkpoint: {
      committedId: checkpointId || null,
      baseCheckpointId: baseCheckpointId || null,
    },
    abort: abortCause
      ? {
          cause: String(abortCause),
          message: stripStackNoise(abortMessage || ''),
        }
      : null,
    diagnostics: cleanDiags,
  };
}

/**
 * Reconstructs compact per-turn observability records from an append-only SessionLog event stream.
 */
export function summarizeSessionLogTurns(events = []) {
  const byTurn = new Map();
  const order = [];

  for (const ev of Array.isArray(events) ? events : []) {
    const turnId = String(ev?.turnId || '').trim();
    if (!turnId) continue;

    if (!byTurn.has(turnId)) {
      byTurn.set(turnId, {
        turnId,
        projectId: String(ev.projectId || ''),
        startedAt: Number(ev.ts || 0),
        endedAt: null,
        status: 'running',
        stackId: '',
        promptPreview: '',
        modelMeta: null,
        baseCheckpointId: null,
        checkpointId: null,
        stageTimings: {},
        totalMs: 0,
        repairLevel: 0,
        reasoningChars: 0,
        reasoningTokens: 0,
        abortCause: null,
        abortMessage: '',
        diagnostics: [],
      });
      order.push(turnId);
    }

    const rec = byTurn.get(turnId);
    const p = ev.payload || {};

    if (ev.type === 'turn/start') {
      rec.stackId = String(p.stackId || rec.stackId);
      rec.promptPreview = String(p.promptPreview || rec.promptPreview);
      rec.modelMeta = p.modelMeta || rec.modelMeta;
      rec.baseCheckpointId = p.baseCheckpointId || rec.baseCheckpointId;
    } else if (ev.type === 'stage/end' && p.stage) {
      rec.stageTimings[p.stage] = (rec.stageTimings[p.stage] || 0) + roundMs(p.elapsedMs);
      if (p.checkpointId) rec.checkpointId = p.checkpointId;
    } else if (ev.type === 'stage/reasoning') {
      rec.reasoningChars += Math.max(0, Number(p.chars || 0));
      rec.reasoningTokens += Math.max(0, Number(p.estTokens || 0));
    } else if (ev.type === 'turn/end') {
      rec.status = String(p.status || 'green');
      rec.totalMs = roundMs(p.totalMs);
      rec.endedAt = Number(ev.ts || Date.now());
      rec.checkpointId = p.checkpointId || rec.checkpointId;
      rec.repairLevel = Number(p.repairLevel || 0);
      if (p.stageTimings && typeof p.stageTimings === 'object') {
        rec.stageTimings = { ...rec.stageTimings, ...p.stageTimings };
      }
    } else if (ev.type === 'turn/abort') {
      rec.status = String(p.status || 'rolled_back');
      rec.totalMs = roundMs(p.totalMs);
      rec.endedAt = Number(ev.ts || Date.now());
      rec.abortCause = String(p.abortCause || p.cause || 'internal_error');
      rec.abortMessage = stripStackNoise(p.abortMessage || p.message || '');
      if (p.restoredCheckpointId) rec.baseCheckpointId = p.restoredCheckpointId;
      if (p.stageTimings && typeof p.stageTimings === 'object') {
        rec.stageTimings = { ...rec.stageTimings, ...p.stageTimings };
      }
      if (Array.isArray(p.diagnostics)) {
        rec.diagnostics = dedupeDiagnostics(p.diagnostics);
      }
    }
  }

  return order.map((id) => byTurn.get(id));
}

/**
 * Formats a clean, stack-frame-noise-free plain-text diagnostics block for "Copy diagnostics" (R9).
 */
export function formatCopyDiagnosticsText(report = {}) {
  const r = report || {};
  const m = r.model || {};
  const lines = [
    'WebForge Diagnostics Report',
    '===========================',
    `Turn ID:      ${r.turnId || 'n/a'}`,
    `Status:       ${String(r.status || 'unknown').toUpperCase()}`,
    `Stack:        ${r.stackId || 'unknown'}`,
    `Model:        ${m.providerId ? `${m.providerId} / ` : ''}${m.modelId || 'unconfigured'} (tier: ${m.reliabilityTier || 'low'})`,
    `Thinking:     ${m.disableThinking ? 'disabled (off)' : (m.thinkingLevel || 'auto')}${r.thinking?.chars ? ` · ${r.thinking.chars} chars (~${r.thinking.estTokens} tok)` : ''}`,
    `Context:      ${m.contextBudgetLabel || 'Auto'}`,
    `Total Time:   ${roundMs(r.totalMs)} ms`,
  ];

  const timingEntries = Object.entries(r.stageTimings || {});
  if (timingEntries.length) {
    lines.push(
      `Stages:       ${timingEntries.map(([st, ms]) => `${st}=${roundMs(ms)}ms`).join(', ')}`
    );
  }

  if (r.gate) {
    lines.push(
      `Gate:         ${r.gate.passed ? 'PASS' : `FAIL (${r.gate.errorCount} error(s))`}${r.gate.engineKind ? ` [${r.gate.engineKind}]` : ''}`
    );
  }

  if (r.repair) {
    const repStatus = r.repair.attempted
      ? `Level ${r.repair.levelReached} (${r.repair.iterations} iter${r.repair.stoppedReason ? `, ${r.repair.stoppedReason}` : ''})`
      : 'Not needed (Level 0)';
    lines.push(`Repair:       ${repStatus}`);
  }

  if (r.qa) {
    const contrastTxt = r.qa.worstContrastRatio ? `${r.qa.worstContrastRatio}:1 min` : 'n/a';
    lines.push(
      `Quality QA:   ${r.qa.passed ? 'PASS' : `FAIL (${r.qa.errorCount} error(s))`} · contrast=${contrastTxt} · mobile375=+${r.qa.mobileOverflowPx}px · markers=${r.qa.markersPresent}/${r.qa.markersExpected} · consoleErr=${r.qa.runtimeErrors}`
    );
  }

  if (r.checkpoint?.committedId) {
    lines.push(`Checkpoint:   ${r.checkpoint.committedId} (green)`);
  } else if (r.checkpoint?.baseCheckpointId) {
    lines.push(`Rollback:     Preserved last green checkpoint ${r.checkpoint.baseCheckpointId}`);
  }

  if (r.abort?.cause) {
    lines.push(`Abort Cause:  ${r.abort.cause} — ${stripStackNoise(r.abort.message || '')}`);
  }

  const diags = dedupeDiagnostics(r.diagnostics || []);
  if (diags.length) {
    lines.push('', 'Diagnostics (stack noise stripped):', formatCleanDiagnosticsSummary(diags, 10));
  } else {
    lines.push('', 'Diagnostics:  None (0 errors)');
  }

  return lines.join('\n');
}
