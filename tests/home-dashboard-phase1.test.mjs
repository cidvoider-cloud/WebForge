import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  filterAndSortHomeProjects,
  filterHomeModels,
  deriveHomeProviderChrome,
} from '../js/modules/home-projects-filter.mjs';

const ROOT = process.cwd();

test('filterAndSortHomeProjects filters by name/tagline and supports all, recent, and alpha modes', () => {
  const sample = [
    { id: 'p1', name: 'Valkyr Automobili', tagline: 'Luxury EV showcase', updatedAt: 100 },
    { id: 'p2', name: 'Kuro Roasters', tagline: 'Kyoto coffee storefront', updatedAt: 300 },
    { id: 'p3', name: 'Aero Cloud', tagline: 'Edge workflow platform', updatedAt: 200 },
  ];

  assert.deepEqual(
    filterAndSortHomeProjects(sample, { sort: 'all' }).map((p) => p.id),
    ['p1', 'p2', 'p3']
  );

  assert.deepEqual(
    filterAndSortHomeProjects(sample, { sort: 'recent' }).map((p) => p.id),
    ['p2', 'p3', 'p1']
  );

  assert.deepEqual(
    filterAndSortHomeProjects(sample, { sort: 'alpha' }).map((p) => p.id),
    ['p3', 'p2', 'p1']
  );

  assert.deepEqual(
    filterAndSortHomeProjects(sample, { query: 'kyoto', sort: 'alpha' }).map((p) => p.id),
    ['p2']
  );

  assert.deepEqual(filterAndSortHomeProjects(sample, { query: 'nonexistent' }), []);
});

test('filterHomeModels matches by model name, id, and provider name', () => {
  const models = [
    { id: 'anthropic/claude-3.7-sonnet', name: 'Claude 3.7 Sonnet', providerId: 'openrouter', providerName: 'OpenRouter' },
    { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B', providerId: 'groq', providerName: 'Groq' },
    { id: 'qwen2.5-coder:14b', name: 'Qwen 2.5 Coder 14B', providerId: 'ollama', providerName: 'Ollama' },
  ];

  assert.equal(filterHomeModels(models, '').length, 3);
  assert.deepEqual(filterHomeModels(models, 'groq').map((m) => m.id), ['llama-3.3-70b-versatile']);
  assert.deepEqual(filterHomeModels(models, 'claude').map((m) => m.id), ['anthropic/claude-3.7-sonnet']);
  assert.deepEqual(filterHomeModels(models, '14b').map((m) => m.id), ['qwen2.5-coder:14b']);
});

test('deriveHomeProviderChrome derives ready, setup, simulation, and offline states', () => {
  const ready = deriveHomeProviderChrome({ ready: true, providerName: 'OpenRouter' }, false);
  assert.equal(ready.tone, 'connected');
  assert.equal(ready.showConnectBar, false);

  const sim = deriveHomeProviderChrome({ ready: true, providerName: 'Strata' }, true);
  assert.equal(sim.tone, 'simulation');
  assert.equal(sim.showConnectBar, false);

  const setup = deriveHomeProviderChrome({ ready: false, isLocal: false, providerName: 'OpenRouter' }, false);
  assert.equal(setup.tone, 'setup');
  assert.equal(setup.showConnectBar, true);
  assert.equal(setup.connectPrimaryLabel, 'Connect');

  const offline = deriveHomeProviderChrome({ ready: false, isLocal: true, providerName: 'Ollama', reason: 'unreachable' }, false);
  assert.equal(offline.tone, 'offline');
  assert.equal(offline.showConnectBar, true);
  assert.equal(offline.connectPrimaryLabel, 'Retry');
});

test('Phase 1 Corporate Home Dashboard preserves required IDs, monochrome nav, horizon glow, and zero-hex settings.css', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const appCss = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  const settingsCss = fs.readFileSync(path.join(ROOT, 'css/settings.css'), 'utf8');

  // Required Home IDs & corporate controls
  for (const id of [
    'homeView',
    'homeSidebar',
    'btnOpenPromptBuilderHomeSidebar',
    'btnOpenUiLibraryHomeSidebar',
    'btnOpenSettingsHome',
    'btnNewProjectHome',
    'btnHomeThemeSwitch',
    'homeModelBtn',
    'homeModelPopover',
    'homeModelSearchInput',
    'btnHomeManageProviders',
    'homeComposerShell',
    'homeConnectBar',
    'homePromptInput',
    'homeModeSwitch',
    'btnHomeBuildMode',
    'btnHomePlanToggle',
    'homeSendBtn',
    'homeProjectsSort',
    'homeProjectSearch',
    'homeProjectsGrid',
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Expected #${id} in index.html`);
  }

  // Horizon glow preserved inside Home hero
  assert.ok(html.includes('class="home-horizon-backdrop"'), 'Horizon backdrop must remain in Home hero');
  assert.ok(html.includes('class="home-horizon-glow"'), 'Horizon glow must remain in Home hero');
  assert.ok(html.includes('class="home-horizon-planet"'), 'Horizon arc must remain in Home hero');

  // Guardrails: no data-theme-toggle in index.html, zero raw hex in css/settings.css
  assert.ok(!html.includes('data-theme-toggle'), 'index.html must not contain data-theme-toggle');
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(settingsCss), false, 'css/settings.css must remain 100% token-only');

  // Unified corporate tokens exist in css/app.css
  for (const token of [
    '--wf-radius-control',
    '--wf-radius-card',
    '--wf-radius-shell',
    '--wf-radius-pill',
    '--wf-topbar-height',
    '--wf-sidebar-width',
    '--wf-card-shadow',
    '--wf-popover-shadow',
  ]) {
    assert.ok(appCss.includes(token), `Expected unified corporate token ${token} in css/app.css`);
  }
});
