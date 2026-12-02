import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  SAVE_STATES,
  deriveSaveStatus,
  computeWordDiff,
  findTextMatchesInVfs,
  applyInlineTextEditToVfs,
  buildCommandPaletteCatalog,
  filterCommandPalette,
  groupPaletteItems,
  normalizePreviewDevice,
  getWorkspaceBreakpoint,
} from '../src/components/chat/workspace-shell.mjs';

import {
  renderSaveStatus,
  renderInlineEditCard,
  renderCommandPaletteResults,
} from '../src/components/chat/wrappers.mjs';

test('Phase 7 (FB-03): deriveSaveStatus & renderSaveStatus produce quiet unboxed status states', () => {
  const saved = deriveSaveStatus({ dirtyCount: 0, isSaving: false, lastSavedAt: Date.now() });
  assert.equal(saved.state, SAVE_STATES.SAVED);
  assert.equal(saved.label, 'Saved');

  const saving = deriveSaveStatus({ isSaving: true });
  assert.equal(saving.state, SAVE_STATES.SAVING);
  assert.equal(saving.label, 'Saving…');

  const unsaved1 = deriveSaveStatus({ dirtyCount: 1 });
  assert.equal(unsaved1.state, SAVE_STATES.UNSAVED);
  assert.equal(unsaved1.label, 'Unsaved · 1 file');

  const unsaved3 = deriveSaveStatus({ dirtyCount: 3 });
  assert.equal(unsaved3.label, 'Unsaved · 3 files');

  const err = deriveSaveStatus({ saveError: 'Quota exceeded' });
  assert.equal(err.state, SAVE_STATES.ERROR);
  assert.equal(err.label, 'Save failed');

  const html = renderSaveStatus(unsaved1);
  assert.match(html, /data-pattern="FB-03"/);
  assert.match(html, /data-save-state="unsaved"/);
  assert.match(html, /Unsaved · 1 file/);
});

test('Phase 7 (AI-23): computeWordDiff highlights insertions and deletions accurately', () => {
  const unchanged = computeWordDiff('Handcrafted stoneware studio', 'Handcrafted stoneware studio');
  assert.equal(unchanged.changed, false);
  assert.equal(unchanged.addedWords, 0);
  assert.equal(unchanged.removedWords, 0);

  const diff = computeWordDiff(
    'Handcrafted stoneware for slow mornings',
    'Wheel-thrown stoneware for bright kitchens'
  );
  assert.equal(diff.changed, true);
  assert.equal(diff.removedWords, 3);
  assert.equal(diff.addedWords, 3);
  assert.ok(diff.tokens.some((t) => t.kind === 'del' && t.text.includes('Handcrafted')));
  assert.ok(diff.tokens.some((t) => t.kind === 'add' && t.text.includes('Wheel-thrown')));
  assert.ok(diff.tokens.some((t) => t.kind === 'eq' && t.text.includes('stoneware for')));
});

test('Phase 7 (AI-23): findTextMatchesInVfs & applyInlineTextEditToVfs patch immutably and support undo', () => {
  const originalVfs = {
    'src/App.jsx': 'export default function App() { return <h1>Handcrafted stoneware</h1>; }',
    'src/styles.css': 'h1 { font-size: 32px; }',
  };

  const match = findTextMatchesInVfs(originalVfs, 'Handcrafted stoneware');
  assert.equal(match.matched, true);
  assert.equal(match.filePath, 'src/App.jsx');
  assert.equal(match.mode, 'exact');

  const applied = applyInlineTextEditToVfs(originalVfs, {
    filePath: match.filePath,
    originalText: 'Handcrafted stoneware',
    nextText: 'Wheel-thrown porcelain',
  });
  assert.equal(applied.ok, true);
  assert.equal(applied.filePath, 'src/App.jsx');
  assert.match(applied.nextVfs['src/App.jsx'], /Wheel-thrown porcelain/);
  // Pure: original VFS must remain untouched
  assert.match(originalVfs['src/App.jsx'], /Handcrafted stoneware/);

  // Non-literal dynamic copy cleanly returns matched=false
  const miss = findTextMatchesInVfs(originalVfs, 'Rendered dynamically at runtime 12345');
  assert.equal(miss.matched, false);
  assert.equal(miss.filePath, null);

  // Wrapper card renders word diff + target file + AI-23 attribute
  const wordDiff = computeWordDiff('Handcrafted stoneware', 'Wheel-thrown porcelain');
  const cardHtml = renderInlineEditCard({
    element: { label: 'h1.hero-title' },
    originalText: 'Handcrafted stoneware',
    draftText: 'Wheel-thrown porcelain',
    wordDiff,
    matchInfo: match,
  });
  assert.match(cardHtml, /data-pattern="AI-23"/);
  assert.match(cardHtml, /wf-wdiff-del/);
  assert.match(cardHtml, /wf-wdiff-add/);
  assert.match(cardHtml, /src\/App\.jsx/);
  assert.match(cardHtml, /Apply edit/);
});

test('Phase 7 (NV-05): Command Palette catalog, prefix filtering, grouping & renderer', () => {
  let ranPlan = false;
  const catalog = buildCommandPaletteCatalog({
    hasActiveProject: true,
    theme: 'dark',
    mode: 'build',
    effort: 'low',
    files: ['src/App.jsx', 'src/styles.css'],
    checkpoints: [{ id: 'cp1', label: 'Before hero redesign' }],
    projects: [{ id: 'p1', name: 'Sola Ceramic Studio' }],
    handlers: {
      setMode: (m) => {
        if (m === 'plan') ranPlan = true;
      },
    },
  });

  const fileMatches = filterCommandPalette(catalog, 'file:app');
  assert.equal(fileMatches.length, 1);
  assert.equal(fileMatches[0].group, 'Files');
  assert.equal(fileMatches[0].label, 'src/App.jsx');

  const cpMatches = filterCommandPalette(catalog, 'cp:hero');
  assert.equal(cpMatches.length, 1);
  assert.equal(cpMatches[0].group, 'Checkpoints');
  assert.match(cpMatches[0].label, /Before hero redesign/);

  const modeMatches = filterCommandPalette(catalog, 'mode:plan');
  assert.ok(modeMatches.length >= 1);
  modeMatches[0].run();
  assert.equal(ranPlan, true);

  const grouped = groupPaletteItems(filterCommandPalette(catalog, '', { category: 'workspace' }));
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].name, 'Workspace');

  const html = renderCommandPaletteResults(grouped, { activeIndex: 0, query: '' });
  assert.match(html, /wf-palette-group-head/);
  assert.match(html, /Ctrl\+\\/);
  assert.match(html, /aria-selected="true"/);
});

test('Phase 7 (NV-02 & Responsive): device normalizer, breakpoint classifier & vendor import hygiene', () => {
  assert.equal(normalizePreviewDevice('TABLET'), 'tablet');
  assert.equal(normalizePreviewDevice('mobile'), 'mobile');
  assert.equal(normalizePreviewDevice('unknown'), 'desktop');

  assert.equal(getWorkspaceBreakpoint(1440), 'desktop');
  assert.equal(getWorkspaceBreakpoint(820), 'tablet');
  assert.equal(getWorkspaceBreakpoint(390), 'mobile');

  const shellSrc = fs.readFileSync(
    path.resolve('src/components/chat/workspace-shell.mjs'),
    'utf8'
  );
  assert.equal(
    /from\s+['"][^'"]*vendor\/kokonut/i.test(shellSrc),
    false,
    'workspace-shell.mjs must never import directly from vendor/kokonut/'
  );
});
