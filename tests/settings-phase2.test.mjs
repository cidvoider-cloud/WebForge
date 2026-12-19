import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SETTINGS_NAV_GROUPS,
  filterSkillsList,
  parseShortcutKeys,
} from '../src/components/settings/settings-data.mjs';
import {
  SettingsNav,
  SettingsRow,
  LookSelect,
} from '../src/components/settings/primitives.mjs';

test('filterSkillsList filters by search query and active/available segmented mode', () => {
  const sample = [
    { id: 'a', name: 'Restraint Design', description: 'Crisp minimalism', source: 'builtin', enabled: true },
    { id: 'b', name: 'Kubai Icons', description: 'Layered SVGs', source: 'github.com/test/kubai', enabled: false },
    { id: 'c', name: 'Strict TypeScript', description: 'Zero any', source: '', enabled: true },
  ];

  assert.equal(filterSkillsList(sample, { filter: 'all' }).length, 3);
  assert.deepEqual(
    filterSkillsList(sample, { filter: 'active' }).map((s) => s.id),
    ['a', 'c']
  );
  assert.deepEqual(
    filterSkillsList(sample, { filter: 'available' }).map((s) => s.id),
    ['b']
  );
  assert.deepEqual(
    filterSkillsList(sample, { query: 'kubai', filter: 'all' }).map((s) => s.id),
    ['b']
  );
  assert.equal(filterSkillsList(sample, { query: 'kubai', filter: 'active' }).length, 0);
});

test('parseShortcutKeys splits multi-key combos into clean keycap tokens', () => {
  assert.deepEqual(parseShortcutKeys('Ctrl + K'), ['Ctrl', 'K']);
  assert.deepEqual(parseShortcutKeys('Ctrl + ,'), ['Ctrl', ',']);
  assert.deepEqual(parseShortcutKeys('Esc'), ['Esc']);
  assert.deepEqual(parseShortcutKeys(''), []);
});

test('SettingsNav renders monochrome Lucide stroke icons and LookSelect renders accessible custom popover markup', () => {
  const navHtml = SettingsNav({
    groups: SETTINGS_NAV_GROUPS,
    activePageId: 'agent',
    searchQuery: '',
  });
  assert.ok(navHtml.includes('data-lucide="cpu"'), 'Expected monochrome Lucide icons in SettingsNav');
  assert.ok(!navHtml.includes('st-nav-kb-icon'), 'SettingsNav should not render pastel Kubai sticker icons');

  const rowHtml = SettingsRow({
    icon: 'globe',
    label: 'Smart Web Search',
    description: 'Search live web',
    controlHtml: '<button type="button">Test</button>',
  });
  assert.ok(rowHtml.includes('st-row-icon-wrap'), 'SettingsRow should wrap icons in circular corporate badge');

  const selectHtml = LookSelect({
    id: 'stSearchProvider',
    value: 'brave',
    open: true,
    ariaLabel: 'Web search provider',
    options: [
      { value: 'free', label: 'Free multi-engine', description: 'Zero key required' },
      { value: 'brave', label: 'Brave Search API', description: 'Fast clean JSON' },
    ],
  });
  assert.ok(selectHtml.includes('role="listbox"'), 'LookSelect must expose listbox menu');
  assert.ok(selectHtml.includes('aria-selected="true"'), 'LookSelect must mark active option');
  assert.ok(selectHtml.includes('Brave Search API'), 'LookSelect trigger must display active option label');
});

test('Phase 2 Settings Suite uses zero native selects on rendered non-provider pages and zero hex in css/settings.css', () => {
  const settingsCss = fs.readFileSync(path.resolve('css/settings.css'), 'utf8');
  const settingsController = fs.readFileSync(path.resolve('src/components/settings/index.mjs'), 'utf8');

  assert.equal(
    /#[0-9a-fA-F]{3,8}\b/.test(settingsCss),
    false,
    'css/settings.css must stay 100% token-driven with zero raw hex values'
  );
  assert.ok(
    !settingsController.includes('<select'),
    'src/components/settings/index.mjs should use LookSelect popovers instead of native <select> elements'
  );
  assert.ok(
    !settingsController.includes('style="font-weight:600"'),
    'Agent page should use clean corporate class tokens instead of inline styles'
  );
});
