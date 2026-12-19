import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getQualityMeterTone } from '../js/modules/prompt-builder.mjs';

const ROOT = process.cwd();

test('getQualityMeterTone maps low, medium, and high completeness to semantic CSS tokens (zero hex)', () => {
  const low = getQualityMeterTone(15);
  assert.equal(low.tier, 'low');
  assert.equal(low.fillToken, 'var(--md-error)');
  assert.equal(low.textToken, 'var(--md-error)');

  const mid = getQualityMeterTone(55);
  assert.equal(mid.tier, 'medium');
  assert.equal(mid.fillToken, 'var(--md-warning)');
  assert.equal(mid.textToken, 'var(--md-warning)');

  const high = getQualityMeterTone(85);
  assert.equal(high.tier, 'high');
  assert.equal(high.fillToken, 'var(--md-success)');
  assert.equal(high.textToken, 'var(--md-success)');
  assert.equal(high.fillToken.includes('#'), false);
  assert.equal(high.textToken.includes('#'), false);
});

test('Phase 3 css/prompt-builder.css eliminates legacy amber/warm-stone chrome and uses corporate tokens', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/prompt-builder.css'), 'utf8');

  const forbiddenLegacy = [
    '#F59E0B',
    '#FBBF24',
    '#FDE68A',
    '#92400E',
    '#D97706',
    '#44403C',
    '#F6F4F0',
    '#FAF8F5',
    '#EAE6DF',
    '#F2EFEA',
    'rgba(255, 244, 230',
  ];

  for (const token of forbiddenLegacy) {
    assert.equal(
      css.includes(token),
      false,
      `css/prompt-builder.css must not contain legacy warm-amber/beige token "${token}"`
    );
  }

  // Must reference corporate Look Spec tokens
  for (const required of [
    '--wf-card-shadow',
    '--wf-pill-bg',
    '--wf-seg-active-bg',
    '--wf-radius-card',
    '--wf-radius-pill',
    '--md-primary',
    '--wf-accent-forge-cta',
  ]) {
    assert.equal(
      css.includes(required),
      true,
      `css/prompt-builder.css must use corporate token "${required}"`
    );
  }
});

test('Phase 3 Prompt Studio HTML preserves all required modal, wizard, preview, and footer IDs cleanly', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const pbStart = html.indexOf('id="promptBuilderModal"');
  const pbEnd = html.indexOf('</dialog>', pbStart);
  assert.ok(pbStart > 0 && pbEnd > pbStart, 'Prompt Studio dialog must exist in index.html');
  const pbSlice = html.slice(pbStart, pbEnd);

  const requiredIds = [
    'promptBuilderModal',
    'pbBlueprintsGrid',
    'btnPbStartFromScratch',
    'pbTypeSearch',
    'typeGrid',
    'pbFreedomControl',
    'pbMixSlotsGrid',
    'promptOutput',
    'btnContinuePrompt',
    'pbPreviewPane',
    'pbStepRail',
    'pbSavedTemplatesList',
    'wizardFooter',
    'wizardBackBtn',
    'wizardSkipBtn',
    'wizardNextBtn',
    'btnPbTogglePreview',
  ];

  for (const id of requiredIds) {
    assert.equal(pbSlice.includes(`id="${id}"`), true, `Prompt Studio must keep id="${id}"`);
  }

  assert.equal(pbSlice.includes('style="margin-bottom:10px"'), false);
  assert.equal(pbSlice.includes('style="margin-top:16px"'), false);
  assert.equal(pbSlice.includes('value="#F59E0B"'), false);
});
