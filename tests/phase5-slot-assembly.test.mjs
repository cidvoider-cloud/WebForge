import test from 'node:test';
import assert from 'node:assert/strict';

import {
  extractJsonPayload,
  normalizeAndValidatePlan,
  validateAndMergeSlotPayloads,
  buildPlanPrompt,
  buildFillPrompt,
  createSlotStageHandlers,
} from '../core/slot-engine.mjs';
import { StageRunner } from '../core/stage-runner.mjs';
import { SessionLog } from '../core/session-log.mjs';
import { CheckpointStore } from '../core/checkpoint-store.mjs';
import { runRepairLadder } from '../core/repair-ladder.mjs';
import { MODEL_TIERS, PIPELINE_STAGES } from '../core/types.mjs';
import { MemoryStorageAdapter } from '../storage/adapter.mjs';
import { createReactSandboxProfile } from '../stacks/react-sandbox/profile.mjs';
import {
  REACT_THEME_PRESETS,
  computeContrastRatio,
} from '../stacks/react-sandbox/theme-presets.mjs';
import {
  DEFAULT_REACT_SLOT_CATALOG,
  SITE_CONTENT_DATA_PATH,
} from '../stacks/react-sandbox/library-adapter.mjs';

const profile = createReactSandboxProfile({ compilerMode: 'native' });

test('Phase 5 theme presets ALL pass WCAG AA (>= 4.5:1) contrast on bg, surface, muted text, and accent button', () => {
  assert.ok(REACT_THEME_PRESETS.length >= 6);
  for (const preset of REACT_THEME_PRESETS) {
    const t = preset.tokens;
    const textOnBg = computeContrastRatio(t.text, t.bg);
    const textOnSurface = computeContrastRatio(t.text, t.surface);
    const mutedOnSurface = computeContrastRatio(t.textMuted, t.surface);
    const accentFgOnAccent = computeContrastRatio(t.accentFg, t.accent);

    assert.ok(textOnBg >= 4.5, `${preset.id} text/bg contrast too low: ${textOnBg}`);
    assert.ok(textOnSurface >= 4.5, `${preset.id} text/surface contrast too low: ${textOnSurface}`);
    assert.ok(mutedOnSurface >= 4.5, `${preset.id} textMuted/surface contrast too low: ${mutedOnSurface}`);
    assert.ok(accentFgOnAccent >= 4.5, `${preset.id} accentFg/accent contrast too low: ${accentFgOnAccent}`);
  }
});

test('Phase 5 JSON extraction strips <think>, fences, and surrounding prose cleanly', () => {
  const noisy = [
    '<think>Choosing obsidian-emerald and hero + pricing slots.</think>',
    'Sure, here is your JSON plan:',
    '```json',
    '{"stackId":"react-sandbox","mode":"slot-assembled","themePresetId":"obsidian-emerald","sections":[]}',
    '```',
    'Hope this helps!',
  ].join('\n');

  const res = extractJsonPayload(noisy);
  assert.equal(res.ok, true);
  assert.equal(res.data.themePresetId, 'obsidian-emerald');

  const invalid = extractJsonPayload('<think>only thoughts</think>');
  assert.equal(invalid.ok, false);
});

test('Phase 5 lean PLAN & FILL prompts NEVER paste raw component source code (fixes H1)', () => {
  const planPrompt = buildPlanPrompt({
    userPrompt: 'Build a flagship SaaS site for Kinetix Cloud',
    stackProfile: profile,
    compatibleCatalog: DEFAULT_REACT_SLOT_CATALOG,
    themePresets: REACT_THEME_PRESETS,
    modelTier: MODEL_TIERS.LOW,
  });

  // Must NEVER contain JSX/React source from catalog items
  assert.ok(!planPrompt.includes('export default function'));
  assert.ok(!planPrompt.includes('className='));
  assert.ok(planPrompt.includes('wf-hero-split'));
  assert.ok(planPrompt.includes('obsidian-emerald'));
  // Lean token overhead (< 1800 estimated tokens ~ 6800 chars)
  assert.ok(planPrompt.length < 6800, `PLAN prompt too large: ${planPrompt.length} chars`);

  const { plan } = normalizeAndValidatePlan({
    rawPlan: {
      stackId: 'react-sandbox',
      mode: 'slot-assembled',
      themePresetId: 'obsidian-emerald',
      brand: { name: 'Kinetix Cloud', tagline: 'Edge workflows' },
      sections: [
        { slot: 'navbar', componentId: 'wf-navbar-clean', marker: 'wf-sec-navbar' },
        { slot: 'hero', componentId: 'wf-hero-split', marker: 'wf-sec-hero' },
      ],
    },
    stackProfile: profile,
    compatibleCatalog: DEFAULT_REACT_SLOT_CATALOG,
    modelTier: MODEL_TIERS.LOW,
    themePresetIds: REACT_THEME_PRESETS.map((t) => t.id),
  });

  const fillPrompt = buildFillPrompt({
    userPrompt: 'Build a flagship SaaS site for Kinetix Cloud',
    plan,
    catalog: DEFAULT_REACT_SLOT_CATALOG,
    modelTier: MODEL_TIERS.LOW,
  });
  assert.ok(!fillPrompt.includes('export default function'));
  assert.ok(fillPrompt.includes('STRICT SLOT MODE'));
  assert.ok(fillPrompt.includes('wf-sec-hero'));
});

test('Phase 5 end-to-end LOW-tier build: 0 lines of model-written JSX, verbatim locked library files, 100% fidelity, passes esbuild Gate + offline preview', async () => {
  const adapter = new MemoryStorageAdapter();
  const sessionLog = new SessionLog(adapter);
  const checkpointStore = new CheckpointStore(adapter);
  const runner = new StageRunner({ sessionLog, checkpointStore });

  // Catalog includes an incompatible Vue component to prove planner/validator filters it out
  const catalog = [
    ...DEFAULT_REACT_SLOT_CATALOG,
    { id: 'vue-hero-bad', slot: 'hero', name: 'Vue Hero', framework: 'vue', code: '<template></template>' },
  ];

  const slotHandlers = createSlotStageHandlers({
    profile,
    catalog,
    themePresets: REACT_THEME_PRESETS,
    modelTier: MODEL_TIERS.LOW,
    // Weak model tries to pick incompatible Vue component, unknown theme, and sneak in customSections!
    requestPlanJson: async () =>
      `<think>Let me sneak a custom section</think>\n${JSON.stringify({
        stackId: 'react-sandbox',
        mode: 'hybrid',
        themePresetId: 'nonexistent-neon',
        brand: { name: 'Kinetix Cloud', tagline: 'Deploy edge workflows in under 200ms' },
        sections: [
          { slot: 'navbar', componentId: 'wf-navbar-clean', marker: 'wf-sec-navbar' },
          { slot: 'hero', componentId: 'vue-hero-bad', marker: 'wf-sec-hero' },
          { slot: 'features', componentId: 'wf-features-bento', marker: 'wf-sec-features' },
          { slot: 'pricing', componentId: 'wf-pricing-3tier', marker: 'wf-sec-pricing' },
          { slot: 'faq', componentId: 'wf-faq-accordion', marker: 'wf-sec-faq' },
          { slot: 'cta', componentId: 'wf-cta-banner', marker: 'wf-sec-cta' },
          { slot: 'footer', componentId: 'wf-footer-clean', marker: 'wf-sec-footer' },
        ],
        customSections: [{ id: 'hack', filePath: 'src/components/custom/Hack.jsx', title: 'Hack' }],
      })}`,
    // Weak model returns partial JSON (omits faq & footer slots and includes a <script> tag!)
    requestSlotFillJson: async () =>
      `<think>Filling Kinetix copy</think>\n\`\`\`json\n${JSON.stringify({
        'wf-sec-navbar': { brandName: 'Kinetix Cloud', ctaLabel: 'Deploy Free' },
        'wf-sec-hero': {
          eyebrow: 'Edge Orchestration',
          headline: 'Deploy global workflows in under 200ms<script>alert(1)</script>',
          primaryCta: 'Launch Now',
        },
        'wf-sec-pricing': { title: 'Simple Developer Pricing' },
      })}\n\`\`\``,
  });

  let lockedWriteAttemptResult = null;

  const turn = await runner.runTurn({
    projectId: 'proj_phase5_low',
    stackId: profile.id,
    prompt: 'Build a SaaS landing page for Kinetix Cloud',
    handlers: {
      ...slotHandlers,
      [PIPELINE_STAGES.GATE]: async (ctx) => {
        // Prove locked library files cannot be mutated by non-system stages
        lockedWriteAttemptResult = ctx.candidate.writeFile(
          'src/components/ui/wf-hero-split.jsx',
          'export default function Hacked(){ return null; }'
        );
        return profile.gate.compileProject(ctx.candidate.snapshot());
      },
      [PIPELINE_STAGES.VERIFY]: async (ctx) => {
        const prev = await profile.preview.reload(ctx.candidate.snapshot(), {
          compiled: ctx.gateResult.compiled,
          title: ctx.plan?.brand?.name || 'Kinetix Cloud',
        });
        return { passed: prev.ok, diagnostics: prev.diagnostics };
      },
    },
  });

  assert.equal(turn.ok, true, `Expected green turn, got ${turn.abortMessage}: ${JSON.stringify(turn.diagnostics)}`);
  assert.equal(turn.status, 'green');
  assert.equal(lockedWriteAttemptResult.ok, false);
  assert.equal(lockedWriteAttemptResult.reason, 'LOCKED_PATH');

  // Verify customSections was stripped and vue-hero-bad was swapped to verified wf-hero-split
  assert.equal(turn.checkpoint.plan.mode, 'slot-assembled');
  assert.equal(turn.checkpoint.plan.customSections.length, 0);
  assert.equal(turn.checkpoint.plan.themePresetId, 'obsidian-emerald');
  assert.equal(turn.checkpoint.plan.sections[1].componentId, 'wf-hero-split');

  // Verify library files were copied VERBATIM into src/components/ui/
  const heroCatalogCode = DEFAULT_REACT_SLOT_CATALOG.find((c) => c.id === 'wf-hero-split').code;
  assert.equal(turn.files['src/components/ui/wf-hero-split.jsx'], heroCatalogCode);

  // Verify site-content.json contains sanitized Kinetix Cloud copy + schema defaults for omitted slots
  const siteContent = JSON.parse(turn.files[SITE_CONTENT_DATA_PATH]);
  assert.equal(siteContent['wf-sec-hero'].headline, 'Deploy global workflows in under 200ms');
  assert.ok(!siteContent['wf-sec-hero'].headline.includes('<script>'));
  assert.equal(siteContent['wf-sec-pricing'].title, 'Simple Developer Pricing');
  assert.ok(Array.isArray(siteContent['wf-sec-faq'].items) && siteContent['wf-sec-faq'].items.length >= 2);
  assert.equal(siteContent['wf-sec-footer'].brandName, 'Kinetix Cloud');

  // Verify App.jsx imports real library files and stamps every expected data-wf-component marker
  const appJsx = turn.files['src/App.jsx'];
  for (const sec of turn.checkpoint.plan.sections) {
    assert.ok(appJsx.includes(sec.marker), `Missing marker ${sec.marker} in App.jsx`);
  }
});

test('Phase 5 HIGH-tier hybrid build allows gated custom sections while keeping library files locked, and copies external verified components verbatim', async () => {
  const adapter = new MemoryStorageAdapter();
  const runner = new StageRunner({
    sessionLog: new SessionLog(adapter),
    checkpointStore: new CheckpointStore(adapter),
  });

  // Add an external Watermelon/shadcn-style verified TSX component
  const externalVerifiedCard = {
    id: 'wm-live-ticker',
    slot: 'hero',
    name: 'Watermelon Live Ticker',
    framework: 'tsx',
    wrapExternal: true,
    dependencies: ['lucide-react'],
    defaultSlotPayload: { title: 'Live Edge Status', uptime: '99.99%' },
    code: [
      "import React from 'react';",
      "import { Activity } from 'lucide-react';",
      'interface TickerProps { data?: { title?: string; uptime?: string } }',
      'export default function WmLiveTicker({ data }: TickerProps) {',
      '  return <div className="p-8"><Activity /><h1>{data?.title || "Ticker"}</h1><span>{data?.uptime}</span></div>;',
      '}',
    ].join('\n'),
  };

  const catalog = [...DEFAULT_REACT_SLOT_CATALOG, externalVerifiedCard];

  const slotHandlers = createSlotStageHandlers({
    profile,
    catalog,
    themePresets: REACT_THEME_PRESETS,
    modelTier: MODEL_TIERS.HIGH,
    requestPlanJson: async () => ({
      stackId: 'react-sandbox',
      mode: 'hybrid',
      themePresetId: 'porcelain-cobalt',
      brand: { name: 'Aether Pay', tagline: 'Instant treasury' },
      sections: [
        { slot: 'navbar', componentId: 'wf-navbar-clean', marker: 'wf-sec-navbar' },
        { slot: 'hero', componentId: 'wm-live-ticker', marker: 'wf-sec-hero' },
        { slot: 'footer', componentId: 'wf-footer-clean', marker: 'wf-sec-footer' },
      ],
      customSections: [
        { id: 'metrics-strip', slot: 'custom', filePath: 'src/components/custom/MetricsStrip.jsx', title: 'Live Metrics' },
      ],
    }),
    requestSlotFillJson: async () => ({
      'wf-sec-hero': { title: 'Aether Global Treasury', uptime: '99.998%' },
    }),
    // High-tier model writes a custom section containing a TS cast in .jsx (healed at Level 1!)
    // AND tries to overwrite a locked external component (rejected cleanly by CandidateWorkspace!)
    requestCustomSections: async () => ({
      'src/components/custom/MetricsStrip.jsx': [
        "import React from 'react';",
        'export default function CustomMetricsStrip() {',
        '  const volume = ("$4.2B") as string;',
        '  return <section data-wf-component="wf-sec-custom-1"><h2>{volume}</h2></section>;',
        '}',
      ].join('\n'),
      'src/components/ui/wm-live-ticker.tsx': 'CORRUPTED BY MODEL',
    }),
  });

  const turn = await runner.runTurn({
    projectId: 'proj_phase5_high',
    stackId: profile.id,
    prompt: 'Build Aether Pay with custom metrics strip',
    handlers: {
      ...slotHandlers,
      [PIPELINE_STAGES.GATE]: async (ctx) => profile.gate.compileProject(ctx.candidate.snapshot()),
      [PIPELINE_STAGES.REPAIR]: async (ctx) =>
        runRepairLadder({
          candidate: ctx.candidate,
          profile,
          initialGateResult: ctx.gateResult,
          runGate: (f) => profile.gate.compileProject(f),
        }),
      [PIPELINE_STAGES.VERIFY]: async (ctx) => {
        const prev = await profile.preview.reload(ctx.candidate.snapshot(), {
          compiled: ctx.gateResult.compiled,
          theme: 'light',
        });
        return { passed: prev.ok, diagnostics: prev.diagnostics };
      },
    },
  });

  assert.equal(turn.ok, true, `Expected green hybrid turn, got ${turn.abortMessage}: ${JSON.stringify(turn.diagnostics)}`);
  // External Watermelon TSX component remained untouched verbatim!
  assert.equal(turn.files['src/components/ui/wm-live-ticker.tsx'], externalVerifiedCard.code);
  // Broken TS-in-JSX custom section was healed at Level 1 (promoted to .tsx) with 0 LLM repair calls!
  assert.equal(turn.repairResult.levelReached, 1);
  assert.equal(turn.repairResult.llmCalls, 0);
  assert.ok(turn.files['src/components/custom/MetricsStrip.tsx']);
  // Light theme preset porcelain-cobalt tokens written
  assert.ok(turn.files['src/styles/ui-tokens.css'].includes('Porcelain Cobalt'));
});
