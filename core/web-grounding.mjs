/**
 * WebForge v2 Core — Web-Grounding Gate & Bounded Fact Formatter (R6)
 * Strictly stack-agnostic: prevents raw 11K-char web dumps from polluting blueprint builds.
 *
 * Rules (R6):
 *   1. Strictly OFF unless user explicitly opts in (`userOptIn === true`).
 *   2. Strictly OFF for blueprint / template / pure slot-assembly builds.
 *   3. Only fires when the user prompt requests real-world / current facts.
 *   4. Hard-capped at <= 1,500 chars of structured bullet facts.
 */

export const HARD_MAX_GROUNDING_CHARS = 1500;
export const DEFAULT_MAX_GROUNDING_ITEMS = 5;

const BLUEPRINT_BUILD_RE = /\b(blueprint|scaffold|starter|landing page|saas page|portfolio|dashboard template|pricing page|wireframe|slot-assembled)\b/i;

const REAL_WORLD_FACT_RE = /\b(latest|today|current|2025|2026|news|recent|price of|pricing of|stock price|weather|release notes|documentation for|api docs|official docs|search for|look up|real-world|statistics|benchmark)\b/i;

/**
 * Decides whether live web grounding may run for a given user turn.
 */
export function shouldUseWebGrounding({
  userPrompt = '',
  userOptIn = false,
  isBlueprintBuild = false,
  buildMode = 'slot-assembled',
} = {}) {
  if (!userOptIn) {
    return { allowed: false, reason: 'USER_OPT_IN_OFF' };
  }

  const prompt = String(userPrompt || '').trim();
  if (!prompt) {
    return { allowed: false, reason: 'EMPTY_PROMPT' };
  }

  if (isBlueprintBuild) {
    return { allowed: false, reason: 'BLUEPRINT_BUILD_EXCLUDED' };
  }

  const asksForFacts = REAL_WORLD_FACT_RE.test(prompt);
  if (!asksForFacts) {
    if (buildMode === 'slot-assembled' || BLUEPRINT_BUILD_RE.test(prompt)) {
      return { allowed: false, reason: 'BLUEPRINT_BUILD_EXCLUDED' };
    }
    return { allowed: false, reason: 'NO_FACTUAL_INTENT' };
  }

  return { allowed: true, reason: 'OPT_IN_FACTUAL_QUERY' };
}

function cleanFactText(value = '', maxLen = 180) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .replace(/[\u0000-\u001F]/g, '')
    .trim()
    .slice(0, maxLen);
}

/**
 * Compresses search results into compact, structured facts strictly bounded to `<= maxChars` (1,500 max).
 */
export function formatBoundedWebFacts(
  results = [],
  { maxChars = HARD_MAX_GROUNDING_CHARS, maxItems = DEFAULT_MAX_GROUNDING_ITEMS } = {}
) {
  const cap = Math.max(200, Math.min(HARD_MAX_GROUNDING_CHARS, Number(maxChars) || HARD_MAX_GROUNDING_CHARS));
  const limit = Math.max(1, Math.min(10, Number(maxItems) || DEFAULT_MAX_GROUNDING_ITEMS));
  const items = Array.isArray(results) ? results.slice(0, limit) : [];

  if (!items.length) {
    return { text: '', chars: 0, itemCount: 0, truncated: false };
  }

  const header = 'GROUNDED FACTS (bounded):';
  const lines = [header];
  let currentChars = header.length;
  let included = 0;
  let truncated = false;

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const title = cleanFactText(item.title || 'Source', 80);
    const snippet = cleanFactText(item.snippet || item.description || item.content || '', 180);
    const url = cleanFactText(item.url || '', 100);
    const bullet = `- ${title}: ${snippet}${url ? ` (${url})` : ''}`;

    if (currentChars + 1 + bullet.length > cap) {
      truncated = true;
      const remaining = cap - currentChars - 4;
      if (remaining > 40) {
        lines.push(`${bullet.slice(0, remaining)}...`);
        included += 1;
      }
      break;
    }

    lines.push(bullet);
    currentChars += 1 + bullet.length;
    included += 1;
  }

  const text = lines.join('\n').slice(0, cap);
  return {
    text,
    chars: text.length,
    itemCount: included,
    truncated: truncated || items.length < (Array.isArray(results) ? results.length : 0),
  };
}
