/**
 * WebForge v2 Core — Explicit Stage State Machine Runner
 * Runs PLAN → ASSEMBLE → FILL → GATE → REPAIR → VERIFY → COMMIT with:
 *   - Per-stage timing capture & append-only SessionLog events
 *   - Automatic candidate buffer rollback on any failure or abort
 *   - Zero framework or stack knowledge (all stack behavior enters via handlers/profile)
 */

import { PIPELINE_STAGES, ABORT_CAUSES, StageAbortError } from './types.mjs';
import { normalizeWatchdogError } from './watchdog.mjs';

export class StageRunner {
  constructor({ sessionLog, checkpointStore } = {}) {
    this.sessionLog = sessionLog || null;
    this.checkpointStore = checkpointStore || null;
  }

  /**
   * Executes a pipeline turn deterministically through explicit stages.
   *
   * `handlers` is a map of stage name -> async (ctx) => result.
   * Required minimum for a commit: GATE returns `{ passed: true, diagnostics: [] }`
   * and VERIFY returns `{ passed: true, diagnostics: [] }`.
   */
  async runTurn({
    projectId,
    turnId,
    stackId = '',
    intent = 'build',
    prompt = '',
    modelMeta = null,
    fallbackFiles = {},
    handlers = {},
    onStageEvent = null,
  } = {}) {
    if (!projectId) throw new TypeError('StageRunner.runTurn requires projectId');
    const resolvedTurnId = turnId || `turn-${Date.now().toString(36)}`;
    const turnStartedAt = Date.now();
    const stageTimings = {};
    const stageHistory = [];

    const candidate = this.checkpointStore
      ? await this.checkpointStore.beginCandidate(projectId, { fallbackFiles })
      : null;

    const ctx = {
      projectId,
      turnId: resolvedTurnId,
      stackId,
      intent,
      prompt,
      modelMeta,
      candidate,
      plan: null,
      gateResult: { passed: false, diagnostics: [] },
      verifyResult: { passed: false, diagnostics: [] },
      repairResult: null,
      diagnostics: [],
      committedCheckpoint: null,
      abortCause: null,
      abortMessage: '',
    };

    const logEvent = async (type, payload, stage = '') => {
      if (this.sessionLog) {
        await this.sessionLog.append(projectId, type, payload, { turnId: resolvedTurnId, stage });
      }
      onStageEvent?.({ type, stage, payload, turnId: resolvedTurnId });
    };

    await logEvent('turn/start', {
      intent,
      stackId,
      promptPreview: String(prompt || '').slice(0, 260),
      modelMeta: modelMeta || null,
      baseCheckpointId: candidate?.baseCheckpointId || null,
    });

    const executeStage = async (stageName) => {
      const fn = handlers[stageName];
      if (typeof fn !== 'function') return null;

      const t0 = Date.now();
      await logEvent('stage/start', { stage: stageName }, stageName);
      const result = await fn(ctx);
      const elapsedMs = Math.max(0, Date.now() - t0);
      stageTimings[stageName] = (stageTimings[stageName] || 0) + elapsedMs;
      stageHistory.push({ stage: stageName, elapsedMs, ok: true });
      await logEvent('stage/end', { stage: stageName, elapsedMs, ok: true }, stageName);
      return result;
    };

    try {
      // 1. PLAN
      const planOut = await executeStage(PIPELINE_STAGES.PLAN);
      if (planOut) ctx.plan = planOut;

      // 2. ASSEMBLE
      await executeStage(PIPELINE_STAGES.ASSEMBLE);

      // 3. FILL
      await executeStage(PIPELINE_STAGES.FILL);

      // 4. GATE
      if (typeof handlers[PIPELINE_STAGES.GATE] === 'function') {
        const gRes = await executeStage(PIPELINE_STAGES.GATE);
        ctx.gateResult = gRes || { passed: false, diagnostics: [] };
        ctx.diagnostics = ctx.gateResult.diagnostics || [];
      }

      // 5. REPAIR (only if GATE failed and REPAIR handler provided)
      if (!ctx.gateResult.passed && typeof handlers[PIPELINE_STAGES.REPAIR] === 'function') {
        const rep = await executeStage(PIPELINE_STAGES.REPAIR);
        ctx.repairResult = rep || null;
        if (rep?.gateResult) {
          ctx.gateResult = rep.gateResult;
          ctx.diagnostics = rep.gateResult.diagnostics || [];
        }
      }

      if (!ctx.gateResult.passed) {
        throw new StageAbortError(
          ABORT_CAUSES.CAP_EXCEEDED,
          'Pre-commit gate failed after bounded repair',
          { diagnosticsCount: ctx.diagnostics.length }
        );
      }

      // 6. VERIFY
      if (typeof handlers[PIPELINE_STAGES.VERIFY] === 'function') {
        const vRes = await executeStage(PIPELINE_STAGES.VERIFY);
        ctx.verifyResult = vRes || { passed: false, diagnostics: [] };
        if (!ctx.verifyResult.passed) {
          ctx.diagnostics = ctx.verifyResult.diagnostics || [];
          if (typeof handlers[PIPELINE_STAGES.REPAIR] === 'function') {
            const rep = await executeStage(PIPELINE_STAGES.REPAIR);
            ctx.repairResult = rep || ctx.repairResult;
            if (rep?.verifyResult) {
              ctx.verifyResult = rep.verifyResult;
              ctx.diagnostics = rep.verifyResult.diagnostics || [];
            }
          }
        }
      } else {
        ctx.verifyResult = { passed: true, diagnostics: [] };
      }

      if (!ctx.verifyResult.passed) {
        throw new StageAbortError(
          ABORT_CAUSES.CAP_EXCEEDED,
          'Preview verification failed after bounded repair',
          { diagnosticsCount: ctx.diagnostics.length }
        );
      }

      // 7. COMMIT
      if (this.checkpointStore && candidate) {
        const t0 = Date.now();
        await logEvent('stage/start', { stage: PIPELINE_STAGES.COMMIT }, PIPELINE_STAGES.COMMIT);
        ctx.committedCheckpoint = await this.checkpointStore.commitGreen(candidate, {
          label: String(prompt || 'Green build').slice(0, 60),
          prompt,
          stackId,
          turnId: resolvedTurnId,
          gatePassed: Boolean(ctx.gateResult.passed),
          verifyPassed: Boolean(ctx.verifyResult.passed),
          qaSummary: ctx.verifyResult.qaSummary || null,
          plan: ctx.plan,
          modelMeta,
        });
        const elapsedMs = Math.max(0, Date.now() - t0);
        stageTimings[PIPELINE_STAGES.COMMIT] = elapsedMs;
        stageHistory.push({ stage: PIPELINE_STAGES.COMMIT, elapsedMs, ok: true });
        await logEvent(
          'stage/end',
          { stage: PIPELINE_STAGES.COMMIT, elapsedMs, ok: true, checkpointId: ctx.committedCheckpoint.id },
          PIPELINE_STAGES.COMMIT
        );
      }

      const totalMs = Math.max(0, Date.now() - turnStartedAt);
      await logEvent('turn/end', {
        status: 'green',
        totalMs,
        stageTimings,
        checkpointId: ctx.committedCheckpoint?.id || null,
        repairLevel: ctx.repairResult?.levelReached || 0,
      });

      return {
        ok: true,
        status: 'green',
        turnId: resolvedTurnId,
        totalMs,
        stageTimings,
        stageHistory,
        checkpoint: ctx.committedCheckpoint,
        files: ctx.committedCheckpoint?.files || candidate?.snapshot() || {},
        diagnostics: [],
        repairResult: ctx.repairResult,
        abortCause: null,
      };
    } catch (rawErr) {
      const err = normalizeWatchdogError(rawErr, null);
      const abortCause = err instanceof StageAbortError
        ? err.cause
        : ABORT_CAUSES.INTERNAL_ERROR;
      const abortMessage = err?.message || 'Turn failed';

      ctx.abortCause = abortCause;
      ctx.abortMessage = abortMessage;

      // Enforce R4: ALWAYS roll back uncommitted candidate buffer so broken files are never saved
      const rolledBackFiles = candidate && candidate.status === 'open'
        ? candidate.rollback()
        : null;

      const totalMs = Math.max(0, Date.now() - turnStartedAt);
      await logEvent(
        'turn/abort',
        {
          status: 'rolled_back',
          abortCause,
          abortMessage,
          totalMs,
          stageTimings,
          restoredCheckpointId: candidate?.baseCheckpointId || null,
        },
        PIPELINE_STAGES.ABORT
      );

      return {
        ok: false,
        status: 'rolled_back',
        turnId: resolvedTurnId,
        totalMs,
        stageTimings,
        stageHistory,
        checkpoint: null,
        restoredCheckpointId: candidate?.baseCheckpointId || null,
        files: rolledBackFiles || {},
        diagnostics: ctx.diagnostics,
        repairResult: ctx.repairResult,
        abortCause,
        abortMessage,
      };
    }
  }
}
