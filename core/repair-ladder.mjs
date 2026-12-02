/**
 * WebForge v2 Core — 4-Level Bounded Repair Ladder
 * Strictly stack-agnostic: dispatches deterministic autofixers via the active StackProfile,
 * enforces hard per-signature & per-episode caps, detects non-convergence / doom loops,
 * protects locked paths, and always terminates cleanly (healed, fallback, or rollback).
 *
 * Levels:
 *   Level 1 — Deterministic autofixers (0 LLM calls, max 2 passes)
 *   Level 2 — Targeted narrow-window (+/-15 lines) SEARCH/REPLACE patch (max 2 LLM calls)
 *   Level 3 — Scoped single-file / single-section regeneration (max 1 LLM call)
 *   Level 4 — Deterministic fallback to verified default or explicit rollback signal (0 LLM calls)
 */

import {
  computeDiagnosticSignature,
  countErrorDiagnostics,
  dedupeDiagnostics,
} from './diagnostics.mjs';
import { applyPatchSet, buildTargetedPatchContext } from './patch-apply.mjs';

export const DEFAULT_REPAIR_CAPS = Object.freeze({
  maxLevel1Passes: 2,
  maxLevel2Attempts: 2,
  maxLevel3Attempts: 1,
  maxPerSignatureAttempts: 2,
  maxLlmCallsPerEpisode: 3,
  windowRadius: 15,
});

function pickPrimaryError(diagnostics = []) {
  const errors = (Array.isArray(diagnostics) ? diagnostics : []).filter(
    (d) => d && d.severity !== 'warning'
  );
  return errors[0] || null;
}

function applyAutofixerAction(candidate, action) {
  if (!action || typeof action !== 'object') return false;
  let mutated = false;

  if (action.files && typeof action.files === 'object') {
    const prevSnapshot = candidate.snapshot();
    // Apply deletions first (files removed by autofixer, e.g. competing entry scripts)
    for (const oldPath of Object.keys(prevSnapshot)) {
      if (!Object.prototype.hasOwnProperty.call(action.files, oldPath)) {
        const res = candidate.deleteFile(oldPath, { systemOverride: Boolean(action.systemOverride) });
        if (res.ok) mutated = true;
      }
    }
    // Apply creations & updates
    for (const [filePath, content] of Object.entries(action.files)) {
      if (typeof content !== 'string') continue;
      if (prevSnapshot[filePath] !== content) {
        const res = candidate.writeFile(filePath, content, { systemOverride: Boolean(action.systemOverride) });
        if (res.ok) mutated = true;
      }
    }
    return mutated;
  }

  if (action.rename && action.rename.from && action.rename.to) {
    const snap = candidate.snapshot();
    const content = typeof action.content === 'string' ? action.content : snap[action.rename.from];
    if (typeof content === 'string') {
      const del = candidate.deleteFile(action.rename.from, { systemOverride: Boolean(action.systemOverride) });
      const wr = candidate.writeFile(action.rename.to, content, { systemOverride: Boolean(action.systemOverride) });
      if (del.ok && wr.ok) mutated = true;
    }
  } else if (typeof action.path === 'string' && typeof action.content === 'string') {
    const snap = candidate.snapshot();
    if (snap[action.path] !== action.content) {
      const wr = candidate.writeFile(action.path, action.content, { systemOverride: Boolean(action.systemOverride) });
      if (wr.ok) mutated = true;
    }
  }

  return mutated;
}

function restoreCandidateSnapshot(candidate, snapshot) {
  const current = candidate.snapshot();
  for (const p of Object.keys(current)) {
    if (!Object.prototype.hasOwnProperty.call(snapshot, p)) {
      candidate.deleteFile(p, { systemOverride: true });
    }
  }
  for (const [p, content] of Object.entries(snapshot)) {
    if (current[p] !== content) {
      candidate.writeFile(p, content, { systemOverride: true });
    }
  }
}

/**
 * Runs the 4-level bounded repair ladder against an open `CandidateWorkspace`.
 */
export async function runRepairLadder({
  candidate,
  profile,
  initialGateResult,
  runGate,
  requestTargetedPatch = null,
  regenerateSection = null,
  applyDeterministicFallback = null,
  sessionLog = null,
  projectId = '',
  turnId = '',
  caps = {},
} = {}) {
  if (!candidate || typeof candidate.snapshot !== 'function') {
    throw new TypeError('runRepairLadder requires an open CandidateWorkspace');
  }
  if (typeof runGate !== 'function') {
    throw new TypeError('runRepairLadder requires a runGate(files) function');
  }

  const limits = { ...DEFAULT_REPAIR_CAPS, ...(caps || {}) };
  const autofixers = profile?.autofixers && typeof profile.autofixers === 'object' ? profile.autofixers : {};

  let gateResult = initialGateResult || (await runGate(candidate.snapshot()));
  let diagnostics = dedupeDiagnostics(gateResult?.diagnostics || []);
  let errorCount = countErrorDiagnostics(diagnostics);

  const history = [];
  const signatureCounts = new Map();
  let llmCalls = 0;
  let levelReached = 0;
  let doomLoopDetected = false;
  let usedFallback = false;
  let fallbackNote = '';

  const emitLog = async (type, payload) => {
    if (sessionLog && projectId) {
      await sessionLog.append(projectId, type, payload, { turnId, stage: 'REPAIR' });
    }
  };

  if (gateResult?.passed && errorCount === 0) {
    return {
      ok: true,
      levelReached: 0,
      llmCalls: 0,
      usedFallback: false,
      doomLoopDetected: false,
      needsRollback: false,
      gateResult,
      history,
    };
  }

  // ── LEVEL 1: Deterministic Autofixers (0 LLM calls, max 2 passes) ──
  for (let pass = 1; pass <= limits.maxLevel1Passes; pass++) {
    let anyApplied = false;
    const appliedNotes = [];

    for (const diag of diagnostics) {
      if (diag.severity === 'warning') continue;
      const fixer = typeof autofixers[diag.code] === 'function'
        ? autofixers[diag.code]
        : (typeof autofixers['*'] === 'function' ? autofixers['*'] : null);
      if (!fixer) continue;

      // Never allow autofixer to touch a locked file unless autofixer explicitly targets unlocked paths
      if (candidate.isLocked(diag.file)) continue;

      const filesBefore = candidate.snapshot();
      let action = null;
      try {
        action = await fixer({
          files: filesBefore,
          diagnostic: diag,
          diagnostics,
          lockedPaths: candidate.lockedPaths,
        });
      } catch {
        action = null;
      }

      if (action && applyAutofixerAction(candidate, action)) {
        anyApplied = true;
        appliedNotes.push(action.note || `Autofixed ${diag.code} in ${diag.file}`);
      }
    }

    if (!anyApplied) break;

    levelReached = Math.max(levelReached, 1);
    gateResult = await runGate(candidate.snapshot());
    diagnostics = dedupeDiagnostics(gateResult?.diagnostics || []);
    errorCount = countErrorDiagnostics(diagnostics);

    const record = {
      level: 1,
      pass,
      appliedNotes,
      remainingErrors: errorCount,
      passed: Boolean(gateResult?.passed && errorCount === 0),
    };
    history.push(record);
    await emitLog('repair/attempt', record);

    if (record.passed) {
      await emitLog('repair/complete', { ok: true, levelReached: 1, llmCalls: 0, usedFallback: false });
      return {
        ok: true,
        levelReached: 1,
        llmCalls: 0,
        usedFallback: false,
        doomLoopDetected: false,
        needsRollback: false,
        gateResult,
        history,
      };
    }
  }

  // ── LEVEL 2: Targeted Narrow-Window SEARCH/REPLACE Patch ──
  if (typeof requestTargetedPatch === 'function') {
    for (let attempt = 1; attempt <= limits.maxLevel2Attempts; attempt++) {
      if (llmCalls >= limits.maxLlmCallsPerEpisode) break;

      const primary = pickPrimaryError(diagnostics);
      if (!primary) break;
      if (candidate.isLocked(primary.file)) {
        history.push({ level: 2, attempt, skipped: true, reason: 'LOCKED_PATH', file: primary.file });
        break;
      }

      const sig = computeDiagnosticSignature(primary);
      const seenCount = signatureCounts.get(sig) || 0;
      if (seenCount >= limits.maxPerSignatureAttempts) {
        doomLoopDetected = true;
        history.push({ level: 2, attempt, aborted: true, reason: 'SIGNATURE_CAP', signature: sig });
        break;
      }
      signatureCounts.set(sig, seenCount + 1);

      const snapshotBefore = candidate.snapshot();
      const targetSource = snapshotBefore[primary.file];
      if (typeof targetSource !== 'string') break;

      const patchCtx = buildTargetedPatchContext(targetSource, primary, {
        windowRadius: limits.windowRadius,
      });

      levelReached = Math.max(levelReached, 2);
      llmCalls += 1;

      let rawPatch = '';
      try {
        rawPatch = await requestTargetedPatch({
          diagnostic: primary,
          context: patchCtx,
          attempt,
          llmCallIndex: llmCalls,
        });
      } catch (err) {
        history.push({ level: 2, attempt, applied: false, reason: err?.message || 'LLM_ERROR', signature: sig });
        break;
      }

      const patchRes = applyPatchSet(targetSource, rawPatch, { hintLine: primary.line });
      if (!patchRes.ok) {
        const rec = {
          level: 2,
          attempt,
          applied: false,
          reason: patchRes.reason,
          signature: sig,
          remainingErrors: errorCount,
        };
        history.push(rec);
        await emitLog('repair/attempt', rec);
        // Failed match -> escalate cleanly to Level 3 instead of looping
        break;
      }

      const writeRes = candidate.writeFile(primary.file, patchRes.content);
      if (!writeRes.ok) {
        history.push({ level: 2, attempt, applied: false, reason: writeRes.reason, signature: sig });
        break;
      }

      const nextGate = await runGate(candidate.snapshot());
      const nextDiagnostics = dedupeDiagnostics(nextGate?.diagnostics || []);
      const nextErrorCount = countErrorDiagnostics(nextDiagnostics);
      const nextPrimary = pickPrimaryError(nextDiagnostics);
      const nextSig = nextPrimary ? computeDiagnosticSignature(nextPrimary) : '';

      const converged = Boolean(nextGate?.passed && nextErrorCount === 0) || nextErrorCount < errorCount;
      const repeatedSameError = Boolean(nextSig && nextSig === sig);

      const rec = {
        level: 2,
        attempt,
        applied: true,
        strategies: patchRes.strategies,
        signature: sig,
        beforeErrors: errorCount,
        remainingErrors: nextErrorCount,
        converged,
        repeatedSameError,
      };
      history.push(rec);
      await emitLog('repair/attempt', rec);

      if (nextGate?.passed && nextErrorCount === 0) {
        gateResult = nextGate;
        diagnostics = nextDiagnostics;
        errorCount = 0;
        await emitLog('repair/complete', { ok: true, levelReached: 2, llmCalls, usedFallback: false });
        return {
          ok: true,
          levelReached: 2,
          llmCalls,
          usedFallback: false,
          doomLoopDetected: false,
          needsRollback: false,
          gateResult,
          history,
        };
      }

      if (!converged || repeatedSameError) {
        // Non-convergent patch: revert it so we never accumulate broken diffs, then escalate
        restoreCandidateSnapshot(candidate, snapshotBefore);
        if (repeatedSameError) doomLoopDetected = true;
        break;
      }

      // Strictly improved: keep progress and continue within caps
      gateResult = nextGate;
      diagnostics = nextDiagnostics;
      errorCount = nextErrorCount;
    }
  }

  // ── LEVEL 3: Regenerate Single Broken Section / File ──
  if (
    typeof regenerateSection === 'function' &&
    llmCalls < limits.maxLlmCallsPerEpisode &&
    limits.maxLevel3Attempts > 0
  ) {
    for (let attempt = 1; attempt <= limits.maxLevel3Attempts; attempt++) {
      if (llmCalls >= limits.maxLlmCallsPerEpisode) break;
      const primary = pickPrimaryError(diagnostics);
      if (!primary) break;
      if (candidate.isLocked(primary.file)) {
        history.push({ level: 3, attempt, skipped: true, reason: 'LOCKED_PATH', file: primary.file });
        break;
      }

      const sig = computeDiagnosticSignature(primary);
      const snapshotBefore = candidate.snapshot();
      levelReached = Math.max(levelReached, 3);
      llmCalls += 1;

      let regenOut = null;
      try {
        regenOut = await regenerateSection({
          file: primary.file,
          diagnostic: primary,
          diagnostics: diagnostics.filter((d) => d.file === primary.file),
          currentContent: snapshotBefore[primary.file] || '',
          attempt,
          llmCallIndex: llmCalls,
        });
      } catch (err) {
        history.push({ level: 3, attempt, applied: false, reason: err?.message || 'LLM_ERROR', signature: sig });
        break;
      }

      const nextContent = typeof regenOut === 'string'
        ? regenOut
        : (typeof regenOut?.content === 'string' ? regenOut.content : null);

      if (!nextContent) {
        history.push({ level: 3, attempt, applied: false, reason: 'EMPTY_REGENERATION', signature: sig });
        break;
      }

      const writeRes = candidate.writeFile(primary.file, nextContent);
      if (!writeRes.ok) {
        history.push({ level: 3, attempt, applied: false, reason: writeRes.reason, signature: sig });
        break;
      }

      const nextGate = await runGate(candidate.snapshot());
      const nextDiagnostics = dedupeDiagnostics(nextGate?.diagnostics || []);
      const nextErrorCount = countErrorDiagnostics(nextDiagnostics);
      const nextPrimary = pickPrimaryError(nextDiagnostics);
      const nextSig = nextPrimary ? computeDiagnosticSignature(nextPrimary) : '';

      const rec = {
        level: 3,
        attempt,
        file: primary.file,
        applied: true,
        beforeErrors: errorCount,
        remainingErrors: nextErrorCount,
        passed: Boolean(nextGate?.passed && nextErrorCount === 0),
      };
      history.push(rec);
      await emitLog('repair/attempt', rec);

      if (rec.passed) {
        gateResult = nextGate;
        diagnostics = nextDiagnostics;
        errorCount = 0;
        await emitLog('repair/complete', { ok: true, levelReached: 3, llmCalls, usedFallback: false });
        return {
          ok: true,
          levelReached: 3,
          llmCalls,
          usedFallback: false,
          doomLoopDetected,
          needsRollback: false,
          gateResult,
          history,
        };
      }

      if (nextSig && nextSig === sig) {
        doomLoopDetected = true;
      }
      // Revert unsuccessful regeneration before Level 4 fallback
      restoreCandidateSnapshot(candidate, snapshotBefore);
    }
  }

  // ── LEVEL 4: Deterministic Fallback (0 LLM calls) or Clean Rollback Signal ──
  levelReached = 4;
  if (typeof applyDeterministicFallback === 'function') {
    const primary = pickPrimaryError(diagnostics);
    const snapshotBefore = candidate.snapshot();
    try {
      const fb = await applyDeterministicFallback({
        candidate,
        brokenFile: primary?.file || '',
        diagnostics,
      });
      if (fb && fb.applied) {
        const fbGate = await runGate(candidate.snapshot());
        const fbDiags = dedupeDiagnostics(fbGate?.diagnostics || []);
        const fbErrors = countErrorDiagnostics(fbDiags);
        const rec = {
          level: 4,
          usedFallback: true,
          note: fb.note || 'Restored verified default component for broken section',
          remainingErrors: fbErrors,
          passed: Boolean(fbGate?.passed && fbErrors === 0),
        };
        history.push(rec);
        await emitLog('repair/attempt', rec);

        if (rec.passed) {
          usedFallback = true;
          fallbackNote = rec.note;
          gateResult = fbGate;
          diagnostics = fbDiags;
          errorCount = 0;
          await emitLog('repair/complete', {
            ok: true,
            levelReached: 4,
            llmCalls,
            usedFallback: true,
            fallbackNote,
            doomLoopDetected,
          });
          return {
            ok: true,
            levelReached: 4,
            llmCalls,
            usedFallback: true,
            fallbackNote,
            doomLoopDetected,
            needsRollback: false,
            gateResult,
            history,
          };
        }
        restoreCandidateSnapshot(candidate, snapshotBefore);
      }
    } catch {
      restoreCandidateSnapshot(candidate, snapshotBefore);
    }
  }

  const abortReason = doomLoopDetected ? 'doom_loop' : 'cap_exceeded';
  await emitLog('repair/complete', {
    ok: false,
    levelReached: 4,
    llmCalls,
    usedFallback: false,
    doomLoopDetected,
    needsRollback: true,
    abortReason,
    remainingErrors: errorCount,
  });

  return {
    ok: false,
    levelReached: 4,
    llmCalls,
    usedFallback: false,
    doomLoopDetected,
    needsRollback: true,
    abortReason,
    gateResult: {
      ...gateResult,
      passed: false,
      diagnostics,
    },
    history,
  };
}
