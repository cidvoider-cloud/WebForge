import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  DEFAULT_BRANCH_ID,
  HOLD_CONFIRM_DURATION_MS,
  MEMORY_CATEGORIES,
  normalizeSubAgentLanes,
  summarizeSubAgentLanes,
  sanitizeCitationUrl,
  extractCitationHostname,
  normalizeWebCitations,
  linkInlineCitationsInHtml,
  createInitialBranchState,
  normalizeBranchState,
  forkConversationBranch,
  switchConversationBranch,
  renameConversationBranch,
  deleteConversationBranch,
  listConversationBranches,
  normalizeMemoryItems,
  addMemoryItem,
  updateMemoryItem,
  toggleMemoryItem,
  removeMemoryItem,
  extractMemoryFromBrief,
  formatMemoryForSystemPrompt,
  createToolApprovalSpec,
  computeHoldProgress,
} from '../src/components/chat/advanced-agent.mjs';

import { ChatTurnStore, CHAT_EVENT_TYPES } from '../src/components/chat/event-model.mjs';
import { V1StreamEventAdapter } from '../src/components/chat/v1-adapter.mjs';
import {
  renderSubAgentLanes,
  renderInlineCitations,
  renderBranchBar,
  renderProjectMemoryPanel,
  renderHoldButton,
  renderToolApprovalCard,
} from '../src/components/chat/wrappers.mjs';
import { buildCommandPaletteCatalog } from '../src/components/chat/workspace-shell.mjs';

/* ── AI-22: Sub-Agent Lanes ── */

test('AI-22: normalizeSubAgentLanes & summarizeSubAgentLanes handle parallel, failed, and active lanes honestly', () => {
  const lanes = normalizeSubAgentLanes([
    { id: 'l1', role: 'Architect', status: 'done', targetPaths: ['src/App.jsx'], durationMs: 2400, mode: 'Parallel' },
    { id: 'l2', role: 'Visual Designer', status: 'active', targetFiles: 'src/styles.css, index.html', durationMs: 1100 },
    { id: 'l3', role: 'QA Verifier', status: 'error', targetPaths: ['src/App.jsx'], durationMs: 900 },
    { role: '' }, // ignored
  ]);

  assert.equal(lanes.length, 3);
  assert.equal(lanes[0].status, 'done');
  assert.deepEqual(lanes[1].targetPaths, ['src/styles.css', 'index.html']);
  assert.equal(lanes[1].status, 'running');
  assert.equal(lanes[2].status, 'failed');

  const summary = summarizeSubAgentLanes(lanes);
  assert.equal(summary.total, 3);
  assert.equal(summary.doneCount, 1);
  assert.equal(summary.runningCount, 1);
  assert.equal(summary.failedCount, 1);
  assert.equal(summary.maxDurationMs, 2400);
  assert.equal(summary.modeLabel, 'Parallel');
  assert.match(summary.statusText, /1\/3 done · 1 active/);
});

test('AI-22: V1StreamEventAdapter records sub-agent plans and live updates into ChatTurnStore', () => {
  const store = new ChatTurnStore();
  const adapter = new V1StreamEventAdapter(store);
  const turn = adapter.beginTurn({ turnId: 'turn-lanes-1', userText: 'Build studio landing page' });

  adapter.recordSubAgentPlan(turn.id, [
    { id: 'lane-arch', role: 'Layout Architect', targetPaths: ['src/App.jsx'] },
    { id: 'lane-css', role: 'Design Tokens', targetPaths: ['src/styles.css'] },
  ], { mode: 'Parallel' });

  adapter.recordSubAgent(turn.id, {
    id: 'lane-arch',
    role: 'Layout Architect',
    status: 'done',
    targetPaths: ['src/App.jsx'],
    durationMs: 1800,
    detail: 'Composed grid and header',
  });

  const saved = store.getTurn(turn.id);
  const latest = saved.attempts[saved.attempts.length - 1];
  const subEvents = latest.events.filter((e) => e.type === CHAT_EVENT_TYPES.SUB_AGENT);
  assert.equal(subEvents.length, 2);
  const arch = subEvents.find((e) => e.id === 'lane-arch');
  assert.equal(arch.status, 'done');
  assert.equal(arch.durationMs, 1800);

  const html = renderSubAgentLanes(subEvents, { turnId: turn.id, expanded: true });
  assert.match(html, /data-pattern="AI-22"/);
  assert.match(html, /Layout Architect/);
  assert.match(html, /src\/App\.jsx/);
});

/* ── AI-17: Inline Citations ── */

test('AI-17: sanitizeCitationUrl rejects javascript: and non-http(s) URLs and normalizes valid web sources', () => {
  assert.equal(sanitizeCitationUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeCitationUrl('data:text/html,<h1>x</h1>'), '');
  assert.equal(sanitizeCitationUrl('https://www.example.com/docs?q=1'), 'https://www.example.com/docs?q=1');
  assert.equal(extractCitationHostname('https://www.example.com/docs'), 'example.com');

  const citations = normalizeWebCitations([
    { title: 'Malicious', url: 'javascript:alert(1)', snippet: 'nope' },
    { title: 'MDN Grid', url: 'https://developer.mozilla.org/en-US/docs/Web/CSS/grid', snippet: 'CSS Grid layout', engine: 'Brave' },
    { title: 'Duplicate MDN', url: 'https://developer.mozilla.org/en-US/docs/Web/CSS/grid', snippet: 'dup' },
    { title: 'W3C ARIA', url: 'https://www.w3.org/WAI/ARIA/apg/', snippet: 'Accessible patterns', engine: 'Web' },
  ]);

  assert.equal(citations.length, 2);
  assert.equal(citations[0].index, 1);
  assert.equal(citations[0].hostname, 'developer.mozilla.org');
  assert.equal(citations[1].index, 2);
  assert.equal(citations[1].hostname, 'w3.org');
});

test('AI-17: linkInlineCitationsInHtml links [1] and [2] safely without mutating HTML tags or attributes', () => {
  const sources = [
    { title: 'MDN Grid', url: 'https://developer.mozilla.org/grid', snippet: 'Grid reference' },
    { title: 'W3C ARIA', url: 'https://www.w3.org/aria', snippet: 'ARIA patterns' },
  ];
  const prose = '<p data-note="keep [1] intact">Use CSS Grid [1] and semantic tabs [2], leaving [9] untouched.</p>';
  const res = linkInlineCitationsInHtml(prose, sources, { turnId: 't-1', activeIndex: 2 });

  assert.deepEqual(res.linkedIndices, [1, 2]);
  assert.match(res.html, /data-note="keep \[1\] intact"/);
  assert.match(res.html, /data-cite-index="1"/);
  assert.match(res.html, /data-cite-index="2"[^>]*aria-expanded="true"/);
  assert.match(res.html, /leaving \[9\] untouched/);

  const cardHtml = renderInlineCitations(sources, { turnId: 't-1', activeIndex: 1 });
  assert.match(cardHtml, /data-pattern="AI-17"/);
  assert.match(cardHtml, /Grid reference/);
  assert.match(cardHtml, /rel="noopener noreferrer"/);
});

/* ── AI-21: Conversation Branches ── */

test('AI-21: fork, switch, rename, and delete branches preserve isolated snapshots and protect main', () => {
  const init = createInitialBranchState({
    vfs: { 'src/App.jsx': 'export default () => <h1>Main</h1>;' },
    conversationHistory: [{ role: 'user', content: 'Build main' }],
    chatUiHtml: '<div class="msg">main</div>',
    now: 1000,
  });

  assert.equal(init.activeBranchId, DEFAULT_BRANCH_ID);
  assert.equal(init.branches.length, 1);

  const forked = forkConversationBranch(init, {
    name: 'minimal-hero',
    checkpointId: 'cp-1',
    checkpointLabel: 'Before hero tweak',
    vfs: { 'src/App.jsx': 'export default () => <h1>Forked</h1>;' },
    conversationHistory: [{ role: 'user', content: 'Build main' }, { role: 'user', content: 'Try minimal hero' }],
    chatUiHtml: '<div class="msg">forked</div>',
    currentLiveVfs: { 'src/App.jsx': 'export default () => <h1>Main updated</h1>;' },
    now: 2000,
  });

  assert.equal(forked.state.branches.length, 2);
  assert.equal(forked.state.activeBranchId, forked.branch.id);
  assert.equal(forked.previousBranchId, DEFAULT_BRANCH_ID);

  // Switch back to main while saving live edits on forked branch
  const sw = switchConversationBranch(forked.state, DEFAULT_BRANCH_ID, {
    currentLiveVfs: { 'src/App.jsx': 'export default () => <h1>Forked edited</h1>;' },
    currentLiveHistory: [{ role: 'user', content: 'Forked history' }],
    currentLiveChatHtml: '<div class="msg">forked edited</div>',
    now: 3000,
  });

  assert.equal(sw.ok, true);
  assert.equal(sw.state.activeBranchId, DEFAULT_BRANCH_ID);
  assert.equal(sw.previousBranchId, forked.branch.id);
  assert.match(sw.branch.vfsSnapshot['src/App.jsx'], /Main updated/);

  // Rename branch
  const ren = renameConversationBranch(sw.state, forked.branch.id, 'editorial-v2');
  assert.equal(ren.ok, true);
  const listed = listConversationBranches(ren.state);
  assert.equal(listed.find((b) => b.id === forked.branch.id).name, 'editorial-v2');

  // Cannot delete main
  const delMain = deleteConversationBranch(ren.state, DEFAULT_BRANCH_ID);
  assert.equal(delMain.ok, false);

  // Can delete forked branch
  const delFork = deleteConversationBranch(ren.state, forked.branch.id);
  assert.equal(delFork.ok, true);
  assert.equal(delFork.state.branches.length, 1);

  // normalizeBranchState recovers gracefully from empty/corrupt input
  const recovered = normalizeBranchState(null, { vfs: { 'index.html': '<!doctype html>' } });
  assert.equal(recovered.activeBranchId, DEFAULT_BRANCH_ID);
  assert.equal(recovered.branches.length, 1);

  const barHtml = renderBranchBar(listed, { compact: true });
  assert.match(barHtml, /data-pattern="AI-21"/);
  assert.match(barHtml, /editorial-v2/);
});

/* ── AI-26: Project Memory ── */

test('AI-26: add, update, toggle, remove, brief extraction, and prompt formatting work deterministically', () => {
  assert.equal(MEMORY_CATEGORIES.length, 4);

  let items = normalizeMemoryItems([]);
  const added1 = addMemoryItem(items, { category: 'brand', text: 'Sola Ceramics — Kyoto stoneware' });
  assert.equal(added1.ok, true);
  items = added1.items;

  const added2 = addMemoryItem(items, { category: 'locked', text: 'Zero horizontal overflow at 375px' });
  items = added2.items;
  assert.equal(items.length, 2);

  // Update
  const upd = updateMemoryItem(items, added1.added.id, { text: 'Sola Ceramics — minimalist stoneware' });
  assert.equal(upd.ok, true);
  items = upd.items;

  // Toggle off the second item
  const tog = toggleMemoryItem(items, added2.added.id, false);
  assert.equal(tog.ok, true);
  items = tog.items;

  const promptBlock = formatMemoryForSystemPrompt(items);
  assert.match(promptBlock, /\[PROJECT MEMORY — ALWAYS HONOR THESE CONSTRAINTS\]/);
  assert.match(promptBlock, /Brand: Sola Ceramics — minimalist stoneware/);
  assert.doesNotMatch(promptBlock, /Zero horizontal overflow/);

  // Remove
  const rem = removeMemoryItem(items, added1.added.id);
  assert.equal(rem.ok, true);
  assert.equal(rem.items.length, 1);

  // Brief extraction
  const brief = [
    'Build a web app for **Kuro Tea House**.',
    'App Type: Editorial storefront',
    'Palette: Warm rice paper (#F9F7F2) with deep charcoal (#161616)',
    'Freedom Level: Balanced',
  ].join('\n');
  const extracted = extractMemoryFromBrief(brief);
  assert.ok(extracted.length >= 1);
  assert.ok(extracted.some((e) => e.category === 'palette' && /Warm rice paper/i.test(e.text)));

  const panelHtml = renderProjectMemoryPanel(items, { selectedCategory: 'locked', hasBrief: true });
  assert.match(panelHtml, /data-pattern="AI-26"/);
  assert.match(panelHtml, /Extract from brief/);
});

/* ── AI-06 + BT-05: Hold-to-Confirm Tool Approval ── */

test('AI-06 + BT-05: tool approval spec, hold progress math, and markup enforce 1.2s hold contract', () => {
  const spec = createToolApprovalSpec({
    title: 'Reset Workspace Files',
    toolName: 'VFS Reset',
    riskLevel: 'destructive',
    summary: 'Replaces all workspace files.',
    impactItems: ['Replaces 6 files', 'Creates restore checkpoint'],
    confirmLabel: 'Hold to reset',
  });
  assert.equal(spec.holdDurationMs, HOLD_CONFIRM_DURATION_MS);
  assert.equal(spec.riskLevel, 'destructive');

  const p0 = computeHoldProgress(0, 1200);
  assert.equal(p0.percent, 0);
  assert.equal(p0.completed, false);

  const pHalf = computeHoldProgress(600, 1200);
  assert.equal(pHalf.percent, 50);
  assert.equal(pHalf.completed, false);

  const pDone = computeHoldProgress(1200, 1200);
  assert.equal(pDone.percent, 100);
  assert.equal(pDone.completed, true);

  const btnHtml = renderHoldButton({ label: 'Hold to reset', durationMs: 1200, danger: true });
  assert.match(btnHtml, /data-pattern="BT-05"/);
  assert.match(btnHtml, /wf-hold-fill/);

  const cardHtml = renderToolApprovalCard(spec);
  assert.match(cardHtml, /data-pattern="AI-06"/);
  assert.match(cardHtml, /role="alertdialog"/);
  assert.match(cardHtml, /Replaces 6 files/);
});

/* ── Architecture & Command Palette Integration Hygiene ── */

test('Phase 8 commands are registered in Command Palette catalog and vendor/kokonut import boundary holds', () => {
  const catalog = buildCommandPaletteCatalog({ hasActiveProject: true, files: ['src/App.jsx'] });
  const ids = new Set(catalog.map((c) => c.id));
  assert.ok(ids.has('ws-memory'), 'Project Memory command registered');
  assert.ok(ids.has('ws-fork-branch'), 'Fork Conversation Branch command registered');
  assert.ok(ids.has('ws-reset-hold'), 'Reset Workspace Files command registered');

  // Verify no feature file imports directly from vendor/kokonut/ except wrappers.mjs
  const chatDir = path.resolve(process.cwd(), 'src/components/chat');
  const files = fs.readdirSync(chatDir).filter((f) => f.endsWith('.mjs') && f !== 'wrappers.mjs');
  for (const file of files) {
    const content = fs.readFileSync(path.join(chatDir, file), 'utf8');
    assert.doesNotMatch(
      content,
      /from\s+['"][^'"]*vendor\/kokonut/,
      `${file} must never import directly from vendor/kokonut/`
    );
  }
});
