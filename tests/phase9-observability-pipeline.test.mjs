import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildTurnObservabilityReport,
  summarizeSessionLogTurns,
  formatCopyDiagnosticsText,
} from '../core/observability.mjs';
import { executeV2Turn } from '../core/v2-pipeline.mjs';
import {
  PIPELINE_STAGES,
  MODEL_TIERS,
  ABORT_CAUSES,
  StageAbortError,
} from '../core/types.mjs';
import { SessionLog } from '../core/session-log.mjs';
import { MemoryStorageAdapter } from '../storage/adapter.mjs';
import { createReactSandboxProfile } from '../stacks/react-sandbox/profile.mjs';
import { DEFAULT_REACT_SLOT_CATALOG } from '../stacks/react-sandbox/library-adapter.mjs';

test('Phase 9: buildTurnObservabilityReport & formatCopyDiagnosticsText strip raw stack noise (R9)', () => {
  const report = buildTurnObservabilityReport({
    turnId: 'turn-obs-1',
    projectId: 'proj-obs-1',
    stackId: 'react-sandbox',
    status: 'rolled_back',
    prompt: 'Build an interactive analytics cockpit for fleet telemetry',
    totalMs: 1420,
    stageTimings: {
      PLAN: 120,
      ASSEMBLE: 30,
      FILL: 410,
      GATE: 85,
      REPAIR: 620,
      VERIFY: 155,
    },
    modelMeta: {
      providerId: 'ollama',
      modelId: 'qwen2.5-coder:7b',
      reliabilityTier: 'low',
      thinkingLevel: 'low',
      contextBudgetLabel: '8k',
    },
    gateResult: {
      passed: false,
      engineKind: 'esbuild-native',
      diagnostics: [
        {
          severity: 'error',
          code: 'SYNTAX_ERROR',
          file: 'src/App.jsx',
          line: 14,
          col: 8,
          message:
            'Unexpected token\n    at parseFile (file:///app/applet/compiler.mjs:42:11)\n    at async runGate (node:internal/process/task_queues:95:5)',
        },
      ],
    },
    repairResult: {
      levelReached: 2,
      iterations: 3,
      stoppedReason: 'cap_exceeded',
    },
    thinkingStats: { chars: 380, estTokens: 100 },
    baseCheckpointId: 'cp-green-001',
    abortCause: ABORT_CAUSES.STAGE_TIMEOUT,
    abortMessage:
      'Stage REPAIR timed out after 15000ms\n    at onTimeout (file:///app/applet/core/watchdog.mjs:88:17)',
    diagnostics: [
      {
        severity: 'error',
        code: 'SYNTAX_ERROR',
        file: 'src/App.jsx',
        line: 14,
        col: 8,
        message:
          'Unexpected token\n    at parseFile (file:///app/applet/compiler.mjs:42:11)\n    at async runGate (node:internal/process/task_queues:95:5)',
      },
    ],
  });

  const copied = formatCopyDiagnosticsText(report);

  assert.match(copied, /Turn ID:\s+turn-obs-1/);
  assert.match(copied, /Stack:\s+react-sandbox/);
  assert.match(copied, /Model:\s+ollama \/ qwen2\.5-coder:7b \(tier: low\)/);
  assert.match(copied, /Stages:\s+PLAN=120ms, ASSEMBLE=30ms, FILL=410ms/);
  assert.match(copied, /Repair:\s+Level 2 \(3 iter, cap_exceeded\)/);
  assert.match(copied, /Rollback:\s+Preserved last green checkpoint cp-green-001/);
  assert.match(copied, /Abort Cause:\s+stage_timeout/);

  // Must NOT contain raw JS stack frames
  assert.equal(/\n\s+at\s+\S+\s*\(/.test(copied), false, 'Copy diagnostics must strip raw stack frames');
  assert.equal(copied.includes('node:internal'), false, 'Copy diagnostics must strip node:internal frames');
});

test('Phase 9: executeV2Turn commits green checkpoint, logs reasoning separately, and replays via summarizeSessionLogTurns', async () => {
  const storage = new MemoryStorageAdapter();
  const profile = createReactSandboxProfile({ compilerMode: 'native' });

  const stageEvents = [];
  const res = await executeV2Turn({
    projectId: 'proj-v2-green',
    turnId: 'turn-green-1',
    prompt: 'Build a clean SaaS landing page for Orbital Cloud',
    stackProfile: profile,
    catalog: DEFAULT_REACT_SLOT_CATALOG,
    storageAdapter: storage,
    modelTier: MODEL_TIERS.LOW,
    thinkingLevel: 'low',
    contextBudgetLabel: '16k',
    modelMeta: {
      providerId: 'lmstudio',
      modelId: 'qwen2.5-coder:7b',
    },
    callModel: async ({ stage }) => {
      if (stage === PIPELINE_STAGES.PLAN) {
        return {
          reasoning: 'Selecting a crisp indigo theme and 6 standard landing slots.',
          text: JSON.stringify({
            appName: 'Orbital Cloud',
            themePresetId: 'indigo-slate-light',
            slots: [
              { slot: 'navbar', componentId: 'react-navbar-clean' },
              { slot: 'hero', componentId: 'react-hero-split' },
              { slot: 'features', componentId: 'react-features-bento' },
              { slot: 'pricing', componentId: 'react-pricing-3tier' },
              { slot: 'faq', componentId: 'react-faq-accordion' },
              { slot: 'footer', componentId: 'react-footer-columns' },
            ],
          }),
        };
      }
      if (stage === PIPELINE_STAGES.FILL) {
        return {
          reasoning: 'Filling concise, grounded Orbital Cloud marketing copy.',
          text: JSON.stringify({
            navbar: { brand: 'Orbital Cloud', ctaLabel: 'Start free' },
            hero: {
              eyebrow: 'Global Edge Runtime',
              headline: 'Deploy resilient services in seconds',
              subheadline: 'Deterministic previews, zero-downtime rollbacks, and unified observability.',
              primaryCta: 'Launch workspace',
              secondaryCta: 'Read docs',
            },
          }),
        };
      }
      return { text: '', reasoning: '' };
    },
    onStageEvent: (ev) => stageEvents.push(ev),
  });

  assert.equal(res.ok, true, `Expected green v2 turn, got abort: ${res.report.abort?.cause} ${res.report.abort?.message}`);
  assert.equal(res.status, 'green');
  assert.ok(res.checkpoint?.id, 'Expected committed green checkpoint ID');
  assert.equal(res.report.gate.passed, true);
  assert.equal(res.report.qa.passed, true);
  assert.ok(res.report.thinking.chars > 40, 'Expected reasoning chars tracked separately');
  assert.ok(res.report.thinking.estTokens > 0);
  assert.match(res.copyDiagnosticsText, /Status:\s+GREEN/);
  assert.match(res.copyDiagnosticsText, /Checkpoint:\s+cp-/);
  assert.equal(/\n\s+at\s+\S+\s*\(/.test(res.copyDiagnosticsText), false);

  // Verify SessionLog replay reproduces the turn accurately
  const logEvents = await new SessionLog(storage).readAll('proj-v2-green');
  assert.ok(logEvents.some((e) => e.type === 'stage/reasoning'), 'Reasoning trace should be logged in session log');
  const summaries = summarizeSessionLogTurns(logEvents);
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].turnId, 'turn-green-1');
  assert.equal(summaries[0].status, 'green');
  assert.equal(summaries[0].checkpointId, res.checkpoint.id);
  assert.ok(summaries[0].reasoningChars > 40);
  assert.ok(typeof summaries[0].stageTimings.PLAN === 'number');
  assert.ok(typeof summaries[0].stageTimings.GATE === 'number');
  assert.ok(typeof summaries[0].stageTimings.VERIFY === 'number');
  assert.ok(typeof summaries[0].stageTimings.COMMIT === 'number');
  assert.ok(stageEvents.some((e) => e.type === 'stage/end' && e.stage === PIPELINE_STAGES.COMMIT));
});

test('Phase 9: executeV2Turn rolls back safely on stage abort and preserves prior green checkpoint (R4, R9)', async () => {
  const storage = new MemoryStorageAdapter();
  const profile = createReactSandboxProfile({ compilerMode: 'native' });

  // Turn 1: establish a real green checkpoint
  const first = await executeV2Turn({
    projectId: 'proj-v2-rollback',
    turnId: 'turn-1-green',
    prompt: 'Build an initial green SaaS storefront',
    stackProfile: profile,
    catalog: DEFAULT_REACT_SLOT_CATALOG,
    storageAdapter: storage,
    modelTier: MODEL_TIERS.LOW,
    modelMeta: { providerId: 'ollama', modelId: 'qwen2.5-coder:7b' },
    callModel: null, // deterministic slot assembly
  });
  assert.equal(first.ok, true);
  const firstGreenId = first.checkpoint.id;

  // Turn 2: simulate a hard stage timeout during PLAN
  const second = await executeV2Turn({
    projectId: 'proj-v2-rollback',
    turnId: 'turn-2-abort',
    prompt: 'Redesign with heavy dashboard charts',
    stackProfile: profile,
    catalog: DEFAULT_REACT_SLOT_CATALOG,
    storageAdapter: storage,
    modelTier: MODEL_TIERS.LOW,
    modelMeta: { providerId: 'ollama', modelId: 'qwen2.5-coder:7b' },
    callModel: async () => {
      throw new StageAbortError(
        ABORT_CAUSES.STAGE_TIMEOUT,
        'Stage PLAN timed out after 15000ms\n    at timeoutHandler (file:///app/applet/core/watchdog.mjs:55:9)'
      );
    },
  });

  assert.equal(second.ok, false);
  assert.equal(second.status, 'rolled_back');
  assert.equal(second.checkpoint, null);
  assert.equal(second.report.abort.cause, ABORT_CAUSES.STAGE_TIMEOUT);
  assert.equal(second.report.checkpoint.baseCheckpointId, firstGreenId);
  assert.match(second.copyDiagnosticsText, /Abort Cause:\s+stage_timeout/);
  assert.match(second.copyDiagnosticsText, new RegExp(`Preserved last green checkpoint ${firstGreenId}`));
  assert.equal(/\n\s+at\s+\S+\s*\(/.test(second.copyDiagnosticsText), false);

  // Confirm latest green checkpoint in storage is still untouched Turn 1
  const latestGreen = await storage.getLatestGreenCheckpoint('proj-v2-rollback');
  assert.equal(latestGreen.id, firstGreenId);

  // Confirm SessionLog replay lists both turns cleanly
  const logEvents = await new SessionLog(storage).readAll('proj-v2-rollback');
  const summaries = summarizeSessionLogTurns(logEvents);
  assert.equal(summaries.length, 2);
  assert.equal(summaries[0].status, 'green');
  assert.equal(summaries[1].status, 'rolled_back');
  assert.equal(summaries[1].abortCause, ABORT_CAUSES.STAGE_TIMEOUT);
  assert.equal(summaries[1].baseCheckpointId, firstGreenId);
});

test('Phase 9: executeV2Turn surfaces QA failure cleanly and rolls back without committing broken output', async () => {
  const storage = new MemoryStorageAdapter();
  const profile = createReactSandboxProfile({ compilerMode: 'native' });

  const res = await executeV2Turn({
    projectId: 'proj-v2-qa-fail',
    turnId: 'turn-qa-fail',
    prompt: 'Build a landing page',
    stackProfile: profile,
    catalog: DEFAULT_REACT_SLOT_CATALOG,
    storageAdapter: storage,
    modelTier: MODEL_TIERS.LOW,
    callModel: null,
    runPreviewVerify: async () => ({
      mounted: true,
      textLength: 420,
      contrastSamples: [
        { selector: 'h1', fg: 'rgb(255, 255, 255)', bg: 'rgb(255, 255, 255)', fontSizePx: 36, fontWeight: 700 },
      ],
      presentMarkers: [],
      mobileViewport: { viewportWidth: 375, scrollWidth: 620, clientWidth: 375 },
    }),
    qaOptions: {
      consoleDiagnostics: [
        {
          severity: 'error',
          code: 'QA_RUNTIME_CONSOLE_ERROR',
          file: '<runtime>',
          line: 12,
          col: 5,
          message: 'TypeError: Cannot read properties of undefined (reading foo)\n    at Hero (bundle.js:12:5)',
        },
      ],
    },
  });

  assert.equal(res.ok, false);
  assert.equal(res.status, 'rolled_back');
  assert.equal(res.report.qa.passed, false);
  assert.equal(res.report.qa.mobileOverflowPx, 245);
  assert.equal(res.report.qa.runtimeErrors, 1);
  assert.match(res.copyDiagnosticsText, /Quality QA:\s+FAIL/);
  assert.equal(/\n\s+at\s+\S+\s*\(/.test(res.copyDiagnosticsText), false);
});
