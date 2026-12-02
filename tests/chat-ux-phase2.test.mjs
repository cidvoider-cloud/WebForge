import test from 'node:test';
import assert from 'node:assert/strict';

import { renderStreamingMarkdown } from '../src/components/chat/markdown.mjs';
import {
  CHAT_PANE_MIN_WIDTH,
  CHAT_PANE_MAX_WIDTH,
  CHAT_PANE_DEFAULT_WIDTH,
  clampChatPaneWidth,
  isNearBottom,
  buildProjectStarters,
  renderWorkspaceEmptyState,
  buildUserMessageHtml,
  buildAssistantTurnHeaderHtml,
} from '../src/components/chat/workspace-chat.mjs';

test('Phase 2 — renderStreamingMarkdown handles prose, lists, filename code blocks, XSS safety, and unclosed fences', () => {
  const md = [
    '## Architecture Summary',
    'Updated **tokens** and `src/App.jsx` with [WCAG guide](https://www.w3.org/WAI/).',
    '- Keeps 14px/1.6 readable body',
    '- Avoids <script>alert(1)</script> injection',
    '[bad](javascript:alert(1))',
    '```jsx src/components/Header.jsx',
    'export function Header() { return <header>Clean</header>; }',
    '```',
  ].join('\n');

  const html = renderStreamingMarkdown(md);
  assert.ok(html.includes('<h3 class="wf-md-h">Architecture Summary</h3>'));
  assert.ok(html.includes('<strong>tokens</strong>'));
  assert.ok(html.includes('<code class="wf-md-inline-code">src/App.jsx</code>'));
  assert.ok(html.includes('href="https://www.w3.org/WAI/"'));
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('javascript:'), false);
  assert.ok(html.includes('src/components/Header.jsx'));
  assert.ok(html.includes('data-chat-action="copy-code"'));
  assert.ok(html.includes('data-streaming="false"'));

  // Streaming mid-fence without closing ``` must still render valid closed HTML
  const partial = 'Streaming code now:\n```ts file=src/utils/format.ts\nexport const fmt = (n: number) =>';
  const partialHtml = renderStreamingMarkdown(partial);
  assert.ok(partialHtml.includes('src/utils/format.ts'));
  assert.ok(partialHtml.includes('data-streaming="true"'));
  assert.ok(partialHtml.includes('export const fmt'));
});

test('Phase 2 — clampChatPaneWidth enforces 340-560px range and 420px default', () => {
  assert.equal(clampChatPaneWidth(undefined), CHAT_PANE_DEFAULT_WIDTH);
  assert.equal(clampChatPaneWidth(0), 420);
  assert.equal(clampChatPaneWidth(240), CHAT_PANE_MIN_WIDTH);
  assert.equal(clampChatPaneWidth(420), 420);
  assert.equal(clampChatPaneWidth(720), CHAT_PANE_MAX_WIDTH);
});

test('Phase 2 — isNearBottom accurately governs sticky-bottom scroll and Jump to latest pill', () => {
  assert.equal(isNearBottom({ scrollTop: 955, clientHeight: 500, scrollHeight: 1460 }), true);
  assert.equal(isNearBottom({ scrollTop: 912, clientHeight: 500, scrollHeight: 1460 }), true);
  assert.equal(isNearBottom({ scrollTop: 700, clientHeight: 500, scrollHeight: 1460 }), false);
});

test('Phase 2 — buildProjectStarters & renderWorkspaceEmptyState generate 4 grounded starter chips', () => {
  const briefProject = {
    name: 'Orbital Cloud',
    customInstructions: [
      '## Design Brief — Orbital Cloud',
      'Brand: Orbital Cloud',
      'App Type: Fleet Telemetry Console',
      'UI Library: WebForge Token Kit',
      'Freedom Level: Balanced',
      '',
      'Requirements: Build real-time cluster health views with dark and light tokens.',
    ].join('\n'),
  };

  const starters = buildProjectStarters(briefProject, { 'src/App.jsx': 'export default function App(){}' });
  assert.equal(starters.length, 4);
  assert.ok(starters[0].label.includes('Orbital Cloud'));

  const empty = renderWorkspaceEmptyState(briefProject, { 'src/App.jsx': '' });
  assert.ok(empty.html.includes('data-wf-empty-state="1"'));
  assert.ok(empty.html.includes('Orbital Cloud'));
  assert.equal((empty.html.match(/wf-starter-btn/g) || []).length, 4);
});

test('Phase 2 — buildUserMessageHtml collapses long specs to Brief card and clamps >4-line prompts', () => {
  const shortRes = buildUserMessageHtml({ rawText: 'Make the navbar sticky.', bubbleId: 'msg-1' });
  assert.equal(shortRes.isBrief, false);
  assert.equal(shortRes.html.includes('is-clamped'), false);

  const multiLineRes = buildUserMessageHtml({
    rawText: 'Line 1\nLine 2\nLine 3\nLine 4\nLine 5\nLine 6',
    bubbleId: 'msg-2',
  });
  assert.equal(multiLineRes.isBrief, false);
  assert.ok(multiLineRes.html.includes('is-clamped'));
  assert.ok(multiLineRes.html.includes('Show more'));

  const longBrief = [
    '## Design Brief — Meridian Studio',
    'Brand: Meridian Studio',
    'App Type: Architecture Portfolio',
    'UI Library: WebForge Token Kit',
    'Freedom Level: Strict',
    '',
    'Requirements: '.concat('Minimal grid showcasing projects with crisp typography and dark mode. '.repeat(12)),
  ].join('\n');
  const briefRes = buildUserMessageHtml({ rawText: longBrief, bubbleId: 'msg-3' });
  assert.equal(briefRes.isBrief, true);
  assert.ok(briefRes.html.includes('wf-brief-card'));
  assert.ok(briefRes.html.includes('Expand brief'));
  assert.ok(briefRes.html.includes('Meridian Studio'));
});

test('Phase 2 — buildAssistantTurnHeaderHtml always displays WebForge, normalized Mode, and Model', () => {
  const buildHead = buildAssistantTurnHeaderHtml({ mode: 'EDIT', model: 'qwen2.5-coder:7b', elapsed: '14.2s' });
  assert.ok(buildHead.includes('WebForge'));
  assert.ok(buildHead.includes('>Build<'));
  assert.ok(buildHead.includes('qwen2.5-coder:7b'));
  assert.ok(buildHead.includes('14.2s'));

  const fixHead = buildAssistantTurnHeaderHtml({ mode: 'DEBUG', model: 'deepseek-r1:14b' });
  assert.ok(fixHead.includes('>Fix<'));
  assert.ok(fixHead.includes('deepseek-r1:14b'));

  const planHead = buildAssistantTurnHeaderHtml({ mode: 'PLAN', model: '' });
  assert.ok(planHead.includes('>Plan<'));
  assert.ok(planHead.includes('unconfigured'));
});
