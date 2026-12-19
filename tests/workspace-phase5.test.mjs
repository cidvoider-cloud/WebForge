import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const wsCss = fs.readFileSync(path.join(rootDir, 'css/workspace-corporate.css'), 'utf8');
const chatCss = fs.readFileSync(path.join(rootDir, 'css/chat-ux.css'), 'utf8');
const appCss = fs.readFileSync(path.join(rootDir, 'css/app.css'), 'utf8');
const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');

test('Phase 5: css/workspace-corporate.css uses corporate tokens and bans legacy amber, warm beige, and emerald chrome', () => {
  const requiredTokens = [
    '--wf-card-shadow',
    '--wf-popover-shadow',
    '--wf-pill-bg',
    '--wf-seg-active-bg',
    '--wf-radius-shell',
    '--wf-radius-card',
    '--wf-radius-control',
    '--wf-radius-pill',
    '--md-primary',
    '--wf-accent-forge-cta',
  ];
  for (const token of requiredTokens) {
    assert.ok(wsCss.includes(token), `css/workspace-corporate.css must reference ${token}`);
  }

  const forbiddenLegacy = [
    /#F59E0B/i,
    /#FBBF24/i,
    /#FDE68A/i,
    /#D97706/i,
    /#FFFBEB/i,
    /#ECE8E1/i,
    /#FAF8F5/i,
    /#10B981/i,
    /#34D399/i,
    /rgba\(\s*255\s*,\s*244\s*,\s*230/i,
  ];
  for (const pattern of forbiddenLegacy) {
    assert.equal(
      pattern.test(wsCss),
      false,
      `css/workspace-corporate.css must not contain legacy chrome color matching ${pattern}`
    );
  }
});

test('Phase 5: index.html loads css/workspace-corporate.css after css/chat-ux.css and preserves all workspace/modal IDs', () => {
  const chatIdx = indexHtml.indexOf('href="css/chat-ux.css"');
  const wsIdx = indexHtml.indexOf('href="css/workspace-corporate.css"');
  assert.ok(chatIdx > 0 && wsIdx > chatIdx, 'css/workspace-corporate.css must load after css/chat-ux.css');

  const requiredIds = [
    'viewport-files',
    'fileTree',
    'editorTabBar',
    'codeEditor',
    'viewport-diff',
    'diffFilesList',
    'diffViewerBody',
    'viewport-inspector',
    'devtoolsDrawer',
    'checkpointsModal',
    'checkpointNameInput',
    'btnCreateCheckpoint',
    'checkpointsList',
    'commandPaletteModal',
    'commandPaletteInput',
    'commandPaletteScopes',
    'commandPaletteList',
    'appPromptModal',
    'wfToolApprovalModal',
    'wfAskUserModal',
  ];
  for (const id of requiredIds) {
    assert.ok(indexHtml.includes(`id="${id}"`), `index.html must preserve #${id}`);
  }
});

test('Phase 5: css/chat-ux.css replaces legacy amber --chat-accent with corporate Octopus Navy / Zinc tokens', () => {
  assert.equal(chatCss.includes('--chat-accent: var(--wf-accent-forge, #F59E0B)'), false);
  assert.equal(chatCss.includes('--chat-accent: #92400E'), false);
  assert.ok(chatCss.includes('--chat-accent: #1A3668;'), 'light mode --chat-accent should use Midnight Navy #1A3668');
  assert.ok(chatCss.includes('--chat-accent: #E4E4E7;'), 'dark mode --chat-accent should use neutral Zinc #E4E4E7');
});

test('Phase 5: css/app.css eliminates legacy amber plan button gradient and amber component chips', () => {
  const planBtnMatch = appCss.match(/\.plan-btn-approve\s*\{[\s\S]*?\}/);
  assert.ok(planBtnMatch, 'css/app.css must define .plan-btn-approve');
  assert.equal(planBtnMatch[0].includes('#D97706'), false, '.plan-btn-approve must not use amber #D97706');
  assert.equal(planBtnMatch[0].includes('#FFFBEB'), false, '.plan-btn-approve must not use warm cream #FFFBEB');
  assert.ok(planBtnMatch[0].includes('--wf-accent-forge-cta'), '.plan-btn-approve must use --wf-accent-forge-cta');

  const chipMatch = appCss.match(/\.attachment-chip-ui\s*\{[\s\S]*?\}/);
  assert.ok(chipMatch, 'css/app.css must define .attachment-chip-ui');
  assert.equal(chipMatch[0].includes('245, 158, 11'), false, '.attachment-chip-ui must not use legacy amber');
});

test('Phase 5 Audit: Promise Toast and global Toast anchor top-center with viewport max-width clamp so they never cover the composer or clip on mobile', () => {
  const promiseToastBlocks = wsCss.match(/\.wf-promise-toast\s*\{[\s\S]*?\}/g) || [];
  assert.ok(promiseToastBlocks.length >= 1, 'css/workspace-corporate.css must style .wf-promise-toast');
  const wsPromiseToast = promiseToastBlocks[0];
  assert.match(wsPromiseToast, /top:\s*58px;/);
  assert.match(wsPromiseToast, /bottom:\s*auto;/);
  assert.match(wsPromiseToast, /max-width:\s*min\(460px,\s*calc\(100vw - 24px\)\);/);

  const chatPromiseToast = chatCss.match(/\.wf-promise-toast\s*\{[\s\S]*?\}/);
  assert.ok(chatPromiseToast, 'css/chat-ux.css must define .wf-promise-toast');
  assert.match(chatPromiseToast[0], /bottom:\s*auto;/);
  assert.match(chatPromiseToast[0], /max-width:\s*min\(460px,\s*calc\(100vw - 24px\)\);/);

  const wsToast = wsCss.match(/(?:^|\n)\.toast\s*\{[\s\S]*?\}/);
  assert.ok(wsToast, 'css/workspace-corporate.css must define .toast');
  assert.match(wsToast[0], /top:\s*58px;/);
  assert.match(wsToast[0], /bottom:\s*auto;/);
  assert.match(wsToast[0], /max-width:\s*min\(440px,\s*calc\(100vw - 24px\)\);/);
});

test('Phase 5 Audit: Mobile EditorTopBar overflow menu, StageToolbar reflow, and ModelPicker containment are wired cleanly', () => {
  const topBarTsx = fs.readFileSync(path.join(rootDir, 'src/editor/components/EditorTopBar.tsx'), 'utf8');
  assert.ok(topBarTsx.includes('actions.onOpenUiLibrary()') && topBarTsx.includes('lg:hidden'), 'EditorTopBar must expose UI library in overflow menu below lg');
  assert.ok(topBarTsx.includes('actions.onOpenCheckpoints()') && topBarTsx.includes('sm:hidden'), 'EditorTopBar must expose Checkpoints and Export ZIP in overflow menu below sm');
  assert.ok(topBarTsx.includes('actions.onManageProviders()') && topBarTsx.includes('md:hidden'), 'EditorTopBar must expose Manage providers in overflow menu below md');

  const stageToolbarTsx = fs.readFileSync(path.join(rootDir, 'src/editor/components/StageToolbar.tsx'), 'utf8');
  assert.match(stageToolbarTsx, /hidden h-8 items-center rounded-full bg-(?:slate-200\/75|blue-50\/90) p-0\.5 md:flex/, 'StageToolbar desktop tab strip must hide on mobile (<md)');
  assert.ok(stageToolbarTsx.includes('hidden items-center gap-0.5 sm:flex'), 'StageToolbar device toggles must hide on mobile (<sm)');

  const modelPickerTsx = fs.readFileSync(path.join(rootDir, 'src/editor/components/ModelPicker.tsx'), 'utf8');
  assert.ok(modelPickerTsx.includes('fixed inset-x-3 bottom-[84px]'), 'Composer ModelPicker popover must stay viewport-clamped on mobile');
});

test('Phase 5 Audit: css/app.css eliminates legacy amber/warm-cream from revert buttons, shimmer, connect bridge, and progress rings', () => {
  const revertMatch = appCss.match(/\.turn-file-btn\.turn-revert-btn\s*\{[\s\S]*?\}/);
  assert.ok(revertMatch, '.turn-file-btn.turn-revert-btn must exist');
  assert.equal(/#f59e0b|245,\s*158,\s*11/i.test(revertMatch[0]), false, 'revert button must not use legacy amber');

  const shimmerMatch = appCss.match(/\.kokonut-shimmer\s*\{[\s\S]*?\}/);
  assert.ok(shimmerMatch, '.kokonut-shimmer must exist');
  assert.equal(/#FBBF24|#D97706/i.test(shimmerMatch[0]), false, '.kokonut-shimmer must not use legacy amber');

  const bridgeMatch = appCss.match(/\.wf-ai-connect-bridge\s*\{[\s\S]*?\}/);
  assert.ok(bridgeMatch, '.wf-ai-connect-bridge must exist');
  assert.equal(/255,\s*244,\s*230|245,\s*158,\s*11/i.test(bridgeMatch[0]), false, '.wf-ai-connect-bridge must not use warm cream or amber');

  const ringArcMatch = appCss.match(/\.lovable-ring-arc\s*\{[\s\S]*?\}/);
  assert.ok(ringArcMatch, '.lovable-ring-arc must exist');
  assert.equal(/#F59E0B/i.test(ringArcMatch[0]), false, '.lovable-ring-arc must not use amber #F59E0B');
});

test('Phase 5 Audit: studio.setMobilePane switches mobile panes and desktop toasts dock bottom-right clear of StageToolbar', () => {
  const studioJs = fs.readFileSync(path.join(rootDir, 'js/modules/studio.mjs'), 'utf8');
  const entryTsx = fs.readFileSync(path.join(rootDir, 'src/editor/editor-entry.tsx'), 'utf8');

  assert.match(studioJs, /setMobilePane\s*\(/, 'WebForgeStudio must implement setMobilePane for React mobile topbar');
  assert.match(entryTsx, /resolvedMobilePane/, 'buildShellSnapshot must map studio.mobilePane + stageView to active mobile tab');
  assert.match(wsCss, /@media\s*\(min-width:\s*768px\)\s*\{[\s\S]*?\.wf-promise-toast[\s\S]*?right:\s*20px[\s\S]*?bottom:\s*20px/, 'desktop toasts must dock bottom-right clear of StageToolbar');
});
