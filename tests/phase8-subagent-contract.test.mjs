/**
 * WebForge v2 — Phase 8 Tests: Sub-Agent Contract, Filtered Context & Merge Gate (R5)
 *   1. Sequential default for low/medium models; parallel only for high + opt-in
 *   2. Contract validation (single-writer ownership, locked-path immutability, safe paths)
 *   3. Strictly filtered, budget-capped per-agent context
 *   4. H5 regression: design agent attempting to emit competing root `script.js` is blocked
 *   5. One-stack violation + full esbuild merge gate + parallel high-tier execution into CandidateBuffer
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { MODEL_TIERS } from '../core/types.mjs';
import { CandidateWorkspace } from '../core/checkpoint-store.mjs';
import {
  shouldRunParallelSubAgents,
  createSubAgentContract,
  validateSubAgentContract,
  buildFilteredAgentContext,
  mergeSubAgentOutputs,
  runContractedSubAgents,
} from '../core/subagent-contract.mjs';
import { createReactSandboxProfile } from '../stacks/react-sandbox/profile.mjs';

test('Phase 8: shouldRunParallelSubAgents keeps low/medium sequential and allows parallel only for high + opt-in', () => {
  assert.equal(
    shouldRunParallelSubAgents({ modelTier: MODEL_TIERS.LOW, userOptIn: true, taskCount: 3 }).parallel,
    false
  );
  assert.equal(
    shouldRunParallelSubAgents({ modelTier: MODEL_TIERS.MEDIUM, userOptIn: true, taskCount: 3 }).parallel,
    false
  );
  assert.equal(
    shouldRunParallelSubAgents({ modelTier: MODEL_TIERS.HIGH, userOptIn: false, taskCount: 3 }).parallel,
    false
  );
  assert.equal(
    shouldRunParallelSubAgents({ modelTier: MODEL_TIERS.HIGH, userOptIn: true, taskCount: 1 }).parallel,
    false
  );
  const allowed = shouldRunParallelSubAgents({ modelTier: MODEL_TIERS.HIGH, userOptIn: true, taskCount: 2 });
  assert.equal(allowed.parallel, true);
  assert.equal(allowed.mode, 'parallel');
});

test('Phase 8: validateSubAgentContract enforces single-writer ownership and locked-path protection', () => {
  const badOverlap = createSubAgentContract({
    stackId: 'react-sandbox',
    lockedPaths: ['src/components/ui/wf-hero-split.jsx'],
    tasks: [
      { agentId: 'a1', role: 'hero', ownedPaths: ['src/App.jsx', 'src/components/ui/wf-hero-split.jsx'] },
      { agentId: 'a2', role: 'footer', ownedPaths: ['src/App.jsx'] },
    ],
  });

  const check = validateSubAgentContract(badOverlap);
  assert.equal(check.valid, false);
  const codes = new Set(check.diagnostics.map((d) => d.code));
  assert.ok(codes.has('MERGE_LOCKED_PATH_OWNED'));
  assert.ok(codes.has('MERGE_OVERLAPPING_OWNERSHIP'));
});

test('Phase 8: buildFilteredAgentContext exposes only declared files within strict char budget', () => {
  const contract = createSubAgentContract({
    stackId: 'react-sandbox',
    maxContextCharsPerAgent: 900,
    tasks: [
      {
        agentId: 'design-agent',
        role: 'design',
        ownedPaths: ['src/styles/custom.css'],
        readOnlyPaths: ['src/styles/ui-tokens.css'],
        objective: 'Add subtle hover transitions using tokens only',
      },
    ],
  });

  const baseFiles = {
    'src/styles/custom.css': '/* empty */',
    'src/styles/ui-tokens.css': ':root { --wf-bg: #09090b; }',
    'src/App.jsx': 'export default function App() { return <div />; }',
    'src/secret-other-agent.jsx': 'should never be visible',
  };

  const ctx = buildFilteredAgentContext({
    contract,
    task: contract.tasks[0],
    baseFiles,
    stackPromptPack: { syntaxRules: 'Use semantic tokens only.' },
  });

  assert.deepEqual(Object.keys(ctx.files).sort(), ['src/styles/custom.css', 'src/styles/ui-tokens.css']);
  assert.equal('src/App.jsx' in ctx.files, false);
  assert.equal('src/secret-other-agent.jsx' in ctx.files, false);
  assert.ok(ctx.contextChars <= 900);
});

test('Phase 8: H5 regression — design sub-agent attempting to write root script.js is blocked cleanly by Merge Gate', async () => {
  const profile = createReactSandboxProfile({ compilerMode: 'native' });
  const scaffold = profile.scaffold({ title: 'Kinetix Cloud' });
  const candidate = new CandidateWorkspace({
    projectId: 'proj-h5',
    initialFiles: scaffold.files,
    lockedPaths: ['index.html', 'src/main.jsx'],
  });

  const contract = createSubAgentContract({
    stackId: profile.id,
    allowedExtensions: profile.gate.fileConventions.extensions,
    lockedPaths: ['index.html', 'src/main.jsx'],
    tasks: [
      {
        agentId: 'design-agent',
        role: 'design',
        ownedPaths: ['src/styles/custom.css'],
        readOnlyPaths: ['src/index.css'],
        objective: 'Style card borders',
      },
    ],
  });

  const runRes = await runContractedSubAgents({
    contract,
    candidate,
    stackProfile: profile,
    modelTier: MODEL_TIERS.LOW,
    userOptIn: true, // LOW tier still forced sequential!
    runAgent: async () => ({
      files: {
        'src/styles/custom.css': '.card { border-radius: var(--wf-radius); }',
        // Rogue competing stack output from design agent (real H5 failure mode!)
        'script.js': 'document.body.innerHTML = "<h1>Vanilla hijack</h1>";',
      },
    }),
  });

  assert.equal(runRes.mode, 'sequential');
  assert.equal(runRes.ok, false);
  assert.equal(runRes.mergeResult.passed, false);
  assert.ok(runRes.mergeResult.diagnostics.some((d) => d.code === 'MERGE_UNAUTHORIZED_WRITE' && d.file === 'script.js'));
  // CandidateBuffer remains completely untouched — no partial write or script.js pollution!
  assert.equal('script.js' in candidate.snapshot(), false);
  assert.equal('src/styles/custom.css' in candidate.snapshot(), false);
});

test('Phase 8: Merge Gate enforces stack oneStackCheck even if a contract mistakenly grants script.js ownership', async () => {
  const profile = createReactSandboxProfile({ compilerMode: 'native' });
  const scaffold = profile.scaffold({ title: 'One Stack Test' });

  const badStackContract = createSubAgentContract({
    stackId: profile.id,
    allowedExtensions: profile.gate.fileConventions.extensions,
    tasks: [
      {
        agentId: 'rogue-agent',
        role: 'legacy',
        ownedPaths: ['script.js'],
      },
    ],
  });

  const merged = await mergeSubAgentOutputs({
    baseFiles: scaffold.files,
    contract: badStackContract,
    stackProfile: profile,
    agentResults: [{ agentId: 'rogue-agent', files: { 'script.js': 'console.log("competing stack");' } }],
  });

  assert.equal(merged.passed, false);
  assert.ok(merged.diagnostics.some((d) => d.code === 'ONE_STACK_VIOLATION'));
  assert.equal('script.js' in merged.mergedFiles, false);
});

test('Phase 8: High-tier parallel contracted agents with disjoint ownedPaths pass esbuild Merge Gate and commit to CandidateBuffer', async () => {
  const profile = createReactSandboxProfile({ compilerMode: 'native' });
  const scaffold = profile.scaffold({ title: 'Parallel Build' });
  const candidate = new CandidateWorkspace({
    projectId: 'proj-parallel',
    initialFiles: scaffold.files,
    lockedPaths: ['index.html', 'src/main.jsx'],
  });

  const contract = createSubAgentContract({
    stackId: profile.id,
    allowedExtensions: profile.gate.fileConventions.extensions,
    lockedPaths: ['index.html', 'src/main.jsx'],
    tasks: [
      {
        agentId: 'agent-metrics',
        role: 'component',
        ownedPaths: ['src/components/MetricsBar.jsx'],
        readOnlyPaths: ['src/App.jsx'],
        objective: 'Create MetricsBar component',
      },
      {
        agentId: 'agent-app',
        role: 'wiring',
        ownedPaths: ['src/App.jsx'],
        readOnlyPaths: ['src/index.css'],
        objective: 'Render MetricsBar inside App',
      },
    ],
  });

  let activeConcurrency = 0;
  let peakConcurrency = 0;

  const runRes = await runContractedSubAgents({
    contract,
    candidate,
    stackProfile: profile,
    modelTier: MODEL_TIERS.HIGH,
    userOptIn: true,
    runAgent: async (agentCtx) => {
      activeConcurrency += 1;
      peakConcurrency = Math.max(peakConcurrency, activeConcurrency);
      await new Promise((r) => setTimeout(r, 25));
      activeConcurrency -= 1;

      if (agentCtx.agentId === 'agent-metrics') {
        return {
          files: {
            'src/components/MetricsBar.jsx': `import React from 'react';
export default function MetricsBar() {
  return <section className="p-4"><p>99.99% Uptime</p></section>;
}
`,
          },
        };
      }
      return {
        files: {
          'src/App.jsx': `import React from 'react';
import MetricsBar from './components/MetricsBar.jsx';
export default function App() {
  return <main><MetricsBar /></main>;
}
`,
        },
      };
    },
  });

  assert.equal(runRes.mode, 'parallel');
  assert.equal(peakConcurrency, 2, 'Expected both high-tier contracted agents to run concurrently');
  assert.equal(runRes.ok, true, `Expected merge gate to pass, got: ${JSON.stringify(runRes.mergeResult.diagnostics)}`);
  assert.equal(runRes.mergeResult.acceptedWrites.length, 2);
  assert.ok('src/components/MetricsBar.jsx' in candidate.snapshot());
  assert.ok(candidate.snapshot()['src/App.jsx'].includes('MetricsBar'));
});
