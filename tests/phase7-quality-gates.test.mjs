/**
 * WebForge v2 — Phase 7 Tests: Deterministic Quality Gates (R7) & Preview QA Probe
 *   1. WCAG 2.1 color parsing, alpha compositing, contrast ratio, large-text thresholds
 *   2. Library fidelity markers check (`QA_MISSING_LIBRARY_MARKER`)
 *   3. 375px mobile horizontal overflow check (`QA_MOBILE_OVERFLOW`)
 *   4. Token-only color static audit (`QA_HARDCODED_COLOR`)
 *   5. Runtime console errors & empty mount detection
 *   6. End-to-end integration with Phase 5 slot-assembled React app + Phase 3 esbuild preview probe
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseCssColor,
  blendColorOver,
  computeContrastRatio,
  isLargeText,
  auditTokenOnlyColors,
  runQualityGates,
  evaluateProjectQuality,
} from '../core/qa-runner.mjs';
import { createNormalizedDiagnostic, SEVERITIES } from '../core/types.mjs';
import { buildDefaultPlan } from '../core/slot-engine.mjs';
import { createReactSandboxProfile } from '../stacks/react-sandbox/profile.mjs';
import { buildEsbuildPreviewSrcdoc } from '../stacks/react-sandbox/preview-driver.mjs';
import { DEFAULT_REACT_SLOT_CATALOG } from '../stacks/react-sandbox/library-adapter.mjs';

test('Phase 7: WCAG 2.1 color parsing, alpha blending, and contrast ratio calculations', () => {
  assert.deepEqual(parseCssColor('#fff'), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseCssColor('#09090b'), { r: 9, g: 9, b: 11, a: 1 });
  assert.deepEqual(parseCssColor('rgb(16, 185, 129)'), { r: 16, g: 185, b: 129, a: 1 });
  assert.deepEqual(parseCssColor('rgba(255, 255, 255, 0.5)'), { r: 255, g: 255, b: 255, a: 0.5 });
  assert.deepEqual(parseCssColor('rgb(255 255 255 / 50%)'), { r: 255, g: 255, b: 255, a: 0.5 });

  // White-on-white failure (exact regression from recorded weak-model run)
  assert.equal(computeContrastRatio('#ffffff', '#ffffff'), 1);
  // Black on white = 21:1
  assert.equal(computeContrastRatio('#000000', '#ffffff'), 21);
  // Obsidian Emerald primary text on bg >= 18:1
  assert.ok(computeContrastRatio('#f4f4f5', '#09090b') >= 18);
  // Translucent foreground composited over dark surface
  const blended = blendColorOver({ r: 255, g: 255, b: 255, a: 0.5 }, { r: 0, g: 0, b: 0, a: 1 });
  assert.deepEqual(blended, { r: 128, g: 128, b: 128, a: 1 });
  assert.ok(computeContrastRatio('rgba(255, 255, 255, 0.5)', '#000000') > 5);

  assert.equal(isLargeText(24, 400), true);
  assert.equal(isLargeText(19, 700), true);
  assert.equal(isLargeText(16, 400), false);
});

test('Phase 7: runQualityGates catches white-on-white contrast, missing library markers, 375px overflow, and console errors', () => {
  const failing = runQualityGates({
    expectedMarkers: ['wf-sec-navbar', 'wf-sec-hero', 'wf-sec-pricing'],
    previewSnapshot: {
      mounted: true,
      textLength: 420,
      renderedMarkers: ['wf-sec-navbar'], // hero & pricing missing!
      contrastSamples: [
        {
          selector: 'h1.hero-title',
          text: 'Invisible White Headline',
          fg: 'rgb(255, 255, 255)',
          bg: 'rgb(255, 255, 255)',
          fontSizePx: 16,
          fontWeight: 400,
        },
        {
          selector: 'p.body',
          text: 'Readable paragraph text',
          fg: 'rgb(244, 244, 245)',
          bg: 'rgb(9, 9, 11)',
          fontSizePx: 16,
          fontWeight: 400,
        },
      ],
      mobileViewport: {
        viewportWidth: 375,
        clientWidth: 375,
        scrollWidth: 440,
        offendingSelector: 'div.wide-banner',
      },
    },
    consoleDiagnostics: [
      createNormalizedDiagnostic({
        file: '<console>',
        code: 'PREVIEW_CONSOLE_ERROR',
        message: 'Uncaught ReferenceError: brokenVar is not defined',
        severity: SEVERITIES.ERROR,
        source: 'preview',
      }),
    ],
  });

  assert.equal(failing.passed, false);
  assert.equal(failing.checks.runtimeConsole.passed, false);
  assert.equal(failing.checks.libraryFidelity.passed, false);
  assert.deepEqual(failing.checks.libraryFidelity.missingMarkers, ['wf-sec-hero', 'wf-sec-pricing']);
  assert.equal(failing.checks.contrast.passed, false);
  assert.equal(failing.checks.contrast.worstRatio, 1);
  assert.equal(failing.checks.mobileOverflow375.passed, false);
  assert.equal(failing.checks.mobileOverflow375.overflowPx, 65);

  const codes = new Set(failing.diagnostics.map((d) => d.code));
  assert.ok(codes.has('PREVIEW_CONSOLE_ERROR'));
  assert.ok(codes.has('QA_MISSING_LIBRARY_MARKER'));
  assert.ok(codes.has('QA_CONTRAST_FAILURE'));
  assert.ok(codes.has('QA_MOBILE_OVERFLOW'));
});

test('Phase 7: auditTokenOnlyColors enforces token discipline on unlocked files while allowing token defs & anchors', () => {
  const files = {
    // Allowed: token definition file
    'src/styles/ui-tokens.css': ':root {\n  --wf-bg: #09090b;\n  --wf-text: #f4f4f5;\n}\n',
    // Allowed: locked library component
    'src/components/ui/wf-hero.jsx': 'export default function Hero() { return <div style={{ color: "#ffffff" }} />; }\n',
    // Clean unlocked custom component using semantic tokens + hash anchor
    'src/components/CleanSection.jsx': `export default function CleanSection() {
  return (
    <section style={{ backgroundColor: 'var(--wf-surface)', color: 'var(--wf-text)' }}>
      <a href="#pricing">See Pricing</a>
    </section>
  );
}\n`,
    // Violating unlocked custom component with raw hex + rgb
    'src/components/BadCard.jsx': `export default function BadCard() {
  return (
    <div style={{ backgroundColor: '#ffffff', color: 'rgb(250, 250, 250)' }}>
      Unreadable card
    </div>
  );
}\n`,
  };

  const diags = auditTokenOnlyColors(files, {
    lockedPaths: ['src/components/ui/wf-hero.jsx'],
    tokenDefinitionPaths: ['src/styles/ui-tokens.css'],
  });

  assert.equal(diags.length, 2);
  assert.ok(diags.every((d) => d.file === 'src/components/BadCard.jsx'));
  assert.ok(diags.every((d) => d.code === 'QA_HARDCODED_COLOR'));
  assert.equal(diags[0].line, 3);
  assert.ok(diags[0].excerpt.includes('#ffffff'));
});

test('Phase 7: empty render fails QA_EMPTY_RENDER cleanly', () => {
  const res = runQualityGates({
    previewSnapshot: {
      mounted: false,
      textLength: 0,
      renderedMarkers: [],
      contrastSamples: [],
      mobileViewport: { viewportWidth: 375, clientWidth: 375, scrollWidth: 375 },
    },
  });
  assert.equal(res.passed, false);
  assert.equal(res.checks.mounted.passed, false);
  assert.ok(res.diagnostics.some((d) => d.code === 'QA_EMPTY_RENDER'));
});

test('Phase 7: end-to-end Phase 5 assembled app + Phase 3 esbuild preview probe + evaluateProjectQuality passes with 0 errors', async () => {
  const profile = createReactSandboxProfile({ compilerMode: 'native' });
  const plan = buildDefaultPlan({
    stackId: profile.id,
    compatibleCatalog: DEFAULT_REACT_SLOT_CATALOG,
    themePresetId: 'obsidian-emerald',
    brandName: 'Kinetix Cloud',
  });

  const assembled = profile.libraryAdapter.assembleFromPlan(plan, DEFAULT_REACT_SLOT_CATALOG);
  assert.ok(assembled.expectedMarkers.length >= 6, `Expected >= 6 markers, got ${assembled.expectedMarkers.length}`);

  const gateRes = await profile.gate.compileProject(assembled.files);
  assert.equal(gateRes.passed, true, `Expected gate to pass, got: ${JSON.stringify(gateRes.diagnostics)}`);

  // Preview HTML embeds the offline QA probe and contains zero CDN/Babel references
  const html = buildEsbuildPreviewSrcdoc({
    files: assembled.files,
    compiled: gateRes.compiled,
    title: 'Kinetix Cloud',
  });
  assert.ok(html.includes('window.__wfRunQaProbe = runQaProbe'));
  assert.ok(html.includes('wf-v2-run-qa'));
  assert.ok(!html.includes('@babel/standalone'));
  assert.ok(!html.includes('unpkg.com'));

  // Evaluate quality against a compliant snapshot representing the rendered assembled app
  const qaRes = await evaluateProjectQuality({
    profile,
    files: assembled.files,
    expectedMarkers: assembled.expectedMarkers,
    lockedPaths: assembled.lockedPaths,
    previewSnapshot: {
      mounted: true,
      textLength: 1450,
      renderedMarkers: [...assembled.expectedMarkers],
      contrastSamples: [
        { selector: 'h1', text: 'Deploy global workflows', fg: 'rgb(244, 244, 245)', bg: 'rgb(9, 9, 11)', fontSizePx: 48, fontWeight: 700 },
        { selector: 'p', text: 'Ship resilient services', fg: 'rgb(161, 168, 184)', bg: 'rgb(17, 19, 24)', fontSizePx: 16, fontWeight: 400 },
        { selector: 'a.cta', text: 'Get Started', fg: 'rgb(4, 18, 13)', bg: 'rgb(16, 185, 129)', fontSizePx: 14, fontWeight: 600 },
      ],
      mobileViewport: {
        viewportWidth: 375,
        clientWidth: 375,
        scrollWidth: 375,
        offendingSelector: '',
      },
    },
  });

  assert.equal(qaRes.passed, true, `Expected QA to pass, got: ${JSON.stringify(qaRes.diagnostics)}`);
  assert.equal(qaRes.errorCount, 0);
  assert.equal(qaRes.checks.libraryFidelity.presentCount, assembled.expectedMarkers.length);
  assert.equal(qaRes.checks.tokenColors.passed, true);
});
