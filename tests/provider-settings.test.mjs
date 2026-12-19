import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal localStorage stub for Node test runner
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

const { AIProvider, inferModelCapabilities } = await import('../js/modules/providers.mjs');

test('inferModelCapabilities detects Strata input_modalities and Qwen4 reasoning', () => {
  const caps = inferModelCapabilities({
    id: 'qwen4-35b-a3b-gsq-rco-iq3_xxs',
    name: 'Qwen Qwen4-35B-A3B GSQ-RCO-IQ3_XXS',
    architecture: {
      modality: 'text+image->text',
      input_modalities: ['text', 'image'],
      output_modalities: ['text'],
    },
  });
  assert.equal(caps.vision, true);
  assert.equal(caps.reasoning, true);
  assert.equal(caps.tools, true);
});

test('buildChatRequest omits temperature/top_p/max_tokens by default (overrideSampling=false) and sends them when enabled', () => {
  globalThis.localStorage.clear();
  const p = new AIProvider();
  p.updateProvider('strata', { baseUrl: 'http://127.0.0.1:9880/v1', apiKey: 'test-token' });
  p.activateProvider('strata');
  p.configure({ model: 'qwen4-35b-a3b-gsq-rco-iq3_xxs' });

  assert.equal(p.overrideSampling, false);

  const defaultReq = p.buildChatRequest('System', 'Hello');
  assert.equal('temperature' in defaultReq.body, false, 'temperature should be omitted by default');
  assert.equal('top_p' in defaultReq.body, false, 'top_p should be omitted by default');
  assert.equal('max_tokens' in defaultReq.body, false, 'max_tokens should be omitted by default');

  p.configure({ overrideSampling: true, temperature: 0.4, topP: 0.9, maxTokens: 4096 });
  const overrideReq = p.buildChatRequest('System', 'Hello');
  assert.equal(overrideReq.body.temperature, 0.4);
  assert.equal(overrideReq.body.top_p, 0.9);
  assert.equal(overrideReq.body.max_tokens, 4096);
});

test('buildChatRequest forwards thinking budget and native tools when provided', () => {
  globalThis.localStorage.clear();
  const p = new AIProvider();
  p.updateProvider('strata', { baseUrl: 'http://127.0.0.1:9880/v1', apiKey: 'test-token' });
  p.activateProvider('strata');
  p.configure({ model: 'qwen4-35b-a3b-gsq-rco-iq3_xxs', thinkingBudget: 'high', disableThinking: false });

  const reqWithTools = p.buildChatRequest('Sys', 'Build', [], {
    tools: [
      {
        type: 'function',
        function: {
          name: 'read_file',
          description: 'Read a file',
          parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
        },
      },
    ],
  });
  assert.equal(reqWithTools.body.reasoning_effort, 'high');
  assert.equal(Array.isArray(reqWithTools.body.tools), true);
  assert.equal(reqWithTools.body.tool_choice, 'auto');

  p.configure({ thinkingBudget: 'off', disableThinking: true });
  const reqOff = p.buildChatRequest('Sys', 'Build');
  assert.deepEqual(reqOff.body.chat_template_kwargs, { enable_thinking: false });
  assert.equal('reasoning_effort' in reqOff.body, false);
});

test('fetchModelsForProvider reads meta.label and preserves user-edited model settings across re-sync', async () => {
  globalThis.localStorage.clear();
  const p = new AIProvider();
  p.updateProvider('strata', { baseUrl: 'http://127.0.0.1:9880/v1', apiKey: 'test-token', useProxy: 'direct' });
  p.activateProvider('strata');

  const mockFetch = async () => ({
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => ({
      data: [
        {
          id: 'qwen4-35b-a3b-gsq-rco-iq3_xxs',
          context_length: 262144,
          meta: { label: 'Qwen4 35B Balanced' },
          architecture: { input_modalities: ['text', 'image'] },
        },
      ],
    }),
  });

  const first = await p.fetchModelsForProvider('strata', { fetchImpl: mockFetch });
  assert.equal(first[0].name, 'Qwen4 35B Balanced');
  assert.equal(first[0].contextLength, 262144);
  assert.equal(first[0].capabilities.vision, true);
  assert.equal(first[0].capabilities.reasoning, true);

  // User customizes name and context window
  p.updateModelSettings('strata', 'qwen4-35b-a3b-gsq-rco-iq3_xxs', {
    name: 'My Local Qwen4',
    contextLength: 131072,
    capabilities: { vision: true, reasoning: true, tools: true },
  });
  assert.equal(p.getModelDisplayName('qwen4-35b-a3b-gsq-rco-iq3_xxs', 'strata'), 'My Local Qwen4');

  // Re-sync should preserve user edits
  const second = await p.fetchModelsForProvider('strata', { fetchImpl: mockFetch });
  assert.equal(second[0].name, 'My Local Qwen4');
  assert.equal(second[0].contextLength, 131072);
  assert.equal(second[0].userEdited, true);
});
