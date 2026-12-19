/**
 * WebForge Studio — Context Budgeter, Multimodal Formatter & Static Analyzer
 */

export function estimateTokens(text = '') {
  const len = String(text || '').length;
  if (!len) return 0;
  return Math.ceil(len / 3.8);
}

export function estimateContextBudget({
  systemPrompt = '',
  history = [],
  vfsContext = '',
  userPrompt = '',
  attachments = [],
  contextWindow = 32768,
} = {}) {
  const systemTokens = estimateTokens(systemPrompt);
  const historyTokens = (history || []).reduce((sum, m) => sum + estimateTokens(typeof m.content === 'string' ? m.content : JSON.stringify(m.content || '')), 0);
  const filesTokens = estimateTokens(vfsContext);
  const promptTokens = estimateTokens(userPrompt);
  const imageTokens = (attachments || []).length * 765;
  const total = systemTokens + historyTokens + filesTokens + promptTokens + imageTokens;
  const limit = Math.max(2048, Number(contextWindow) || 32768);
  const ratio = Math.min(1, total / limit);

  return {
    total,
    limit,
    percent: Math.round((total / limit) * 100),
    ratio,
    level: ratio >= 0.9 ? 'critical' : ratio >= 0.7 ? 'warn' : 'ok',
    breakdown: {
      system: systemTokens,
      history: historyTokens,
      files: filesTokens,
      prompt: promptTokens,
      images: imageTokens,
    },
  };
}

export function isHtmlVfs(vfs = {}) {
  return !!(
    vfs &&
    vfs['index.html'] &&
    !vfs['src/App.jsx'] &&
    !vfs['src/App.tsx'] &&
    !vfs['src/main.jsx'] &&
    !vfs['src/main.tsx']
  );
}

export function isStarterBoilerplateVfs(vfs = {}) {
  if (!vfs || typeof vfs !== 'object') return false;
  const appCode = String(vfs['src/App.jsx'] || vfs['src/App.tsx'] || '');
  if (!appCode.trim()) return false;
  return (
    /WebForge App/i.test(appCode) &&
    (/Clicked\s*\{count\}\s*times/i.test(appCode) || /React workspace compiling live/i.test(appCode))
  );
}

const BUILD_ACTION_RE = /\b(build|rebuild|create|recreate|make|remake|generate|design|redesign|implement|code|write|rewrite|add|change|update|modify|adjust|tweak|improve|enhance|polish|style|convert|move|align|hide|show|remove|delete|replace|edit|restyle|swap|refactor|landing\s+page|website|homepage|hero|section|component|navbar|footer|testimonial|dashboard|app)\b/i;
const GREETING_OR_CHECK_RE = /^(?:hi|hello|hey|yo|sup|hola|good\s+(?:morning|afternoon|evening)|ping|test(?:ing)?)(?:[\s,!?.:-]+(?:hi|hello|hey|there|world|strata|model|ai|bot|assistant|are\s+you\s+(?:there|working|connected|ready|online)|check(?:ing)?\s+(?:if\s+)?(?:everything|it|connection)\s+works?|can\s+you\s+hear\s+me|test(?:ing)?))*\s*[!?.]*$/i;

const DEBUG_KEYWORD_RE = /\b(error|bug|broken|fix|not working|crash|compile|babel|runtime)\b/i;
const STRUCTURED_BLUEPRINT_RE = /(?:^|\n)ROLE\s*\n[\s\S]*?\b(?:build|create|design)\b/i;

export function classifyRequestMode(message, hasUserAskedBefore, activeErrors = [], options = {}) {
  const forced = String(options?.forceMode || '').toUpperCase();
  if (forced === 'BUILD' || forced === 'EDIT' || forced === 'DEBUG' || forced === 'DISCUSS') {
    return forced;
  }
  const clean = String(message || '').trim();
  const isStarterVfs = Boolean(options?.isStarterVfs);
  const hasBuildVerb = BUILD_ACTION_RE.test(clean);
  const isStructuredBlueprint = STRUCTURED_BLUEPRINT_RE.test(clean);

  if (activeErrors.length > 0) {
    return 'DEBUG';
  }
  // Never misclassify a structured Prompt Studio build specification or first-turn fresh build as DEBUG
  // just because the spec mentions form error states or "fix broken imports".
  if (isStructuredBlueprint) {
    return (!hasUserAskedBefore || isStarterVfs) ? 'BUILD' : 'EDIT';
  }
  if (DEBUG_KEYWORD_RE.test(clean)) {
    const isFreshBuildWithIncidentalMention =
      (!hasUserAskedBefore || isStarterVfs) &&
      hasBuildVerb &&
      !/^\s*(?:fix|debug|solve|why\s+is|getting\s+an?\s+error|there(?:'s|\s+is)\s+an?\s+error)/i.test(clean);
    if (!isFreshBuildWithIncidentalMention) {
      return 'DEBUG';
    }
  }
  if (
    !hasBuildVerb &&
    (GREETING_OR_CHECK_RE.test(clean) ||
      /^(?:how\s+are\s+you|are\s+you\s+(?:working|connected|ready|there)|what\s+can\s+you\s+do|who\s+are\s+you|check\s+if\s+everything\s+works)\b/i.test(clean))
  ) {
    return 'DISCUSS';
  }
  if (!hasUserAskedBefore) return 'BUILD';
  if (isStarterVfs && hasBuildVerb) return 'BUILD';
  if (/\b(add|change|update|modify|adjust|tweak|improve|enhance|polish|style|convert|move|align|hide|show|remove|delete|fix|make|remake|create|recreate|build|rebuild|design|redesign|write|rewrite|implement|replace|edit|restyle|swap|refactor)\b/i.test(clean)) {
    return 'EDIT';
  }
  return 'DISCUSS';
}

export function buildModeInstructions(mode) {
  const common = 'Never use placeholders, comments for brevity, or partial snippets. Never rewrite unchanged files. Keep imports valid.';
  if (mode === 'BUILD') {
    return `Mode: BUILD. Create the full initial app from the provided boilerplate. Output all required files. ${common}`;
  }
  if (mode === 'DEBUG') {
    return `Mode: DEBUG. Fix the root cause using the smallest targeted patch. Prefer existing files and output only complete changed/new files. ${common}`;
  }
  if (mode === 'EDIT') {
    return `Mode: EDIT. Act as a careful code editor. Make the smallest targeted patch. Output only complete changed/new files. Do not regenerate the whole app or reset layout. ${common}`;
  }
  return `Mode: DISCUSS. If no code change is clearly needed, answer briefly without file blocks. If a code change is needed, use EDIT rules. ${common}`;
}

export function formatFileContext(entries) {
  return entries.map(([path, code]) => `### FILE: ${path}\n\`\`\`\n${code}\n\`\`\``).join('\n\n');
}

export function buildFileContext({
  vfs = {},
  message = '',
  mode = 'BUILD',
  activeFilePath = '',
  pinnedFiles = [],
  errorContext = '',
  omitPaths = [],
} = {}) {
  const omitSet = new Set((omitPaths || []).filter(Boolean));
  const entries = Object.entries(vfs);
  const pinnedSet = new Set((pinnedFiles || []).filter((p) => vfs[p] !== undefined && !omitSet.has(p)));

  if (mode === 'BUILD' || entries.length <= 5) {
    // Keep pinned files first so local models see them near the top of context,
    // while omitting bulky pre-injected library files already summarized with exact imports.
    const included = entries.filter(([p]) => !omitSet.has(p));
    const omitted = entries.map(([p]) => p).filter((p) => omitSet.has(p));
    const sorted = [...included].sort(([a], [b]) => {
      const pa = pinnedSet.has(a) ? 0 : 1;
      const pb = pinnedSet.has(b) ? 0 : 1;
      return pa - pb;
    });
    return {
      contextText: formatFileContext(sorted),
      includedPaths: sorted.map(([p]) => p),
      omittedPaths: omitted,
    };
  }

  const important = new Set([...pinnedSet]);
  [activeFilePath, 'src/App.jsx', 'src/App.tsx', 'src/main.jsx', 'src/main.tsx', 'src/index.css', 'index.html'].forEach((p) => {
    if (p && vfs[p] !== undefined && !omitSet.has(p)) important.add(p);
  });

  // Keep verbatim-injected UI Library component files visible during EDIT & DEBUG turns unless explicitly omitted
  for (const path of Object.keys(vfs)) {
    if (path.startsWith('src/components/library/') && !omitSet.has(path)) {
      important.add(path);
    }
  }

  // Pull in any file explicitly cited in error diagnostics or user message
  const combinedText = `${String(message || '')}\n${String(errorContext || '')}`;
  const citedPaths = [...combinedText.matchAll(/\b((?:src\/)?[A-Za-z0-9_./-]+\.(?:jsx?|tsx?|css|html|json))\b/g)].map((m) => m[1]);
  for (const cited of citedPaths) {
    if (vfs[cited] !== undefined) {
      important.add(cited);
    } else if (vfs[`src/${cited}`] !== undefined) {
      important.add(`src/${cited}`);
    }
  }

  const terms = new Set(combinedText.toLowerCase().match(/[a-z0-9_-]{3,}/g) || []);
  for (const path of Object.keys(vfs)) {
    const haystack = path.toLowerCase();
    for (const term of terms) {
      if (haystack.includes(term)) important.add(path);
    }
  }

  const selected = entries
    .filter(([path]) => important.has(path))
    .sort(([a], [b]) => (pinnedSet.has(a) ? 0 : 1) - (pinnedSet.has(b) ? 0 : 1));
  const chosen = selected.length ? selected : entries.slice(0, 5);
  const chosenSet = new Set(chosen.map(([p]) => p));
  return {
    contextText: formatFileContext(chosen),
    includedPaths: chosen.map(([p]) => p),
    omittedPaths: entries.map(([p]) => p).filter((p) => !chosenSet.has(p)),
  };
}

export function buildChatMessageContent(text, attachments = []) {
  const cleanText = String(text || '');
  const imgs = (attachments || []).filter((a) => a && a.dataUrl);
  if (!imgs.length) return cleanText;
  return [
    { type: 'text', text: cleanText },
    ...imgs.map((img) => ({
      type: 'image_url',
      image_url: { url: img.dataUrl },
    })),
  ];
}

export function resolveVfsImport(fromPath, spec) {
  if (String(spec).startsWith('@/')) {
    return 'src/' + String(spec).slice(2);
  }
  const parts = String(fromPath || '').split('/');
  parts.pop();
  const segs = String(spec).split('/');
  for (const seg of segs) {
    if (seg === '.' || seg === '') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

export function collectStaticProjectIssues(vfs = {}) {
  const issues = [];
  if (isHtmlVfs(vfs)) {
    if (!vfs['index.html']) issues.push('Missing required file: index.html');
    return issues;
  }

  if (!vfs['src/App.jsx'] && !vfs['src/App.tsx']) issues.push('Missing required file: src/App.jsx');
  if (!vfs['src/main.jsx'] && !vfs['src/main.tsx'] && !vfs['src/App.jsx'] && !vfs['src/App.tsx']) {
    issues.push('Missing required file: src/main.jsx');
  }

  const importRe = /import\s+(?:[\s\S]*?)\s+from\s+['"]((?:\.|@\/)[^'"]+)['"]/g;
  const exists = (resolved) => {
    const candidates = [
      resolved,
      resolved + '.tsx',
      resolved + '.ts',
      resolved + '.jsx',
      resolved + '.js',
      resolved + '.json',
      resolved + '.css',
      resolved + '/index.tsx',
      resolved + '/index.ts',
      resolved + '/index.jsx',
      resolved + '/index.js',
    ];
    return candidates.some((c) => vfs[c] !== undefined);
  };

  const isSandboxShimmedAlias = (spec) => {
    const s = String(spec || '').trim();
    return (
      s === '@/lib/utils' ||
      s === '@/lib/cn' ||
      s.startsWith('@/components/ui/') ||
      s.startsWith('@/components/base-ui/') ||
      s.startsWith('@/components/watermelon/') ||
      s.startsWith('@/assets/') ||
      s.startsWith('@/hooks/')
    );
  };

  for (const [path, code] of Object.entries(vfs)) {
    if (!/\.(jsx?|tsx?)$/i.test(path)) continue;
    let match;
    const src = String(code || '');
    importRe.lastIndex = 0;
    while ((match = importRe.exec(src)) !== null) {
      const spec = match[1];
      if (isSandboxShimmedAlias(spec)) continue;
      const resolved = resolveVfsImport(path, spec);
      if (resolved && !exists(resolved)) {
        issues.push(`Broken import in ${path}: "${spec}" (file not found)`);
      }
    }
  }
  return [...new Set(issues)].slice(0, 12);
}
