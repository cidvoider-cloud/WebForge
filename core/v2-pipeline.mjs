/**
 * WebForge v2 Core — Unified End-to-End Pipeline Orchestrator
 * Strictly stack-agnostic: coordinates PLAN -> ASSEMBLE -> FILL -> GATE -> REPAIR -> VERIFY -> COMMIT
 * across any StackProfile and any StorageAdapter.
 */

import {
  PIPELINE_STAGES,
  MODEL_TIERS,
  assertStackProfile,
} from './types.mjs';
import { SessionLog } from './session-log.mjs';
import { CheckpointStore } from './checkpoint-store.mjs';
import { StageRunner } from './stage-runner.mjs';
import { StageWatchdog, normalizeWatchdogError } from './watchdog.mjs';
import { createSlotStageHandlers } from './slot-engine.mjs';
import { runRepairLadder } from './repair-ladder.mjs';
import { evaluateProjectQuality } from './qa-runner.mjs';
import { resolveStageThinkingConfig } from './model-profiles.mjs';
import {
  buildTurnObservabilityReport,
  formatCopyDiagnosticsText,
} from './observability.mjs';

/**
 * Runs a complete WebForge v2 generation turn with atomic checkpoints, bounded repair,
 * deterministic quality verification, and structured per-turn observability.
 */
export async function executeV2Turn({
  projectId,
  turnId = '',
  prompt = '',
  stackProfile,
  catalog = [],
  storageAdapter,
  modelTier = MODEL_TIERS.LOW,
  thinkingLevel = 'auto',
  disableThinking = false,
  contextBudgetLabel = 'Auto',
  modelMeta = {},
  fallbackFiles = {},
  callModel = null,
  runPreviewVerify = null,
  qaOptions = {},
  signal = null,
  onStageEvent = null,
} = {}) {
  assertStackProfile(stackProfile);
  if (!projectId) throw new TypeError('executeV2Turn requires projectId');

  const resolvedTurnId = turnId || `turn-${Date.now().toString(36)}`;
  const sessionLog = new SessionLog(storageAdapter);
  const checkpointStore = new CheckpointStore(storageAdapter);
  const runner = new StageRunner({ sessionLog, checkpointStore });

  let totalReasoningChars = 0;
  let totalReasoningTokens = 0;
  let thinkingBudgetExceeded = false;
  let latestGateResult = null;
  let latestQaResult = null;
  let latestRepairResult = null;

  const fullModelMeta = {
    providerId: String(modelMeta?.providerId || ''),
    modelId: String(modelMeta?.modelId || ''),
    reliabilityTier: modelTier,
    thinkingLevel: disableThinking ? 'off' : thinkingLevel,
    disableThinking: Boolean(disableThinking),
    contextBudgetLabel: String(contextBudgetLabel || 'Auto'),
    temperature: modelMeta?.temperature ?? null,
    maxTokens: modelMeta?.maxTokens ?? null,
  };

  const invokeModelForStage = async (stage, promptText, stageOpts = {}) => {
    if (typeof callModel !== 'function') {
      return { text: '', reasoning: '' };
    }
    const thinkingCfg = resolveStageThinkingConfig({
      stage,
      modelTier,
      userThinkingLevel: thinkingLevel,
      disableThinking,
    });

    const watchdog = new StageWatchdog({
      stage,
      wallTimeoutMs: thinkingCfg.wallTimeoutMs,
      idleTimeoutMs: thinkingCfg.idleTimeoutMs,
      maxReasoningChars: thinkingCfg.maxReasoningChars,
      externalSignal: signal,
    });

    let out;
    try {
      out = await callModel({
        stage,
        prompt: promptText,
        thinkingConfig: thinkingCfg,
        signal: watchdog.signal,
        heartbeat: (delta = 1) => watchdog.recordActivity({ outputCharsDelta: delta }),
        reportReasoning: (delta = 1) => watchdog.recordActivity({ reasoningCharsDelta: delta }),
        ...stageOpts,
      });
    } catch (err) {
      throw normalizeWatchdogError(err, watchdog);
    } finally {
      watchdog.dispose();
    }

    const reasoningStr = String(out?.reasoning || '');
    if (reasoningStr.length > 0) {
      totalReasoningChars += reasoningStr.length;
      totalReasoningTokens += Math.ceil(reasoningStr.length / 3.8);
      await sessionLog.recordReasoning(projectId, resolvedTurnId, stage, reasoningStr);
    }

    return typeof out === 'string' ? out : String(out?.text ?? '');
  };

  const resolvedCatalog =
    Array.isArray(catalog) && catalog.length > 0
      ? catalog
      : (Array.isArray(stackProfile.libraryAdapter?.defaultCatalog) ? stackProfile.libraryAdapter.defaultCatalog : []);

  const slotHandlers = createSlotStageHandlers({
    profile: stackProfile,
    catalog: resolvedCatalog,
    themePresets: Array.isArray(stackProfile.themePresets) ? stackProfile.themePresets : [],
    modelTier,
    requestPlanJson: callModel
      ? async ({ prompt: planPrompt }) => invokeModelForStage(PIPELINE_STAGES.PLAN, planPrompt)
      : null,
    requestSlotFillJson: callModel
      ? async ({ prompt: fillPrompt }) => invokeModelForStage(PIPELINE_STAGES.FILL, fillPrompt)
      : null,
  });

  const runGate = async (files) => {
    if (typeof stackProfile.gate.compileProject === 'function') {
      return stackProfile.gate.compileProject(files);
    }
    const diagnostics = [];
    diagnostics.push(...stackProfile.gate.fileConventions.oneStackCheck(files));
    for (const [filePath, content] of Object.entries(files || {})) {
      if (typeof content !== 'string') continue;
      const parsed = await stackProfile.gate.parse(filePath, content);
      if (parsed && !parsed.ok && Array.isArray(parsed.diagnostics)) {
        diagnostics.push(...parsed.diagnostics);
      }
      diagnostics.push(...stackProfile.gate.resolveImports(filePath, content, files));
    }
    return {
      passed: diagnostics.length === 0,
      ok: diagnostics.length === 0,
      compiled: {},
      diagnostics,
      engineKind: stackProfile.runtime?.kind || 'gate',
    };
  };

  const handlers = {
    [PIPELINE_STAGES.PLAN]: slotHandlers[PIPELINE_STAGES.PLAN],
    [PIPELINE_STAGES.ASSEMBLE]: slotHandlers[PIPELINE_STAGES.ASSEMBLE],
    [PIPELINE_STAGES.FILL]: slotHandlers[PIPELINE_STAGES.FILL],

    [PIPELINE_STAGES.GATE]: async (ctx) => {
      const res = await runGate(ctx.candidate.snapshot());
      latestGateResult = res;
      return res;
    },

    [PIPELINE_STAGES.REPAIR]: async (ctx) => {
      const rep = await runRepairLadder({
        candidate: ctx.candidate,
        profile: stackProfile,
        initialGateResult: ctx.gateResult,
        runGate,
        requestTargetedPatch: callModel
          ? async ({ prompt: patchPrompt, file }) => invokeModelForStage(PIPELINE_STAGES.REPAIR, patchPrompt, { file })
          : null,
        regenerateSection: callModel
          ? async ({ prompt: regenPrompt, file }) => invokeModelForStage(PIPELINE_STAGES.REPAIR, regenPrompt, { file })
          : null,
        applyDeterministicFallback: ctx.assembledMeta?.files
          ? async (cand) => {
              cand.applyFileMap(ctx.assembledMeta.files, { systemOverride: true });
              return { applied: true, note: 'Restored verified library scaffold' };
            }
          : null,
        sessionLog,
        projectId,
        turnId: resolvedTurnId,
      });
      latestRepairResult = rep;
      if (rep.gateResult) latestGateResult = rep.gateResult;
      return rep;
    },

    [PIPELINE_STAGES.VERIFY]: async (ctx) => {
      const files = ctx.candidate.snapshot();
      let previewSnapshot = null;

      if (typeof runPreviewVerify === 'function') {
        previewSnapshot = await runPreviewVerify({
          files,
          compiled: latestGateResult?.compiled || {},
          plan: ctx.plan,
          assembled: ctx.assembledMeta,
        });
      }

      const qa = await evaluateProjectQuality({
        profile: stackProfile,
        files,
        expectedMarkers: ctx.expectedMarkers || ctx.assembledMeta?.expectedMarkers || [],
        lockedPaths: Array.from(ctx.candidate.lockedPaths || []),
        previewSnapshot,
        qaOptions,
      });
      latestQaResult = qa;
      return {
        passed: qa.passed,
        diagnostics: qa.diagnostics,
        qaSummary: qa.summary,
        qaResult: qa,
      };
    },
  };

  const turnResult = await runner.runTurn({
    projectId,
    turnId: resolvedTurnId,
    stackId: stackProfile.id,
    intent: 'build',
    prompt,
    modelMeta: fullModelMeta,
    fallbackFiles,
    handlers,
    onStageEvent,
  });

  if (turnResult.abortCause === 'thinking_budget_exceeded') {
    thinkingBudgetExceeded = true;
  }

  const report = buildTurnObservabilityReport({
    turnId: resolvedTurnId,
    projectId,
    stackId: stackProfile.id,
    status: turnResult.status,
    prompt,
    totalMs: turnResult.totalMs,
    stageTimings: turnResult.stageTimings,
    modelMeta: fullModelMeta,
    gateResult: latestGateResult,
    repairResult: latestRepairResult || turnResult.repairResult,
    qaResult: latestQaResult,
    thinkingStats: {
      chars: totalReasoningChars,
      estTokens: totalReasoningTokens,
      budgetExceeded: thinkingBudgetExceeded,
    },
    checkpointId: turnResult.checkpoint?.id || null,
    baseCheckpointId: turnResult.checkpoint?.parentId || turnResult.restoredCheckpointId || null,
    abortCause: turnResult.abortCause || null,
    abortMessage: turnResult.abortMessage || '',
    diagnostics: turnResult.diagnostics || [],
  });

  const copyDiagnosticsText = formatCopyDiagnosticsText(report);

  return {
    ok: turnResult.ok,
    status: turnResult.status,
    turnId: resolvedTurnId,
    checkpoint: turnResult.checkpoint || null,
    files: turnResult.files,
    report,
    copyDiagnosticsText,
    turnResult,
  };
}
