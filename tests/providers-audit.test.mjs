import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  AIProvider,
  PROVIDER_PRESETS,
  PROVIDER_PROTOCOLS,
  detectPlaceholderBaseUrl,
  isSafeExternalUrl,
  resolveProviderEndpoint,
} from '../js/modules/providers.mjs';
import {
  inspectProviderReadiness,
  isSafeHttpsUrl as isSafeRecoveryHttpsUrl,
  renderComposerConnectBanner,
} from '../src/components/chat/error-recovery.mjs';
import {
  deriveConnectBannerCopy,
  deriveProviderStatusSnapshot,
  isSafeHttpsUrl,
} from '../src/editor/lib/shell-state.ts';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    },
    clear() {
      store.clear();
    },
  };
}

test('all 63 built-in providers + custom have valid metadata, protocols, and resolved endpoints', () => {
  const entries = Object.entries(PROVIDER_PRESETS);
  assert.ok(entries.length >= 64, `Expected >= 64 presets (63 built-in + custom), got ${entries.length}`);

  const localPresets = entries.filter(([, p]) => p.group === 'local');
  const cloudPresets = entries.filter(([, p]) => p.group === 'cloud');
  const gatewayPresets = entries.filter(([, p]) => p.group === 'gateway');

  assert.equal(localPresets.length, 9, `Expected 9 local presets, got ${localPresets.length}`);
  assert.equal(cloudPresets.length, 24, `Expected 24 cloud presets, got ${cloudPresets.length}`);
  assert.ok(gatewayPresets.length >= 31, `Expected >= 31 gateway presets (including custom), got ${gatewayPresets.length}`);

  for (const [id, preset] of entries) {
    assert.equal(preset.id, id, `Preset id mismatch for ${id}`);
    assert.ok(typeof preset.name === 'string' && preset.name.trim().length > 0, `${id} missing name`);
    assert.ok(['local', 'cloud', 'gateway'].includes(preset.group), `${id} invalid group: ${preset.group}`);
    assert.ok(preset.protocol in PROVIDER_PROTOCOLS, `${id} invalid protocol: ${preset.protocol}`);
    assert.ok(
      Array.isArray(preset.supportedProtocols) && preset.supportedProtocols.includes(preset.protocol),
      `${id} supportedProtocols must include default protocol ${preset.protocol}`
    );

    if (id !== 'custom') {
      assert.ok(
        /^https?:\/\/\S+/i.test(preset.baseUrl),
        `${id} baseUrl must start with http:// or https://, got "${preset.baseUrl}"`
      );

      const chatUrl = resolveProviderEndpoint(
        preset.baseUrl,
        preset.protocol,
        'chat',
        preset.chatEndpoint,
        id
      );
      const modelsUrl = resolveProviderEndpoint(
        preset.baseUrl,
        preset.protocol,
        'models',
        preset.modelsEndpoint,
        id
      );

      assert.ok(chatUrl.startsWith('http'), `${id} chatUrl invalid: ${chatUrl}`);
      assert.ok(modelsUrl.startsWith('http'), `${id} modelsUrl invalid: ${modelsUrl}`);
      assert.equal(/\/v\d+\/v\d+\//i.test(chatUrl), false, `${id} chatUrl has doubled version path: ${chatUrl}`);
      assert.equal(/\/v\d+\/v\d+\//i.test(modelsUrl), false, `${id} modelsUrl has doubled version path: ${modelsUrl}`);
    }

    if (Array.isArray(preset.endpointPresets)) {
      for (const ep of preset.endpointPresets) {
        assert.ok(ep.label && ep.url, `${id} has invalid endpointPreset`);
        assert.ok(/^https?:\/\/\S+/i.test(ep.url), `${id} endpointPreset url invalid: ${ep.url}`);
      }
    }
  }
});

test('every requiresKey provider has a valid HTTPS apiKeyUrl and local/custom providers never expose Get API key', () => {
  const keyRequiring = Object.values(PROVIDER_PRESETS).filter((p) => p.requiresKey);
  const noKey = Object.values(PROVIDER_PRESETS).filter((p) => !p.requiresKey);

  assert.ok(keyRequiring.length >= 53, `Expected >= 53 key-requiring providers, got ${keyRequiring.length}`);
  assert.ok(noKey.length >= 10, `Expected >= 10 non-key providers (9 local + custom), got ${noKey.length}`);

  for (const preset of keyRequiring) {
    assert.equal(
      isSafeExternalUrl(preset.apiKeyUrl),
      true,
      `Provider "${preset.id}" requires an API key but has missing/unsafe apiKeyUrl: "${preset.apiKeyUrl}"`
    );

    const status = deriveProviderStatusSnapshot(
      { type: preset.id, apiKey: '', preset },
      PROVIDER_PRESETS
    );
    assert.equal(status.requiresKey, true, `${preset.id} status.requiresKey should be true`);
    assert.equal(status.apiKeyUrl, preset.apiKeyUrl, `${preset.id} status.apiKeyUrl should match preset`);
    assert.equal(status.tone, 'setup', `${preset.id} without key should be in setup tone`);

    const readiness = inspectProviderReadiness({ type: preset.id, apiKey: '', model: '' }, PROVIDER_PRESETS);
    assert.equal(readiness.needsKey, true, `${preset.id} readiness.needsKey should be true`);
    assert.equal(readiness.apiKeyUrl, preset.apiKeyUrl, `${preset.id} readiness.apiKeyUrl should match preset`);

    const bannerCopy = deriveConnectBannerCopy(readiness);
    assert.equal(bannerCopy.apiKeyUrl, preset.apiKeyUrl, `${preset.id} connect banner should include apiKeyUrl`);
  }

  for (const preset of noKey) {
    const status = deriveProviderStatusSnapshot(
      { type: preset.id, apiKey: '', preset, connected: false },
      PROVIDER_PRESETS
    );
    assert.equal(status.requiresKey, false, `${preset.id} should NOT require an API key`);
    assert.equal(status.apiKeyUrl, '', `${preset.id} should NOT expose apiKeyUrl`);

    const readiness = inspectProviderReadiness({ type: preset.id, apiKey: '', model: '' }, PROVIDER_PRESETS);
    assert.equal(readiness.needsKey, false, `${preset.id} readiness.needsKey should be false`);
    assert.equal(readiness.apiKeyUrl, '', `${preset.id} readiness.apiKeyUrl should be empty`);

    const bannerCopy = deriveConnectBannerCopy(readiness);
    assert.equal(bannerCopy.apiKeyUrl, '', `${preset.id} connect banner should NOT expose apiKeyUrl`);
  }
});

test('URL safety validators reject non-HTTPS and dangerous schemes', () => {
  const badUrls = [
    '',
    'javascript:alert(1)',
    'JAVASCRIPT:void(0)',
    'data:text/html,<script>alert(1)</script>',
    'http://openrouter.ai/keys',
    'file:///etc/passwd',
    'not a url',
  ];
  for (const url of badUrls) {
    assert.equal(isSafeExternalUrl(url), false, `isSafeExternalUrl should reject "${url}"`);
    assert.equal(isSafeHttpsUrl(url), false, `isSafeHttpsUrl should reject "${url}"`);
    assert.equal(isSafeRecoveryHttpsUrl(url), false, `error-recovery isSafeHttpsUrl should reject "${url}"`);
  }

  assert.equal(isSafeExternalUrl('https://openrouter.ai/keys'), true);
  assert.equal(isSafeHttpsUrl('https://console.anthropic.com/settings/keys'), true);
  assert.equal(isSafeRecoveryHttpsUrl('https://poe.com/api/keys'), true);
});

test('detectPlaceholderBaseUrl flags Azure, Vertex, and custom template URLs before network fetch', async () => {
  assert.ok(detectPlaceholderBaseUrl(PROVIDER_PRESETS['azure-openai'].baseUrl));
  assert.ok(detectPlaceholderBaseUrl(PROVIDER_PRESETS.vertexai.baseUrl));
  assert.ok(detectPlaceholderBaseUrl('https://gateway.ai.cloudflare.com/v1/YOUR_ACCOUNT_ID/gw'));
  assert.ok(detectPlaceholderBaseUrl('https://<my-host>/v1'));
  assert.equal(detectPlaceholderBaseUrl('https://api.openai.com/v1'), null);
  assert.equal(detectPlaceholderBaseUrl('http://localhost:1234/v1'), null);

  const prevStorage = globalThis.localStorage;
  const prevFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.localStorage = createMemoryStorage();
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called for placeholder URL');
  };

  try {
    const provider = new AIProvider();
    provider.updateProvider('azure-openai', { apiKey: 'test-azure-key' });
    await assert.rejects(
      () => provider.fetchModelsForProvider('azure-openai'),
      /YOUR_RESOURCE/i
    );
    assert.equal(fetchCalled, false, 'fetch must not be invoked when baseUrl has placeholder tokens');
  } finally {
    globalThis.localStorage = prevStorage;
    globalThis.fetch = prevFetch;
  }
});

test('fetchModelsForProvider fails fast with Get API key hint when key is missing', async () => {
  const prevStorage = globalThis.localStorage;
  const prevFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.localStorage = createMemoryStorage();
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called without API key');
  };

  try {
    const provider = new AIProvider();
    await assert.rejects(
      () => provider.fetchModelsForProvider('openai'),
      /Get API key/i
    );
    assert.equal(fetchCalled, false, 'fetch must not run for key-requiring provider with empty key');
  } finally {
    globalThis.localStorage = prevStorage;
    globalThis.fetch = prevFetch;
  }
});

test('fallbackModels load on 404/405 for Perplexity, Jina, and Anthropic, but still fail on 401', async () => {
  const prevStorage = globalThis.localStorage;
  const prevFetch = globalThis.fetch;
  globalThis.localStorage = createMemoryStorage();

  try {
    for (const providerId of ['perplexity', 'jina', 'anthropic', 'claude-code']) {
      globalThis.fetch = async () => new Response('Not Found', { status: 404 });
      const provider = new AIProvider();
      provider.updateProvider(providerId, { apiKey: 'sk-test-valid' });
      const models = await provider.fetchModelsForProvider(providerId);
      assert.ok(Array.isArray(models) && models.length > 0, `${providerId} should load curated fallback models on 404`);
      const cfg = provider.getProviderConfig(providerId);
      assert.equal(cfg.lastCheck?.ok, true, `${providerId} lastCheck should be ok with fallback catalog`);
      assert.equal(cfg.lastCheck?.fallbackCatalog, true, `${providerId} lastCheck should note fallbackCatalog`);
    }

    globalThis.fetch = async () => new Response('Invalid API key', { status: 401 });
    const provider = new AIProvider();
    provider.updateProvider('perplexity', { apiKey: 'pplx-bad-key' });
    await assert.rejects(
      () => provider.fetchModelsForProvider('perplexity'),
      /401|API key/i
    );
  } finally {
    globalThis.localStorage = prevStorage;
    globalThis.fetch = prevFetch;
  }
});

test('provider-specific auth headers and customHeaders work accurately across protocols', () => {
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = createMemoryStorage();

  try {
    const provider = new AIProvider();

    const anthropicHeaders = provider._buildHeadersFor('anthropic', 'sk-ant-test', 'anthropic-messages');
    assert.equal(anthropicHeaders['x-api-key'], 'sk-ant-test');
    assert.equal(anthropicHeaders['anthropic-version'], '2023-06-01');
    assert.equal(anthropicHeaders['anthropic-dangerous-direct-browser-access'], 'true');

    provider.updateProvider('azure-openai', {
      baseUrl: 'https://my-res.openai.azure.com/openai/v1',
    });
    const azureHeaders = provider._buildHeadersFor('azure-openai', 'az-secret-123', 'openai-chat');
    assert.equal(azureHeaders['api-key'], 'az-secret-123');
    assert.equal(azureHeaders.Authorization, 'Bearer az-secret-123');

    const copilotHeaders = provider._buildHeadersFor('github-copilot', 'ghu_test', 'openai-chat');
    assert.equal(copilotHeaders.Authorization, 'Bearer ghu_test');
    assert.ok(copilotHeaders['Editor-Version']);
    assert.ok(copilotHeaders['Copilot-Integration-Id']);

    provider.updateProvider('openrouter', {
      customHeaders: { 'X-Custom-Org': 'webforge-qa' },
    });
    const openrouterHeaders = provider._buildHeadersFor('openrouter', 'sk-or-test', 'openai-chat');
    assert.equal(openrouterHeaders.Authorization, 'Bearer sk-or-test');
    assert.equal(openrouterHeaders['X-Title'], 'WebForge Studio');
    assert.equal(openrouterHeaders['X-Custom-Org'], 'webforge-qa');
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test('timeout error names the active provider instead of hardcoding Strata', async () => {
  const prevStorage = globalThis.localStorage;
  const prevFetch = globalThis.fetch;
  globalThis.localStorage = createMemoryStorage();
  globalThis.fetch = async () => {
    const err = new Error('The operation was aborted.');
    err.name = 'AbortError';
    throw err;
  };

  try {
    const provider = new AIProvider();
    provider.updateProvider('deepseek', { apiKey: 'sk-deepseek-test', useProxy: 'direct' });
    await assert.rejects(
      () => provider.fetchModelsForProvider('deepseek'),
      (err) => {
        assert.match(err.message, /DeepSeek/i);
        assert.doesNotMatch(err.message, /Strata/i);
        return true;
      }
    );
  } finally {
    globalThis.localStorage = prevStorage;
    globalThis.fetch = prevFetch;
  }
});

test('customHeaders persist across save/load while fresh preset metadata hydrates cleanly', () => {
  const prevStorage = globalThis.localStorage;
  const mem = createMemoryStorage();
  globalThis.localStorage = mem;

  try {
    const first = new AIProvider();
    first.updateProvider('openai', {
      apiKey: 'sk-persist-123',
      customHeaders: { 'OpenAI-Organization': 'org-test-42' },
    });
    first.save();

    const reloaded = new AIProvider();
    const openaiCfg = reloaded.getProviderConfig('openai');
    assert.equal(openaiCfg.apiKey, 'sk-persist-123');
    assert.deepEqual(openaiCfg.customHeaders, { 'OpenAI-Organization': 'org-test-42' });
    assert.equal(openaiCfg.apiKeyUrl, PROVIDER_PRESETS.openai.apiKeyUrl);

    const all = reloaded.getAllProviders();
    const minimax = all.find((p) => p.id === 'minimax');
    assert.ok(minimax);
    assert.equal(minimax.apiKeyUrl, PROVIDER_PRESETS.minimax.apiKeyUrl);
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test('renderComposerConnectBanner renders Get API key link only for key-requiring providers', () => {
  const cloudReadiness = inspectProviderReadiness(
    { type: 'openrouter', apiKey: '', model: '' },
    PROVIDER_PRESETS
  );
  const cloudHtml = renderComposerConnectBanner(cloudReadiness);
  assert.match(cloudHtml, /data-composer-connect="get-key"/);
  assert.match(cloudHtml, /href="https:\/\/openrouter\.ai\/keys"/);
  assert.match(cloudHtml, /rel="noopener noreferrer"/);

  const localReadiness = inspectProviderReadiness(
    { type: 'ollama', apiKey: '', model: '' },
    PROVIDER_PRESETS
  );
  const localHtml = renderComposerConnectBanner(localReadiness);
  assert.doesNotMatch(localHtml, /data-composer-connect="get-key"/);
});

test('every built-in provider has a valid, safe official SVG or PNG logo asset on disk', () => {
  const builtIns = Object.entries(PROVIDER_PRESETS).filter(([id]) => id !== 'custom');
  assert.equal(builtIns.length, 63, `Expected 63 built-in providers, got ${builtIns.length}`);

  const assertAssetValid = (relUrl, label) => {
    assert.ok(relUrl.startsWith('/assets/providers/'), `${label} must live under /assets/providers/: ${relUrl}`);
    const fullPath = path.resolve(relUrl.slice(1));
    assert.equal(fs.existsSync(fullPath), true, `${label} missing on disk: ${fullPath}`);
    const buf = fs.readFileSync(fullPath);
    assert.ok(buf.length >= 150, `${label} suspiciously small (${buf.length} bytes)`);
    if (relUrl.endsWith('.png')) {
      assert.equal(buf[0], 0x89, `${label} invalid PNG signature`);
      assert.equal(buf[1], 0x50, `${label} invalid PNG signature`);
      assert.equal(buf[2], 0x4e, `${label} invalid PNG signature`);
      assert.equal(buf[3], 0x47, `${label} invalid PNG signature`);
    } else {
      assert.ok(relUrl.endsWith('.svg'), `${label} must be .svg or .png`);
      const text = buf.toString('utf8');
      assert.match(text, /<svg\b/i, `${label} missing <svg>`);
      assert.match(text, /viewBox=/i, `${label} missing viewBox`);
      assert.equal(/<script\b|\bon\w+\s*=|javascript:/i.test(text), false, `${label} contains unsafe SVG markup`);
    }
  };

  for (const [id, preset] of builtIns) {
    assert.ok(preset.logoUrl, `${id} missing logoUrl`);
    assertAssetValid(preset.logoUrl, `${id} primary logo`);
    if (preset.logoDarkUrl) {
      assertAssetValid(preset.logoDarkUrl, `${id} dark logo`);
    }
    const status = deriveProviderStatusSnapshot({ type: id, preset }, PROVIDER_PRESETS);
    assert.equal(status.logoUrl, preset.logoUrl, `${id} status.logoUrl mismatch`);
  }

  assert.equal(PROVIDER_PRESETS.custom.logoUrl, '', 'custom provider should use clean monogram fallback');
});
