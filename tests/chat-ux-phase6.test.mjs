/**
 * WebForge Workspace Chat — Phase 6 Unit Tests (Inline Per-File Diff Review: AI-18, BT-13)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildUnifiedHunks,
  enrichFileDiffForReview,
  computeFilesChangedSummary,
  applyFileEditDecision,
  applyBatchFileDecision,
  FILE_EDIT_STATUSES,
} from '../src/components/chat/diff-review.mjs';
import { ChatTurnStore, CHAT_EVENT_TYPES } from '../src/components/chat/event-model.mjs';
import { V1StreamEventAdapter } from '../src/components/chat/v1-adapter.mjs';
import { renderDiffReviewBlock } from '../src/components/chat/wrappers.mjs';
import { renderLiveTurnInlineBody, renderDockedInspector } from '../src/components/chat/inspector.mjs';
import { computeFileSetDiff } from '../js/modules/diff.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('Phase 6: buildUnifiedHunks produces accurate unified hunks for modified, added, deleted, and identical files', () => {
  // Identical -> empty
  assert.deepEqual(buildUnifiedHunks('const a = 1;\n', 'const a = 1;\n'), []);

  // Modified file with context lines
  const oldSrc = [
    'import React from "react";',
    'export function Hero() {',
    '  const title = "Old Title";',
    '  return <h1>{title}</h1>;',
    '}',
  ].join('\n');
  const newSrc = [
    'import React from "react";',
    'export function Hero() {',
    '  const title = "Orbital Cloud";',
    '  return <h1 className="hero-title">{title}</h1>;',
    '}',
  ].join('\n');

  const modHunks = buildUnifiedHunks(oldSrc, newSrc, { contextLines: 1 });
  assert.equal(modHunks.length, 1);
  assert.match(modHunks[0].header, /^@@ -\d+,\d+ \+\d+,\d+ @@$/);
  const delLines = modHunks[0].lines.filter((l) => l.kind === 'del');
  const addLines = modHunks[0].lines.filter((l) => l.kind === 'add');
  assert.equal(delLines.length, 2);
  assert.equal(addLines.length, 2);
  assert.equal(delLines[0].oldNo, 3);
  assert.equal(addLines[0].newNo, 3);

  // Added new file with truncation cap
  const bigNew = Array.from({ length: 80 }, (_, i) => `const line${i + 1} = ${i + 1};`).join('\n');
  const addHunks = buildUnifiedHunks('', bigNew, { maxLinesPerHunk: 20 });
  assert.equal(addHunks.length, 1);
  assert.equal(addHunks[0].header, '@@ -0,0 +1,80 @@');
  assert.equal(addHunks[0].lines.length, 20);
  assert.equal(addHunks[0].omittedLines, 60);

  // Deleted file
  const delHunks = buildUnifiedHunks('line 1\nline 2', '');
  assert.equal(delHunks.length, 1);
  assert.equal(delHunks[0].header, '@@ -1,2 +0,0 @@');
  assert.equal(delHunks[0].lines.every((l) => l.kind === 'del'), true);
});

test('Phase 6: enrichFileDiffForReview and V1StreamEventAdapter.completeTurn populate hunks and before/after snapshots', () => {
  const beforeVfs = {
    'src/App.jsx': 'export default function App() {\n  return <div>Before</div>;\n}\n',
  };
  const afterVfs = {
    'src/App.jsx': 'export default function App() {\n  return <main>After</main>;\n}\n',
    'src/components/Badge.jsx': 'export function Badge() {\n  return <span>Pro</span>;\n}\n',
  };

  const rawDiffs = computeFileSetDiff(beforeVfs, afterVfs);
  const store = new ChatTurnStore();
  const adapter = new V1StreamEventAdapter(store);
  const turn = adapter.beginTurn({
    turnId: 'turn-p6-1',
    legacyMode: 'BUILD',
    model: { id: 'qwen2.5-coder:7b', provider: 'lmstudio' },
    prompt: 'Add a Badge component and update App',
    startedAt: 1000,
  });

  adapter.completeTurn(turn.id, {
    fileDiffs: rawDiffs,
    checkpoint: { id: 'cp-p6-1', label: 'Checkpoint saved' },
    now: 4200,
  });

  const latest = store.getLatestAttempt(turn.id);
  const fileEdits = latest.events.filter((e) => e.type === CHAT_EVENT_TYPES.FILE_EDIT);
  assert.equal(fileEdits.length, 2);

  const appEdit = fileEdits.find((f) => f.path === 'src/App.jsx');
  const badgeEdit = fileEdits.find((f) => f.path === 'src/components/Badge.jsx');

  assert.equal(appEdit.changeKind, 'modified');
  assert.equal(appEdit.beforeExists, true);
  assert.equal(appEdit.afterExists, true);
  assert.ok(appEdit.hunks.length >= 1, 'modified file must have unified hunks');
  assert.equal(appEdit.beforeContent, beforeVfs['src/App.jsx']);
  assert.equal(appEdit.afterContent, afterVfs['src/App.jsx']);

  assert.equal(badgeEdit.changeKind, 'added');
  assert.equal(badgeEdit.beforeExists, false);
  assert.equal(badgeEdit.afterExists, true);
  assert.ok(badgeEdit.hunks.length === 1, 'added file must have unified hunk');

  const summary = computeFilesChangedSummary(fileEdits);
  assert.equal(summary.totalFiles, 2);
  assert.equal(summary.proposedCount, 2);
  assert.ok(summary.totalAdded > 0);
});

test('Phase 6: applyFileEditDecision handles instant Accept, Revert (modified + newly added), and BT-13 Undo on VFS', () => {
  const beforeVfs = {
    'src/App.jsx': 'export default function App() { return <div>V1</div>; }',
  };
  const afterVfs = {
    'src/App.jsx': 'export default function App() { return <main>V2</main>; }',
    'src/components/Pricing.jsx': 'export function Pricing() { return <section>Plans</section>; }',
  };

  const enriched = computeFileSetDiff(beforeVfs, afterVfs).map((d) => ({
    ...enrichFileDiffForReview(d),
    status: FILE_EDIT_STATUSES.PROPOSED,
  }));

  const appEdit = enriched.find((f) => f.path === 'src/App.jsx');
  const pricingEdit = enriched.find((f) => f.path === 'src/components/Pricing.jsx');

  // 1. Revert modified file restores exact beforeContent without mutating original VFS
  const revertApp = applyFileEditDecision(afterVfs, appEdit, 'reject');
  assert.equal(revertApp.nextStatus, 'reverted');
  assert.equal(revertApp.vfsChanged, true);
  assert.equal(revertApp.nextVfs['src/App.jsx'], beforeVfs['src/App.jsx']);
  assert.equal(afterVfs['src/App.jsx'], 'export default function App() { return <main>V2</main>; }');

  // 2. Undo reverted modified file restores afterContent back to VFS and status -> proposed
  const undoApp = applyFileEditDecision(revertApp.nextVfs, { ...appEdit, status: 'reverted' }, 'undo');
  assert.equal(undoApp.nextStatus, 'proposed');
  assert.equal(undoApp.vfsChanged, true);
  assert.equal(undoApp.nextVfs['src/App.jsx'], afterVfs['src/App.jsx']);

  // 3. Revert newly added file deletes it from VFS
  const revertNew = applyFileEditDecision(afterVfs, pricingEdit, 'reject');
  assert.equal(revertNew.nextStatus, 'reverted');
  assert.equal(revertNew.vfsChanged, true);
  assert.equal(Object.prototype.hasOwnProperty.call(revertNew.nextVfs, 'src/components/Pricing.jsx'), false);

  // 4. Undo reverted newly added file puts it right back into VFS
  const undoNew = applyFileEditDecision(revertNew.nextVfs, { ...pricingEdit, status: 'reverted' }, 'undo');
  assert.equal(undoNew.nextStatus, 'proposed');
  assert.equal(undoNew.vfsChanged, true);
  assert.equal(undoNew.nextVfs['src/components/Pricing.jsx'], afterVfs['src/components/Pricing.jsx']);

  // 5. Accept keeps afterContent and sets status -> accepted; batch accept_all accepts remaining proposed files
  const acceptApp = applyFileEditDecision(afterVfs, appEdit, 'accept');
  assert.equal(acceptApp.nextStatus, 'accepted');
  const batch = applyBatchFileDecision(afterVfs, enriched, 'accept_all');
  assert.equal(batch.count, 2);
  assert.equal(batch.toastMessage, 'Accepted 2 files');
});

test('Phase 6: renderLiveTurnInlineBody and renderDockedInspector render AI-18 Diff Review + BT-13 Checkpoint Restore Chip (no legacy chips)', () => {
  const store = new ChatTurnStore();
  const adapter = new V1StreamEventAdapter(store);
  const turn = adapter.beginTurn({
    turnId: 'turn-p6-ui',
    legacyMode: 'BUILD',
    model: { id: 'qwen2.5-coder:7b', provider: 'lmstudio' },
    prompt: 'Refine hero and add pricing',
    startedAt: 1000,
  });

  const rawDiffs = computeFileSetDiff(
    { 'src/App.jsx': 'const title = "Old";\n' },
    {
      'src/App.jsx': 'const title = "New";\n',
      'src/Pricing.jsx': 'export const Pricing = () => null;\n',
    }
  );
  adapter.completeTurn(turn.id, {
    fileDiffs: rawDiffs,
    checkpoint: { id: 'cp-ui-1', label: 'Checkpoint saved' },
    now: 3500,
  });

  const expandedDiffs = new Set([`${turn.id}:src/App.jsx`]);
  const inlineHtml = renderLiveTurnInlineBody(store.getTurn(turn.id), {
    uiState: { expandedDiffs },
    reasoningStore: store.reasoningStore,
    now: 3500,
  });

  // Legacy temporary Phase 3 inline chips & legacy revert-before-cp button must be gone
  assert.ok(!inlineHtml.includes('wf-inline-files-bar'), 'legacy .wf-inline-files-bar must be retired');
  assert.ok(!inlineHtml.includes('wf-inline-file-chip'), 'legacy .wf-inline-file-chip must be retired');
  assert.ok(!inlineHtml.includes('data-turn-action="revert-before-cp"'), 'legacy revert-before-cp button must be replaced');

  // Phase 6 AI-18 + BT-13 markers must be present
  assert.ok(inlineHtml.includes('data-pattern="AI-18"'));
  assert.ok(inlineHtml.includes('Files changed (2)'));
  assert.ok(inlineHtml.includes('data-chat-action="files-accept-all"'));
  assert.ok(inlineHtml.includes('data-chat-action="file-accept"'));
  assert.ok(inlineHtml.includes('data-chat-action="file-reject"'));
  assert.ok(inlineHtml.includes('data-turn-action="open"'));
  assert.ok(inlineHtml.includes('data-turn-action="diff"'));
  assert.ok(inlineHtml.includes('wf-diff-hunks'), 'expanded file must render unified diff hunks');
  assert.ok(inlineHtml.includes('wf-hunk-ln'), 'unified hunk must display line numbers');
  assert.ok(inlineHtml.includes('data-chat-action="restore-checkpoint"'), 'turn footer must use BT-13 checkpoint restore chip');

  // Docked Inspector also renders interactive AI-18 Diff Review
  const inspectorHtml = renderDockedInspector(store.getTurn(turn.id), {
    turns: store.turns,
    reasoningStore: store.reasoningStore,
    uiState: { expandedDiffs },
    now: 3500,
  });
  assert.ok(inspectorHtml.includes('data-pattern="AI-18"'));
  assert.ok(inspectorHtml.includes('wf-diff-hunks'));

  // Streaming rows render cleanly while running
  const streamingHtml = renderDiffReviewBlock(
    [{ path: 'src/Hero.jsx', status: 'streaming', added: 0, removed: 0, hunks: [] }],
    { turnId: 'turn-stream' }
  );
  assert.ok(streamingHtml.includes('Writing files (1)'));
  assert.ok(streamingHtml.includes('Writing'));
  assert.ok(!streamingHtml.includes('data-chat-action="file-accept"'), 'streaming rows must not show Accept before completion');
});

test('Phase 6: Static architecture hygiene — zero direct vendor/kokonut imports in feature modules', () => {
  const files = [
    path.join(rootDir, 'src/components/chat/diff-review.mjs'),
    path.join(rootDir, 'src/components/chat/inspector.mjs'),
    path.join(rootDir, 'js/modules/studio.mjs'),
  ];
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    assert.ok(
      !/from\s+['"][^'"]*vendor\/kokonut/i.test(src),
      `${path.relative(rootDir, file)} must never import directly from vendor/kokonut/`
    );
  }
});
