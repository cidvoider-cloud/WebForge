import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import {
  SHARED_ESBUILD_OPTIONS,
  ESBUILD_PINNED_VERSION,
  createEsbuildCompiler,
} from '../stacks/react-sandbox/compiler.mjs';
import { handleServerEsbuildCompile } from '../stacks/react-sandbox/server-compiler.mjs';
import { buildEsbuildPreviewSrcdoc } from '../stacks/react-sandbox/preview-driver.mjs';
import { createReactSandboxProfile } from '../stacks/react-sandbox/profile.mjs';
import { PIPELINE_STAGES } from '../core/types.mjs';
import { StageRunner } from '../core/stage-runner.mjs';
import { SessionLog } from '../core/session-log.mjs';
import { CheckpointStore } from '../core/checkpoint-store.mjs';
import { MemoryStorageAdapter } from '../storage/adapter.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const FIXTURE_TS_CAST_IN_JSX = [
  "import React from 'react';",
  '',
  'export default function App() {',
  '  const title = ("Kinetix Cloud") as string;',
  '  return <h1>{title}</h1>;',
  '}',
].join('\n');

const FIXTURE_TS_ANNOTATION_IN_JSX = [
  "'use client';",
  "import React from 'react';",
  '',
  'const Hero: React.FC = () => {',
  '  return <section>Hello</section>;',
  '};',
  'export default Hero;',
].join('\n');

const FIXTURE_BROKEN_JSX_COMMENT = [
  "import React from 'react';",
  '',
  'export default function App() {',
  '  return (',
  '    <main>',
  '      <!-- hero header -->',
  '      <h1>Broken Comment</h1>',
  '    </main>',
  '  );',
  '}',
].join('\n');

const FIXTURE_TRUNCATED_JSX = [
  "import React from 'react';",
  '',
  'export default function App() {',
  '  return (',
  '    <section className="p-8">',
  '      <h1>Truncated output',
].join('\n');

const FIXTURE_VALID_TSX = [
  "'use client';",
  "import React, { useState } from 'react';",
  '',
  'interface PlanProps {',
  '  name: string;',
  '  price: number;',
  '}',
  '',
  'export default function PricingCard({ name, price }: PlanProps) {',
  '  const [active, setActive] = useState<boolean>(true);',
  '  const label = (name as string).toUpperCase();',
  '  return <button onClick={() => setActive(!active)}>{label}: ${price}</button>;',
  '}',
].join('\n');

test('Phase 3 real-failure #1: TS cast (`as string`) and type annotation in .jsx report exact line/col in BOTH native esbuild and esbuild-wasm', async () => {
  const nativeCompiler = createEsbuildCompiler({ mode: 'native' });
  const wasmCompiler = createEsbuildCompiler({ mode: 'wasm' });

  const natCast = await nativeCompiler.compileProject({ 'src/App.jsx': FIXTURE_TS_CAST_IN_JSX });
  const wasmCast = await wasmCompiler.compileProject({ 'src/App.jsx': FIXTURE_TS_CAST_IN_JSX });

  assert.equal(natCast.ok, false);
  assert.equal(wasmCast.ok, false);
  assert.equal(natCast.diagnostics.length, 1);
  assert.equal(wasmCast.diagnostics.length, 1);

  const dNat = natCast.diagnostics[0];
  const dWasm = wasmCast.diagnostics[0];

  assert.equal(dNat.file, 'src/App.jsx');
  assert.equal(dNat.code, 'SYNTAX_TS_IN_JSX');
  assert.equal(dNat.line, 4, `Expected TS cast error on line 4, got ${dNat.line}`);
  assert.equal(dNat.col, 35, `Expected TS cast error at col 35 ("as"), got ${dNat.col}`);
  assert.ok(dNat.excerpt.includes('> 4 |   const title = ("Kinetix Cloud") as string;'));

  // Exact parity between native esbuild and esbuild-wasm
  assert.deepEqual(
    { file: dWasm.file, line: dWasm.line, col: dWasm.col, code: dWasm.code, message: dWasm.message },
    { file: dNat.file, line: dNat.line, col: dNat.col, code: dNat.code, message: dNat.message }
  );

  // Also check TS annotation after 'use client'; preserves exact original line number (line 4)
  const natAnn = await nativeCompiler.compileProject({ 'src/Hero.jsx': FIXTURE_TS_ANNOTATION_IN_JSX });
  const wasmAnn = await wasmCompiler.compileProject({ 'src/Hero.jsx': FIXTURE_TS_ANNOTATION_IN_JSX });
  assert.equal(natAnn.ok, false);
  assert.equal(natAnn.diagnostics[0].code, 'SYNTAX_TS_IN_JSX');
  assert.equal(natAnn.diagnostics[0].line, 4, `Expected line 4 preserved after 'use client', got ${natAnn.diagnostics[0].line}`);
  assert.equal(natAnn.diagnostics[0].col, 11);
  assert.equal(wasmAnn.diagnostics[0].line, natAnn.diagnostics[0].line);
  assert.equal(wasmAnn.diagnostics[0].col, natAnn.diagnostics[0].col);
  assert.equal(wasmAnn.diagnostics[0].code, natAnn.diagnostics[0].code);
});

test('Phase 3 real-failure #2: broken HTML comment inside JSX reports exact line/col in BOTH native esbuild and esbuild-wasm', async () => {
  const nativeCompiler = createEsbuildCompiler({ mode: 'native' });
  const wasmCompiler = createEsbuildCompiler({ mode: 'wasm' });

  const natRes = await nativeCompiler.compileProject({ 'src/App.jsx': FIXTURE_BROKEN_JSX_COMMENT });
  const wasmRes = await wasmCompiler.compileProject({ 'src/App.jsx': FIXTURE_BROKEN_JSX_COMMENT });

  assert.equal(natRes.ok, false);
  assert.equal(wasmRes.ok, false);

  const dNat = natRes.diagnostics[0];
  const dWasm = wasmRes.diagnostics[0];

  assert.equal(dNat.file, 'src/App.jsx');
  assert.equal(dNat.code, 'SYNTAX_BROKEN_JSX_COMMENT');
  assert.equal(dNat.line, 6, `Expected broken JSX comment on line 6, got ${dNat.line}`);
  assert.equal(dNat.col, 8, `Expected broken JSX comment at col 8 ("!"), got ${dNat.col}`);
  assert.ok(dNat.excerpt.includes('<!-- hero header -->'));

  assert.deepEqual(
    { file: dWasm.file, line: dWasm.line, col: dWasm.col, code: dWasm.code, message: dWasm.message },
    { file: dNat.file, line: dNat.line, col: dNat.col, code: dNat.code, message: dNat.message }
  );
});

test('Phase 3 real-failure #3: truncated/unclosed JSX file reports EOF diagnostic in BOTH native esbuild and esbuild-wasm', async () => {
  const nativeCompiler = createEsbuildCompiler({ mode: 'native' });
  const wasmCompiler = createEsbuildCompiler({ mode: 'wasm' });

  const natRes = await nativeCompiler.compileProject({ 'src/App.jsx': FIXTURE_TRUNCATED_JSX });
  const wasmRes = await wasmCompiler.compileProject({ 'src/App.jsx': FIXTURE_TRUNCATED_JSX });

  assert.equal(natRes.ok, false);
  assert.equal(wasmRes.ok, false);

  const dNat = natRes.diagnostics[0];
  const dWasm = wasmRes.diagnostics[0];

  assert.equal(dNat.file, 'src/App.jsx');
  assert.equal(dNat.code, 'SYNTAX_TRUNCATED_FILE');
  assert.equal(dNat.line, 6, `Expected truncated EOF error on line 6, got ${dNat.line}`);
  assert.ok(dNat.col >= 1);

  assert.deepEqual(
    { file: dWasm.file, line: dWasm.line, col: dWasm.col, code: dWasm.code, message: dWasm.message },
    { file: dNat.file, line: dNat.line, col: dNat.col, code: dNat.code, message: dNat.message }
  );
});

test('Phase 3 TSX support & native/wasm output parity with SHARED_ESBUILD_OPTIONS', async () => {
  assert.equal(SHARED_ESBUILD_OPTIONS.format, 'cjs');
  assert.equal(SHARED_ESBUILD_OPTIONS.jsx, 'transform');

  const nativeCompiler = createEsbuildCompiler({ mode: 'native' });
  const wasmCompiler = createEsbuildCompiler({ mode: 'wasm' });

  const natRes = await nativeCompiler.compileProject({ 'src/PricingCard.tsx': FIXTURE_VALID_TSX });
  const wasmRes = await wasmCompiler.compileProject({ 'src/PricingCard.tsx': FIXTURE_VALID_TSX });

  assert.equal(natRes.ok, true);
  assert.equal(wasmRes.ok, true);
  assert.equal(natRes.compiled['src/PricingCard.tsx'], wasmRes.compiled['src/PricingCard.tsx']);
  assert.ok(/\.createElement\s*\(/.test(natRes.compiled['src/PricingCard.tsx']), 'Expected compiled CJS to invoke createElement');
  assert.ok(!natRes.compiled['src/PricingCard.tsx'].includes('interface PlanProps'));

  // Execute the compiled CJS module directly to verify runtime validity
  const fakeReact = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useState: (init) => [init, () => {}],
  };
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', 'React', natRes.compiled['src/PricingCard.tsx']);
  fn((spec) => (spec === 'react' ? { __esModule: true, default: fakeReact, ...fakeReact } : {}), mod, mod.exports, fakeReact);
  assert.equal(typeof mod.exports.default, 'function');
  const rendered = mod.exports.default({ name: 'Pro', price: 29 });
  assert.equal(rendered.type, 'button');
});

test('Phase 3 react-sandbox gate + offline esbuild preview emits zero Babel and zero CDN scripts, and safely encodes </script>', async () => {
  const profile = createReactSandboxProfile({ compilerMode: 'native' });

  const files = {
    'src/index.css': '@import "tailwindcss";\nbody { background: #09090b; color: #f4f4f5; }',
    'src/components/Hero.jsx': [
      "import React from 'react';",
      "import { ArrowRight } from 'lucide-react';",
      'export default function Hero({ label = "</script><script>alert(1)</script>" }) {',
      '  return <section data-wf-component="hero"><h1>{label}</h1><ArrowRight /></section>;',
      '}',
    ].join('\n'),
    'src/App.jsx': [
      "import React from 'react';",
      "import Hero from './components/Hero.jsx';",
      'export default function App() { return <main><Hero /></main>; }',
    ].join('\n'),
  };

  const gateRes = await profile.gate.compileProject(files);
  assert.equal(gateRes.passed, true, `Unexpected gate errors: ${JSON.stringify(gateRes.diagnostics)}`);
  assert.ok(gateRes.compiled['src/App.jsx']);
  assert.ok(gateRes.compiled['src/components/Hero.jsx']);

  const previewRes = await profile.preview.reload(files, {
    compiled: gateRes.compiled,
    title: 'Kinetix Cloud',
  });
  assert.equal(previewRes.ok, true);
  const html = previewRes.html;

  // Must NOT contain Babel or remote CDNs
  assert.ok(!/babel\.min\.js|@babel\/standalone/i.test(html), 'v2 preview must NOT load Babel');
  assert.ok(!/https?:\/\/(?:unpkg\.com|cdn\.|esm\.sh|cdnjs\.)/i.test(html), 'v2 preview must NOT fetch remote CDNs');
  // Must load local vendored runtime assets
  assert.ok(html.includes('/vendor/preview-kit/react.production.min.js'));
  assert.ok(html.includes('/vendor/preview-kit/tailwind-browser.js'));
  // Must NOT allow user </script> payload to break out of the inline script tag
  assert.ok(!html.includes('</script><script>alert(1)</script>'));
  // Must include ErrorBoundary + normalized preview error hook
  assert.ok(html.includes('PreviewErrorBoundary'));
  assert.ok(html.includes('wf-v2-preview-error'));
});

test('Phase 3 pre-commit gate blocks broken edits and StageRunner rolls back to last green checkpoint', async () => {
  const profile = createReactSandboxProfile({ compilerMode: 'native' });
  const adapter = new MemoryStorageAdapter();
  const runner = new StageRunner({
    sessionLog: new SessionLog(adapter),
    checkpointStore: new CheckpointStore(adapter),
  });

  const greenFiles = {
    'src/App.jsx': "import React from 'react';\nexport default function App() { return <h1>Green</h1>; }\n",
  };

  const turn1 = await runner.runTurn({
    projectId: 'proj_phase3',
    stackId: profile.id,
    prompt: 'Initial green app',
    fallbackFiles: greenFiles,
    handlers: {
      [PIPELINE_STAGES.GATE]: async (ctx) => profile.gate.compileProject(ctx.candidate.snapshot()),
      [PIPELINE_STAGES.VERIFY]: async (ctx) => {
        const res = await profile.preview.reload(ctx.candidate.snapshot(), { compiled: ctx.gateResult.compiled });
        return { passed: res.ok, diagnostics: res.diagnostics };
      },
    },
  });
  assert.equal(turn1.ok, true);
  assert.ok(turn1.checkpoint?.id);

  // Turn 2 introduces TS cast in .jsx -> Gate rejects -> StageRunner rolls back automatically
  const turn2 = await runner.runTurn({
    projectId: 'proj_phase3',
    stackId: profile.id,
    prompt: 'Broken TS in JSX edit',
    handlers: {
      [PIPELINE_STAGES.FILL]: async (ctx) => {
        ctx.candidate.writeFile('src/App.jsx', FIXTURE_TS_CAST_IN_JSX);
      },
      [PIPELINE_STAGES.GATE]: async (ctx) => profile.gate.compileProject(ctx.candidate.snapshot()),
    },
  });

  assert.equal(turn2.ok, false);
  assert.equal(turn2.status, 'rolled_back');
  assert.equal(turn2.restoredCheckpointId, turn1.checkpoint.id);
  assert.equal(turn2.diagnostics[0].code, 'SYNTAX_TS_IN_JSX');
  assert.equal(turn2.files['src/App.jsx'], greenFiles['src/App.jsx']);
});

test('Phase 3 server native esbuild handler validates inputs and returns normalized diagnostics', async () => {
  const ok = await handleServerEsbuildCompile({
    files: { 'src/App.jsx': "import React from 'react'; export default function App(){ return <div />; }" },
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.engineKind, 'server-native-esbuild');
  assert.equal(ok.esbuildVersion, ESBUILD_PINNED_VERSION);

  const bad = await handleServerEsbuildCompile({
    files: { 'src/App.jsx': FIXTURE_TS_CAST_IN_JSX },
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.diagnostics[0].code, 'SYNTAX_TS_IN_JSX');
  assert.equal(bad.diagnostics[0].line, 4);

  await assert.rejects(() => handleServerEsbuildCompile({ files: null }), /requires a "files" object/);
  await assert.rejects(
    () => handleServerEsbuildCompile({ files: { 'bad\0path.jsx': 'const x = 1;' } }),
    /Invalid file path/
  );
});

test('Phase 3 vendored esbuild-wasm offline assets exist and match lock.json SHA-256 hashes', () => {
  const lock = JSON.parse(fs.readFileSync(path.join(rootDir, 'vendor/preview-kit/lock.json'), 'utf8'));
  assert.ok(lock.v2RuntimeAssets, 'lock.json must declare v2RuntimeAssets');

  for (const [key, meta] of Object.entries(lock.v2RuntimeAssets)) {
    const absPath = path.join(rootDir, meta.path.replace(/^\/+/, ''));
    assert.ok(fs.existsSync(absPath), `Missing vendored asset for ${key}: ${meta.path}`);
    const actualSha = crypto.createHash('sha256').update(fs.readFileSync(absPath)).digest('hex');
    assert.equal(actualSha, meta.sha256, `SHA-256 mismatch for ${key}`);
  }
});
