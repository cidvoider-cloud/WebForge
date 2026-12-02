import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SIMULATION_KEY,
  SIMULATION_MODELS,
  isSimulationKey,
  parseBlindPayloadAudit,
  generateSimulatedLocalResponse,
} from '../js/modules/local-llm-simulator.mjs';
import { AIProvider } from '../js/modules/providers.mjs';
import {
  isStarterBoilerplateVfs,
  classifyRequestMode,
  buildFileContext,
  collectStaticProjectIssues,
} from '../js/modules/context-budget.mjs';
import {
  getTruncatedFilePaths,
  hasTruncatedFileBlock,
  parseStreamedVFS,
  getParsedFilePaths,
  splitReasoningContent,
} from '../js/modules/stream-parser.mjs';
import {
  injectLibraryComponentsIntoVfs,
  buildInjectedComponentPrompt,
} from '../js/modules/component-injector.mjs';
import { DEFAULT_BASE_SYSTEM_PROMPT } from '../js/modules/skills.mjs';
import {
  inspectProviderReadiness,
  renderComposerConnectBanner,
} from '../src/components/chat/error-recovery.mjs';

test('Simulation Key detection and AIProvider zero-network discovery & streamChat adapter', async () => {
  assert.equal(isSimulationKey(SIMULATION_KEY), true);
  assert.equal(isSimulationKey('  WF-SIM-LOCAL  '), true);
  assert.equal(isSimulationKey('sk-live-12345'), false);
  assert.equal(isSimulationKey(''), false);

  const provider = new AIProvider();
  const res = await provider.enableSimulationMode('strata', { scenario: 'clean' });
  assert.equal(res.ok, true);
  assert.equal(provider.isSimulationActive(), true);
  assert.equal(provider.connected, true);
  assert.ok(provider.models.length >= SIMULATION_MODELS.length);
  assert.equal(provider.model, SIMULATION_MODELS[0].id);

  // Readiness check recognizes Simulation Key as ready
  const readiness = inspectProviderReadiness(provider);
  assert.equal(readiness.ready, true);
  assert.ok(readiness.providerName.includes('Simulated'));

  // Pipeline v2 streamChat adapter works cleanly (fixes missing streamChat method crash)
  let chunks = '';
  let reasoning = '';
  const out = await provider.streamChat(
    [
      { role: 'system', content: DEFAULT_BASE_SYSTEM_PROMPT },
      { role: 'user', content: 'Mode: DISCUSS. User instruction:\nhi hello' },
    ],
    (delta) => { chunks += delta; },
    {
      simDelayMs: 0,
      onReasoning: (r) => { reasoning += r; },
    }
  );
  assert.equal(out, chunks);
  assert.match(out, /Local LLM Simulation/i);
  assert.ok(reasoning.length > 0);
  assert.equal(provider.lastBlindPayloadAudit?.requestMode, 'DISCUSS');
});

test('Turn-1 greeting classification fixes blind-LLM BUILD trap while preserving build prompts', () => {
  assert.equal(classifyRequestMode('hi', false, []), 'DISCUSS');
  assert.equal(classifyRequestMode('hello!', false, []), 'DISCUSS');
  assert.equal(classifyRequestMode('hi hello, are you working?', false, []), 'DISCUSS');
  assert.equal(classifyRequestMode('check if everything works', false, []), 'DISCUSS');

  // Build intent on Turn 1 still classifies as BUILD
  assert.equal(classifyRequestMode('hi, create a simple landing page', false, []), 'BUILD');
  assert.equal(classifyRequestMode('build a portfolio site with hero and testimonials', false, []), 'BUILD');

  // Turn-2 build request right after a Turn-1 greeting on untouched starter VFS MUST classify as BUILD
  const starterVfs = {
    'src/App.jsx': `export default function App(){ return <div><h1>WebForge App</h1><p>React workspace compiling live</p><button>Clicked {count} times</button></div>; }`,
  };
  assert.equal(isStarterBoilerplateVfs(starterVfs), true);
  assert.equal(
    classifyRequestMode('Create a simple landing page with Hero and Testimonials', true, [], { isStarterVfs: true }),
    'BUILD'
  );
  // Once built, follow-up edits (including rebuild/redesign/modify) classify as EDIT; errors classify as DEBUG
  assert.equal(isStarterBoilerplateVfs({ 'src/App.jsx': 'export default function App(){ return <main>Meridian</main>; }' }), false);
  assert.equal(classifyRequestMode('change the color theme to emerald', true, [], { isStarterVfs: false }), 'EDIT');
  assert.equal(classifyRequestMode('restyle the hero headline', true, [], { isStarterVfs: false }), 'EDIT');
  assert.equal(classifyRequestMode('Rebuild the landing page with a promotional banner component', true, [], { isStarterVfs: false }), 'EDIT');
  assert.equal(classifyRequestMode('Redesign the testimonials section', true, [], { isStarterVfs: false }), 'EDIT');
  assert.equal(classifyRequestMode('hi', true, [{ message: 'ReferenceError' }], { isStarterVfs: true }), 'DEBUG');

  // Verify fixed DEFAULT_BASE_SYSTEM_PROMPT yields zero auditWarnings in DISCUSS mode
  const discussAudit = parseBlindPayloadAudit({
    systemPrompt: DEFAULT_BASE_SYSTEM_PROMPT,
    userPrompt: 'User instruction:\nhi hello\n\nMode: DISCUSS.',
  });
  assert.deepEqual(discussAudit.auditWarnings, []);
});

test('UI Library Blocks verbatim injection + Watermelon alias shims pass static checks cleanly', () => {
  const starterVfs = {
    'src/main.jsx': `import React from 'react';\nimport App from './App';`,
    'src/App.jsx': `export default function App() { return <div>Starter</div>; }`,
    'src/index.css': `body { margin: 0; }`,
  };

  const mockWatermelonBlocks = [
    {
      id: 'watermelon/blocks/hero/hero-31',
      name: 'Hero 31',
      libraryName: 'Watermelon UI',
      category: 'hero',
      code: `import React from 'react';\nimport LogoIcon from '@/assets/logo-icon';\nexport default function Hero31() { return <section><LogoIcon /><h1>Hero</h1></section>; }`,
    },
    {
      id: 'watermelon/blocks/testimonials/testimonials-1',
      name: 'Testimonials 1',
      libraryName: 'Watermelon UI',
      category: 'testimonials',
      code: `import React from 'react';\nimport { Card } from '@/components/base-ui/card';\nexport default function Testimonials1() { return <section><Card>Great</Card></section>; }`,
    },
  ];

  const { nextVfs, injectedEntries } = injectLibraryComponentsIntoVfs(starterVfs, mockWatermelonBlocks);
  assert.equal(injectedEntries.length, 2);
  assert.ok(nextVfs['src/components/library/Hero31.jsx']);
  assert.ok(nextVfs['src/components/library/Testimonials1.jsx']);

  // Static check MUST NOT report false-positive broken imports for Watermelon shims
  const issues = collectStaticProjectIssues(nextVfs);
  assert.deepEqual(issues, []);

  // Build adapt-mode prompt and feed through blind simulated local LLM
  const injectedPrompt = buildInjectedComponentPrompt(injectedEntries, { adherence: 'adapt' });
  const { contextText } = buildFileContext({ vfs: nextVfs, mode: 'BUILD', message: 'Build landing page' });
  const fullUserPrompt = `Initial starter codebase:\n\n${contextText}\n\nUser instruction:\nCreate a simple landing page using the attached Hero and Testimonials blocks and restyle them with a cohesive emerald theme.\n\n${injectedPrompt}\n\nMode: BUILD.`;

  const sim = generateSimulatedLocalResponse({
    systemPrompt: DEFAULT_BASE_SYSTEM_PROMPT,
    userPrompt: fullUserPrompt,
    scenario: 'clean',
  });

  assert.equal(sim.audit.requestMode, 'BUILD');
  assert.equal(sim.audit.adherence, 'adapt');
  assert.equal(sim.audit.injectedLibraryComponents.length, 2);
  assert.deepEqual(sim.audit.auditWarnings, []);

  const parsedVfs = parseStreamedVFS(sim.content, nextVfs, { includePartial: false });
  const writtenPaths = getParsedFilePaths(sim.content, { includePartial: false });
  assert.ok(writtenPaths.includes('src/App.jsx'));
  assert.ok(writtenPaths.includes('src/components/library/Hero31.jsx'));
  assert.ok(writtenPaths.includes('src/components/library/Testimonials1.jsx'));
  assert.match(parsedVfs['src/App.jsx'], /import Hero31 from '\.\/components\/library\/Hero31'/);
  assert.match(parsedVfs['src/App.jsx'], /import Testimonials1 from '\.\/components\/library\/Testimonials1'/);
  assert.deepEqual(collectStaticProjectIssues(parsedVfs), []);
});

test('EDIT and DEBUG context builders include library files and error-cited files', () => {
  const bigVfs = {
    'src/main.jsx': 'export {};',
    'src/App.jsx': 'export default function App(){return null;}',
    'src/index.css': 'body{}',
    'src/lib/utils.js': 'export const cn = () => "";',
    'src/data/metrics.js': 'export const m = [];',
    'src/components/library/Hero31.jsx': 'export default function Hero31(){return <section/>;}',
    'src/components/library/Testimonials1.jsx': 'export default function Testimonials1(){return <section/>;}',
    'src/components/HiddenHelper.jsx': 'export default function HiddenHelper(){return <div/>;}',
  };

  // EDIT turn without mentioning "Hero31" explicitly still includes src/components/library/*
  const editCtx = buildFileContext({
    vfs: bigVfs,
    mode: 'EDIT',
    message: 'Change the color palette to cobalt blue',
  });
  assert.ok(editCtx.includedPaths.includes('src/components/library/Hero31.jsx'));
  assert.ok(editCtx.includedPaths.includes('src/components/library/Testimonials1.jsx'));
  assert.ok(editCtx.omittedPaths.includes('src/components/HiddenHelper.jsx'));

  // DEBUG turn citing HiddenHelper.jsx in errorContext pulls it in automatically
  const debugCtx = buildFileContext({
    vfs: bigVfs,
    mode: 'DEBUG',
    message: 'Fix preview error',
    errorContext: 'Runtime Execution Error in src/components/HiddenHelper.jsx: foo is not defined',
  });
  assert.ok(debugCtx.includedPaths.includes('src/components/HiddenHelper.jsx'));
});

test('Stream parser detects both markdown and <wf-write> truncated blocks', () => {
  const mdTrunc = `### FILE: src/index.css\n\`\`\`css\nbody{}\n\`\`\`\n\n### FILE: src/App.jsx\n\`\`\`jsx\nexport default function App() {`;
  assert.equal(hasTruncatedFileBlock(mdTrunc), true);
  assert.deepEqual(getTruncatedFilePaths(mdTrunc), ['src/App.jsx']);

  const wfTrunc = `<wf-write path="src/index.css">body{}</wf-write>\n<wf-write path="src/App.jsx">export default function App() {`;
  assert.equal(hasTruncatedFileBlock(wfTrunc), true);
  assert.deepEqual(getTruncatedFilePaths(wfTrunc), ['src/App.jsx']);

  const wfClosed = `<wf-write path="src/App.jsx">export default function App() { return null; }</wf-write>`;
  assert.equal(hasTruncatedFileBlock(wfClosed), false);
});

test('Realistic local-LLM failure scenarios and clean recovery passes', () => {
  const basePrompt = `Initial starter codebase:\n\n### FILE: src/App.jsx\n\`\`\`jsx\nexport default function App(){return <div/>;}\n\`\`\`\n\nUser instruction:\nBuild a landing page\n\nMode: BUILD.`;

  // 1. Prose-only fault -> format repair recovers cleanly
  const proseFault = generateSimulatedLocalResponse({
    systemPrompt: DEFAULT_BASE_SYSTEM_PROMPT,
    userPrompt: basePrompt,
    scenario: 'prose-only',
  });
  assert.equal(proseFault.injectedFault, 'prose-only');
  assert.equal(getParsedFilePaths(proseFault.content, { includePartial: false }).length, 0);

  const formatRepair = generateSimulatedLocalResponse({
    systemPrompt: DEFAULT_BASE_SYSTEM_PROMPT,
    userPrompt: `Convert the following response strictly into WebForge ### FILE: path/to/file.ext fenced blocks without extra prose.\n\nOriginal request: Build a landing page\n\nPrevious output:\n${proseFault.content}`,
    scenario: 'prose-only',
  });
  assert.ok(getParsedFilePaths(formatRepair.content, { includePartial: false }).includes('src/App.jsx'));

  // 2. Truncated fault -> continuation recovers cleanly
  const truncFault = generateSimulatedLocalResponse({
    systemPrompt: DEFAULT_BASE_SYSTEM_PROMPT,
    userPrompt: basePrompt,
    scenario: 'truncated',
  });
  assert.equal(truncFault.injectedFault, 'truncated');
  assert.ok(getTruncatedFilePaths(truncFault.content).includes('src/App.jsx'));

  const contRecovery = generateSimulatedLocalResponse({
    systemPrompt: DEFAULT_BASE_SYSTEM_PROMPT,
    userPrompt: `Your previous output was truncated before closing the code block for src/App.jsx. Output ONLY the complete, valid file block(s) for: src/App.jsx using exact ### FILE: <path> fenced syntax so the app renders cleanly.\n\nOriginal request: Build a landing page`,
    scenario: 'truncated',
  });
  assert.equal(hasTruncatedFileBlock(contRecovery.content), false);
  assert.ok(getParsedFilePaths(contRecovery.content, { includePartial: false }).includes('src/App.jsx'));

  // 3. Broken import fault -> static check catches it -> DEBUG auto-fix repairs it cleanly
  const brokenFault = generateSimulatedLocalResponse({
    systemPrompt: DEFAULT_BASE_SYSTEM_PROMPT,
    userPrompt: basePrompt,
    scenario: 'broken-import',
  });
  const brokenVfs = parseStreamedVFS(brokenFault.content, {}, { includePartial: false });
  const staticIssues = collectStaticProjectIssues(brokenVfs);
  assert.ok(staticIssues.some((s) => s.includes('NonExistentBanner')));

  const { contextText } = buildFileContext({ vfs: brokenVfs, mode: 'DEBUG', errorContext: staticIssues.join('\n') });
  const debugFix = generateSimulatedLocalResponse({
    systemPrompt: DEFAULT_BASE_SYSTEM_PROMPT,
    userPrompt: `Current codebase:\n\n${contextText}\n\nUser instruction:\nDEBUG MODE: Fix the root cause.\nStatic checks:\n- ${staticIssues.join('\n- ')}\n\nMode: DEBUG.`,
    scenario: 'broken-import',
  });
  const fixedVfs = parseStreamedVFS(debugFix.content, brokenVfs, { includePartial: false });
  assert.deepEqual(collectStaticProjectIssues(fixedVfs), []);

  // 4. Long-think scenario extracts reasoning separately from clean code blocks
  const longThink = generateSimulatedLocalResponse({
    systemPrompt: DEFAULT_BASE_SYSTEM_PROMPT,
    userPrompt: basePrompt,
    scenario: 'long-think',
  });
  const split = splitReasoningContent(longThink.content);
  assert.ok(split.reasoning.length > 100);
  assert.ok(getParsedFilePaths(split.content, { includePartial: false }).includes('src/App.jsx'));

  // 5. Composer Connect Banner includes Use Simulation Key CTA
  const bannerHtml = renderComposerConnectBanner({
    ready: false,
    code: 'LOCAL_RUNTIME_OFFLINE',
    providerName: 'Strata',
    endpointUrl: 'http://127.0.0.1:9880/v1',
    needsKey: false,
    isLocal: true,
    reason: 'No model loaded from Strata.',
  });
  assert.match(bannerHtml, /data-composer-connect="simulate"/);
  assert.match(bannerHtml, /Use Simulation Key/);
});

test('Blind-Model Payload Audit catches strict-vs-restyle prompt mismatches', () => {
  const audit = parseBlindPayloadAudit({
    systemPrompt: DEFAULT_BASE_SYSTEM_PROMPT,
    userPrompt: `User instruction:\nRestyle the attached Hero block with an emerald color theme.\n\n1. "Hero 31" (from Watermelon UI · hero)\n   - ALREADY INJECTED VERBATIM AT: \`src/components/library/Hero31.jsx\`\n   - EXACT IMPORT STATEMENT (from \`src/App.jsx\`): \`import Hero31 from './components/library/Hero31';\`\n\n4. Only update domain copy/text/links—do NOT alter the component's structure, classes, or styling.\n\nMode: BUILD.`,
  });
  assert.equal(audit.adherence, 'strict');
  assert.ok(audit.auditWarnings.some((w) => w.includes('strict no-styling-edits')));
});
