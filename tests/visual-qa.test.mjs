import test from 'node:test';
import assert from 'node:assert/strict';
import { detectDeterministicDefects, runDelegatedSubAgent } from '../js/modules/sub-agents.mjs';

test('detectDeterministicDefects catches missing imagery, dead cart drawer, broken images, and overflow', () => {
  const defects = detectDeterministicDefects(
    {
      errors: [],
      textLength: 420,
      imgCount: 0,
      brokenImgs: 0,
      horizontalOverflow: true,
      viewportWidth: 1280,
      scrollWidth: 1410,
      interactionChecks: [
        { label: 'Cart · 0', domChanged: false, newErrors: 0 },
      ],
    },
    'Build a Kyoto specialty coffee roastery website with pour-over catalog and cart'
  );

  const codes = defects.map((d) => d.code);
  assert.ok(codes.includes('HORIZONTAL_OVERFLOW'));
  assert.ok(codes.includes('MISSING_IMAGERY'));
  assert.ok(codes.includes('DEAD_INTERACTIVE_CONTROL'));
});

test('detectDeterministicDefects returns empty array for clean rendered website', () => {
  const defects = detectDeterministicDefects(
    {
      errors: [],
      textLength: 1400,
      imgCount: 4,
      brokenImgs: 0,
      horizontalOverflow: false,
      interactionChecks: [
        { label: 'Cart · 0', domChanged: true, newErrors: 0 },
        { label: 'Light Roast', domChanged: true, newErrors: 0 },
      ],
    },
    'Build a Kyoto coffee roastery website'
  );
  assert.equal(defects.length, 0);
});

test('runDelegatedSubAgent visual-qa sends multimodal screenshot to Vision model and merges defects', async () => {
  let receivedPayload = null;
  const mockProvider = {
    type: 'strata',
    model: 'qwen4-35b',
    roleModels: { vision: '' },
    getModelCapabilities: () => ({ vision: true, reasoning: true, tools: true }),
    async generate(_sys, userContent) {
      receivedPayload = userContent;
      return JSON.stringify({
        verdict: 'NEEDS_FIX',
        summary: 'Hero contrast is good but Cart button did not open a drawer.',
        defects: [
          { severity: 'high', issue: 'Cart drawer stayed closed on click', fix: 'Bind Cart button onClick to setCartOpen(true)' },
        ],
      });
    },
  };

  const updates = [];
  const res = await runDelegatedSubAgent({
    role: 'visual-qa',
    userPrompt: 'Build Kuro Roasters coffee website',
    provider: mockProvider,
    inspectPreview: async () => ({
      ok: true,
      errors: [],
      textLength: 900,
      headings: ['Kuro Roasters'],
      imgCount: 4,
      brokenImgs: 0,
      horizontalOverflow: false,
      interactionChecks: [{ label: 'Cart · 0', domChanged: false, newErrors: 0 }],
      screenshotDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
    }),
    onUpdate: (u) => updates.push(u),
  });

  assert.equal(res.ok, true);
  assert.equal(res.usedVision, true);
  assert.equal(res.verdict, 'NEEDS_FIX');
  assert.ok(Array.isArray(receivedPayload));
  assert.equal(receivedPayload[1].type, 'image_url');
  assert.ok(res.defects.length >= 2);
  assert.equal(updates[updates.length - 1].status, 'done');
});
