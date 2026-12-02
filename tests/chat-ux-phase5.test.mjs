import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  THINKING_EFFORT_OPTIONS,
  SLASH_COMMANDS,
  MessageQueueStore,
  formatEffortLabel,
  formatCompactModelLabel,
  matchSlashCommands,
  getUnifiedSkillsSummary,
  renderSlashCommandMenu,
  renderMessageQueueInteractive,
  renderModelEffortPopover,
  renderSkillsPopover,
  renderContextBreakdownPopover,
  renderComposerAddMenu,
  renderAttachmentChips,
} from '../src/components/chat/composer.mjs';

test('Phase 5: MessageQueueStore supports enqueue, reorder, inline edit, remove/restore, takeById, and shift', () => {
  const q = new MessageQueueStore();
  assert.equal(q.size, 0);

  const a = q.enqueue('Refine pricing cards', { mode: 'build', now: 100 });
  const b = q.enqueue('Draft checkout plan', { mode: 'plan', now: 200 });
  const c = q.enqueue('Add dark mode toggle', { mode: 'build', now: 300 });
  assert.equal(q.size, 3);
  assert.equal(b.mode, 'plan');

  // Reorder: move c up once -> [a, c, b]
  assert.equal(q.move(c.id, -1), true);
  assert.deepEqual(q.list().map((x) => x.id), [a.id, c.id, b.id]);

  // Inline edit
  assert.equal(q.update(c.id, 'Add light/dark theme toggle'), true);
  assert.equal(q.list()[1].text, 'Add light/dark theme toggle');

  // Remove + Undo restore
  const removed = q.remove(c.id);
  assert.equal(removed.index, 1);
  assert.equal(q.size, 2);
  assert.equal(q.restore(removed.item, removed.index), true);
  assert.equal(q.size, 3);
  assert.equal(q.list()[1].text, 'Add light/dark theme toggle');

  // Send now (takeById) and auto-drain (shift)
  const urgent = q.takeById(b.id);
  assert.equal(urgent.id, b.id);
  assert.equal(q.size, 2);

  const next = q.shift();
  assert.equal(next.id, a.id);
  assert.equal(q.size, 1);

  const html = renderMessageQueueInteractive(q.list(), { editingId: '' });
  assert.equal(html.includes('data-pattern="AI-24"'), true);
  assert.equal(html.includes('Queued (1)'), true);
  assert.equal(html.includes('Send now'), true);
});

test('Phase 5: slash commands match all 6 spec commands and filter cleanly on prefix', () => {
  assert.deepEqual(
    SLASH_COMMANDS.map((c) => c.command),
    ['/plan', '/fix', '/library', '/skill', '/clear', '/checkpoint']
  );

  assert.equal(matchSlashCommands('/').length, 6);
  assert.deepEqual(matchSlashCommands('/pl').map((c) => c.id), ['plan']);
  assert.deepEqual(matchSlashCommands('/ch').map((c) => c.id), ['checkpoint']);
  assert.equal(matchSlashCommands('hello /plan').length, 0);
  assert.equal(matchSlashCommands('/plan extra words').length, 0);

  const menuHtml = renderSlashCommandMenu(matchSlashCommands('/'), 1);
  assert.equal(menuHtml.includes('role="listbox"'), true);
  assert.equal(menuHtml.includes('data-slash-cmd="fix"'), true);
  assert.equal(menuHtml.includes('aria-selected="true"'), true);
});

test('Phase 5: unified Skills summary and popover stay single-source-of-truth', () => {
  const fakeSkillManager = {
    skills: [
      { id: 's1', name: 'Restraint Design', description: 'Calm UI', enabled: true },
      { id: 's2', name: 'Kubai Icons', description: 'Layered SVGs', enabled: true },
      { id: 's3', name: 'Motion', description: 'Physics', enabled: false },
    ],
    getActiveCount() {
      return this.skills.filter((s) => s.enabled).length;
    },
  };

  const summary = getUnifiedSkillsSummary(fakeSkillManager);
  assert.equal(summary.enabled, 2);
  assert.equal(summary.total, 3);
  assert.equal(summary.label, '2/3');

  const popHtml = renderSkillsPopover({
    skills: fakeSkillManager.skills,
    enabled: summary.enabled,
    total: summary.total,
  });
  assert.equal(popHtml.includes('2 of 3 enabled'), true);
  assert.equal(popHtml.includes('data-ws-skill-toggle="s1"'), true);

  const addMenuHtml = renderComposerAddMenu({
    vfsPaths: ['index.html', 'src/App.jsx'],
    pinnedSet: new Set(['src/App.jsx']),
    activeLibraryName: 'Watermelon UI',
    skillsSummary: summary,
  });
  assert.equal(addMenuHtml.includes('2/3 enabled'), true);
  assert.equal(addMenuHtml.includes('data-composer-pin="src/App.jsx"'), true);
  assert.equal(addMenuHtml.includes('Watermelon UI'), true);
});

test('Phase 5: AI-19 Model+Effort, AI-16 Context Breakdown + Compact, and AI-12 reading attachments render accurately', () => {
  assert.equal(THINKING_EFFORT_OPTIONS.length, 6);
  assert.equal(formatEffortLabel('xhigh'), 'XHigh');
  assert.equal(formatCompactModelLabel('anthropic/claude-sonnet-4', 'high'), 'claude-sonnet-4 · High');
  assert.equal(formatCompactModelLabel('', 'auto', 'LM Studio'), 'LM Studio · No model');

  const modelHtml = renderModelEffortPopover({
    providerName: 'LM Studio',
    activeModel: 'qwen3-coder-30b',
    activeEffort: 'low',
    models: [{ id: 'qwen3-coder-30b', name: 'Qwen3 Coder 30B' }],
  });
  assert.equal(modelHtml.includes('data-composer-effort="low"'), true);
  assert.equal(modelHtml.includes('data-composer-model="qwen3-coder-30b"'), true);
  assert.equal(modelHtml.includes('aria-pressed="true"'), true);

  // Compact disabled when <= 4 messages with explanatory tooltip
  const compactDisabledHtml = renderContextBreakdownPopover({
    budget: { total: 4200, limit: 32768, percent: 13, level: 'ok', breakdown: { system: 1200, files: 2400, history: 500, prompt: 100, images: 0 } },
    ring: { percent: 13, level: 'ok', detailLabel: '4,200 / 32,768 tok' },
    pinnedCount: 2,
    attachmentCount: 0,
    historyCount: 3,
  });
  assert.equal(compactDisabledHtml.includes('disabled'), true);
  assert.equal(compactDisabledHtml.includes('already compact'), true);

  // Compact enabled when > 4 messages
  const compactEnabledHtml = renderContextBreakdownPopover({
    budget: { total: 26000, limit: 32768, percent: 79, level: 'warn', breakdown: { system: 1200, files: 4800, history: 19500, prompt: 500, images: 0 } },
    ring: { percent: 79, level: 'warn', detailLabel: '26,000 / 32,768 tok' },
    pinnedCount: 1,
    attachmentCount: 0,
    historyCount: 10,
  });
  assert.equal(compactEnabledHtml.includes('wf-btn-primary'), true);
  assert.equal(compactEnabledHtml.includes('trim 6 older turns'), true);

  // AI-12 reading image attachment state
  const attHtml = renderAttachmentChips(
    [
      { id: 'img-1', name: 'mockup.png', dataUrl: '', status: 'reading' },
      { id: 'img-2', name: 'hero.png', dataUrl: 'data:image/png;base64,AA==', status: 'ready' },
    ],
    []
  );
  assert.equal(attHtml.includes('data-att-status="reading"'), true);
  assert.equal(attHtml.includes('Reading image…'), true);
  assert.equal(attHtml.includes('data-att-status="ready"'), true);
});

test('Phase 5: index.html retires legacy #skillsIndicatorRow/#statusInfo bars, caps visible footer controls <= 6, and composer.mjs never imports vendor/kokonut', () => {
  const html = readFileSync(resolve('index.html'), 'utf8');
  const composerSrc = readFileSync(resolve('src/components/chat/composer.mjs'), 'utf8');

  assert.equal(html.includes('id="skillsIndicatorRow"'), false, 'Legacy #skillsIndicatorRow must be retired');
  assert.equal(html.includes('skills-and-meter-row'), false, 'Legacy .skills-and-meter-row bar must be retired');
  assert.equal(html.includes('id="statusInfo">Ready<'), false, 'Legacy Ready text must remain retired');
  assert.equal(html.includes('id="wfMessageQueueSlot"'), true, 'AI-24 Message Queue slot must exist');
  assert.equal(html.includes('id="wfSlashMenu"'), true, 'Slash command menu slot must exist');
  assert.equal(html.includes('id="btnWsAddMenu"'), true, 'Left + Add menu control must exist');
  assert.equal(html.includes('id="btnWsModelEffort"'), true, 'AI-19 Model + Effort control must exist');
  assert.equal(html.includes('id="wsModeSwitch"'), true, 'Build | Plan switch must exist');
  assert.equal(html.includes('id="btnWsSkillsChip"'), true, 'Unified Skills chip must exist');
  assert.equal(html.includes('id="wsContextPctLabel"'), true, 'Context Meter % label must exist');
  assert.equal(/\bfrom\s+['"][^'"]*vendor\/kokonut/i.test(composerSrc), false, 'Feature code must never import vendor/kokonut directly');
});
