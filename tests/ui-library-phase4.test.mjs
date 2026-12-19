import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildEmptySwapPreviewSrcdoc } from '../js/modules/section-swap-modal.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const uiLibCss = fs.readFileSync(path.join(rootDir, 'css/ui-library.css'), 'utf8');
const appCss = fs.readFileSync(path.join(rootDir, 'css/app.css'), 'utf8');
const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const uiLibModalJs = fs.readFileSync(path.join(rootDir, 'js/modules/ui-library-modal.mjs'), 'utf8');

test('Phase 4: buildEmptySwapPreviewSrcdoc outputs theme-aware Octopus Light and Classic Dark surfaces', () => {
  const lightDoc = buildEmptySwapPreviewSrcdoc('light');
  assert.match(lightDoc, /#FAFAFA/i, 'light empty preview should use Octopus Light canvas #FAFAFA');
  assert.match(lightDoc, /#52525B/i, 'light empty preview should use accessible zinc muted text');
  assert.match(lightDoc, /Select a component to preview/);

  const darkDoc = buildEmptySwapPreviewSrcdoc('dark');
  assert.match(darkDoc, /#080809/i, 'dark empty preview should use Classic Dark canvas #080809');
  assert.match(darkDoc, /#A1A1AA/i, 'dark empty preview should use zinc-400 muted text');
});

test('Phase 4: css/ui-library.css uses corporate design tokens and bans legacy amber, warm beige, and emerald chrome', () => {
  const requiredTokens = [
    '--wf-card-shadow',
    '--wf-pill-bg',
    '--wf-seg-active-bg',
    '--wf-radius-shell',
    '--wf-radius-card',
    '--wf-radius-pill',
    '--md-primary',
    '--wf-accent-forge-cta',
  ];
  for (const token of requiredTokens) {
    assert.ok(uiLibCss.includes(token), `css/ui-library.css must use corporate token ${token}`);
  }

  const forbiddenLegacy = [
    /#F59E0B/i,
    /#FBBF24/i,
    /#FDE68A/i,
    /#ECE8E1/i,
    /#FAF8F5/i,
    /#10B981/i,
    /#34D399/i,
    /rgba\(\s*255\s*,\s*244\s*,\s*230/i,
  ];
  for (const pattern of forbiddenLegacy) {
    assert.equal(
      pattern.test(uiLibCss),
      false,
      `css/ui-library.css must not contain legacy chrome color matching ${pattern}`
    );
  }
});

test('Phase 4: index.html links css/ui-library.css and preserves all required Phase 4 dialog IDs', () => {
  assert.match(indexHtml, /<link\s+rel="stylesheet"\s+href="css\/ui-library\.css"/);
  const requiredIds = [
    'uiLibraryModal',
    'uiFullscreenPreviewModal',
    'uiLibAssemblerTray',
    'sectionSwapModal',
    'swapSlotTabs',
    'swapCandidateList',
    'swapPreviewIframe',
    'btnSwapApply',
  ];
  for (const id of requiredIds) {
    assert.ok(indexHtml.includes(`id="${id}"`), `index.html must preserve #${id}`);
  }
  assert.ok(uiLibModalJs.includes('id="btnWmAsmSendChat"'), 'ui-library-modal.mjs must render #btnWmAsmSendChat');
});

test('Phase 4: css/app.css has no duplicate legacy UI Library or Section Swapper modal blocks', () => {
  assert.equal(/^\.ui-lib-modal\s*\{/m.test(appCss), false, 'css/app.css should not define .ui-lib-modal');
  assert.equal(/^\.swap-modal\s*\{/m.test(appCss), false, 'css/app.css should not define .swap-modal');
  assert.equal(/^\.ui-lib-collection-bar\s*\{/m.test(appCss), false, 'css/app.css should not define .ui-lib-collection-bar');
  // Ensure preserved motion and attachment chip rules remain intact
  assert.ok(appCss.includes('.attachment-chip-ui'), 'css/app.css must preserve .attachment-chip-ui');
  assert.ok(appCss.includes('.wf-view-enter'), 'css/app.css must preserve .wf-view-enter');
});

test('Phase 4: ui-library-modal.mjs removes decorative green status dot and legacy amber/emerald fallbacks', () => {
  assert.equal(uiLibModalJs.includes('background:#10B981'), false, 'decorative emerald status dot must be removed');
  assert.equal(uiLibModalJs.includes("|| '#F59E0B'"), false, 'legacy amber fallback must be replaced');
  assert.equal(uiLibModalJs.includes("|| '#f59e0b'"), false, 'legacy lowercase amber fallback must be replaced');
  assert.equal(uiLibModalJs.includes("|| '#10B981'"), false, 'legacy emerald fallback must be replaced');
});
