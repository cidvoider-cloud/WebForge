/**
 * WebForge Studio — Real Multi-Engine Web Search & GitHub Skill Discovery
 * Zero external dependencies; uses Node.js built-in fetch().
 *
 * Strategy:
 * 1. Optional Commercial API Key (when configured in Settings -> Agent or server env):
 *    - Tavily Search API (`https://api.tavily.com/search`)
 *    - Brave Search API (`https://api.search.brave.com/res/v1/web/search`)
 *    - Serper Google Search API (`https://google.serper.dev/search`)
 * 2. Free Keyless General-Web Cascade (real web pages — no Wikipedia-only fallback):
 *    - DuckDuckGo HTML / Lite (with explicit bot-challenge detection)
 *    - Bing Web RSS & Bing Web HTML
 *    - Brave Web Search HTML
 *    - Public SearXNG JSON instances
 *    - MDN Web Docs (enrichment for web dev API queries only)
 */

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';
const APP_UA = 'WebForgeStudio/2.1 (+https://github.com/webforge)';

export const ALLOWED_SEARCH_PROVIDERS = Object.freeze(['free', 'tavily', 'brave', 'serper']);

const PUBLIC_SEARXNG_INSTANCES = Object.freeze([
  'https://search.sapti.me',
  'https://searx.be',
  'https://priv.au',
]);

export function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

export function isValidHttpUrl(rawUrl = '') {
  try {
    const u = new URL(String(rawUrl || '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function unwrapDuckDuckGoUrl(rawHref = '') {
  const href = String(rawHref || '').trim();
  if (!href) return '';
  try {
    const normalized = href.startsWith('//') ? `https:${href}` : href.startsWith('/') ? `https://duckduckgo.com${href}` : href;
    const u = new URL(normalized);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    const uddg = u.searchParams.get('uddg');
    if (uddg) {
      const decoded = decodeURIComponent(uddg);
      const target = new URL(decoded);
      return target.protocol === 'https:' || target.protocol === 'http:' ? target.toString() : '';
    }
    return u.toString();
  } catch {
    return '';
  }
}

export function isDuckDuckGoBotChallenge(html = '') {
  const text = String(html || '');
  return /anomaly-modal|bots use duckduckgo|challenge-form|please complete the following challenge|cc=botnet/i.test(text);
}

export function parseDuckDuckGoHtml(html = '', limit = 8) {
  if (isDuckDuckGoBotChallenge(html)) return [];
  const results = [];
  const blockRegex = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|span)>)?/gi;
  let match;
  while ((match = blockRegex.exec(html)) !== null && results.length < limit) {
    const url = unwrapDuckDuckGoUrl(match[1]);
    const title = decodeHtmlEntities(match[2]);
    const snippet = decodeHtmlEntities(match[3] || '');
    if (title && /^https?:\/\//i.test(url) && !/duckduckgo\.com\/y\.js/i.test(url)) {
      results.push({ title, url, snippet, source: 'DuckDuckGo' });
    }
  }
  return results;
}

export function parseDuckDuckGoLite(html = '', limit = 8) {
  if (isDuckDuckGoBotChallenge(html)) return [];
  const results = [];
  const linkRegex = /<a[^>]*class=['"][^'"]*result-link[^'"]*['"][^>]*href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRegex = /<td[^>]*class=['"][^'"]*result-snippet[^'"]*['"][^>]*>([\s\S]*?)<\/td>/gi;
  const links = [];
  const snippets = [];
  let m;
  while ((m = linkRegex.exec(html)) !== null) {
    links.push({ url: unwrapDuckDuckGoUrl(m[1]), title: decodeHtmlEntities(m[2]) });
  }
  while ((m = snippetRegex.exec(html)) !== null) {
    snippets.push(decodeHtmlEntities(m[1]));
  }
  for (let i = 0; i < links.length && results.length < limit; i++) {
    const { title, url } = links[i];
    if (title && /^https?:\/\//i.test(url)) {
      results.push({ title, url, snippet: snippets[i] || '', source: 'DuckDuckGo Lite' });
    }
  }
  return results;
}

export function parseBingRss(xml = '', limit = 8) {
  const results = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/gi;
  let match;
  while ((match = itemRe.exec(String(xml || ''))) !== null && results.length < limit) {
    const block = match[1];
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
    const descMatch = block.match(/<description>([\s\S]*?)<\/description>/i);
    const title = decodeHtmlEntities(titleMatch?.[1] || '');
    const url = decodeHtmlEntities(linkMatch?.[1] || '').trim();
    const snippet = decodeHtmlEntities(descMatch?.[1] || '');
    if (title && isValidHttpUrl(url) && !/bing\.com\/ck\/a/i.test(url)) {
      results.push({ title, url, snippet, source: 'Bing Web' });
    }
  }
  return results;
}

export function parseBingHtml(html = '', limit = 8) {
  const results = [];
  const blockRe = /<li[^>]*class="[^"]*\bb_algo\b[^"]*"[^>]*>([\s\S]*?)<\/li>/gi;
  let match;
  while ((match = blockRe.exec(String(html || ''))) !== null && results.length < limit) {
    const block = match[1];
    const linkMatch = block.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!linkMatch) continue;
    const rawUrl = decodeHtmlEntities(linkMatch[1]);
    const title = decodeHtmlEntities(linkMatch[2]);
    const snippetMatch =
      block.match(/<p[^>]*class="[^"]*b_lineclamp[^"]*"[^>]*>([\s\S]*?)<\/p>/i) ||
      block.match(/<div[^>]*class="[^"]*b_caption[^"]*"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i);
    const snippet = decodeHtmlEntities(snippetMatch?.[1] || '');
    if (title && isValidHttpUrl(rawUrl) && !/bing\.com\/ck\/a/i.test(rawUrl)) {
      results.push({ title, url: rawUrl, snippet, source: 'Bing Web' });
    }
  }
  return results;
}

export function parseBraveHtml(html = '', limit = 8) {
  const results = [];
  const text = String(html || '');
  const snippetRe = /<div[^>]*data-type="web"[^>]*>([\s\S]*?)(?=<div[^>]*data-type="web"|<footer|$)/gi;
  let match;
  while ((match = snippetRe.exec(text)) !== null && results.length < limit) {
    const block = match[1];
    const anchor = block.match(/<a[^>]*href="(https?:\/\/[^"]+)"[^>]*>[\s\S]*?<(?:div|span)[^>]*class="[^"]*title[^"]*"[^>]*>([\s\S]*?)<\/(?:div|span)>/i) ||
      block.match(/<a[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!anchor) continue;
    const url = decodeHtmlEntities(anchor[1]);
    const title = decodeHtmlEntities(anchor[2]);
    const descMatch = block.match(/<(?:div|p)[^>]*class="[^"]*(?:snippet-description|generic-snippet|content)[^"]*"[^>]*>([\s\S]*?)<\/(?:div|p)>/i);
    const snippet = decodeHtmlEntities(descMatch?.[1] || '');
    if (title && isValidHttpUrl(url) && !/search\.brave\.com/i.test(url)) {
      results.push({ title, url, snippet, source: 'Brave Web' });
    }
  }
  return results;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function searchTavilyApi(query, apiKey, limit = 6) {
  const res = await fetchWithTimeout(
    'https://api.tavily.com/search',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        max_results: limit,
        search_depth: 'basic',
        include_answer: false,
      }),
    },
    7000
  );
  if (!res.ok) {
    throw new Error(`Tavily Search API returned HTTP ${res.status}`);
  }
  const data = await res.json();
  const list = Array.isArray(data.results) ? data.results : [];
  return list
    .filter((r) => r?.title && isValidHttpUrl(r?.url))
    .map((r) => ({
      title: decodeHtmlEntities(r.title),
      url: String(r.url).trim(),
      snippet: decodeHtmlEntities(r.content || r.snippet || '').slice(0, 320),
      source: 'Tavily Web',
    }));
}

async function searchBraveApi(query, apiKey, limit = 6) {
  const res = await fetchWithTimeout(
    `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${encodeURIComponent(limit)}`,
    {
      headers: {
        Accept: 'application/json',
        'X-Subscription-Token': apiKey,
      },
    },
    7000
  );
  if (!res.ok) {
    throw new Error(`Brave Search API returned HTTP ${res.status}`);
  }
  const data = await res.json();
  const list = Array.isArray(data.web?.results) ? data.web.results : [];
  return list
    .filter((r) => r?.title && isValidHttpUrl(r?.url))
    .map((r) => ({
      title: decodeHtmlEntities(r.title),
      url: String(r.url).trim(),
      snippet: decodeHtmlEntities(r.description || '').slice(0, 320),
      source: 'Brave Search API',
    }));
}

async function searchSerperApi(query, apiKey, limit = 6) {
  const res = await fetchWithTimeout(
    'https://google.serper.dev/search',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-API-KEY': apiKey,
      },
      body: JSON.stringify({ q: query, num: limit }),
    },
    7000
  );
  if (!res.ok) {
    throw new Error(`Serper API returned HTTP ${res.status}`);
  }
  const data = await res.json();
  const list = Array.isArray(data.organic) ? data.organic : [];
  return list
    .filter((r) => r?.title && isValidHttpUrl(r?.link))
    .map((r) => ({
      title: decodeHtmlEntities(r.title),
      url: String(r.link).trim(),
      snippet: decodeHtmlEntities(r.snippet || '').slice(0, 320),
      source: 'Google (Serper)',
    }));
}

async function searchBingWeb(query, limit) {
  // 1) Bing RSS web feed — clean structured general web results across residential & cloud IPs
  try {
    const rssRes = await fetchWithTimeout(
      `https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss&setlang=en-US`,
      {
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'application/rss+xml, application/xml, text/xml, */*',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      },
      5500
    );
    if (rssRes.ok) {
      const xml = await rssRes.text();
      const parsed = parseBingRss(xml, limit);
      if (parsed.length) return { engine: 'Bing Web', results: parsed };
    }
  } catch {
    // Fall through to Bing HTML
  }

  // 2) Bing Web HTML
  try {
    const htmlRes = await fetchWithTimeout(
      `https://www.bing.com/search?q=${encodeURIComponent(query)}&setlang=en-US`,
      {
        headers: {
          'User-Agent': BROWSER_UA,
          'Accept-Language': 'en-US,en;q=0.9',
        },
      },
      5500
    );
    if (htmlRes.ok) {
      const html = await htmlRes.text();
      const parsed = parseBingHtml(html, limit);
      if (parsed.length) return { engine: 'Bing Web', results: parsed };
    }
  } catch {
    // Fall through
  }

  return { engine: null, results: [] };
}

async function searchDuckDuckGo(query, limit) {
  // Try HTML endpoint first, then Lite endpoint (skipping bot challenge responses)
  try {
    const res = await fetchWithTimeout('https://html.duckduckgo.com/html/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': BROWSER_UA,
        'Accept-Language': 'en-US,en;q=0.9',
      },
      body: new URLSearchParams({ q: query }).toString(),
    }, 5000);
    if (res.status === 200) {
      const html = await res.text();
      const parsed = parseDuckDuckGoHtml(html, limit);
      if (parsed.length) return { engine: 'DuckDuckGo', results: parsed };
    }
  } catch {
    // Fall through to Lite
  }

  try {
    const res = await fetchWithTimeout('https://lite.duckduckgo.com/lite/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': BROWSER_UA,
        'Accept-Language': 'en-US,en;q=0.9',
      },
      body: new URLSearchParams({ q: query }).toString(),
    }, 5000);
    if (res.status === 200) {
      const html = await res.text();
      const parsed = parseDuckDuckGoLite(html, limit);
      if (parsed.length) return { engine: 'DuckDuckGo Lite', results: parsed };
    }
  } catch {
    // Fall through
  }

  return { engine: null, results: [] };
}

async function searchBraveWeb(query, limit) {
  try {
    const res = await fetchWithTimeout(
      `https://search.brave.com/search?q=${encodeURIComponent(query)}&source=web`,
      {
        headers: {
          'User-Agent': BROWSER_UA,
          'Accept-Language': 'en-US,en;q=0.9',
        },
      },
      5500
    );
    if (res.ok) {
      const html = await res.text();
      const parsed = parseBraveHtml(html, limit);
      if (parsed.length) return { engine: 'Brave Web', results: parsed };
    }
  } catch {
    // Fall through
  }
  return { engine: null, results: [] };
}

async function searchSearxng(query, limit) {
  for (const base of PUBLIC_SEARXNG_INSTANCES) {
    try {
      const res = await fetchWithTimeout(
        `${base}/search?q=${encodeURIComponent(query)}&format=json&language=en`,
        {
          headers: {
            'User-Agent': APP_UA,
            Accept: 'application/json',
          },
        },
        3800
      );
      if (!res.ok) continue;
      const data = await res.json();
      const list = (Array.isArray(data.results) ? data.results : [])
        .filter((r) => r?.title && isValidHttpUrl(r?.url))
        .slice(0, limit)
        .map((r) => ({
          title: decodeHtmlEntities(r.title),
          url: String(r.url).trim(),
          snippet: decodeHtmlEntities(r.content || '').slice(0, 300),
          source: 'SearXNG Web',
        }));
      if (list.length) return { engine: 'SearXNG Web', results: list };
    } catch {
      // Try next public instance
    }
  }
  return { engine: null, results: [] };
}

async function searchMdn(query, limit = 3) {
  if (!/\b(css|html|js|javascript|typescript|react|dom|svg|canvas|webgl|api|fetch|grid|flex|aria|browser|http|tailwind|font)\b/i.test(query)) {
    return [];
  }
  try {
    const res = await fetchWithTimeout(
      `https://developer.mozilla.org/api/v1/search?q=${encodeURIComponent(query)}&size=${limit}`,
      { headers: { 'User-Agent': APP_UA } },
      4000
    );
    if (!res.ok) return [];
    const data = await res.json();
    return (data.documents || []).map((doc) => ({
      title: doc.title,
      url: `https://developer.mozilla.org${doc.mdn_url}`,
      snippet: decodeHtmlEntities(doc.summary || ''),
      source: 'MDN Web Docs',
    }));
  } catch {
    return [];
  }
}

export function dedupeSearchResults(list = [], limit = 8) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (!item?.url || !item?.title || !isValidHttpUrl(item.url)) continue;
    const key = item.url.replace(/\/+$/, '').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      title: String(item.title).trim(),
      url: String(item.url).trim(),
      snippet: String(item.snippet || '').trim(),
      source: String(item.source || 'Web').trim(),
    });
    if (out.length >= limit) break;
  }
  return out;
}

export async function runWebSearch(rawQuery, { limit = 6, provider = 'free', apiKey = '' } = {}) {
  const query = String(rawQuery || '').trim().slice(0, 260);
  if (!query) return { query: '', engine: 'none', results: [], elapsedMs: 0 };

  const start = Date.now();
  const cappedLimit = Math.max(1, Math.min(12, Number(limit) || 6));
  const cleanProvider = ALLOWED_SEARCH_PROVIDERS.includes(String(provider || 'free').toLowerCase())
    ? String(provider || 'free').toLowerCase()
    : 'free';

  // 1) Optional Commercial Search API (user Settings key supplied at runtime only)
  const resolvedKey = String(apiKey || '').trim();

  if (cleanProvider !== 'free' && resolvedKey) {
    try {
      let apiResults = [];
      let engineLabel = '';
      if (cleanProvider === 'tavily') {
        apiResults = await searchTavilyApi(query, resolvedKey, cappedLimit);
        engineLabel = 'Tavily Search API';
      } else if (cleanProvider === 'brave') {
        apiResults = await searchBraveApi(query, resolvedKey, cappedLimit);
        engineLabel = 'Brave Search API';
      } else if (cleanProvider === 'serper') {
        apiResults = await searchSerperApi(query, resolvedKey, cappedLimit);
        engineLabel = 'Google (Serper API)';
      }
      if (apiResults.length) {
        return {
          query,
          engine: engineLabel,
          results: dedupeSearchResults(apiResults, cappedLimit),
          elapsedMs: Date.now() - start,
        };
      }
    } catch (apiErr) {
      // Surface explicit API key errors when user intentionally selected a keyed provider
      throw new Error(apiErr?.message || `${cleanProvider} search request failed`);
    }
  } else if (cleanProvider !== 'free' && !resolvedKey) {
    throw new Error(`Add an API key for ${cleanProvider} in Settings → Agent, or switch Search Provider to Free Multi-Engine.`);
  }

  // 2) Free Keyless General-Web Cascade (runs real web engines in parallel for speed & accuracy)
  const [bing, ddg] = await Promise.all([
    searchBingWeb(query, cappedLimit),
    searchDuckDuckGo(query, cappedLimit),
  ]);

  const primaryPool = dedupeSearchResults([...ddg.results, ...bing.results], cappedLimit);
  if (primaryPool.length >= 3) {
    const engines = [ddg.results.length ? ddg.engine : null, bing.results.length ? bing.engine : null].filter(Boolean);
    return {
      query,
      engine: engines.join(' + ') || 'Web Search',
      results: primaryPool,
      elapsedMs: Date.now() - start,
    };
  }

  // 3) Secondary Real-Web Fallback: Brave Web HTML + SearXNG JSON + MDN (dev queries only)
  const [brave, searx, mdn] = await Promise.all([
    searchBraveWeb(query, cappedLimit),
    searchSearxng(query, cappedLimit),
    searchMdn(query, 3),
  ]);

  const combined = dedupeSearchResults(
    [...ddg.results, ...bing.results, ...brave.results, ...searx.results, ...mdn],
    cappedLimit
  );
  const engines = [
    ddg.results.length ? ddg.engine : null,
    bing.results.length ? bing.engine : null,
    brave.results.length ? brave.engine : null,
    searx.results.length ? searx.engine : null,
    mdn.length ? 'MDN' : null,
  ].filter(Boolean);

  return {
    query,
    engine: engines.join(' + ') || 'Free Multi-Engine Web Search',
    results: combined,
    elapsedMs: Date.now() - start,
  };
}

export async function runKeylessWebSearch(rawQuery, opts = {}) {
  return runWebSearch(rawQuery, { ...opts, provider: opts.provider || 'free' });
}

/**
 * Parse any GitHub repository URL or owner/repo shorthand into structured coordinates.
 */
const SAFE_GH_SEGMENT = /^[A-Za-z0-9_.-]+$/;

function sanitizeGitHubCoords(owner, repo, branch = '', filePath = '', kind = 'repo') {
  const cleanOwner = String(owner || '').trim();
  const cleanRepo = String(repo || '').replace(/\.git$/i, '').trim();
  const cleanBranch = String(branch || '').trim();
  const cleanPath = String(filePath || '').replace(/^\/+|\/+$/g, '');

  if (!SAFE_GH_SEGMENT.test(cleanOwner) || cleanOwner === '.' || cleanOwner === '..') return null;
  if (!SAFE_GH_SEGMENT.test(cleanRepo) || cleanRepo === '.' || cleanRepo === '..') return null;
  if (cleanBranch && (!/^[A-Za-z0-9._/-]+$/.test(cleanBranch) || cleanBranch.includes('..'))) return null;
  if (cleanPath && (cleanPath.includes('..') || cleanPath.includes('\\') || cleanPath.includes('\0'))) return null;

  return { owner: cleanOwner, repo: cleanRepo, branch: cleanBranch, filePath: cleanPath, kind };
}

export function parseGitHubSkillTarget(rawInput = '') {
  const input = String(rawInput || '').trim();
  if (!input || input.length > 512) return null;

  // Raw URL: https://raw.githubusercontent.com/owner/repo/branch/path/to/file.md
  const rawMatch = input.match(/^https?:\/\/raw\.githubusercontent\.com\/([^/?#]+)\/([^/?#]+)\/([^/?#]+)\/([^?#]+)(?:[?#].*)?$/i);
  if (rawMatch) {
    return sanitizeGitHubCoords(rawMatch[1], rawMatch[2], rawMatch[3], rawMatch[4], 'file');
  }

  // GitHub blob/tree URL (strictly anchored to github.com host)
  const blobMatch = input.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/?#]+)\/([^/?#]+)\/(blob|tree)\/([^/?#]+)\/([^?#]+?)(?:[?#].*)?$/i);
  if (blobMatch) {
    return sanitizeGitHubCoords(
      blobMatch[1],
      blobMatch[2],
      blobMatch[4],
      blobMatch[5],
      blobMatch[3].toLowerCase() === 'blob' ? 'file' : 'dir'
    );
  }

  // Standard GitHub repo URL (strictly anchored to github.com host)
  const repoMatch = input.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/?#]+)\/([^/?#]+)(?:\/?(?:[?#].*)?)?$/i);
  if (repoMatch) {
    return sanitizeGitHubCoords(repoMatch[1], repoMatch[2], '', '', 'repo');
  }

  // Shorthand: owner/repo
  const shortMatch = input.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shortMatch) {
    return sanitizeGitHubCoords(shortMatch[1], shortMatch[2], '', '', 'repo');
  }

  return null;
}

export function extractFrontmatter(markdown = '') {
  const text = String(markdown || '');
  const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!fm) return { meta: {}, body: text.trim() };

  const meta = {};
  const lines = fm[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = lines[i].match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1].toLowerCase();
    const rawVal = kv[2].trim();
    if (/^[>|][-+]?$/.test(rawVal)) {
      const blockLines = [];
      while (i + 1 < lines.length && (/^\s+/.test(lines[i + 1]) || lines[i + 1].trim() === '')) {
        i += 1;
        blockLines.push(lines[i].trim());
      }
      meta[key] = blockLines.filter(Boolean).join(' ').trim();
    } else {
      meta[key] = rawVal.replace(/^["']|["']$/g, '').trim();
    }
  }
  return { meta, body: text.slice(fm[0].length).trim() };
}

export function rankRepoSkillPaths(paths = [], dirPrefix = '') {
  const normalizedPrefix = dirPrefix ? `${dirPrefix.replace(/^\/+|\/+$/g, '')}/` : '';
  const candidates = [];

  for (const p of paths) {
    if (normalizedPrefix && !p.startsWith(normalizedPrefix)) continue;
    const lower = p.toLowerCase();
    let priority = 99;
    if (/(?:^|\/)skill\.md$/.test(lower)) priority = 1;
    else if (/(?:^|\/)(?:agents|claude|system)\.md$/.test(lower)) priority = 2;
    else if (/(?:^|\/)\.cursor\/rules\/[^/]+\.(?:mdc|md)$/.test(lower)) priority = 3;
    else if (/(?:^|\/)\.(?:agents|clinerules|kiro)\/(?:rules|steering)?\/?[^/]+\.md$/.test(lower)) priority = 4;
    else if (/(?:^|\/)\.github\/copilot-instructions\.md$/.test(lower)) priority = 5;
    else if (lower === 'readme.md' || lower === `${normalizedPrefix.toLowerCase()}readme.md`) priority = 10;

    if (priority < 99) {
      candidates.push({ path: p, priority });
    }
  }

  candidates.sort((a, b) => a.priority - b.priority || a.path.length - b.path.length || a.path.localeCompare(b.path));

  // If SKILL.md files exist, prioritize them and deduplicate mirrored folders (e.g. skills/x vs .claude/skills/x)
  const hasSkillMd = candidates.some((c) => c.priority === 1);
  if (hasSkillMd) {
    const seenFolder = new Set();
    const uniqueSkills = [];
    for (const c of candidates.filter((x) => x.priority === 1)) {
      const parts = c.path.split('/');
      const skillKey = (parts.length >= 2 ? parts[parts.length - 2] : c.path).toLowerCase();
      if (seenFolder.has(skillKey)) continue;
      seenFolder.add(skillKey);
      uniqueSkills.push(c.path);
      if (uniqueSkills.length >= 12) break;
    }
    return uniqueSkills;
  }
  return candidates.slice(0, 8).map((c) => c.path);
}

export async function discoverGitHubSkills(rawInput) {
  const target = parseGitHubSkillTarget(rawInput);
  if (!target) {
    throw new Error('Invalid GitHub URL. Paste a repo like https://github.com/owner/repo or owner/repo.');
  }

  const { owner, repo } = target;
  let branch = target.branch || '';

  // Resolve default branch if not specified
  if (!branch) {
    try {
      const repoRes = await fetchWithTimeout(`https://api.github.com/repos/${owner}/${repo}`, {
        headers: { 'User-Agent': APP_UA, Accept: 'application/vnd.github+json' },
      });
      if (repoRes.ok) {
        const meta = await repoRes.json();
        branch = meta.default_branch || 'main';
      }
    } catch {
      // Fallback below
    }
    if (!branch) branch = 'main';
  }

  const buildSkillEntry = async (filePath, activeBranch) => {
    const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${activeBranch}/${filePath}`;
    const res = await fetchWithTimeout(rawUrl, { headers: { 'User-Agent': APP_UA } });
    if (!res.ok) return null;
    const rawText = await res.text();
    const { meta, body } = extractFrontmatter(rawText);
    const heading = body.match(/^#\s+(.+)$/m)?.[1]?.trim() || '';
    const folderName = filePath.split('/').slice(-2, -1)[0] || repo;
    const baseName = filePath.split('/').pop().replace(/\.(md|mdc)$/i, '');
    const inferredName =
      meta.name ||
      heading ||
      (/^(skill|readme|agents|claude)$/i.test(baseName) ? folderName : baseName);

    const niceName = inferredName
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

    const firstParagraph = body
      .replace(/^#.*$/gm, '')
      .split(/\n{2,}/)
      .map((s) => s.trim())
      .find((s) => s.length > 16 && !s.startsWith('|') && !s.startsWith('```'));

    return {
      path: filePath,
      branch: activeBranch,
      name: niceName,
      slug: `${owner}-${repo}-${meta.name || folderName || baseName}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
      description: meta.description || (firstParagraph ? firstParagraph.slice(0, 140) : `Imported from ${owner}/${repo} (${filePath})`),
      author: owner,
      source: `https://github.com/${owner}/${repo}/blob/${activeBranch}/${filePath}`,
      prompt: body.slice(0, 12000),
    };
  };

  // Direct file URL
  if (target.kind === 'file' && target.filePath) {
    const item = await buildSkillEntry(target.filePath, branch);
    if (!item) throw new Error(`Could not fetch ${target.filePath} from ${owner}/${repo}`);
    return { owner, repo, branch, skills: [item] };
  }

  // Scan repo tree via GitHub API to discover SKILL.md / rules / AGENTS.md
  let candidatePaths = [];
  for (const br of [...new Set([branch, 'main', 'master'])]) {
    try {
      const treeRes = await fetchWithTimeout(
        `https://api.github.com/repos/${owner}/${repo}/git/trees/${br}?recursive=1`,
        { headers: { 'User-Agent': APP_UA, Accept: 'application/vnd.github+json' } }
      );
      if (treeRes.ok) {
        const treeData = await treeRes.json();
        const blobPaths = (treeData.tree || []).filter((n) => n.type === 'blob').map((n) => n.path);
        candidatePaths = rankRepoSkillPaths(blobPaths, target.kind === 'dir' ? target.filePath : '');
        branch = br;
        break;
      }
    } catch {
      // Try next branch
    }
  }

  // Fallback direct probe if GitHub API rate-limits
  if (!candidatePaths.length) {
    const probes = ['SKILL.md', 'skills/SKILL.md', 'AGENTS.md', 'CLAUDE.md', '.github/copilot-instructions.md', 'README.md'];
    for (const br of [...new Set([branch, 'main', 'master'])]) {
      for (const p of probes) {
        const item = await buildSkillEntry(p, br);
        if (item) return { owner, repo, branch: br, skills: [item] };
      }
    }
    throw new Error(`No SKILL.md, AGENTS.md, or README.md found in ${owner}/${repo}`);
  }

  const fetchedRaw = (await Promise.all(candidatePaths.map((p) => buildSkillEntry(p, branch)))).filter(Boolean);
  const seenNames = new Set();
  const fetched = [];
  for (const item of fetchedRaw) {
    const key = item.name.toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    fetched.push(item);
  }
  if (!fetched.length) {
    throw new Error(`Could not download skill files from ${owner}/${repo}`);
  }
  return { owner, repo, branch, skills: fetched };
}

/**
 * Infer a UI Library element category from a file path or component name.
 */
export function inferUIComponentCategory(filePath = '') {
  const lower = String(filePath || '').toLowerCase();
  if (/button|btn|cta/.test(lower)) return 'buttons';
  if (/pricing|price|plan|tier/.test(lower)) return 'pricing';
  if (/modal|dialog|drawer|sheet|popover/.test(lower)) return 'modals';
  if (/table|grid|metric|stat|kpi|chart/.test(lower)) return 'tables';
  if (/nav|header|topbar|sidebar|menu/.test(lower)) return 'navbar';
  if (/hero|banner|jumbotron/.test(lower)) return 'hero';
  if (/input|form|field|select|switch|checkbox|textarea/.test(lower)) return 'forms';
  if (/(?:^|[^a-z])tabs?(?:[^a-z]|$)|segment/.test(lower)) return 'tabs';
  if (/alert|toast|badge|notice|status/.test(lower)) return 'alerts';
  if (/accordion|faq|collapse|disclosure/.test(lower)) return 'accordion';
  if (/footer/.test(lower)) return 'footer';
  if (/card|tile|bento|feature/.test(lower)) return 'cards';
  return 'cards';
}

export function rankRepoUIComponentPaths(paths = [], dirPrefix = '') {
  const normalizedPrefix = dirPrefix ? `${dirPrefix.replace(/^\/+|\/+$/g, '')}/` : '';
  const candidates = [];

  for (const p of paths) {
    if (normalizedPrefix && !p.startsWith(normalizedPrefix)) continue;
    const lower = p.toLowerCase();
    if (!/\.(jsx|tsx|js|css)$/i.test(lower)) continue;
    if (/(?:node_modules|dist|build|\.test\.|\.spec\.|\.stories\.|\.d\.ts$|config\.|vite\.|tailwind\.|postcss\.|eslint)/i.test(lower)) {
      continue;
    }

    let priority = 50;
    if (/(?:^|\/)(?:components\/ui|ui\/components|registry\/.*\/ui|primitives)\//i.test(lower)) priority = 1;
    else if (/(?:^|\/)components\//i.test(lower)) priority = 2;
    else if (/(?:^|\/)(?:ui|elements|blocks)\//i.test(lower)) priority = 3;
    else if (/(?:button|card|input|modal|dialog|tabs|table|navbar|badge|alert|accordion|pricing|hero|footer)/i.test(lower)) priority = 4;
    else continue;

    candidates.push({ path: p, priority });
  }

  candidates.sort((a, b) => a.priority - b.priority || a.path.length - b.path.length || a.path.localeCompare(b.path));
  return candidates.slice(0, 12).map((c) => c.path);
}

/**
 * Scan any public GitHub repo or component file URL for UI components (zero API keys).
 */
export async function discoverGitHubUIComponents(rawInput) {
  const target = parseGitHubSkillTarget(rawInput);
  if (!target) {
    throw new Error('Invalid GitHub URL. Paste a repo like https://github.com/owner/repo or a direct component file URL.');
  }

  const { owner, repo } = target;
  let branch = target.branch || '';

  if (!branch) {
    try {
      const repoRes = await fetchWithTimeout(`https://api.github.com/repos/${owner}/${repo}`, {
        headers: { 'User-Agent': APP_UA, Accept: 'application/vnd.github+json' },
      });
      if (repoRes.ok) {
        const meta = await repoRes.json();
        branch = meta.default_branch || 'main';
      }
    } catch {
      // Fallback below
    }
    if (!branch) branch = 'main';
  }

  const fetchComponentFile = async (filePath, activeBranch) => {
    const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${activeBranch}/${filePath}`;
    const res = await fetchWithTimeout(rawUrl, { headers: { 'User-Agent': APP_UA } });
    if (!res.ok) return null;
    const code = (await res.text()).slice(0, 14000);
    const baseName = filePath.split('/').pop().replace(/\.(jsx|tsx|js|css)$/i, '');
    const niceName = baseName
      .replace(/[-_]+/g, ' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/\b\w/g, (c) => c.toUpperCase());

    return {
      id: `${owner}-${repo}-${baseName}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
      name: niceName,
      category: inferUIComponentCategory(filePath),
      description: `Imported from ${owner}/${repo} (${filePath})`,
      path: filePath,
      source: `https://github.com/${owner}/${repo}/blob/${activeBranch}/${filePath}`,
      code,
    };
  };

  if (target.kind === 'file' && target.filePath) {
    const item = await fetchComponentFile(target.filePath, branch);
    if (!item) throw new Error(`Could not fetch ${target.filePath} from ${owner}/${repo}`);
    return {
      owner,
      repo,
      branch,
      libraryName: `${repo.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())} UI`,
      sourceUrl: `https://github.com/${owner}/${repo}`,
      elements: [item],
    };
  }

  let candidatePaths = [];
  for (const br of [...new Set([branch, 'main', 'master'])]) {
    try {
      const treeRes = await fetchWithTimeout(
        `https://api.github.com/repos/${owner}/${repo}/git/trees/${br}?recursive=1`,
        { headers: { 'User-Agent': APP_UA, Accept: 'application/vnd.github+json' } }
      );
      if (treeRes.ok) {
        const treeData = await treeRes.json();
        const blobPaths = (treeData.tree || []).filter((n) => n.type === 'blob').map((n) => n.path);
        candidatePaths = rankRepoUIComponentPaths(blobPaths, target.kind === 'dir' ? target.filePath : '');
        branch = br;
        break;
      }
    } catch {
      // Try next branch
    }
  }

  if (!candidatePaths.length) {
    throw new Error(`No UI component files (.jsx/.tsx/.css) found in ${owner}/${repo}. Try pasting a direct file or folder URL.`);
  }

  const elements = (await Promise.all(candidatePaths.map((p) => fetchComponentFile(p, branch)))).filter(Boolean);
  if (!elements.length) {
    throw new Error(`Could not download component files from ${owner}/${repo}`);
  }

  return {
    owner,
    repo,
    branch,
    libraryName: `${repo.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())} UI`,
    sourceUrl: `https://github.com/${owner}/${repo}`,
    elements,
  };
}

