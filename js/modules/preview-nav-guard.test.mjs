import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyPreviewLinkHref,
  formatBuildMissingRoutePrompt,
  buildPreviewNavGuardScript,
} from './preview-nav-guard.mjs';

test('classifyPreviewLinkHref catches unbuilt root-relative and relative internal routes', () => {
  assert.deepEqual(classifyPreviewLinkHref('/workflows'), {
    action: 'internal-missing',
    path: '/workflows',
  });
  assert.deepEqual(classifyPreviewLinkHref('workflows'), {
    action: 'internal-missing',
    path: '/workflows',
  });
  assert.deepEqual(classifyPreviewLinkHref('./pricing.html'), {
    action: 'internal-missing',
    path: '/pricing.html',
  });
  assert.deepEqual(classifyPreviewLinkHref('?tab=billing'), {
    action: 'internal-missing',
    path: '?tab=billing',
  });
});

test('classifyPreviewLinkHref catches same-origin absolute URLs pointing back to WebForge', () => {
  const res = classifyPreviewLinkHref('http://localhost:3000/workflows?ref=nav', {
    appOrigin: 'http://localhost:3000',
  });
  assert.equal(res.action, 'internal-missing');
  assert.equal(res.path, '/workflows?ref=nav');
});

test('classifyPreviewLinkHref classifies external URLs separately from internal routes', () => {
  const res = classifyPreviewLinkHref('https://example.com/docs', {
    appOrigin: 'http://localhost:3000',
  });
  assert.equal(res.action, 'external');
  assert.equal(res.externalUrl, 'https://example.com/docs');
});

test('classifyPreviewLinkHref distinguishes existing hash targets from missing ones', () => {
  const found = classifyPreviewLinkHref('#pricing', {
    hasHashTarget: (id) => id === 'pricing',
  });
  assert.equal(found.action, 'hash-scroll');
  assert.equal(found.hashId, 'pricing');

  const missing = classifyPreviewLinkHref('#workflows', {
    hasHashTarget: (id) => id === 'pricing',
  });
  assert.equal(missing.action, 'hash-missing');
  assert.equal(missing.path, '#workflows');
});

test('classifyPreviewLinkHref handles empty, bare hash, javascript:, and mailto:/tel: safely', () => {
  assert.equal(classifyPreviewLinkHref('').action, 'noop');
  assert.equal(classifyPreviewLinkHref('#').action, 'noop');
  assert.equal(classifyPreviewLinkHref('javascript:void(0)').action, 'noop-js');
  assert.equal(classifyPreviewLinkHref('mailto:hello@kinetix.dev').action, 'passthrough');
  assert.equal(classifyPreviewLinkHref('tel:+15551234567').action, 'passthrough');
});

test('formatBuildMissingRoutePrompt creates actionable prompts for routes, hashes, and forms', () => {
  const routePrompt = formatBuildMissingRoutePrompt({
    path: '/workflows',
    label: 'Workflows',
    kind: 'route',
  });
  assert.match(routePrompt, /Workflows/);
  assert.match(routePrompt, /\/workflows/);

  const hashPrompt = formatBuildMissingRoutePrompt({
    path: '#benchmark',
    label: 'Benchmark',
    kind: 'hash',
  });
  assert.match(hashPrompt, /#benchmark/);

  const formPrompt = formatBuildMissingRoutePrompt({
    path: '/request-demo',
    label: 'Request demo',
    kind: 'form',
  });
  assert.match(formPrompt, /form/i);
  assert.match(formPrompt, /\/request-demo/);
});

test('buildPreviewNavGuardScript outputs syntactically valid JavaScript', () => {
  const studioScript = buildPreviewNavGuardScript({
    allowAskAi: true,
    appOrigin: 'http://localhost:3000',
  });
  assert.doesNotThrow(() => new Function(studioScript));
  assert.match(studioScript, /wf-preview-404-overlay/);
  assert.match(studioScript, /preview-build-missing-route/);

  const standaloneScript = buildPreviewNavGuardScript({
    allowAskAi: false,
    appOrigin: '',
  });
  assert.doesNotThrow(() => new Function(standaloneScript));
  assert.match(standaloneScript, /"allowAskAi":false/);
});
