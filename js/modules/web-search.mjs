/**
 * WebForge Studio — Smart Opt-In Real Web Search Client
 *
 * - Strictly opt-in: Web Search stays OFF by default and only runs when enabled by the user.
 * - Smart intent gating: skips pure UI/layout edits, section swaps, styling tweaks, and debug turns;
 *   triggers automatically only when a prompt asks for real-world/current facts, specs, docs, or `/search`.
 * - Powered by `/api/web-search` (POST) supporting Free Multi-Engine Web Search (DuckDuckGo, Bing Web,
 *   Brave Web, SearXNG) plus optional commercial API keys (Tavily, Brave Search API, Serper).
 */

export const SEARCH_PROVIDERS = Object.freeze([
  {
    id: 'free',
    label: 'Free Multi-Engine (Default)',
    description: 'DuckDuckGo, Bing Web, Brave Web & SearXNG with zero API key required.',
    requiresKey: false,
    placeholder: '',
    docsUrl: '',
  },
  {
    id: 'tavily',
    label: 'Tavily Search API',
    description: 'AI-optimized web search JSON API (free tier available).',
    requiresKey: true,
    placeholder: 'tvly-...',
    docsUrl: 'https://tavily.com',
  },
  {
    id: 'brave',
    label: 'Brave Search API',
    description: 'Independent general web search index with fast JSON results.',
    requiresKey: true,
    placeholder: 'BSA...',
    docsUrl: 'https://brave.com/search/api/',
  },
  {
    id: 'serper',
    label: 'Serper (Google Search)',
    description: 'Real-time Google Search results via Serper API.',
    requiresKey: true,
    placeholder: 'Your Serper API key',
    docsUrl: 'https://serper.dev',
  },
]);

export function extractSearchQuery(userPrompt = '') {
  const raw = String(userPrompt || '').trim();
  if (!raw) return '';
  if (/^\/search\s+/i.test(raw)) {
    return raw.replace(/^\/search\s+/i, '').trim().slice(0, 140);
  }
  // Condense long multi-paragraph prompts into a focused search query
  const firstSentence = raw
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[`*_#>\[\]()]/g, ' ')
    .replace(/\b(build|create|make|design|generate|website|web app|landing page|page|app|please|using react|tailwind|with|for me|that has|a modern)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:for|about|of|a|an|the)\s+/i, '')
    .trim();

  const candidate = firstSentence.length >= 4 ? firstSentence : raw.replace(/\s+/g, ' ').trim();
  return candidate.split(' ').slice(0, 12).join(' ').slice(0, 120);
}

/**
 * Determines whether a prompt genuinely benefits from live web search.
 * Requires `enabled === true` (strictly opt-in — never runs while OFF).
 */
export function shouldAutoRunWebSearch({
  enabled = false,
  userMessage = '',
  hasComponentAttachments = false,
  isSectionSwap = false,
} = {}) {
  const msg = String(userMessage || '').trim();
  if (!msg || !enabled) return false;

  // Explicit /search command always triggers when Web Search is ON
  if (/^\/search\s+/i.test(msg)) return true;

  // Never search on internal debug/verify/swap system directives
  if (/^(DEBUG MODE|VERIFY & FIX MODE|SURGICAL SECTION SWAP)/i.test(msg)) return false;

  // Explicit user request to search or fetch live external data overrides UI-edit heuristics
  const explicitSearchSignal =
    /\b(search the web|look up|lookup|google it|find latest|check online|web search|real-?time data|live data|up-to-date|current price|current pricing|latest news|latest release|latest version|benchmarks?|official docs?|documentation for)\b/i.test(
      msg
    ) || /https?:\/\/\S+/i.test(msg);

  if (explicitSearchSignal) return true;

  // Skip when swapping or attaching a UI library component (e.g., "change the hero section to this")
  if (hasComponentAttachments || isSectionSwap) return false;

  // Skip pure UI / styling / layout / component edit requests
  const pureUiEditPattern =
    /\b(hero section|navbar|nav bar|footer|sidebar|button|card|modal|dialog|drawer|font|color|colour|palette|theme|dark mode|light mode|spacing|padding|margin|border|shadow|radius|gradient|animation|hover|responsive|mobile layout|grid|flexbox|alignment|center|icon|swap|replace the|change the|update the|fix the|refactor|rename|remove the|delete the|move the|make it)\b/i;

  // Signals that the prompt asks for real-world facts, specific current years, brands, or research
  const factualNeedPattern =
    /\b(202[4-9]|2030|latest|recent|today|current|news|stats|statistics|specs|specifications|pricing|plans|compare|comparison|vs\.?|versus|review|release notes|changelog|api reference|docs?|documentation|research|sdk|framework|company|brand|startup|product|model|llm|benchmark|leaderboard|weather|stock|crypto|exchange rate|schedule|events|biography|history of|guide to|tutorial)\b/i;

  if (factualNeedPattern.test(msg)) {
    return true;
  }

  // If it looks like a UI/layout/styling edit and has no factual need, skip web search
  if (pureUiEditPattern.test(msg)) {
    return false;
  }

  // Short generic prompts ("make a todo app", "build a portfolio") do not need web search
  const words = msg.split(/\s+/).filter(Boolean);
  if (words.length <= 8) return false;

  // Detect capitalized proper-noun entities beyond the first word (e.g. "Nvidia Nemotron 3.5", "Stripe Billing")
  const withoutFirstWord = msg.replace(/^\S+\s+/, '');
  const hasProperNounEntity = /\b[A-Z][a-zA-Z0-9.+-]{2,}(?:\s+[A-Z0-9][a-zA-Z0-9.+-]*)*/.test(withoutFirstWord);
  return hasProperNounEntity;
}

export async function performWebSearch(query, { limit = 6, signal, provider = 'free', apiKey = '' } = {}) {
  const cleaned = String(query || '').trim();
  if (!cleaned) return { query: '', engine: 'none', results: [], elapsedMs: 0 };

  const res = await fetch('/api/web-search', {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      query: cleaned,
      limit,
      provider: provider || 'free',
      apiKey: apiKey || '',
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Web search failed (HTTP ${res.status})`);
  }
  return {
    query: data.query || cleaned,
    engine: data.engine || 'Web Search',
    results: Array.isArray(data.results) ? data.results : [],
    elapsedMs: Number(data.elapsedMs) || 0,
  };
}

export async function checkWebSearchHealth() {
  try {
    const res = await fetch('/api/health', { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const data = await res.json();
      return { localServer: true, webSearch: !!data.webSearch, githubSkills: !!data.githubSkills };
    }
  } catch {
    // Static mode
  }
  return { localServer: false, webSearch: false, githubSkills: true };
}

export function formatSearchResultsForPrompt(searchResponse) {
  if (!searchResponse || !Array.isArray(searchResponse.results) || !searchResponse.results.length) {
    return '';
  }
  const lines = searchResponse.results.map((r, i) => {
    const snippet = r.snippet ? `\n   Summary: ${r.snippet.slice(0, 260)}` : '';
    return `${i + 1}. ${r.title} (${r.url}) [${r.source || 'Web'}]${snippet}`;
  });
  return [
    `## LIVE WEB SEARCH CONTEXT (Query: "${searchResponse.query}" · Engine: ${searchResponse.engine})`,
    'Use these verified web search results for up-to-date facts, copy, features, and references where relevant:',
    ...lines,
  ].join('\n');
}
