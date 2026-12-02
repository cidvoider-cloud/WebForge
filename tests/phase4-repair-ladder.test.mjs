import test from 'node:test';
import assert from 'node:assert/strict';

import {
  stripReasoningBlocks,
  parseSearchReplaceBlocks,
  applyPatchBlock,
  applyPatchSet,
  buildTargetedPatchContext,
} from '../core/patch-apply.mjs';
import { runRepairLadder } from '../core/repair-ladder.mjs';
import { CandidateWorkspace, CheckpointStore } from '../core/checkpoint-store.mjs';
import { SessionLog } from '../core/session-log.mjs';
import { StageRunner } from '../core/stage-runner.mjs';
import { PIPELINE_STAGES } from '../core/types.mjs';
import { MemoryStorageAdapter } from '../storage/adapter.mjs';
import { createReactSandboxProfile } from '../stacks/react-sandbox/profile.mjs';

const profile = createReactSandboxProfile({ compilerMode: 'native' });

function makeCandidate(files, lockedPaths = []) {
  return new CandidateWorkspace({
    projectId: 'proj_phase4',
    initialFiles: files,
    lockedPaths,
  });
}

test('core/patch-apply supports exact, line-trimmed, and indent-normalized matches, rejects ambiguity, and strips reasoning', () => {
  const source = [
    'export function calc() {',
    '  const a = 1;',
    '  const b = 2;',
    '  return a + b;',
    '}',
  ].join('\n');

  // 1. Exact match + <think> stripping
  const rawPatch = [
    '<think>Let me fix b = 2 to b = 5</think>',
    '<<<<<<< SEARCH',
    '  const b = 2;',
    '=======',
    '  const b = 5;',
    '>>>>>>> REPLACE',
  ].join('\n');

  assert.ok(!stripReasoningBlocks(rawPatch).includes('Let me fix'));
  assert.equal(parseSearchReplaceBlocks(rawPatch).length, 1);

  const exactRes = applyPatchSet(source, rawPatch);
  assert.equal(exactRes.ok, true);
  assert.deepEqual(exactRes.strategies, ['exact']);
  assert.ok(exactRes.content.includes('const b = 5;'));

  // 2. Line-trimmed match (different leading/trailing whitespace across lines)
  const trimmedRes = applyPatchBlock(
    source,
    'const a = 1;   \nconst b = 2;',
    'const a = 1;\nconst b = 9;'
  );
  assert.equal(trimmedRes.ok, true);
  assert.equal(trimmedRes.strategy, 'line-trimmed');
  assert.ok(trimmedRes.content.includes('  const b = 9;'));

  // 3. Indentation-normalized multi-line match
  const indentedSource = [
    'function wrap() {',
    '    if (ok) {',
    '      run(1);',
    '    }',
    '}',
  ].join('\n');
  const indentRes = applyPatchBlock(
    indentedSource,
    'if (ok) {\n  run(1);\n}',
    'if (ok) {\n  run(2);\n}'
  );
  assert.equal(indentRes.ok, true);
  assert.ok(indentRes.content.includes('run(2);'));

  // 4. Rejects ambiguous matches without disambiguating hintLine
  const dupSource = 'const x = 1;\nconsole.log(x);\nconsole.log(x);\n';
  const ambig = applyPatchBlock(dupSource, 'console.log(x);', 'console.log(x + 1);');
  assert.equal(ambig.ok, false);
  assert.equal(ambig.reason, 'AMBIGUOUS_MATCH');

  // 5. Targeted patch context builds narrow window and strips stack frames
  const ctx = buildTargetedPatchContext(
    Array.from({ length: 60 }, (_, i) => `const line${i + 1} = ${i + 1};`).join('\n'),
    { file: 'src/App.jsx', line: 30, col: 5, code: 'SYNTAX_ERROR', message: 'Bad expr\n    at Parser.foo (a.js:1:2)' },
    { windowRadius: 15 }
  );
  assert.equal(ctx.startLine, 15);
  assert.equal(ctx.endLine, 45);
  assert.ok(!ctx.message.includes('at Parser.foo'));
  assert.ok(ctx.excerptWindow.includes('> 30 | const line30 = 30;'));
});

test('Phase 4 Bad-Output Fixtures #1-#8 heal deterministically at Level 1 with ZERO LLM calls', async () => {
  let llmCalled = false;
  const failIfLlmCalled = async () => {
    llmCalled = true;
    throw new Error('LLM should not be called for Level 1 deterministic autofix fixtures');
  };

  // Fixture 1: TS `as string` cast in .jsx -> promoted to .tsx + main.jsx import updated
  {
    const cand = makeCandidate({
      'src/main.jsx': "import React from 'react';\nimport App from './App.jsx';\nexport const entry = App;\n",
      'src/App.jsx': "import React from 'react';\nexport default function App(){ const t = ('Hi') as string; return <h1>{t}</h1>; }\n",
    });
    const res = await runRepairLadder({
      candidate: cand,
      profile,
      runGate: (f) => profile.gate.compileProject(f),
      requestTargetedPatch: failIfLlmCalled,
    });
    assert.equal(res.ok, true);
    assert.equal(res.levelReached, 1);
    assert.equal(res.llmCalls, 0);
    const snap = cand.snapshot();
    assert.ok(snap['src/App.tsx']);
    assert.equal(snap['src/App.jsx'], undefined);
    assert.ok(snap['src/main.jsx'].includes('./App.tsx'));
  }

  // Fixture 2: TS interface + React.FC annotation in .jsx
  {
    const cand = makeCandidate({
      'src/App.jsx': "import React from 'react';\ninterface Props { name: string }\nconst App: React.FC<Props> = ({ name }) => <h1>{name}</h1>;\nexport default App;\n",
    });
    const res = await runRepairLadder({
      candidate: cand,
      profile,
      runGate: (f) => profile.gate.compileProject(f),
      requestTargetedPatch: failIfLlmCalled,
    });
    assert.equal(res.ok, true);
    assert.equal(res.levelReached, 1);
    assert.equal(res.llmCalls, 0);
  }

  // Fixture 3: Broken HTML comment inside JSX
  {
    const cand = makeCandidate({
      'src/App.jsx': "import React from 'react';\nexport default function App(){ return <main><!-- hero --><h1>OK</h1></main>; }\n",
    });
    const res = await runRepairLadder({
      candidate: cand,
      profile,
      runGate: (f) => profile.gate.compileProject(f),
      requestTargetedPatch: failIfLlmCalled,
    });
    assert.equal(res.ok, true);
    assert.equal(res.levelReached, 1);
    assert.ok(cand.snapshot()['src/App.jsx'].includes('{/* hero */}'));
  }

  // Fixture 4: Accidental markdown code fence wrapping source file
  {
    const cand = makeCandidate({
      'src/App.jsx': "```jsx\nimport React from 'react';\nexport default function App(){ return <div>Clean</div>; }\n```",
    });
    const res = await runRepairLadder({
      candidate: cand,
      profile,
      runGate: (f) => profile.gate.compileProject(f),
      requestTargetedPatch: failIfLlmCalled,
    });
    assert.equal(res.ok, true);
    assert.equal(res.levelReached, 1);
  }

  // Fixture 5: Stray <think> block left inside source file
  {
    const cand = makeCandidate({
      'src/App.jsx': "<think>thinking about layout</think>\nimport React from 'react';\nexport default function App(){ return <div>Clean</div>; }\n",
    });
    const res = await runRepairLadder({
      candidate: cand,
      profile,
      runGate: (f) => profile.gate.compileProject(f),
      requestTargetedPatch: failIfLlmCalled,
    });
    assert.equal(res.ok, true);
    assert.equal(res.levelReached, 1);
  }

  // Fixture 6: Competing root script.js alongside src/App.jsx (ONE_STACK_VIOLATION)
  {
    const cand = makeCandidate({
      'src/App.jsx': "import React from 'react';\nexport default function App(){ return <div>React</div>; }\n",
      'script.js': 'document.body.innerHTML = "vanilla conflict";',
    });
    const res = await runRepairLadder({
      candidate: cand,
      profile,
      runGate: (f) => profile.gate.compileProject(f),
      requestTargetedPatch: failIfLlmCalled,
    });
    assert.equal(res.ok, true);
    assert.equal(res.levelReached, 1);
    assert.equal(cand.snapshot()['script.js'], undefined);
  }

  // Fixture 7: Case-mismatched relative import (`./components/hero` -> `./components/Hero.jsx`)
  {
    const cand = makeCandidate({
      'src/components/Hero.jsx': "import React from 'react';\nexport default function Hero(){ return <section>Hero</section>; }\n",
      'src/App.jsx': "import React from 'react';\nimport Hero from './components/hero';\nexport default function App(){ return <Hero />; }\n",
    });
    const res = await runRepairLadder({
      candidate: cand,
      profile,
      runGate: (f) => profile.gate.compileProject(f),
      requestTargetedPatch: failIfLlmCalled,
    });
    assert.equal(res.ok, true);
    assert.equal(res.levelReached, 1);
  }

  // Fixture 8: Unused disallowed npm package import + known alias rewrite (`react-hot-toast` -> `sonner`)
  {
    const cand = makeCandidate({
      'src/App.jsx': [
        "import React from 'react';",
        "import unusedLib from 'totally-fake-pkg';",
        "import { toast } from 'react-hot-toast';",
        "export default function App(){ return <button onClick={() => toast('hi')}>Go</button>; }",
      ].join('\n'),
    });
    const res = await runRepairLadder({
      candidate: cand,
      profile,
      runGate: (f) => profile.gate.compileProject(f),
      requestTargetedPatch: failIfLlmCalled,
    });
    assert.equal(res.ok, true);
    assert.equal(res.levelReached, 1);
    assert.ok(cand.snapshot()['src/App.jsx'].includes("'sonner'"));
    assert.ok(!cand.snapshot()['src/App.jsx'].includes('totally-fake-pkg'));
  }

  assert.equal(llmCalled, false);
});

test('Phase 4 Bad-Output Fixture #9 heals at Level 2 with narrow +/-15-line targeted SEARCH/REPLACE patch', async () => {
  const brokenLines = [
    "import React from 'react';",
    'export default function App() {',
    '  const items = [1, 2, 3];',
    '  const total = items.reduce((a, b => a + b, 0);',
    '  return <div>{total}</div>;',
    '}',
  ].join('\n');

  const cand = makeCandidate({ 'src/App.jsx': brokenLines });
  let receivedContext = null;

  const res = await runRepairLadder({
    candidate: cand,
    profile,
    runGate: (f) => profile.gate.compileProject(f),
    requestTargetedPatch: async ({ diagnostic, context }) => {
      receivedContext = { diagnostic, context };
      return [
        '<<<<<<< SEARCH',
        '  const total = items.reduce((a, b => a + b, 0);',
        '=======',
        '  const total = items.reduce((a, b) => a + b, 0);',
        '>>>>>>> REPLACE',
      ].join('\n');
    },
  });

  assert.equal(res.ok, true);
  assert.equal(res.levelReached, 2);
  assert.equal(res.llmCalls, 1);
  assert.ok(receivedContext.context.excerptWindow.includes('> 4 |'));
  assert.ok(!receivedContext.context.header.includes('    at '));
});

test('Phase 4 Bad-Output Fixture #10 (truncated file) escalates from Level 2 to Level 3 single-file regeneration', async () => {
  const truncated = [
    "import React from 'react';",
    'export default function Pricing() {',
    '  return (',
    '    <section>',
    '      <h2>Pricing',
  ].join('\n');

  const cand = makeCandidate({
    'src/App.jsx': "import React from 'react';\nimport Pricing from './Pricing.jsx';\nexport default function App(){ return <Pricing />; }\n",
    'src/Pricing.jsx': truncated,
  });

  let regenFile = '';
  const res = await runRepairLadder({
    candidate: cand,
    profile,
    runGate: (f) => profile.gate.compileProject(f),
    requestTargetedPatch: async () => 'no patch block emitted',
    regenerateSection: async ({ file }) => {
      regenFile = file;
      return "import React from 'react';\nexport default function Pricing(){ return <section><h2>Pricing</h2></section>; }\n";
    },
  });

  assert.equal(res.ok, true);
  assert.equal(res.levelReached, 3);
  assert.equal(res.llmCalls, 2);
  assert.equal(regenFile, 'src/Pricing.jsx');
});

test('Phase 4 detects doom-loop / non-convergence, enforces hard LLM caps, and falls back deterministically at Level 4', async () => {
  const broken = "import React from 'react';\nexport default function Hero(){ const x = (1 + ; return <h1>{x}</h1>; }\n";
  const cand = makeCandidate({
    'src/App.jsx': "import React from 'react';\nimport Hero from './Hero.jsx';\nexport default function App(){ return <Hero />; }\n",
    'src/Hero.jsx': broken,
  });

  let patchCalls = 0;
  let regenCalls = 0;
  const res = await runRepairLadder({
    candidate: cand,
    profile,
    runGate: (f) => profile.gate.compileProject(f),
    // Weak model emits a patch that keeps the exact same syntax error
    requestTargetedPatch: async () => {
      patchCalls += 1;
      return [
        '<<<<<<< SEARCH',
        'export default function Hero(){ const x = (1 + ; return <h1>{x}</h1>; }',
        '=======',
        'export default function Hero(){ const x = (2 + ; return <h1>{x}</h1>; }',
        '>>>>>>> REPLACE',
      ].join('\n');
    },
    regenerateSection: async () => {
      regenCalls += 1;
      return broken;
    },
    applyDeterministicFallback: async ({ candidate, brokenFile }) => {
      candidate.writeFile(
        brokenFile,
        "import React from 'react';\nexport default function Hero(){ return <section data-wf-component=\"hero\"><h1>Verified Default Hero</h1></section>; }\n"
      );
      return { applied: true, note: 'Restored verified default Hero component' };
    },
  });

  assert.equal(res.ok, true);
  assert.equal(res.levelReached, 4);
  assert.equal(res.usedFallback, true);
  assert.equal(res.doomLoopDetected, true);
  assert.equal(patchCalls, 1, 'Non-convergent Level 2 must stop after 1 attempt instead of looping');
  assert.equal(regenCalls, 1);
  assert.ok(res.llmCalls <= 3, `LLM calls must obey episode cap (<=3), got ${res.llmCalls}`);
  assert.ok(cand.snapshot()['src/Hero.jsx'].includes('Verified Default Hero'));
});

test('Phase 4 protects lockedPaths and rolls back cleanly to last green checkpoint when unrecoverable', async () => {
  const adapter = new MemoryStorageAdapter();
  const sessionLog = new SessionLog(adapter);
  const checkpointStore = new CheckpointStore(adapter);
  const runner = new StageRunner({ sessionLog, checkpointStore });

  const greenFiles = {
    'src/App.jsx': "import React from 'react';\nexport default function App(){ return <h1>Green Base</h1>; }\n",
    'src/components/ui/Button.jsx': "import React from 'react';\nexport function Button({ children }){ return <button>{children}</button>; }\n",
  };

  // Commit green baseline
  const t1 = await runner.runTurn({
    projectId: 'proj_p4_rb',
    stackId: profile.id,
    prompt: 'Baseline',
    fallbackFiles: greenFiles,
    handlers: {
      [PIPELINE_STAGES.GATE]: async (ctx) => profile.gate.compileProject(ctx.candidate.snapshot()),
      [PIPELINE_STAGES.VERIFY]: async () => ({ passed: true, diagnostics: [] }),
    },
  });
  assert.equal(t1.ok, true);

  // Turn 2: broken unlocked file, weak model fails every repair, no Level 4 fallback -> StageRunner rolls back!
  const t2 = await runner.runTurn({
    projectId: 'proj_p4_rb',
    stackId: profile.id,
    prompt: 'Unrecoverable broken edit',
    handlers: {
      [PIPELINE_STAGES.FILL]: async (ctx) => {
        ctx.candidate.lockPaths(['src/components/ui/Button.jsx']);
        ctx.candidate.writeFile('src/App.jsx', 'export default function App(){ return <div ((((');
      },
      [PIPELINE_STAGES.GATE]: async (ctx) => profile.gate.compileProject(ctx.candidate.snapshot()),
      [PIPELINE_STAGES.REPAIR]: async (ctx) =>
        runRepairLadder({
          candidate: ctx.candidate,
          profile,
          initialGateResult: ctx.gateResult,
          runGate: (f) => profile.gate.compileProject(f),
          requestTargetedPatch: async () => 'unparseable garbage',
          regenerateSection: async () => 'still broken {{{',
          sessionLog,
          projectId: ctx.projectId,
          turnId: ctx.turnId,
        }),
    },
  });

  assert.equal(t2.ok, false);
  assert.equal(t2.status, 'rolled_back');
  assert.equal(t2.restoredCheckpointId, t1.checkpoint.id);
  assert.equal(t2.files['src/App.jsx'], greenFiles['src/App.jsx']);

  // Also verify locked file cannot be mutated by Level 2/3 LLM repair
  const lockedCand = makeCandidate(
    {
      'src/App.jsx': "import React from 'react';\nexport default function App(){ return <div />; }\n",
      'src/components/ui/Button.jsx': 'export function Button(){ const bad = ((; }',
    },
    ['src/components/ui/Button.jsx']
  );
  let lockedLlmCalls = 0;
  const lockedRes = await runRepairLadder({
    candidate: lockedCand,
    profile,
    runGate: (f) => profile.gate.compileProject(f),
    requestTargetedPatch: async () => {
      lockedLlmCalls += 1;
      return '';
    },
    regenerateSection: async () => {
      lockedLlmCalls += 1;
      return '';
    },
  });
  assert.equal(lockedRes.ok, false);
  assert.equal(lockedLlmCalls, 0, 'Locked paths must never be sent to LLM repair');
});
