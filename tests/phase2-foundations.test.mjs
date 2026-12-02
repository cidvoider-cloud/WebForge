import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  PIPELINE_STAGES,
  ABORT_CAUSES,
  StageAbortError,
  assertStackProfile,
} from '../core/types.mjs';
import {
  stripStackNoise,
  extractCodeExcerpt,
  normalizeDiagnostic,
  computeDiagnosticSignature,
  dedupeDiagnostics,
} from '../core/diagnostics.mjs';
import { StageWatchdog, normalizeWatchdogError } from '../core/watchdog.mjs';
import { SessionLog, MAX_REASONING_BLOB_CHARS, projectSessionEvents } from '../core/session-log.mjs';
import { CheckpointStore } from '../core/checkpoint-store.mjs';
import { StageRunner } from '../core/stage-runner.mjs';
import { MemoryStorageAdapter, createStorageAdapter } from '../storage/adapter.mjs';
import { DiskStorageStore } from '../storage/disk-store.mjs';
import { migrateV1ToV2 } from '../storage/migration.mjs';
import { createStackRegistry } from '../stacks/registry.mjs';
import { createReactSandboxProfile } from '../stacks/react-sandbox/profile.mjs';

test('core/diagnostics strips stack noise, builds caret excerpt, and produces line-shift-stable signatures', () => {
  const noisy = [
    'Unexpected token (12:4)',
    '    at Parser.raise (compiler.js:100:12)',
    '    at Parser.parseExpr (compiler.js:220:8)',
  ].join('\n');
  assert.equal(stripStackNoise(noisy), 'Unexpected token (12:4)');

  const src = 'const a = 1;\nconst b = foo(;\nconst c = 3;';
  const excerpt = extractCodeExcerpt(src, 2, 15, 1);
  assert.ok(excerpt.includes('> 2 | const b = foo(;'));
  assert.ok(excerpt.includes('^'));

  const d1 = normalizeDiagnostic({ file: 'src/App.js', line: 10, col: 4, code: 'SYNTAX_ERROR', message: 'Unexpected token at line 10' }, { fileContent: src });
  const d2 = normalizeDiagnostic({ file: 'src/App.js', line: 18, col: 4, code: 'SYNTAX_ERROR', message: 'Unexpected token at line 18' }, { fileContent: src });
  assert.equal(computeDiagnosticSignature(d1), computeDiagnosticSignature(d2));

  const deduped = dedupeDiagnostics([d1, { ...d1 }]);
  assert.equal(deduped.length, 1);
});

test('core/watchdog emits typed StageAbortError for wall timeout, idle stall, reasoning cap, and user abort', async () => {
  // 1. Wall-clock timeout
  const w1 = new StageWatchdog({ stage: 'PLAN', wallTimeoutMs: 25, idleTimeoutMs: 0 });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(w1.aborted, true);
  assert.ok(w1.abortError instanceof StageAbortError);
  assert.equal(w1.abortError.cause, ABORT_CAUSES.STAGE_TIMEOUT);
  w1.dispose();

  // 2. Idle stream timeout
  const w2 = new StageWatchdog({ stage: 'FILL', wallTimeoutMs: 500, idleTimeoutMs: 25 });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(w2.aborted, true);
  assert.equal(w2.abortError.cause, ABORT_CAUSES.IDLE_STREAM_TIMEOUT);
  w2.dispose();

  // 3. Reasoning starvation cap
  const w3 = new StageWatchdog({ stage: 'FILL', wallTimeoutMs: 500, idleTimeoutMs: 500, maxReasoningChars: 100 });
  w3.recordActivity({ reasoningCharsDelta: 120, outputCharsDelta: 0 });
  assert.equal(w3.aborted, true);
  assert.equal(w3.abortError.cause, ABORT_CAUSES.THINKING_BUDGET_EXCEEDED);
  w3.dispose();

  // 4. External user abort
  const ext = new AbortController();
  const w4 = new StageWatchdog({ stage: 'REPAIR', wallTimeoutMs: 500, idleTimeoutMs: 500, externalSignal: ext.signal });
  ext.abort();
  assert.equal(w4.aborted, true);
  assert.equal(w4.abortError.cause, ABORT_CAUSES.USER_ABORT);
  const normalized = normalizeWatchdogError(new DOMException('aborted', 'AbortError'), w4);
  assert.equal(normalized.cause, ABORT_CAUSES.USER_ABORT);
  w4.dispose();
});

test('core/session-log maintains append-only seq, externalizes large reasoning blobs, and performs non-destructive shadow compaction', async () => {
  const adapter = new MemoryStorageAdapter();
  const log = new SessionLog(adapter, { inlineReasoningLimit: 256 });

  const e1 = await log.append('proj_1', 'turn/start', { prompt: 'hello' }, { turnId: 't1', stage: 'PLAN' });
  const e2 = await log.recordReasoning('proj_1', 't1', 'PLAN', 'short thought');
  const huge = 'R'.repeat(MAX_REASONING_BLOB_CHARS + 500);
  const e3 = await log.recordReasoning('proj_1', 't1', 'FILL', huge);

  assert.equal(e1.seq, 1);
  assert.equal(e2.seq, 2);
  assert.equal(e2.payload.stored, 'inline');
  assert.equal(e3.seq, 3);
  assert.equal(e3.payload.stored, 'blob');
  assert.equal(e3.payload.truncated, true);
  assert.ok(e3.payload.blobId);

  const blobText = await adapter.getReasoningBlob('proj_1', e3.payload.blobId);
  assert.equal(blobText.length, MAX_REASONING_BLOB_CHARS);

  // Shadow compaction covering seq 1..2 preserves raw log while projecting summary
  await log.recordCompaction('proj_1', { startSeq: 1, endSeq: 2, summaryText: 'Turn 1 planned.' });
  const all = await log.readAll('proj_1');
  const projected = await log.readProjected('proj_1');

  assert.equal(all.length, 4);
  assert.equal(projected.length, 2);
  assert.equal(projected[0].seq, 3);
  assert.equal(projected[1].type, 'compaction/summary');
  assert.equal(projectSessionEvents(all).length, 2);
});

test('core/checkpoint-store enforces lockedPaths, refuses unverified commits, rolls back cleanly, and restores checkpoints', async () => {
  const adapter = new MemoryStorageAdapter();
  const store = new CheckpointStore(adapter);

  const cand1 = await store.beginCandidate('proj_cp', {
    fallbackFiles: { 'src/App.jsx': 'export default function App(){ return "v1"; }' },
    lockedPaths: ['src/components/ui/Button.jsx'],
  });

  // Model cannot overwrite locked library path
  const lockedAttempt = cand1.writeFile('src/components/ui/Button.jsx', 'hacked');
  assert.equal(lockedAttempt.ok, false);
  assert.equal(lockedAttempt.reason, 'LOCKED_PATH');

  // Harness override CAN write locked library path
  const overrideAttempt = cand1.writeFile('src/components/ui/Button.jsx', 'export const Button = () => null;', {
    systemOverride: true,
  });
  assert.equal(overrideAttempt.ok, true);

  // Refuses commit unless both gatePassed and verifyPassed are true
  await assert.rejects(
    () => store.commitGreen(cand1, { gatePassed: true, verifyPassed: false }),
    /Refusing to commit checkpoint/
  );

  // Valid green commit succeeds
  const cp1 = await store.commitGreen(cand1, {
    label: 'Initial green',
    stackId: 'react-sandbox',
    gatePassed: true,
    verifyPassed: true,
  });
  assert.ok(cp1.id);
  assert.equal(cp1.fileCount, 2);

  // Second candidate modifies file then rolls back without touching cp1
  const cand2 = await store.beginCandidate('proj_cp');
  cand2.writeFile('src/App.jsx', 'BROKEN CODE {{{');
  const rolledBack = cand2.rollback();
  assert.equal(rolledBack['src/App.jsx'], 'export default function App(){ return "v1"; }');
  assert.equal(cand2.status, 'rolled_back');

  // Third candidate commits v2, then explicit restoreCheckpoint brings back cp1
  const cand3 = await store.beginCandidate('proj_cp');
  cand3.writeFile('src/App.jsx', 'export default function App(){ return "v2"; }');
  await store.commitGreen(cand3, { label: 'v2', stackId: 'react-sandbox', gatePassed: true, verifyPassed: true });

  const restored = await store.restoreCheckpoint('proj_cp', cp1.id);
  assert.equal(restored.type, 'restore');
  assert.equal(restored.files['src/App.jsx'], 'export default function App(){ return "v1"; }');
});

test('core/stage-runner commits on happy path and automatically rolls back on gate failure', async () => {
  const adapter = new MemoryStorageAdapter();
  const sessionLog = new SessionLog(adapter);
  const checkpointStore = new CheckpointStore(adapter);
  const runner = new StageRunner({ sessionLog, checkpointStore });

  // Happy path
  const okRes = await runner.runTurn({
    projectId: 'proj_run',
    stackId: 'react-sandbox',
    prompt: 'Build landing page',
    fallbackFiles: { 'src/App.jsx': 'export default function App(){ return "base"; }' },
    handlers: {
      [PIPELINE_STAGES.PLAN]: async () => ({ stackId: 'react-sandbox', mode: 'slot-assembled', sections: [] }),
      [PIPELINE_STAGES.ASSEMBLE]: async (ctx) => {
        ctx.candidate.writeFile('src/App.jsx', 'export default function App(){ return "green"; }');
      },
      [PIPELINE_STAGES.GATE]: async () => ({ passed: true, diagnostics: [] }),
      [PIPELINE_STAGES.VERIFY]: async () => ({ passed: true, diagnostics: [] }),
    },
  });

  assert.equal(okRes.ok, true);
  assert.equal(okRes.status, 'green');
  assert.ok(okRes.checkpoint?.id);
  assert.equal(okRes.files['src/App.jsx'], 'export default function App(){ return "green"; }');

  // Failing gate rolls back candidate and keeps previous green checkpoint intact
  const failRes = await runner.runTurn({
    projectId: 'proj_run',
    stackId: 'react-sandbox',
    prompt: 'Broken edit',
    handlers: {
      [PIPELINE_STAGES.FILL]: async (ctx) => {
        ctx.candidate.writeFile('src/App.jsx', 'SYNTAX BROKEN ((((');
      },
      [PIPELINE_STAGES.GATE]: async () => ({
        passed: false,
        diagnostics: [{ file: 'src/App.jsx', line: 1, col: 1, code: 'SYNTAX_ERROR', message: 'Broken' }],
      }),
    },
  });

  assert.equal(failRes.ok, false);
  assert.equal(failRes.status, 'rolled_back');
  assert.equal(failRes.abortCause, ABORT_CAUSES.CAP_EXCEEDED);
  assert.equal(failRes.restoredCheckpointId, okRes.checkpoint.id);
  assert.equal(failRes.files['src/App.jsx'], 'export default function App(){ return "green"; }');

  const latest = await checkpointStore.getCurrentGreen('proj_run');
  assert.equal(latest.id, okRes.checkpoint.id);
});

test('storage/disk-store persists JSONL logs, truncates large blobs, saves checkpoints atomically, and blocks path traversal', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-disk-store-'));
  try {
    const store = new DiskStorageStore({ dataDir: tmpDir });

    await store.saveProjectMeta('proj-disk-1', { name: 'Disk Project', stackId: 'react-sandbox' });
    const projects = await store.listProjects();
    assert.equal(projects.length, 1);
    assert.equal(projects[0].name, 'Disk Project');

    await store.appendLogEvent('proj-disk-1', { seq: 1, type: 'turn/start', payload: { ok: true } });
    await store.appendLogEvent('proj-disk-1', { seq: 2, type: 'turn/end', payload: { status: 'green' } });
    const events = await store.readLogEvents('proj-disk-1');
    assert.equal(events.length, 2);
    const after1 = await store.readLogEvents('proj-disk-1', { afterSeq: 1 });
    assert.equal(after1.length, 1);
    assert.equal(after1[0].seq, 2);

    const blobMeta = await store.putReasoningBlob('proj-disk-1', 't1-plan', 'X'.repeat(MAX_REASONING_BLOB_CHARS + 200));
    assert.equal(blobMeta.truncated, true);
    assert.equal(blobMeta.storedChars, MAX_REASONING_BLOB_CHARS);
    const loadedBlob = await store.getReasoningBlob('proj-disk-1', blobMeta.blobId);
    assert.equal(loadedBlob.length, MAX_REASONING_BLOB_CHARS);

    const cp = {
      id: 'cp-disk-1',
      projectId: 'proj-disk-1',
      stackId: 'react-sandbox',
      label: 'Disk green',
      createdAt: Date.now(),
      fileCount: 1,
      files: { 'src/App.jsx': 'export default function App(){ return null; }' },
      gatePassed: true,
      verifyPassed: true,
    };
    await store.saveGreenCheckpoint('proj-disk-1', cp);
    const latest = await store.getLatestGreenCheckpoint('proj-disk-1');
    assert.equal(latest.id, 'cp-disk-1');
    assert.equal(latest.files['src/App.jsx'], cp.files['src/App.jsx']);

    // Path traversal / invalid IDs must be rejected
    await assert.rejects(() => store.readLogEvents('../etc/passwd'), /Invalid projectId/);
    await assert.rejects(() => store.readLogEvents('proj/nested'), /Invalid projectId/);
    await assert.rejects(() => store.getGreenCheckpoint('proj-disk-1', '../../secret'), /Invalid checkpointId/);
    await assert.rejects(() => store.getReasoningBlob('proj-disk-1', '.env'), /Invalid blobId/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('storage/adapter auto-selects disk adapter when healthy and falls back when unreachable', async () => {
  const okFetch = async () => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ ok: true, kind: 'disk-http' }),
  });
  const diskAdapter = await createStorageAdapter({ preferDisk: true, fetchImpl: okFetch });
  assert.equal(diskAdapter.kind, 'disk-http');

  const failingFetch = async () => {
    throw new Error('offline');
  };
  const fallbackAdapter = await createStorageAdapter({ preferDisk: true, fetchImpl: failingFetch, indexedDBImpl: null });
  assert.equal(fallbackAdapter.kind, 'memory');
});

test('storage/migration migrates v1 localStorage projects non-destructively and idempotently', async () => {
  const backing = new Map([
    ['wf_projects', JSON.stringify([{ id: 'p_legacy_1', name: 'Legacy App', createdAt: 1700000000000 }])],
    ['wf_vfs_p_legacy_1', JSON.stringify({ files: { 'src/App.jsx': 'export default function App(){ return "legacy"; }' } })],
    ['wf_provider', JSON.stringify({ providerId: 'strata', model: 'gyro-gyro-s' })],
    ['wf_agent_prefs', JSON.stringify({ webSearch: false })],
  ]);
  const legacyStore = {
    getItem: (k) => (backing.has(k) ? backing.get(k) : null),
    setItem: () => {
      throw new Error('Migration must NEVER mutate legacy storage!');
    },
    removeItem: () => {
      throw new Error('Migration must NEVER delete legacy storage!');
    },
  };

  const adapter = new MemoryStorageAdapter();
  const registry = createStackRegistry([createReactSandboxProfile()]);

  const first = await migrateV1ToV2({ legacyStore, adapter, stackRegistry: registry });
  assert.equal(first.migratedProjects, 1);
  assert.equal(first.migratedCheckpoints, 1);
  assert.equal(first.providerDefaults.thinkingBudget, 'auto');
  assert.equal(first.providerDefaults.contextBudgetMode, 'auto');
  assert.equal(first.agentPrefsDefaults.pipelineV2, false);

  const cpsAfterFirst = await adapter.listGreenCheckpoints('p_legacy_1');
  assert.equal(cpsAfterFirst.length, 1);
  assert.equal(cpsAfterFirst[0].stackId, 'react-sandbox');
  assert.equal(cpsAfterFirst[0].type, 'v1-migrated');

  // Re-running migration is idempotent and does not duplicate checkpoints
  const second = await migrateV1ToV2({ legacyStore, adapter, stackRegistry: registry });
  assert.equal(second.migratedProjects, 0);
  assert.equal(second.skippedProjects, 1);
  const cpsAfterSecond = await adapter.listGreenCheckpoints('p_legacy_1');
  assert.equal(cpsAfterSecond.length, 1);
});

test('stacks/registry & react-sandbox profile validate contract, detect stacks, check one-stack rule, and verify imports', async () => {
  const reactProfile = createReactSandboxProfile();
  assert.doesNotThrow(() => assertStackProfile(reactProfile));

  const registry = createStackRegistry([reactProfile]);
  assert.throws(() => registry.register({ id: 'broken' }), TypeError);

  const reactMatch = registry.detect({ 'src/App.jsx': 'export default function App(){}' });
  assert.equal(reactMatch?.profile?.id, 'react-sandbox');

  const htmlOnlyMatch = registry.detect({ 'index.html': '<h1>Hi</h1>', 'script.js': 'console.log(1);' });
  assert.equal(htmlOnlyMatch, null);

  // One-stack rule catches competing root script.js alongside src/App.jsx
  const mixedFiles = {
    'src/App.jsx': 'export default function App(){ return null; }',
    'script.js': 'document.body.innerHTML = "conflict";',
  };
  const oneStackErrors = reactProfile.gate.fileConventions.oneStackCheck(mixedFiles);
  assert.equal(oneStackErrors.length, 1);
  assert.equal(oneStackErrors[0].code, 'ONE_STACK_VIOLATION');

  // Import resolver flags missing relative import and disallowed package
  const badImportsSrc = [
    'import React from "react";',
    'import Missing from "./MissingCard";',
    'import BadPkg from "totally-unknown-pkg";',
    'export default function App() { return null; }',
  ].join('\n');
  const impDiags = reactProfile.gate.resolveImports('src/App.jsx', badImportsSrc, { 'src/App.jsx': badImportsSrc });
  const codes = new Set(impDiags.map((d) => d.code));
  assert.ok(codes.has('UNRESOLVED_RELATIVE_IMPORT'));
  assert.ok(codes.has('DISALLOWED_PACKAGE_IMPORT'));

  // Library compatibility check filters by framework and allowed packages
  assert.equal(registry.isComponentCompatible('react-sandbox', { framework: 'react', dependencies: ['lucide-react'] }), true);
  assert.equal(registry.isComponentCompatible('react-sandbox', { framework: 'vue', dependencies: [] }), false);
  assert.equal(registry.isComponentCompatible('react-sandbox', { framework: 'react', dependencies: ['unshimmed-pkg'] }), false);
});
