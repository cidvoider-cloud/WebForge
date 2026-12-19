/**
 * WebForge Studio — Parallel Sub-Agents Orchestrator
 * Splits full website builds across specialized concurrent sub-agents
 * (Design & Styles, Sections & Data, App Shell & Entry) and automatically
 * falls back to sequential one-by-one execution if the provider/model
 * rejects concurrency, rate-limits, or returns incomplete files.
 */

import { splitReasoningContent, parseStreamedVFS, getParsedFilePaths } from './stream-parser.mjs';

export function shouldUseSubAgents({
  mode,
  userMessage,
  existingFiles = {},
  enabled = false,
  isResume = false,
  hasComponentAttachments = false,
  isSectionSwap = false,
} = {}) {
  if (!enabled || isResume) return false;
  if (hasComponentAttachments || isSectionSwap) return false;
  if (mode === 'DISCUSS' || mode === 'DEBUG') return false;
  const msg = String(userMessage || '').trim();
  if (!msg) return false;

  // When explicitly enabled by the user, run sub-agents for fresh website builds
  if (mode === 'BUILD') return true;

  // Also trigger when explicitly enabled and user asks for a full rebuild
  if (/\b(build|create|redesign|rebuild|generate)\b.*\b(website|site|landing page|dashboard|store|portfolio|app)\b/i.test(msg)) {
    const fileCount = Object.keys(existingFiles || {}).length;
    return fileCount <= 3 || /\b(from scratch|complete redesign|full rebuild|sub-?agent|parallel)\b/i.test(msg);
  }
  return false;
}

export function buildSubAgentPlan({ userMessage, isHtml = false }) {
  if (isHtml) {
    return [
      {
        id: 'styles-agent',
        role: 'Design & CSS Agent',
        targetFiles: ['styles.css'],
        summary: 'Craft design tokens, typography, gradients, layout grid, and responsive styles in styles.css',
        instruction: [
          'You are the Design & CSS Sub-Agent working in parallel with the HTML & Script Sub-Agent.',
          'Output ONLY `### FILE: styles.css` containing complete, cohesive, responsive CSS (custom properties, clean typography, hover/focus states, mobile breakpoints).',
          `User website request:\n${userMessage}`,
        ].join('\n\n'),
      },
      {
        id: 'markup-agent',
        role: 'HTML & Logic Agent',
        targetFiles: ['index.html', 'script.js'],
        summary: 'Build semantic markup in index.html (linking styles.css & script.js) and interactive behavior in script.js',
        instruction: [
          'You are the HTML & Logic Sub-Agent working in parallel with the Design & CSS Sub-Agent.',
          'Output ONLY `### FILE: index.html` (which links `<link rel="stylesheet" href="styles.css">` and `<script src="script.js" defer></script>`) and `### FILE: script.js`.',
          'Use clean semantic HTML and rich, realistic domain content.',
          `User website request:\n${userMessage}`,
        ].join('\n\n'),
      },
    ];
  }

  const sharedContract = [
    'SHARED MULTI-AGENT ARCHITECTURE CONTRACT (follow strictly so parallel files integrate cleanly):',
    '- `src/index.css` defines base styles, font imports, subtle animations, and custom utility classes.',
    '- `src/components/ShowcaseSections.jsx` exports named React components: `export function FeatureShowcase({ items, onSelect })`, `export function DetailsSection()`, and `export function SiteFooter()`, plus `export const SITE_DATA = { ... }`.',
    '- `src/App.jsx` imports `{ FeatureShowcase, DetailsSection, SiteFooter, SITE_DATA } from "./components/ShowcaseSections"` (handling props cleanly) and renders the full interactive Header, Hero, interactive state/controls, FeatureShowcase, DetailsSection, and SiteFooter.',
    '- `src/main.jsx` mounts `<App />` into `#root` and imports `./index.css`.',
    '- Use only standard React hooks (`useState`, `useEffect`, `useMemo`) and `lucide-react` icons. Never import nonexistent files.',
  ].join('\n');

  return [
    {
      id: 'design-agent',
      role: 'Design System Agent',
      targetFiles: ['src/index.css'],
      summary: 'Design tokens, typography pairing, ambient background accents, and keyframes in src/index.css',
      instruction: [
        'You are the Design System Sub-Agent running in parallel.',
        sharedContract,
        'YOUR OWNERSHIP: Output ONLY `### FILE: src/index.css`.',
        'Include clean typography rules, smooth scrolling, subtle ambient surface gradients, custom scrollbar styling, and crisp micro-interaction classes.',
        `User website request:\n${userMessage}`,
      ].join('\n\n'),
    },
    {
      id: 'sections-agent',
      role: 'Sections & Content Agent',
      targetFiles: ['src/components/ShowcaseSections.jsx'],
      summary: 'Modular domain sections, interactive cards, and realistic copy in src/components/ShowcaseSections.jsx',
      instruction: [
        'You are the Sections & Content Sub-Agent running in parallel.',
        sharedContract,
        'YOUR OWNERSHIP: Output ONLY `### FILE: src/components/ShowcaseSections.jsx`.',
        'Export named `SITE_DATA`, `FeatureShowcase`, `DetailsSection`, and `SiteFooter`. Make all props optional with safe defaults so it never throws even if called with no props.',
        'Use rich, authentic domain copy (no lorem ipsum) and Tailwind CSS + lucide-react icons.',
        `User website request:\n${userMessage}`,
      ].join('\n\n'),
    },
    {
      id: 'app-agent',
      role: 'App Shell & Logic Agent',
      targetFiles: ['src/App.jsx', 'src/main.jsx'],
      summary: 'Navigation, hero experience, interactive filters/modals, and entry wiring in src/App.jsx & src/main.jsx',
      instruction: [
        'You are the App Shell & Logic Sub-Agent running in parallel.',
        sharedContract,
        'YOUR OWNERSHIP: Output ONLY `### FILE: src/App.jsx` and `### FILE: src/main.jsx`.',
        'In `src/App.jsx`, import `{ FeatureShowcase, DetailsSection, SiteFooter, SITE_DATA } from "./components/ShowcaseSections"` and compose a complete, cohesive, responsive application with real interactive state.',
        `User website request:\n${userMessage}`,
      ].join('\n\n'),
    },
  ];
}

export function isConcurrencyOrProviderRejection(err) {
  const msg = String(err?.message || err || '').toLowerCase();
  return /429|rate limit|too many requests|concurrent|slot|busy|503|502|504|overloaded|failed to fetch|network|timeout/i.test(msg);
}

async function executeSingleSubAgent({ task, provider, systemPrompt, attachments, webContext, signal, onUpdate }) {
  const startedAt = Date.now();
  onUpdate?.({ id: task.id, status: 'running', startedAt, activeFile: task.targetFiles[0] || '', files: [] });

  const promptParts = [
    webContext || '',
    task.instruction,
    'Output ONLY complete `### FILE: path` fenced code blocks for your assigned files. No extra markdown commentary.',
  ].filter(Boolean);

  const payload = attachments?.length
    ? [{ type: 'text', text: promptParts.join('\n\n') }, ...attachments.map((img) => ({ type: 'image_url', image_url: { url: img.dataUrl } }))]
    : promptParts.join('\n\n');

  let reasoning = '';
  const raw = await provider.generate(
    systemPrompt,
    payload,
    (_chunk, full, sseReasoning) => {
      const split = splitReasoningContent(full);
      reasoning = [sseReasoning, split.reasoning].filter(Boolean).join('\n\n').trim();
      const parsedPaths = getParsedFilePaths(split.content, { includePartial: true });
      onUpdate?.({
        id: task.id,
        status: 'running',
        chars: full.length,
        elapsedSec: ((Date.now() - startedAt) / 1000).toFixed(1),
        activeFile: parsedPaths[parsedPaths.length - 1] || task.targetFiles[0] || '',
        files: parsedPaths,
      });
    },
    [],
    { signal }
  );

  const split = splitReasoningContent(raw);
  const parsedFiles = parseStreamedVFS(split.content, {}, { includePartial: false });
  const fileList = Object.keys(parsedFiles);

  if (!fileList.length) {
    throw new Error(`Sub-agent "${task.role}" did not emit complete file blocks.`);
  }

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  onUpdate?.({
    id: task.id,
    status: 'done',
    elapsedSec,
    files: fileList,
    chars: raw.length,
  });

  return {
    id: task.id,
    role: task.role,
    files: parsedFiles,
    fileList,
    reasoning: [reasoning, split.reasoning].filter(Boolean).join('\n\n').trim(),
    chars: raw.length,
    elapsedSec,
  };
}

/**
 * Attempt to execute all planned sub-agents simultaneously.
 * If concurrency fails (429, local single-slot LLM, network rejection, or incomplete output),
 * automatically runs any failed/remaining sub-agents one-by-one sequentially.
 */
export async function runSubAgents({
  provider,
  systemPrompt,
  userMessage,
  attachments = [],
  webContext = '',
  isHtml = false,
  onPlan,
  onAgentUpdate,
  onFallback,
  signal,
}) {
  const plan = buildSubAgentPlan({ userMessage, isHtml });
  onPlan?.(plan);

  const mergedFiles = {};
  const reasoningParts = [];
  let totalChars = 0;
  let mode = 'parallel';
  let fallbackReason = '';

  const results = await Promise.allSettled(
    plan.map((task) =>
      executeSingleSubAgent({
        task,
        provider,
        systemPrompt,
        attachments,
        webContext,
        signal,
        onUpdate: onAgentUpdate,
      })
    )
  );

  const failedTasks = [];
  let firstErrorMsg = '';

  results.forEach((res, idx) => {
    const task = plan[idx];
    if (res.status === 'fulfilled') {
      Object.assign(mergedFiles, res.value.files);
      totalChars += res.value.chars || 0;
      if (res.value.reasoning) {
        reasoningParts.push(`[${task.role}]\n${res.value.reasoning}`);
      }
    } else {
      if (res.reason?.name === 'AbortError' || signal?.aborted) {
        throw res.reason;
      }
      if (!firstErrorMsg) firstErrorMsg = res.reason?.message || 'Parallel execution rejected by provider';
      failedTasks.push(task);
      onAgentUpdate?.({
        id: task.id,
        status: 'retrying',
        error: res.reason?.message || 'Retrying sequentially…',
      });
    }
  });

  // Automatic graceful fallback: run failed tasks one-by-one sequentially
  if (failedTasks.length > 0) {
    mode = 'sequential-fallback';
    fallbackReason = isConcurrencyOrProviderRejection(firstErrorMsg)
      ? `Provider rejected parallel calls (${firstErrorMsg.slice(0, 90)}) — switched to sequential one-by-one execution.`
      : `Parallel step needed retry (${firstErrorMsg.slice(0, 90)}) — running remaining agents one by one.`;

    onFallback?.({ mode, reason: fallbackReason, remaining: failedTasks.map((t) => t.role) });

    for (const task of failedTasks) {
      if (signal?.aborted) {
        const abortErr = new Error('Aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      try {
        const seqRes = await executeSingleSubAgent({
          task,
          provider,
          systemPrompt,
          attachments,
          webContext,
          signal,
          onUpdate: onAgentUpdate,
        });
        Object.assign(mergedFiles, seqRes.files);
        totalChars += seqRes.chars || 0;
        if (seqRes.reasoning) {
          reasoningParts.push(`[${task.role} · sequential]\n${seqRes.reasoning}`);
        }
      } catch (seqErr) {
        if (seqErr?.name === 'AbortError' || signal?.aborted) throw seqErr;
        onAgentUpdate?.({
          id: task.id,
          status: 'failed',
          error: seqErr?.message || 'Sub-agent failed',
        });
      }
    }
  }

  // Validate that an entry file was produced; otherwise tell caller to fall back to single-agent build
  const hasEntry = isHtml
    ? Boolean(mergedFiles['index.html'])
    : Boolean(mergedFiles['src/App.jsx'] || mergedFiles['src/App.tsx']);

  if (!hasEntry) {
    return {
      ok: false,
      mode: 'single-fallback',
      files: mergedFiles,
      plan,
      reasoning: reasoningParts.join('\n\n'),
      totalChars,
      fallbackReason: fallbackReason || 'Sub-agents did not produce a complete entry file — switching to single-agent build.',
    };
  }

  return {
    ok: true,
    mode,
    files: mergedFiles,
    plan,
    reasoning: reasoningParts.join('\n\n'),
    totalChars,
    fallbackReason,
  };
}

const VISUAL_SITE_PROMPT_RE = /\b(roastery|coffee|cafe|bakery|restaurant|dining|boutique|store|shop|e-?commerce|portfolio|studio|agency|hotel|resort|travel|gallery|editorial|magazine|landing page|brand|website|fashion|interior|architecture)\b/i;

const PHOTO_REQUIRED_PROMPT_RE = /\b(roastery|coffee|cafe|bakery|restaurant|dining|boutique|store|shop|e-?commerce|hotel|resort|travel|gallery|fashion|interior|architecture|ceramic|florist|jewelry|salon|gym|fitness)\b/i;
const TECH_DASHBOARD_PROMPT_RE = /\b(saas|dashboard|observability|telemetry|analytics|devops|cloud|api|developer|platform|edge|monitoring|metrics|infrastructure|terminal|cli|database|benchmark|workflow|orchestration)\b/i;

/**
 * Pure deterministic QA defect analyzer run alongside Vision self-review.
 * Catches concrete runtime, layout, photography, and dead-button defects automatically.
 */
export function detectDeterministicDefects(audit = {}, userPrompt = '') {
  const defects = [];
  const errors = Array.isArray(audit.errors) ? audit.errors : [];
  if (errors.length > 0) {
    defects.push({
      severity: 'high',
      code: 'RUNTIME_ERROR',
      issue: `Preview reported ${errors.length} error(s): ${errors.slice(0, 2).join(' | ')}`,
      fix: 'Fix the compile or runtime exception immediately so the preview mounts cleanly with zero errors.',
    });
  }

  if ((audit.textLength ?? 0) < 40) {
    defects.push({
      severity: 'high',
      code: 'EMPTY_RENDER',
      issue: 'The rendered preview appears blank or nearly empty.',
      fix: 'Ensure src/App.jsx exports a valid React component rendering complete visible sections.',
    });
  }

  if (audit.horizontalOverflow) {
    defects.push({
      severity: 'high',
      code: 'HORIZONTAL_OVERFLOW',
      issue: `Horizontal overflow detected (scrollWidth ${audit.scrollWidth || '?'}px > viewport ${audit.viewportWidth || '?'}px).`,
      fix: 'Constrain wide grids/sections with max-w-full, overflow-x-hidden, and responsive flex/grid classes.',
    });
  }

  if ((audit.brokenImgs ?? 0) > 0) {
    defects.push({
      severity: 'high',
      code: 'BROKEN_IMAGES',
      issue: `${audit.brokenImgs} image(s) failed to load in the preview.`,
      fix: 'Replace broken image URLs with verified URLs from search_images.',
    });
  }

  const promptText = String(userPrompt || '');
  const hasRichVectorVisuals = (audit.richSvgCount ?? 0) > 0 || (audit.canvasCount ?? 0) > 0;
  const isTechOrSaas = TECH_DASHBOARD_PROMPT_RE.test(promptText) && !PHOTO_REQUIRED_PROMPT_RE.test(promptText);
  const needsPhotography =
    PHOTO_REQUIRED_PROMPT_RE.test(promptText) ||
    (VISUAL_SITE_PROMPT_RE.test(promptText) && !isTechOrSaas && !hasRichVectorVisuals);

  if ((audit.imgCount ?? 0) === 0 && needsPhotography) {
    defects.push({
      severity: 'high',
      code: 'MISSING_IMAGERY',
      issue: 'The generated website has 0 <img> elements despite being a visual brand/editorial/commerce site.',
      fix: 'Call search_images to fetch verified high-resolution photography and render crisp <img src="..." alt="..." className="object-cover" /> visuals in the hero and product/feature cards.',
    });
  }

  const deadTriggers = (Array.isArray(audit.interactionChecks) ? audit.interactionChecks : []).filter(
    (c) => c && c.domChanged === false && /\b(cart|bag|basket|menu|filter|tab|reserve|book|checkout|open)\b/i.test(String(c.label || ''))
  );
  if (deadTriggers.length > 0) {
    defects.push({
      severity: 'high',
      code: 'DEAD_INTERACTIVE_CONTROL',
      issue: `Interactive trigger(s) did not visibly respond on click: ${deadTriggers.map((d) => `"${d.label}"`).join(', ')}.`,
      fix: 'Wire click handlers and visible state (e.g. open the Cart drawer even when empty, toggle filter tabs, open modal/menu cleanly) so every button visibly responds.',
    });
  }

  const errorTriggers = (Array.isArray(audit.interactionChecks) ? audit.interactionChecks : []).filter(
    (c) => c && Number(c.newErrors) > 0
  );
  if (errorTriggers.length > 0) {
    defects.push({
      severity: 'high',
      code: 'CLICK_RUNTIME_ERROR',
      issue: `Clicking "${errorTriggers[0].label}" triggered a runtime error.`,
      fix: 'Guard the click handler and rendered state so interacting with controls never throws.',
    });
  }

  return defects;
}

function parseJsonVerdict(rawText = '') {
  const clean = String(rawText || '').trim();
  const fenced = clean.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : clean;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

/**
 * OpenCode / Qwen Code style context-isolated depth-1 sub-agent dispatcher.
 * Supports:
 *  - `explore`: read-only codebase inspection
 *  - `visual-qa`: live preview DOM + interactive check + Vision screenshot review
 *  - `module-builder`: scoped helper/component authoring
 */
export async function runDelegatedSubAgent({
  role = 'explore',
  prompt = '',
  targetPaths = [],
  provider,
  vfs = {},
  systemPrompt = '',
  userPrompt = '',
  inspectPreview = null,
  webSearch = null,
  runHarness = null,
  signal = null,
  onUpdate = null,
} = {}) {
  const normalizedRole = ['explore', 'visual-qa', 'module-builder'].includes(role) ? role : 'explore';
  const agentId = `sub-${normalizedRole}-${Date.now().toString(36).slice(-4)}`;
  const startedAt = Date.now();
  const roleTitle =
    normalizedRole === 'visual-qa'
      ? 'Visual QA Reviewer'
      : normalizedRole === 'module-builder'
        ? 'Module Builder'
        : 'Codebase Explorer';

  onUpdate?.({
    id: agentId,
    role: roleTitle,
    status: 'running',
    targetPaths,
    detail: normalizedRole === 'visual-qa' ? 'Inspecting rendered preview…' : 'Running isolated sub-agent…',
  });

  try {
    if (normalizedRole === 'visual-qa') {
      const audit = typeof inspectPreview === 'function'
        ? await inspectPreview({ checkInteractions: true, includeScreenshot: true })
        : { ok: false, errors: ['Preview inspector unavailable'] };

      const deterministicDefects = detectDeterministicDefects(audit, userPrompt || prompt);

      // Resolve Vision model: prefer explicitly configured Vision role model, else active model if Vision-capable
      const visionRoleModel = provider?.roleModels?.vision || '';
      const activeCaps = typeof provider?.getModelCapabilities === 'function'
        ? provider.getModelCapabilities(visionRoleModel || provider.model, provider.type)
        : { vision: false };
      const canUseVision = Boolean(
        provider &&
        audit?.screenshotDataUrl &&
        (visionRoleModel || activeCaps.vision)
      );

      let visionReview = null;
      if (canUseVision && typeof provider.generate === 'function') {
        onUpdate?.({
          id: agentId,
          role: roleTitle,
          status: 'running',
          targetPaths: ['preview'],
          detail: 'Inspecting preview screenshot with Vision…',
        });

        const qaPromptText = [
          'You are a strict Senior Design & QA Engineer reviewing a freshly built website screenshot + DOM audit.',
          `Original user request: ${userPrompt || prompt}`,
          `DOM Audit: ${JSON.stringify({
            errors: audit.errors,
            textLength: audit.textLength,
            headings: audit.headings,
            imgCount: audit.imgCount,
            brokenImgs: audit.brokenImgs,
            horizontalOverflow: audit.horizontalOverflow,
            backgroundColor: audit.backgroundColor,
            interactionChecks: audit.interactionChecks,
          })}`,
          'Look closely at the screenshot and DOM audit. Check for:',
          '1. Broken layout, overlapping text, clipped headers, or low contrast.',
          '2. Missing imagery or generic dark-card aesthetic mismatch for the brand.',
          '3. Non-functional buttons/drawers/tabs or missing requested sections.',
          'Respond ONLY with valid JSON: { "verdict": "PASS" | "NEEDS_FIX", "summary": "1 sentence", "defects": [ { "severity": "high" | "medium", "issue": "...", "fix": "..." } ] }',
        ].join('\n\n');

        const multimodalContent = [
          { type: 'text', text: qaPromptText },
          { type: 'image_url', image_url: { url: audit.screenshotDataUrl } },
        ];

        try {
          const rawReview = await provider.generate(
            'You are a concise, strict visual QA reviewer. Output valid JSON only.',
            multimodalContent,
            () => {},
            [],
            { signal, model: visionRoleModel || provider.model }
          );
          const split = splitReasoningContent(rawReview);
          visionReview = parseJsonVerdict(split.content);
        } catch (visionErr) {
          if (visionErr?.name === 'AbortError') throw visionErr;
          visionReview = null;
        }
      }

      const llmDefects = Array.isArray(visionReview?.defects)
        ? visionReview.defects.filter((d) => d && d.issue).map((d) => ({
            severity: d.severity === 'medium' ? 'medium' : 'high',
            code: 'VISUAL_QA',
            issue: String(d.issue),
            fix: String(d.fix || 'Fix this visual defect cleanly.'),
          }))
        : [];

      // Deduplicate deterministic + Vision defects
      const allDefects = [...deterministicDefects, ...llmDefects];
      const highDefects = allDefects.filter((d) => d.severity === 'high');
      const verdict = highDefects.length > 0 ? 'NEEDS_FIX' : 'PASS';
      const summary =
        visionReview?.summary ||
        (verdict === 'PASS'
          ? `Preview passed QA (${audit.imgCount ?? 0} images, 0 errors, responsive layout).`
          : `Found ${highDefects.length} issue(s): ${highDefects.map((d) => d.issue).join('; ').slice(0, 180)}`);

      const durationMs = Math.max(1, Date.now() - startedAt);
      onUpdate?.({
        id: agentId,
        role: roleTitle,
        status: 'done',
        targetPaths: ['preview'],
        durationMs,
        detail: `${verdict === 'PASS' ? 'Passed' : `${highDefects.length} fix(es) needed`}${canUseVision ? ' · Vision' : ' · DOM'}`,
      });

      return {
        ok: true,
        role: normalizedRole,
        verdict,
        usedVision: canUseVision,
        summary,
        defects: allDefects,
        audit: {
          errors: audit.errors,
          imgCount: audit.imgCount,
          brokenImgs: audit.brokenImgs,
          horizontalOverflow: audit.horizontalOverflow,
          interactionChecks: audit.interactionChecks,
        },
      };
    }

    // `explore` or `module-builder`: run context-isolated depth=1 agent harness
    if (typeof runHarness === 'function') {
      const subSystem =
        normalizedRole === 'explore'
          ? 'You are WebForge Codebase Explorer (read-only). Inspect workspace files and return a concise structured summary.'
          : `${systemPrompt}\n\nYou are WebForge Module Builder. Author only the requested scoped module(s) cleanly with complete runnable code.`;

      const subRes = await runHarness({
        provider,
        systemPrompt: subSystem,
        userContent: targetPaths.length
          ? `Focus paths: ${targetPaths.join(', ')}\n\nTask: ${prompt}`
          : prompt,
        vfs,
        depth: 1,
        maxSteps: normalizedRole === 'explore' ? 5 : 6,
        allowWrite: normalizedRole === 'module-builder',
        allowPreview: false,
        allowWebSearch: normalizedRole === 'explore' && typeof webSearch === 'function',
        allowDelegate: false,
        webSearch,
        signal,
      });

      const durationMs = Math.max(1, Date.now() - startedAt);
      onUpdate?.({
        id: agentId,
        role: roleTitle,
        status: 'done',
        targetPaths: subRes.touchedFiles?.length ? subRes.touchedFiles : targetPaths,
        durationMs,
        detail: subRes.touchedFiles?.length
          ? `Wrote ${subRes.touchedFiles.join(', ')}`
          : `${subRes.toolHistory?.length || 0} tool steps`,
      });

      return {
        ok: true,
        role: normalizedRole,
        verdict: 'DONE',
        summary: subRes.finalText || 'Completed sub-task.',
        touchedFiles: subRes.touchedFiles || [],
      };
    }

    throw new Error(`Sub-agent "${normalizedRole}" requires harness runner.`);
  } catch (err) {
    const durationMs = Math.max(1, Date.now() - startedAt);
    onUpdate?.({
      id: agentId,
      role: roleTitle,
      status: 'failed',
      targetPaths,
      durationMs,
      detail: err?.message?.slice(0, 80) || 'Failed',
    });
    if (err?.name === 'AbortError') throw err;
    return {
      ok: false,
      role: normalizedRole,
      verdict: 'ERROR',
      error: err?.message || String(err),
    };
  }
}

