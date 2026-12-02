import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isHostedCloudEnv,
  validateProxyTargetUrl,
  sanitizeProxyForwardHeaders,
  extractFetchErrorDetails,
  fetchUpstreamWithRetry,
  formatProxyFailureMessage,
} from '../tools/provider-proxy.mjs';

import {
  AIProvider,
  PROVIDER_PRESETS,
  resolveProviderEndpoint,
  normalizeProviderBaseUrl,
  formatProviderHttpError,
  isLocalOrPrivateUrl,
  isCloudPreviewOrigin,
} from '../js/modules/providers.mjs';

test('validateProxyTargetUrl blocks metadata endpoints and hosted private IPs while allowing Cloudflare tunnels', () => {
  const meta = validateProxyTargetUrl('http://169.254.169.254/latest/meta-data', { hostedEnv: false });
  assert.equal(meta.ok, false);
  assert.equal(meta.status, 403);
  assert.equal(meta.code, 'METADATA_BLOCKED');

  const linkLocalStrata = validateProxyTargetUrl('http://169.254.83.107:9880/v1/models', { hostedEnv: true });
  assert.equal(linkLocalStrata.ok, false);
  assert.equal(linkLocalStrata.status, 403);
  assert.match(linkLocalStrata.error, /Cloudflare Tunnel/i);

  const localInCloud = validateProxyTargetUrl('http://127.0.0.1:9880/v1/models', { hostedEnv: true });
  assert.equal(localInCloud.ok, false);
  assert.equal(localInCloud.status, 403);
  assert.equal(localInCloud.code, 'LOCAL_HOST_UNREACHABLE_FROM_CLOUD');

  const localOnPc = validateProxyTargetUrl('http://127.0.0.1:9880/v1/models', { hostedEnv: false });
  assert.equal(localOnPc.ok, true);

  const tunnel = validateProxyTargetUrl('https://marco-clinic-finds-legendary.trycloudflare.com/v1/models', { hostedEnv: true });
  assert.equal(tunnel.ok, true);

  const badProto = validateProxyTargetUrl('file:///etc/passwd', { hostedEnv: false });
  assert.equal(badProto.ok, false);
  assert.equal(badProto.status, 400);

  const credsInUrl = validateProxyTargetUrl('https://user:pass@example.com/v1/models', { hostedEnv: true });
  assert.equal(credsInUrl.ok, false);
  assert.equal(credsInUrl.code, 'INVALID_CREDENTIALS_IN_URL');
});

test('isHostedCloudEnv detects Cloud Run unless explicitly overridden for local proxy', () => {
  assert.equal(isHostedCloudEnv({ K_SERVICE: 'webforge' }), true);
  assert.equal(isHostedCloudEnv({ K_SERVICE: 'webforge', WEBFORGE_ALLOW_LOCAL_PROXY: '1' }), false);
  assert.equal(isHostedCloudEnv({}), false);
});

test('sanitizeProxyForwardHeaders strips Content-Type on GET and forbidden hop-by-hop headers', () => {
  const getHeaders = sanitizeProxyForwardHeaders(
    {
      'Content-Type': 'application/json',
      Authorization: 'Bearer secret-key',
      Host: 'evil.example',
      Origin: 'https://ais-dev.run.app',
    },
    'GET'
  );
  assert.equal('Content-Type' in getHeaders, false);
  assert.equal('Host' in getHeaders, false);
  assert.equal('Origin' in getHeaders, false);
  assert.equal(getHeaders.Authorization, 'Bearer secret-key');
  assert.ok(getHeaders.Accept);

  const postHeaders = sanitizeProxyForwardHeaders(
    {
      'Content-Type': 'application/json',
      Authorization: 'Bearer secret-key',
    },
    'POST'
  );
  assert.equal(postHeaders['Content-Type'], 'application/json');
});

test('fetchUpstreamWithRetry retries transient DNS/502 tunnel errors and surfaces actionable ENOTFOUND cause', async () => {
  let calls = 0;
  const flakyFetch = async () => {
    calls += 1;
    if (calls === 1) {
      const e = new TypeError('fetch failed');
      e.cause = Object.assign(new Error('getaddrinfo ENOTFOUND demo.trycloudflare.com'), { code: 'ENOTFOUND' });
      throw e;
    }
    if (calls === 2) {
      return new Response('Bad Gateway', { status: 502 });
    }
    return new Response(JSON.stringify({ data: [{ id: 'gyro-gyro-s' }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const { response, attempts } = await fetchUpstreamWithRetry(
    new URL('https://demo.trycloudflare.com/v1/models'),
    { method: 'GET' },
    { maxAttempts: 3, baseDelayMs: 1, fetchImpl: flakyFetch, sleepImpl: async () => {} }
  );
  assert.equal(response.status, 200);
  assert.equal(attempts, 3);

  // Exhausted ENOTFOUND produces clear diagnostic instead of opaque "fetch failed"
  const alwaysDnsErr = async () => {
    const e = new TypeError('fetch failed');
    e.cause = Object.assign(new Error('getaddrinfo ENOTFOUND dead.trycloudflare.com'), { code: 'ENOTFOUND' });
    throw e;
  };
  await assert.rejects(
    () =>
      fetchUpstreamWithRetry(
        new URL('https://dead.trycloudflare.com/v1/models'),
        { method: 'GET' },
        { maxAttempts: 2, baseDelayMs: 1, fetchImpl: alwaysDnsErr, sleepImpl: async () => {} }
      ),
    (err) => {
      assert.equal(err.code, 'ENOTFOUND');
      assert.match(err.message, /Cloudflare Tunnel DNS not found/i);
      return true;
    }
  );
});

test('extractFetchErrorDetails and formatProxyFailureMessage extract nested causes', () => {
  const err = new TypeError('fetch failed');
  err.cause = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:9880'), { code: 'ECONNREFUSED' });
  const details = extractFetchErrorDetails(err);
  assert.equal(details.code, 'ECONNREFUSED');
  assert.equal(details.retryable, false);
  const msg = formatProxyFailureMessage(new URL('http://127.0.0.1:9880/v1/models'), details);
  assert.match(msg, /Connection refused \(ECONNREFUSED\)/i);
});

test('Strata preset defaults to port 9880 and normalizes bare Cloudflare Tunnel URLs', () => {
  assert.equal(PROVIDER_PRESETS.strata.baseUrl, 'http://127.0.0.1:9880/v1');
  assert.ok(PROVIDER_PRESETS.strata.endpointPresets.some((p) => p.url.includes(':9880/v1')));

  assert.equal(
    normalizeProviderBaseUrl('https://marco-clinic-finds-legendary.trycloudflare.com', { providerId: 'strata' }),
    'https://marco-clinic-finds-legendary.trycloudflare.com/v1'
  );
  assert.equal(
    normalizeProviderBaseUrl('https://marco-clinic-finds-legendary.trycloudflare.com/v1/chat/completions', { providerId: 'strata' }),
    'https://marco-clinic-finds-legendary.trycloudflare.com/v1'
  );
  assert.equal(
    resolveProviderEndpoint('https://marco-clinic-finds-legendary.trycloudflare.com', 'openai-chat', 'models', '/models', 'strata'),
    'https://marco-clinic-finds-legendary.trycloudflare.com/v1/models'
  );
});

test('AIProvider omits Content-Type on GET and omits anthropic-dangerous-direct-browser-access for Strata', () => {
  const provider = new AIProvider();
  const getHeaders = provider._buildHeadersFor('strata', 'my-strata-key', 'openai-chat', { method: 'GET' });
  assert.equal('Content-Type' in getHeaders, false);
  assert.equal(getHeaders.Authorization, 'Bearer my-strata-key');

  const strataAnthropicHeaders = provider._buildHeadersFor('strata', 'my-strata-key', 'anthropic-messages', { method: 'POST' });
  assert.equal(strataAnthropicHeaders['x-api-key'], 'my-strata-key');
  assert.equal('anthropic-dangerous-direct-browser-access' in strataAnthropicHeaders, false);

  const cloudAnthropicHeaders = provider._buildHeadersFor('anthropic', 'sk-ant-123', 'anthropic-messages', { method: 'POST' });
  assert.equal(cloudAnthropicHeaders['anthropic-dangerous-direct-browser-access'], 'true');
});

test('formatProviderHttpError, isLocalOrPrivateUrl, and isCloudPreviewOrigin produce actionable messages', () => {
  const err401 = formatProviderHttpError(401, '{"error":"Invalid API key"}', {
    providerId: 'strata',
    url: 'https://demo.trycloudflare.com/v1/models',
  });
  assert.match(err401, /Invalid Strata API key/i);

  const errLocal = formatProviderHttpError(
    403,
    JSON.stringify({ code: 'LOCAL_HOST_UNREACHABLE_FROM_CLOUD', error: 'Cloud preview cannot reach local address' }),
    { providerId: 'strata', url: 'http://127.0.0.1:9880/v1/models' }
  );
  assert.match(errLocal, /Cloud preview cannot reach local address/i);

  assert.equal(isLocalOrPrivateUrl('http://127.0.0.1:9880/v1'), true);
  assert.equal(isLocalOrPrivateUrl('http://169.254.83.107:9880/v1'), true);
  assert.equal(isLocalOrPrivateUrl('https://demo.trycloudflare.com/v1'), false);

  assert.equal(isCloudPreviewOrigin({ protocol: 'https:', hostname: 'ais-dev-abc.asia-southeast1.run.app' }), true);
  assert.equal(isCloudPreviewOrigin({ protocol: 'http:', hostname: 'localhost' }), false);
});
