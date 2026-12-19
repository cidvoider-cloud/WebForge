import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runAgentHarness,
  compactAgentMessages,
  searchCuratedImages,
  buildAgentToolSchemas,
} from './agent-harness.mjs';

function makeMockProvider(scriptedRounds) {
  let idx = 0;
  const seenRequests = [];
  return {
    seenRequests,
    async generateWithTools(systemPrompt, messages, opts) {
      seenRequests.push({ systemPrompt, messages: JSON.parse(JSON.stringify(messages)), opts });
      const next = scriptedRounds[idx++];
      if (!next) return { content: 'Done.', reasoning: '', toolCalls: [], finishReason: 'stop' };
      return typeof next === 'function' ? next(messages, opts) : next;
    },
  };
}

test('agent harness executes search_images -> write_file -> inspect_preview and tracks tool calls', async () => {
  const vfs = { 'src/app.js': 'export default function App() { return <div>Starter</div>; }' };
  const toolEvents = [];

  const provider = makeMockProvider([
    {
      content: '',
      reasoning: 'First fetch coffee photography and inspect workspace.',
      toolCalls: [
        { id: 'c1', type: 'function', function: { name: 'search_images', arguments: JSON.stringify({ query: 'kyoto coffee roastery', count: 3 }) } },
      ],
      finishReason: 'tool_calls',
    },
    {
      content: '',
      reasoning: 'Now write app.js with real photography.',
      toolCalls: [
        {
          id: 'c2',
          type: 'function',
          function: {
            name: 'write_file',
            arguments: JSON.stringify({
              path: 'src/app.js',
              content: 'export default function App() { return <main><img src="https://images.unsplash.com/photo-1495474472287-4d71bcdd2085" alt="Pour over" /></main>; }',
            }),
          },
        },
      ],
      finishReason: 'tool_calls',
    },
    {
      content: '',
      reasoning: 'Verify the rendered preview.',
      toolCalls: [
        { id: 'c3', type: 'function', function: { name: 'inspect_preview', arguments: JSON.stringify({ check_interactions: true }) } },
      ],
      finishReason: 'tool_calls',
    },
    {
      content: 'Built the Kuro Roasters website with curated pour-over photography and verified the preview.',
      reasoning: '',
      toolCalls: [],
      finishReason: 'stop',
    },
  ]);

  const res = await runAgentHarness({
    provider,
    systemPrompt: 'You are WebForge.',
    userContent: 'Build Kuro Roasters',
    vfs,
    inspectPreview: async () => ({ errors: [], imgCount: 1, brokenImgs: 0, horizontalOverflow: false }),
    onToolStart: (e) => toolEvents.push({ phase: 'start', name: e.name }),
    onToolEnd: (e) => toolEvents.push({ phase: 'end', name: e.name, status: e.status }),
  });

  assert.equal(res.stepsExecuted, 4);
  assert.deepEqual(res.touchedFiles, ['src/app.js']);
  assert.equal(res.toolHistory.length, 3);
  assert.equal(res.toolHistory[0].name, 'search_images');
  assert.equal(res.toolHistory[1].name, 'write_file');
  assert.equal(res.toolHistory[2].name, 'inspect_preview');
  assert.equal(res.lastPreviewAudit.imgCount, 1);
  assert.ok(vfs['src/app.js'].includes('unsplash.com'));
  assert.equal(toolEvents.filter((e) => e.phase === 'end' && e.status === 'done').length, 3);
});

test('read-before-edit guard blocks patch_file on pre-existing unread file until read_file is called', async () => {
  const vfs = { 'src/app.js': 'export default function App() { return <h1>Old</h1>; }' };
  const provider = makeMockProvider([
    {
      content: '',
      reasoning: '',
      toolCalls: [
        { id: 'c1', type: 'function', function: { name: 'patch_file', arguments: JSON.stringify({ path: 'src/app.js', search: 'Old', replace: 'New' }) } },
      ],
      finishReason: 'tool_calls',
    },
    {
      content: '',
      reasoning: '',
      toolCalls: [
        { id: 'c2', type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: 'src/app.js' }) } },
      ],
      finishReason: 'tool_calls',
    },
    {
      content: '',
      reasoning: '',
      toolCalls: [
        { id: 'c3', type: 'function', function: { name: 'patch_file', arguments: JSON.stringify({ path: 'src/app.js', search: 'Old', replace: 'New' }) } },
      ],
      finishReason: 'tool_calls',
    },
    { content: 'Updated heading to New.', reasoning: '', toolCalls: [], finishReason: 'stop' },
  ]);

  const res = await runAgentHarness({
    provider,
    systemPrompt: 'Sys',
    userContent: 'Change Old to New',
    vfs,
  });

  assert.equal(res.toolHistory[0].status, 'failed');
  assert.ok(res.toolHistory[0].summary.includes('Read-before-edit'));
  assert.equal(res.toolHistory[1].status, 'done');
  assert.equal(res.toolHistory[2].status, 'done');
  assert.ok(vfs['src/app.js'].includes('<h1>New</h1>'));
});

test('doom-loop detector triggers after 3 identical tool calls', async () => {
  const vfs = { 'src/app.js': 'hello' };
  const sameCall = { id: 'c', type: 'function', function: { name: 'list_files', arguments: '{}' } };
  const provider = makeMockProvider([
    { content: '', reasoning: '', toolCalls: [{ ...sameCall, id: 'c1' }] },
    { content: '', reasoning: '', toolCalls: [{ ...sameCall, id: 'c2' }] },
    { content: '', reasoning: '', toolCalls: [{ ...sameCall, id: 'c3' }] },
    { content: 'Stopped looping.', reasoning: '', toolCalls: [] },
  ]);

  const res = await runAgentHarness({
    provider,
    systemPrompt: 'Sys',
    userContent: 'Inspect',
    vfs,
  });

  assert.equal(res.toolHistory[0].status, 'done');
  assert.equal(res.toolHistory[1].status, 'done');
  assert.equal(res.toolHistory[2].status, 'failed');
  assert.ok(res.toolHistory[2].summary.includes('Doom-loop'));
});

test('compactAgentMessages masks bulky old tool outputs while preserving recent turns', () => {
  const msgs = [];
  for (let i = 0; i < 16; i += 1) {
    msgs.push({
      role: i % 2 === 0 ? 'tool' : 'assistant',
      content: i === 0 ? 'Line 1 summary\n' + 'x'.repeat(2000) : `msg ${i}`,
    });
  }
  const compacted = compactAgentMessages(msgs);
  assert.ok(compacted[0].content.includes('compacted'));
  assert.ok(compacted[0].content.length < 400);
  assert.equal(compacted[15].content, 'msg 15');
});

test('searchCuratedImages returns domain-relevant Unsplash photography and depth=1 disables delegate_task', () => {
  const coffeeImgs = searchCuratedImages('kyoto specialty coffee roastery', 4);
  assert.equal(coffeeImgs.length, 4);
  assert.ok(coffeeImgs[0].url.startsWith('https://images.unsplash.com/'));

  const depth0 = buildAgentToolSchemas({ depth: 0, allowDelegate: true });
  const depth1 = buildAgentToolSchemas({ depth: 1, allowDelegate: true });
  assert.equal(depth0.some((t) => t.function.name === 'delegate_task'), true);
  assert.equal(depth1.some((t) => t.function.name === 'delegate_task'), false);
});
