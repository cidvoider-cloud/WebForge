/**
 * Hardened Provider Proxy helpers for WebForge Studio.
 * Handles URL validation (SSRF/metadata protection), header sanitization,
 * IPv4-first friendly transient retry logic (Cloudflare Quick Tunnels),
 * and structured error diagnostics.
 */

const RETRYABLE_ERROR_CODES = new Set([
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_SOCKET',
  'UND_ERR_BODY_TIMEOUT',
]);

const RETRYABLE_UPSTREAM_STATUSES = new Set([502, 503, 504, 520, 521, 522, 523, 524]);

const FORBIDDEN_FORWARD_HEADERS = new Set([
  'host',
  'origin',
  'referer',
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-length',
]);

export function isHostedCloudEnv(env = process.env) {
  if (!env || typeof env !== 'object') return false;
  if (env.WEBFORGE_ALLOW_LOCAL_PROXY === '1') return false;
  return Boolean(
    env.K_SERVICE ||
    env.CLOUD_RUN_JOB ||
    env.GOOGLE_CLOUD_PROJECT ||
    env.GCLOUD_PROJECT ||
    env.RENDER ||
    env.VERCEL ||
    env.FLY_APP_NAME ||
    env.RAILWAY_ENVIRONMENT
  );
}

function normalizeHost(hostname) {
  return String(hostname || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '');
}

export function isMetadataHost(hostname) {
  const h = normalizeHost(hostname);
  if (!h) return true;
  if (
    h === '169.254.169.254' ||
    h.startsWith('169.254.') ||
    h.startsWith('::ffff:169.254.') ||
    h === 'metadata.google.internal' ||
    h === 'metadata.goog' ||
    h === 'metadata' ||
    h === 'fd00:ec2::254' ||
    h === '100.100.100.200'
  ) {
    return true;
  }
  return false;
}

export function isPrivateOrLoopbackHost(hostname) {
  const h = normalizeHost(hostname);
  if (!h) return true;
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h === '0.0.0.0' ||
    h === '::' ||
    h === '::1' ||
    h === '::ffff:127.0.0.1' ||
    h.startsWith('127.') ||
    h.startsWith('::ffff:127.') ||
    h.startsWith('10.') ||
    h.startsWith('::ffff:10.') ||
    h.startsWith('192.168.') ||
    h.startsWith('::ffff:192.168.') ||
    h.startsWith('169.254.') ||
    h.startsWith('::ffff:169.254.') ||
    h.startsWith('fe80:') ||
    h.startsWith('fc') ||
    h.startsWith('fd')
  ) {
    return true;
  }
  const rfc172 = h.match(/^(?:::ffff:)?172\.(\d{1,3})\./);
  if (rfc172) {
    const secondOctet = Number(rfc172[1]);
    if (secondOctet >= 16 && secondOctet <= 31) return true;
  }
  return false;
}

export function validateProxyTargetUrl(targetUrlStr, { hostedEnv = isHostedCloudEnv() } = {}) {
  const raw = String(targetUrlStr || '').trim();
  if (!raw) {
    return { ok: false, status: 400, code: 'INVALID_URL', error: 'Missing targetUrl' };
  }

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, status: 400, code: 'INVALID_URL', error: 'Invalid targetUrl' };
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_PROTOCOL',
      error: 'Only http:// and https:// endpoints are allowed',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_CREDENTIALS_IN_URL',
      error: 'Credentials in URL are not allowed; send API keys in headers instead',
    };
  }

  if (isMetadataHost(parsed.hostname)) {
    return {
      ok: false,
      status: 403,
      code: 'METADATA_BLOCKED',
      error:
        'Link-local addresses (169.254.x.x) cannot be proxied. If connecting to Strata from cloud preview, enable Cloudflare Tunnel in Strata → Serving and paste the https://....trycloudflare.com/v1 URL.',
    };
  }

  if (hostedEnv && isPrivateOrLoopbackHost(parsed.hostname)) {
    return {
      ok: false,
      status: 403,
      code: 'LOCAL_HOST_UNREACHABLE_FROM_CLOUD',
      error: `Cloud preview cannot reach local address (${parsed.hostname}). Enable Cloudflare Tunnel in Strata → Serving and paste the https://....trycloudflare.com/v1 URL instead.`,
    };
  }

  return { ok: true, url: parsed };
}

export function sanitizeProxyForwardHeaders(headers, method = 'GET') {
  const fwd = {};
  const upperMethod = String(method || 'GET').toUpperCase();
  const isBodyless = upperMethod === 'GET' || upperMethod === 'HEAD';

  if (headers && typeof headers === 'object') {
    for (const [key, value] of Object.entries(headers)) {
      const lower = String(key || '').toLowerCase().trim();
      if (!lower || FORBIDDEN_FORWARD_HEADERS.has(lower)) continue;
      if (isBodyless && lower === 'content-type') continue;
      if (typeof value === 'string' && value.length <= 8192) {
        fwd[key] = value;
      }
    }
  }

  if (!Object.keys(fwd).some((k) => k.toLowerCase() === 'accept')) {
    fwd.Accept = 'application/json, text/event-stream;q=0.9, */*;q=0.8';
  }
  return fwd;
}

export function extractFetchErrorDetails(err) {
  const cause = err?.cause && typeof err.cause === 'object' ? err.cause : null;
  const nestedCause = cause?.cause && typeof cause.cause === 'object' ? cause.cause : null;
  const code = String(
    cause?.code || nestedCause?.code || err?.code || (err?.name === 'TimeoutError' ? 'ETIMEDOUT' : '')
  ).trim();
  const rawMessage = String(cause?.message || nestedCause?.message || err?.message || 'Connection failed').trim();

  const retryable =
    RETRYABLE_ERROR_CODES.has(code) ||
    /EAI_AGAIN|ENOTFOUND|ECONNRESET|ETIMEDOUT|socket hang up|other side closed|UND_ERR_/i.test(rawMessage);

  return {
    code: code || 'FETCH_FAILED',
    message: rawMessage,
    retryable,
  };
}

export function isRetryableUpstreamStatus(status, method = 'GET') {
  const code = Number(status);
  if (!RETRYABLE_UPSTREAM_STATUSES.has(code)) return false;
  const upper = String(method || 'GET').toUpperCase();
  // Always retry transient Cloudflare/gateway errors on GET/HEAD, and 502/503/521-524 on POST before stream starts
  return upper === 'GET' || upper === 'HEAD' || code === 502 || code === 503 || code >= 520;
}

export function formatProxyFailureMessage(targetUrl, details = {}) {
  const origin = targetUrl?.origin || String(targetUrl || '');
  const hostname = String(targetUrl?.hostname || '').toLowerCase();
  const isTryCloudflare = hostname.endsWith('.trycloudflare.com');
  const code = String(details.code || '').toUpperCase();
  const detail = String(details.message || '').trim();

  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    if (isTryCloudflare) {
      return `Cloudflare Tunnel DNS not found (${code}) for ${origin}. Confirm the tunnel is active in Strata → Serving or wait ~10s for DNS propagation and click Check again.`;
    }
    return `Host could not be resolved (${code}) for ${origin}. Verify the API host URL is spelled correctly.`;
  }

  if (code === 'ECONNREFUSED') {
    return `Connection refused (${code}) by ${origin}. Ensure the server is running and listening on that port.`;
  }

  if (code === 'ETIMEDOUT' || code === 'UND_ERR_CONNECT_TIMEOUT' || code === 'UND_ERR_HEADERS_TIMEOUT') {
    if (isTryCloudflare) {
      return `Timed out reaching Cloudflare Tunnel ${origin} (${code}). Confirm Strata shows "API listening · Model ready" and try again.`;
    }
    return `Timed out connecting to ${origin} (${code}).`;
  }

  if (code.startsWith('CERT_') || code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' || code === 'DEPTH_ZERO_SELF_SIGNED_CERT') {
    return `TLS certificate error (${code}) reaching ${origin}.`;
  }

  const suffix = code && code !== 'FETCH_FAILED'
    ? `${code}${detail && detail !== 'fetch failed' ? ` (${detail})` : ''}`
    : detail || 'Connection failed';
  return `Proxy could not reach ${origin}: ${suffix}`;
}

function defaultSleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const abortErr = new Error('Aborted');
      abortErr.name = 'AbortError';
      return reject(abortErr);
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      const abortErr = new Error('Aborted');
      abortErr.name = 'AbortError';
      reject(abortErr);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function fetchUpstreamWithRetry(
  targetUrl,
  fetchOpts = {},
  {
    maxAttempts = 3,
    baseDelayMs = 350,
    connectTimeoutMs = 15000,
    fetchImpl = globalThis.fetch,
    sleepImpl = defaultSleep,
  } = {}
) {
  const attemptsLimit = Math.max(1, Math.min(4, Number(maxAttempts) || 3));
  const method = String(fetchOpts.method || 'GET').toUpperCase();
  const externalSignal = fetchOpts.signal || null;

  let lastResponse = null;
  let lastError = null;
  let attempts = 0;

  for (let attempt = 1; attempt <= attemptsLimit; attempt++) {
    attempts = attempt;
    if (externalSignal?.aborted) {
      const abortErr = new Error('Aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    }

    const attemptCtrl = new AbortController();
    const onExternalAbort = () => attemptCtrl.abort();
    if (externalSignal) {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
    // Only enforce short per-attempt connect/header timeout for GET/HEAD model checks;
    // streaming POST generations can take longer to emit first token on 70B+ local models.
    const timeoutHandle =
      method === 'GET' || method === 'HEAD'
        ? setTimeout(() => attemptCtrl.abort(new DOMException('Upstream connect timeout', 'TimeoutError')), connectTimeoutMs)
        : null;

    try {
      const res = await fetchImpl(String(targetUrl), {
        ...fetchOpts,
        signal: attemptCtrl.signal,
      });

      if (timeoutHandle) clearTimeout(timeoutHandle);
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);

      if (attempt < attemptsLimit && isRetryableUpstreamStatus(res.status, method)) {
        // Drain body quietly before retrying
        await res.arrayBuffer().catch(() => {});
        lastResponse = res;
        await sleepImpl(baseDelayMs * attempt, externalSignal);
        continue;
      }

      return { response: res, attempts };
    } catch (err) {
      if (timeoutHandle) clearTimeout(timeoutHandle);
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);

      if (externalSignal?.aborted) {
        const abortErr = new Error('Aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }

      const details = extractFetchErrorDetails(
        attemptCtrl.signal.reason?.name === 'TimeoutError' ? attemptCtrl.signal.reason : err
      );
      lastError = details;

      if (attempt < attemptsLimit && details.retryable) {
        await sleepImpl(baseDelayMs * attempt, externalSignal);
        continue;
      }

      const finalErr = new Error(formatProxyFailureMessage(targetUrl, details));
      finalErr.code = details.code;
      finalErr.detail = details.message;
      finalErr.attempts = attempts;
      throw finalErr;
    }
  }

  if (lastResponse) {
    return { response: lastResponse, attempts };
  }
  const fallbackErr = new Error(formatProxyFailureMessage(targetUrl, lastError || {}));
  fallbackErr.code = lastError?.code || 'FETCH_FAILED';
  fallbackErr.detail = lastError?.message || 'Connection failed';
  fallbackErr.attempts = attempts;
  throw fallbackErr;
}
