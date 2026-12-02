import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

import {
  BoundedReasoningStore,
  ChatTurnStore,
  TURN_MODES,
  CHAT_EVENT_TYPES,
} from '../src/components/chat/event-model.mjs';
import { V1StreamEventAdapter } from '../src/components/chat/v1-adapter.mjs';
import { renderStreamingMarkdown } from '../src/components/chat/markdown.mjs';
import { renderNormalizedTurn } from '../src/components/chat/wrappers.mjs';
import { renderDockedInspector } from '../src/components/chat/inspector.mjs';
import { createGalleryFixtures } from '../src/components/chat/fixtures.mjs';

const ROOT = process.cwd();
const CHAT_CSS_PATH = path.join(ROOT, 'css', 'chat-ux.css');
const CHAT_DIR = path.join(ROOT, 'src', 'components', 'chat');

function hexToRgb(hex) {
  const clean = String(hex || '').replace('#', '').trim();
  const expanded = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(expanded, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance([r, g, b]) {
  const linear = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrastRatio(fgHex, bgHex) {
  const l1 = relativeLuminance(hexToRgb(fgHex));
  const l2 = relativeLuminance(hexToRgb(bgHex));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function extractThemeTokens(cssText, blockPattern) {
  const m = cssText.match(blockPattern);
  assert.ok(m, `Expected CSS theme block matching ${blockPattern}`);
  const body = m[1];
  const tokens = {};
  for (const line of body.split('\n')) {
    const varMatch = line.match(/(--chat-[a-z0-9-]+)\s*:\s*([^;]+);/i);
    if (!varMatch) continue;
    const hexMatch = varMatch[2].match(/#[0-9a-fA-F]{3,6}\b/);
    if (hexMatch) {
      tokens[varMatch[1]] = hexMatch[0];
    }
  }
  return tokens;
}

test('Phase 9.1: css/chat-ux.css defines every referenced --chat-* token with zero undefined vars', () => {
  const css = fs.readFileSync(CHAT_CSS_PATH, 'utf8');
  const defined = new Set([...css.matchAll(/(--chat-[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
  const used = new Set([...css.matchAll(/var\((--chat-[a-z0-9-]+)/g)].map((m) => m[1]));
  const missing = [...used].filter((name) => !defined.has(name));
  assert.deepEqual(missing, [], `Undefined --chat-* variables found: ${missing.join(', ')}`);
});

test('Phase 9.2: Dark & Light theme palettes meet WCAG 2.1 AA (>= 4.5:1) across all 4 surface tiers', () => {
  const css = fs.readFileSync(CHAT_CSS_PATH, 'utf8');
  const darkTokens = extractThemeTokens(css, /:root,\s*\[data-theme="dark"\]\s*\{([\s\S]*?)\}/);
  const lightTokens = extractThemeTokens(css, /\[data-theme="light"\]\s*\{([\s\S]*?)\}/);

  const surfaces = ['--chat-bg', '--chat-surface', '--chat-surface-elevated', '--chat-surface-hover'];
  const foregrounds = [
    '--chat-ink',
    '--chat-ink-muted',
    '--chat-ink-dim',
    '--chat-accent',
    '--chat-success',
    '--chat-warning',
    '--chat-error',
  ];

  for (const [themeName, tokens] of [
    ['dark', darkTokens],
    ['light', lightTokens],
  ]) {
    for (const bgKey of surfaces) {
      assert.ok(tokens[bgKey], `${themeName} missing ${bgKey}`);
      for (const fgKey of foregrounds) {
        assert.ok(tokens[fgKey], `${themeName} missing ${fgKey}`);
        const ratio = contrastRatio(tokens[fgKey], tokens[bgKey]);
        assert.ok(
          ratio >= 4.5,
          `${themeName} contrast fail: ${fgKey} (${tokens[fgKey]}) on ${bgKey} (${tokens[bgKey]}) = ${ratio.toFixed(2)}:1 (expected >= 4.5:1)`
        );
      }
    }
    const primaryRatio = contrastRatio(tokens['--chat-on-primary'], tokens['--chat-primary']);
    assert.ok(
      primaryRatio >= 4.5,
      `${themeName} primary contrast fail: ${primaryRatio.toFixed(2)}:1`
    );
  }
});

test('Phase 9.3: prefers-reduced-motion covers all animated glyphs, toasts, dialogs, and scroll behavior', () => {
  const css = fs.readFileSync(CHAT_CSS_PATH, 'utf8');
  const rmIdx = css.lastIndexOf('@media (prefers-reduced-motion: reduce)');
  assert.ok(rmIdx !== -1, 'Expected @media (prefers-reduced-motion: reduce) block in css/chat-ux.css');
  const rmBlock = css.slice(rmIdx);

  for (const requiredSelector of [
    '.wf-shimmer-text',
    '.wf-island-dot',
    '.wf-step-glyph',
    '.wf-lane-dot',
    '.wf-att-reading-dot',
    '.wf-chat-root',
    '.wf-palette-dialog',
    '.wf-approval-dialog',
    '.wf-promise-toast',
    '.wf-branch-bar-slot',
    '.wf-inspector-shell',
    'scroll-behavior: auto !important',
  ]) {
    assert.ok(
      rmBlock.includes(requiredSelector),
      `Reduced-motion block must cover "${requiredSelector}"`
    );
  }
});

test('Phase 9.4: 50k+ char reasoning stream stays bounded, fast, and never leaks raw trace into collapsed DOM', () => {
  const reasoningStore = new BoundedReasoningStore();
  const store = new ChatTurnStore({ reasoningStore });
  const adapter = new V1StreamEventAdapter(store);

  const turn = adapter.beginTurn({
    turnId: 'turn-perf-50k',
    legacyMode: 'BUILD',
    model: { id: 'qwen3-coder', provider: 'lmstudio' },
    prompt: 'Build an editorial ceramic storefront with dark/light theme.',
  });

  const rawRef = `${turn.id}:a1:reasoning`;
  const chunkLine = 'Verifying grid tracks, WCAG AA contrast pairs, and semantic landmarks across sections.\n';
  const totalChunks = 650; // ~55,900 chars

  const t0 = performance.now();
  for (let i = 0; i < totalChunks; i += 1) {
    reasoningStore.append(rawRef, `[${i + 1}] ${chunkLine}`);
  }
  const summary = reasoningStore.summarize(reasoningStore.get(rawRef).text);
  const appendMs = performance.now() - t0;

  assert.ok(reasoningStore.get(rawRef).originalLength > 50000, 'Expected >50k reasoning chars ingested');
  assert.ok(summary.length > 0 && summary.length <= 96, 'Summary must be a concise 1-line string');
  assert.ok(appendMs < 150, `50k+ reasoning ingestion exceeded budget: ${appendMs.toFixed(2)}ms`);

  const tSlice0 = performance.now();
  const slice1 = reasoningStore.getSlice(rawRef, { startLine: 0, lineCount: 40 });
  const slice2 = reasoningStore.getSlice(rawRef, { startLine: 200, lineCount: 40 });
  const slice3 = reasoningStore.getSlice(rawRef, { startLine: 0, lineCount: 40, query: 'wcag' });
  const sliceMs = performance.now() - tSlice0;

  assert.equal(slice1.lines.length, 40);
  assert.equal(slice2.lines[0].lineNo, 201);
  assert.equal(slice3.lines.length, 40);
  assert.ok(sliceMs < 40, `Virtualized 50k slicing exceeded budget: ${sliceMs.toFixed(2)}ms`);

  // Attach thinking event and verify collapsed DOM never dumps the 55k trace
  store.upsertEvent(turn.id, {
    id: 'thinking-a1',
    type: CHAT_EVENT_TYPES.THINKING,
    ts: Date.now(),
    summary,
    charCount: reasoningStore.get(rawRef).originalLength,
    estTokens: Math.ceil(reasoningStore.get(rawRef).originalLength / 3.8),
    durationMs: 2400,
    active: false,
    rawRef,
  });

  const tRender0 = performance.now();
  const collapsedHtml = renderNormalizedTurn(store.getTurn(turn.id), {}, reasoningStore);
  const inspectorHtml = renderDockedInspector(store.getTurn(turn.id), {
    reasoningStore,
    reasoningPage: 0,
  });
  const renderMs = performance.now() - tRender0;

  assert.ok(
    collapsedHtml.length < 12000,
    `Collapsed turn HTML leaked raw reasoning (${collapsedHtml.length} bytes)`
  );
  assert.ok(
    inspectorHtml.length < 24000,
    `Inspector HTML should render only virtualized slice, got ${inspectorHtml.length} bytes`
  );
  assert.ok(renderMs < 50, `Collapsed turn + Inspector render exceeded budget: ${renderMs.toFixed(2)}ms`);
});

test('Phase 9.5: 50k+ char streaming markdown renders within budget and blocks XSS / malformed fences', () => {
  const block = [
    '## Section Architecture',
    'Updated `src/App.jsx` with **WCAG AA** contrast and [docs](https://web.dev/accessible-tap-targets).',
    '- Verified zero horizontal overflow at `375px`',
    '- Ignored hostile [click](javascript:alert(1)) and <script>alert("xss")</script>',
    '```jsx src/components/Card.jsx',
    'export function Card({ title }) { return <article><h3>{title}</h3></article>; }',
    '```',
    '',
  ].join('\n');

  // Repeat to >50,000 chars and append an unclosed streaming fence at the tail
  const payload = block.repeat(140) + '\n```css styles/tokens.css\n:root { --ink: #09090B; }\n';
  assert.ok(payload.length > 50000, `Expected >50k markdown payload, got ${payload.length}`);

  const t0 = performance.now();
  const html = renderStreamingMarkdown(payload);
  const elapsedMs = performance.now() - t0;

  assert.ok(elapsedMs < 150, `50k markdown render exceeded budget: ${elapsedMs.toFixed(2)}ms`);
  assert.ok(!html.includes('<script>'), 'Must escape raw <script> tags');
  assert.ok(!html.includes('href="javascript:'), 'Must strip javascript: URLs');
  assert.ok(html.includes('data-streaming="true"'), 'Must close unclosed tail fence as streaming block');
});

test('Phase 9.6: Architecture & anti-slop hygiene across all chat modules and CSS', () => {
  const css = fs.readFileSync(CHAT_CSS_PATH, 'utf8');
  assert.ok(!/border-left\s*:\s*4px/i.test(css), 'No thick 4px left accent bars allowed in css/chat-ux.css');

  const files = fs.readdirSync(CHAT_DIR).filter((f) => f.endsWith('.mjs'));
  for (const file of files) {
    const content = fs.readFileSync(path.join(CHAT_DIR, file), 'utf8');
    if (file !== 'wrappers.mjs') {
      assert.ok(
        !/^\s*(?:import|export)\b[^;\n]*['"][^'"]*vendor\/kokonut/m.test(content),
        `${file} must not import directly from vendor/kokonut/`
      );
    }
    assert.ok(!/\bwindow\.(alert|open)\s*\(/.test(content), `${file} must not call window.alert/window.open`);
    assert.ok(!/\bborder-l-4\b/.test(content), `${file} must not use border-l-4 accent bar`);
  }
});

test('Phase 9.7: All gallery fixtures render cleanly for visual regression sweep', () => {
  const bundle = createGalleryFixtures();
  assert.ok(Array.isArray(bundle.fixtures) && bundle.fixtures.length >= 6);
  for (const fx of bundle.fixtures) {
    if (fx.turn) {
      const html = renderNormalizedTurn(fx.turn, {}, bundle.reasoningStore);
      assert.ok(html.includes('wf-turn'), `Fixture ${fx.id} did not render .wf-turn`);
    }
  }
});
