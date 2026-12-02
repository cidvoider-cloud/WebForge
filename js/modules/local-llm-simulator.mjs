/**
 * WebForge Studio — Built-in Local LLM Simulation Engine & Blind-Model Payload Auditor
 *
 * Pure, DOM-free ES module activated by the Simulation Key (`wf-sim-local`).
 * Intercepts strictly at the provider transport boundary (model discovery & streaming chat)
 * so 100% of WebForge's real prompt assembly, UI Library verbatim injection, stream parsing,
 * compile/static checks, preview rendering, and bounded auto-fix loops execute end-to-end.
 *
 * ZERO external network calls. ZERO stored user secrets.
 */

export const SIMULATION_KEY = 'wf-sim-local';

export const SIMULATION_SCENARIOS = Object.freeze([
  {
    id: 'clean',
    label: 'Clean',
    description: 'Happy-path local coder: prose hello replies, restyled UI Library builds, and surgical follow-up edits.',
  },
  {
    id: 'prose-only',
    label: 'Prose Only',
    description: 'Omits ### FILE: blocks on attempt 1 to test WebForge format-repair recovery.',
  },
  {
    id: 'truncated',
    label: 'Truncated',
    description: 'Cuts off mid-file on attempt 1 to test WebForge focused continuation recovery.',
  },
  {
    id: 'broken-import',
    label: 'Broken Import',
    description: 'Emits a nonexistent relative import on attempt 1 to test static/preview auto-fix recovery.',
  },
  {
    id: 'long-think',
    label: 'Long Think',
    description: 'Streams an extended <think> reasoning trace before emitting valid file blocks.',
  },
  {
    id: 'fail-once-then-recover',
    label: 'Auto-Fail Once',
    description: 'Injects a realistic local-LLM failure on attempt 1, then recovers cleanly on retry/auto-fix.',
  },
]);

export const SIMULATION_MODELS = Object.freeze([
  {
    id: 'strata-sim-coder-32b',
    name: 'Strata Sim Coder 32B (Clean)',
    free: true,
    contextLength: 32768,
    simulated: true,
    capabilities: { vision: true, reasoning: true, tools: true, webSearch: false },
  },
  {
    id: 'strata-sim-7b-faults',
    name: 'Strata Sim 7B (Fault Injector)',
    free: true,
    contextLength: 16384,
    simulated: true,
    capabilities: { vision: false, reasoning: true, tools: false, webSearch: false },
  },
  {
    id: 'strata-sim-blind-auditor',
    name: 'Strata Sim Blind Auditor',
    free: true,
    contextLength: 32768,
    simulated: true,
    capabilities: { vision: true, reasoning: true, tools: true, webSearch: false },
  },
]);

const VALID_SCENARIO_IDS = new Set(SIMULATION_SCENARIOS.map((s) => s.id));

export function isSimulationKey(key = '') {
  return String(key || '').trim().toLowerCase() === SIMULATION_KEY;
}

export function normalizeSimulationScenario(scenario = 'clean') {
  const s = String(scenario || 'clean').trim().toLowerCase();
  return VALID_SCENARIO_IDS.has(s) ? s : 'clean';
}

function estimateRoughTokens(text = '') {
  const len = String(text || '').length;
  return len ? Math.ceil(len / 3.8) : 0;
}

function flattenMessageText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : part?.text || ''))
      .filter(Boolean)
      .join('\n');
  }
  return String(content || '');
}

/**
 * Extracts VFS files visible to the blind LLM from the `### FILE:` blocks inside `userPrompt`.
 */
export function extractVisibleVfsFromPrompt(userPrompt = '') {
  const files = {};
  const text = String(userPrompt || '').replace(/\r\n/g, '\n');
  const lines = text.split('\n');
  let i = 0;
  while (i < lines.length) {
    const m = lines[i].match(/^###\s+FILE:\s*(.+?)\s*$/i);
    if (!m) {
      i += 1;
      continue;
    }
    const filePath = m[1].trim().replace(/^[`'"]+|[`'"]+$/g, '');
    let openIdx = -1;
    for (let j = i + 1; j < Math.min(lines.length, i + 4); j += 1) {
      if (/^\s*```/.test(lines[j])) {
        openIdx = j;
        break;
      }
    }
    if (openIdx === -1) {
      i += 1;
      continue;
    }
    let closeIdx = -1;
    for (let j = openIdx + 1; j < lines.length; j += 1) {
      if (/^\s*```\s*$/.test(lines[j])) {
        closeIdx = j;
        break;
      }
    }
    if (closeIdx !== -1) {
      files[filePath] = lines.slice(openIdx + 1, closeIdx).join('\n');
      i = closeIdx + 1;
    } else {
      i = openIdx + 1;
    }
  }
  return files;
}

/**
 * Extracts injected UI Library metadata strictly from what the blind LLM sees in the prompt.
 */
export function extractInjectedComponentsFromPrompt(userPrompt = '') {
  const text = String(userPrompt || '');
  const entries = [];
  const blockRe =
    /\d+\.\s+"([^"]+)"\s+\(from\s+([^·)]+?)\s*·\s*([^)]+)\)\s*\n\s*-\s*ALREADY INJECTED VERBATIM AT:\s*`([^`]+)`\s*\n\s*-\s*EXACT IMPORT STATEMENT[^:]*:\s*`([^`]+)`/g;
  let m;
  while ((m = blockRe.exec(text)) !== null) {
    entries.push({
      componentName: m[1].trim(),
      libraryName: m[2].trim(),
      category: m[3].trim(),
      path: m[4].trim(),
      importStatement: m[5].trim(),
    });
  }
  return entries;
}

/**
 * Audits the exact raw payload sent to a blind LLM (with zero hidden knowledge of Studio state).
 */
export function parseBlindPayloadAudit({
  systemPrompt = '',
  userPrompt = '',
  history = [],
  model = '',
  providerId = '',
  includedPaths = null,
  omittedPaths = null,
} = {}) {
  const sysText = String(systemPrompt || '');
  const userText = flattenMessageText(userPrompt);
  const visibleVfs = extractVisibleVfsFromPrompt(userText);
  const visiblePaths = Array.isArray(includedPaths) ? includedPaths : Object.keys(visibleVfs);
  const injectedComponents = extractInjectedComponentsFromPrompt(userText);

  const modeMatch = userText.match(/\bMode:\s*(BUILD|EDIT|DEBUG|DISCUSS)\b/);
  const isFormatRepair = /Convert the following response strictly into WebForge ### FILE:/i.test(userText);
  const isContinuation = /previous output was truncated before closing the code block/i.test(userText);
  const isDebugAutoFix = /DEBUG MODE:|Preview diagnostics:|Static checks:/i.test(userText);
  const isV2SlotPlan = /Return strict JSON|Plan schema|slot/i.test(userText) && !modeMatch;

  const requestMode = isFormatRepair
    ? 'REPAIR'
    : isContinuation
      ? 'CONTINUE'
      : isDebugAutoFix
        ? 'DEBUG'
        : modeMatch
          ? modeMatch[1]
          : 'BUILD';

  const instrMatch = userText.match(/User instruction:\s*\n([\s\S]*?)(?:\n\n## |\n\nMode: |\n\nOutput valid complete file blocks|$)/);
  const userInstruction = instrMatch ? instrMatch[1].trim() : userText.slice(0, 280).trim();

  const adherence = /You may update domain copy, links, props, or minor color tokens/i.test(userText)
    ? 'adapt'
    : /do NOT alter the component's structure, classes, or styling/i.test(userText)
      ? 'strict'
      : 'none';

  const auditWarnings = [];
  if (
    requestMode === 'DISCUSS' &&
    /Output ONLY complete file blocks/i.test(sysText) &&
    !/(?:\*\*)?BUILD(?:\*\*)?,\s*(?:\*\*)?EDIT(?:\*\*)?,\s*or\s*(?:\*\*)?DEBUG(?:\*\*)?/i.test(sysText) &&
    !/In\s+(?:\*\*)?DISCUSS(?:\*\*)?\s+mode[\s\S]{0,120}plain text/i.test(sysText)
  ) {
    auditWarnings.push('System prompt instructs file-blocks-only at top while user prompt requests DISCUSS prose.');
  }
  if (
    injectedComponents.length > 0 &&
    adherence === 'strict' &&
    /\b(theme|color|palette|restyle|style|brand|vision)\b/i.test(userInstruction)
  ) {
    auditWarnings.push('User asked to restyle attached UI Library blocks, but prompt enforces strict no-styling-edits mode.');
  }
  if (requestMode === 'EDIT') {
    const missingLibFiles = injectedComponents.filter((c) => !visibleVfs[c.path]).map((c) => c.path);
    if (missingLibFiles.length) {
      auditWarnings.push(`Injected library file(s) missing from EDIT context: ${missingLibFiles.join(', ')}`);
    }
  }
  if (isDebugAutoFix) {
    const citedPaths = [...userText.matchAll(/\b(src\/[A-Za-z0-9_./-]+\.(?:jsx?|tsx?|css))\b/g)].map((x) => x[1]);
    const uniqueCited = [...new Set(citedPaths)];
    const missingCited = uniqueCited.filter((p) => !visibleVfs[p]);
    if (missingCited.length) {
      auditWarnings.push(`Error cites file(s) omitted from DEBUG context: ${missingCited.join(', ')}`);
    }
  }

  return {
    timestamp: Date.now(),
    providerId: String(providerId || ''),
    modelId: String(model || ''),
    isSimulated: true,
    requestMode,
    adherence,
    isFormatRepair,
    isContinuation,
    isDebugAutoFix,
    isV2SlotPlan,
    userInstruction,
    systemPromptChars: sysText.length,
    systemPromptTokens: estimateRoughTokens(sysText),
    userPayloadChars: userText.length,
    userPayloadTokens: estimateRoughTokens(userText),
    historyCount: Array.isArray(history) ? history.length : 0,
    includedVfsPaths: visiblePaths,
    omittedVfsPaths: Array.isArray(omittedPaths) ? omittedPaths : [],
    injectedLibraryComponents: injectedComponents,
    auditWarnings,
    rawSystemPrompt: sysText.slice(0, 12000),
    rawUserPayload: userText.slice(0, 18000),
  };
}

function deriveThemeFromPrompt(instruction = '') {
  const lower = String(instruction || '').toLowerCase();
  if (/emerald|green|botanical|forest|sage|mint/.test(lower)) {
    return {
      brandName: 'Verdant Studio',
      tagline: 'Precision audio hardware for calm workspaces',
      bgHex: '#0A120F',
      surfaceHex: '#111D18',
      accentHex: '#10B981',
      accentSoft: 'rgba(16, 185, 129, 0.14)',
      accentTextClass: 'text-emerald-400',
      accentBgClass: 'bg-emerald-500 hover:bg-emerald-400 text-slate-950',
      accentBorderClass: 'border-emerald-500/30',
      paletteLabel: 'Botanical Emerald',
    };
  }
  if (/cobalt|blue|ocean|sky|navy|indigo/.test(lower)) {
    return {
      brandName: 'Kestrel Systems',
      tagline: 'Deterministic cloud telemetry for modern engineering teams',
      bgHex: '#0B1120',
      surfaceHex: '#131C31',
      accentHex: '#38BDF8',
      accentSoft: 'rgba(56, 189, 248, 0.14)',
      accentTextClass: 'text-sky-400',
      accentBgClass: 'bg-sky-500 hover:bg-sky-400 text-slate-950',
      accentBorderClass: 'border-sky-500/30',
      paletteLabel: 'Deep Cobalt',
    };
  }
  if (/light|paper|cream|ivory|minimal|terracotta|editorial/.test(lower)) {
    return {
      brandName: 'Solstice Atelier',
      tagline: 'Architectural lighting and acoustic panels built to last',
      bgHex: '#F7F5F0',
      surfaceHex: '#FFFFFF',
      accentHex: '#B45309',
      accentSoft: 'rgba(180, 83, 9, 0.10)',
      accentTextClass: 'text-amber-700',
      accentBgClass: 'bg-amber-700 hover:bg-amber-800 text-white',
      accentBorderClass: 'border-amber-700/25',
      paletteLabel: 'Warm Architectural Paper',
      isLight: true,
    };
  }
  return {
    brandName: 'Meridian Acoustics',
    tagline: 'Studio-grade acoustic instruments crafted for clarity',
    bgHex: '#0B0C10',
    surfaceHex: '#14161D',
    accentHex: '#F59E0B',
    accentSoft: 'rgba(245, 158, 11, 0.14)',
    accentTextClass: 'text-amber-400',
    accentBgClass: 'bg-amber-500 hover:bg-amber-400 text-zinc-950',
    accentBorderClass: 'border-amber-500/30',
    paletteLabel: 'Obsidian Amber',
  };
}

function buildRestyledHeroSource(componentName, theme) {
  const isLight = Boolean(theme.isLight);
  const bgCls = isLight ? 'bg-[#F7F5F0] text-zinc-950' : 'bg-[#0B0C10] text-zinc-100';
  const subCls = isLight ? 'text-zinc-600' : 'text-zinc-400';
  const cardCls = isLight
    ? 'bg-white border-zinc-200/90 text-zinc-900'
    : 'bg-[#14161D] border-white/10 text-zinc-100';

  return `import React from 'react';
import { ArrowRight, Play, ShieldCheck, Sliders } from 'lucide-react';

export default function ${componentName}({
  brandName = ${JSON.stringify(theme.brandName)},
  headline = 'Reference-grade sound shaped for every room',
  subheadline = ${JSON.stringify(theme.tagline + '. Engineered in Zurich with anodized aluminum enclosures and zero-latency room calibration.')},
  primaryCta = 'Book Listening Session',
  onPrimaryAction,
}) {
  return (
    <section className="${bgCls} relative overflow-hidden border-b ${isLight ? 'border-zinc-200' : 'border-white/10'}">
      <div className="mx-auto max-w-6xl px-6 py-20 lg:py-28">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7">
            <p className="text-xs font-medium uppercase tracking-[0.18em] ${theme.accentTextClass}">
              {brandName} · Series 04
            </p>
            <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl lg:text-[3.5rem] lg:leading-[1.06]">
              {headline}
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed sm:text-lg ${subCls}">
              {subheadline}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onPrimaryAction}
                className="inline-flex items-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold transition-colors ${theme.accentBgClass}"
              >
                <span>{primaryCta}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <a
                href="#capabilities"
                className="inline-flex items-center gap-2 rounded-lg border ${isLight ? 'border-zinc-300 text-zinc-800 hover:bg-zinc-100' : 'border-white/15 text-zinc-200 hover:bg-white/5'} px-5 py-3 text-sm font-medium transition-colors"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>Explore Architecture</span>
              </a>
            </div>
            <div className="mt-10 grid grid-cols-3 gap-6 border-t ${isLight ? 'border-zinc-200' : 'border-white/10'} pt-6 max-w-lg">
              <div>
                <div className="font-mono text-2xl font-semibold tabular-nums">0.4ms</div>
                <div className="mt-1 text-xs ${subCls}">DSP room latency</div>
              </div>
              <div>
                <div className="font-mono text-2xl font-semibold tabular-nums">118 dB</div>
                <div className="mt-1 text-xs ${subCls}">Dynamic range</div>
              </div>
              <div>
                <div className="font-mono text-2xl font-semibold tabular-nums">10 yr</div>
                <div className="mt-1 text-xs ${subCls}">Hardware warranty</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border p-6 ${cardCls}">
              <div className="flex items-center justify-between border-b ${isLight ? 'border-zinc-200' : 'border-white/10'} pb-4">
                <div>
                  <div className="text-xs font-mono uppercase tracking-wider ${subCls}">Acoustic Profile</div>
                  <div className="mt-1 text-sm font-semibold">Nearfield Reference Monitor</div>
                </div>
                <Sliders className="h-4 w-4 ${theme.accentTextClass}" aria-hidden="true" />
              </div>
              <div className="mt-6 space-y-4">
                {[
                  { band: 'Sub-Bass (28–80 Hz)', level: '92%', response: '+0.2 dB' },
                  { band: 'Vocal Presence (1–4 kHz)', level: '98%', response: '0.0 dB' },
                  { band: 'Air & Harmonics (10–24 kHz)', level: '95%', response: '-0.1 dB' },
                ].map((row) => (
                  <div key={row.band}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="${subCls}">{row.band}</span>
                      <span className="font-mono tabular-nums font-medium">{row.response}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full ${isLight ? 'bg-zinc-100' : 'bg-white/10'}">
                      <div
                        className="h-full rounded-full"
                        style={{ width: row.level, backgroundColor: '${theme.accentHex}' }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-6 flex items-center gap-2 border-t ${isLight ? 'border-zinc-200' : 'border-white/10'} pt-4 text-xs ${subCls}">
                <ShieldCheck className="h-4 w-4 ${theme.accentTextClass}" aria-hidden="true" />
                <span>Factory calibrated · Individual anechoic measurement included</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
`;
}

function buildRestyledTestimonialsSource(componentName, theme, extraTestimonials = []) {
  const isLight = Boolean(theme.isLight);
  const bgCls = isLight ? 'bg-white text-zinc-950' : 'bg-[#0E1016] text-zinc-100';
  const subCls = isLight ? 'text-zinc-600' : 'text-zinc-400';
  const cardCls = isLight
    ? 'bg-[#F7F5F0] border-zinc-200 text-zinc-900'
    : 'bg-[#14161D] border-white/10 text-zinc-100';

  const baseQuotes = [
    {
      quote:
        'Switching our mastering suite to Series 04 cut translation revisions in half. Low-end decay is honest down to 30 Hz without acoustic fatigue.',
      author: 'Hannah Lindholm',
      role: 'Lead Mastering Engineer · Nordklang Audio',
      metric: '-52% revision cycles',
    },
    {
      quote:
        'The room calibration sweep took ninety seconds and immediately tamed a 120 Hz boundary null we fought for three years.',
      author: 'David Okafor',
      role: 'Sound Director · Framehouse Post',
      metric: '90s auto-calibration',
    },
    {
      quote:
        'Machined like optical hardware, quiet at idle, and effortlessly detailed when scoring at low night-time monitoring levels.',
      author: 'Clara Deschamps',
      role: 'Composer · Atelier Sonore Paris',
      metric: '0 dBA self-noise',
    },
    ...extraTestimonials,
  ];

  return `import React from 'react';
import { Quote } from 'lucide-react';

const TESTIMONIALS = ${JSON.stringify(baseQuotes, null, 2)};

export default function ${componentName}({ items = TESTIMONIALS }) {
  return (
    <section id="testimonials" className="${bgCls} border-y ${isLight ? 'border-zinc-200' : 'border-white/10'} py-20 lg:py-24">
      <div className="mx-auto max-w-6xl px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-medium uppercase tracking-[0.18em] ${theme.accentTextClass}">
            Studio Proof
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            Trusted in rooms where accuracy is non-negotiable
          </h2>
          <p className="mt-3 text-base ${subCls}">
            Verified feedback from mastering engineers, post-production mixers, and independent studios.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          {items.map((item) => (
            <article
              key={item.author}
              className="flex flex-col justify-between rounded-xl border p-6 ${cardCls}"
            >
              <div>
                <div className="flex items-center justify-between">
                  <Quote className="h-4 w-4 ${theme.accentTextClass}" aria-hidden="true" />
                  <span className="font-mono text-xs tabular-nums ${subCls}">{item.metric}</span>
                </div>
                <p className="mt-4 text-sm leading-relaxed">
                  “{item.quote}”
                </p>
              </div>
              <div className="mt-6 border-t ${isLight ? 'border-zinc-200' : 'border-white/10'} pt-4">
                <div className="text-sm font-semibold">{item.author}</div>
                <div className="mt-0.5 text-xs ${subCls}">{item.role}</div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
`;
}

function buildLandingAppFiles({ audit, instruction, brokenImport = false }) {
  const theme = deriveThemeFromPrompt(instruction);
  const isLight = Boolean(theme.isLight);
  const injected = audit.injectedLibraryComponents || [];

  const heroInjected = injected.find((c) => /hero/i.test(c.category) || /hero/i.test(c.componentName) || /hero/i.test(c.path));
  const testimonialInjected = injected.find((c) => /testimonial/i.test(c.category) || /testimonial/i.test(c.componentName) || /testimonial/i.test(c.path));

  const files = {};

  files['src/index.css'] = `@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap');

:root {
  --site-bg: ${theme.bgHex};
  --site-surface: ${theme.surfaceHex};
  --site-accent: ${theme.accentHex};
  --site-accent-soft: ${theme.accentSoft};
}

html {
  scroll-behavior: smooth;
  font-family: 'DM Sans', system-ui, sans-serif;
  background-color: var(--site-bg);
}

h1, h2, h3, h4 {
  font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
}

.font-mono {
  font-family: 'JetBrains Mono', ui-monospace, monospace;
}
`;

  const imports = [
    `import React, { useState } from 'react';`,
    `import { CheckCircle2, Layers, Radio, Wrench } from 'lucide-react';`,
  ];

  if (brokenImport) {
    imports.push(`import MissingWidget from './components/NonExistentBanner';`);
  }

  let heroRenderJsx = '';
  let testimonialsRenderJsx = '';

  if (heroInjected) {
    imports.push(heroInjected.importStatement);
    const stemMatch = heroInjected.importStatement.match(/import\s+(?:\{\s*)?([A-Za-z0-9_$]+)/);
    const exportName = stemMatch ? stemMatch[1] : 'LibraryHero';
    // When adapt mode is enabled (or user asked to restyle), adapt the injected hero file's theme/copy cleanly while keeping export signature!
    const isDefault = !/import\s+\{/.test(heroInjected.importStatement);
    if (audit.adherence !== 'strict') {
      const heroSrc = buildRestyledHeroSource(exportName, theme);
      files[heroInjected.path] = isDefault
        ? heroSrc
        : heroSrc.replace(`export default function ${exportName}`, `export function ${exportName}`);
    }
    heroRenderJsx = `<${exportName} onPrimaryAction={() => document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' })} />`;
  } else {
    files['src/components/HeroSection.jsx'] = buildRestyledHeroSource('HeroSection', theme);
    imports.push(`import HeroSection from './components/HeroSection';`);
    heroRenderJsx = `<HeroSection onPrimaryAction={() => document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' })} />`;
  }

  if (testimonialInjected) {
    imports.push(testimonialInjected.importStatement);
    const stemMatch = testimonialInjected.importStatement.match(/import\s+(?:\{\s*)?([A-Za-z0-9_$]+)/);
    const exportName = stemMatch ? stemMatch[1] : 'LibraryTestimonials';
    const isDefault = !/import\s+\{/.test(testimonialInjected.importStatement);
    if (audit.adherence !== 'strict') {
      const testiSrc = buildRestyledTestimonialsSource(exportName, theme);
      files[testimonialInjected.path] = isDefault
        ? testiSrc
        : testiSrc.replace(`export default function ${exportName}`, `export function ${exportName}`);
    }
    testimonialsRenderJsx = `<${exportName} />`;
  } else {
    files['src/components/TestimonialsSection.jsx'] = buildRestyledTestimonialsSource('TestimonialsSection', theme);
    imports.push(`import TestimonialsSection from './components/TestimonialsSection';`);
    testimonialsRenderJsx = `<TestimonialsSection />`;
  }

  const pageBg = isLight ? 'bg-[#F7F5F0] text-zinc-950' : 'bg-[#0B0C10] text-zinc-100';
  const navBorder = isLight ? 'border-zinc-200 bg-[#F7F5F0]/90' : 'border-white/10 bg-[#0B0C10]/90';
  const cardBg = isLight ? 'bg-white border-zinc-200' : 'bg-[#14161D] border-white/10';
  const mutedText = isLight ? 'text-zinc-600' : 'text-zinc-400';
  const inputCls = isLight
    ? 'bg-white border-zinc-300 text-zinc-900 placeholder:text-zinc-400'
    : 'bg-[#0B0C10] border-white/15 text-zinc-100 placeholder:text-zinc-500';

  files['src/App.jsx'] = `${imports.join('\n')}

export default function App() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [roomSize, setRoomSize] = useState('Medium control room (18–35 m²)');
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter your name.');
      return;
    }
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email.trim())) {
      setError('Please enter a valid studio email address.');
      return;
    }
    setError('');
    setSubmitted(true);
  };

  return (
    <div className="min-h-screen ${pageBg} antialiased">
      <header className="sticky top-0 z-30 border-b ${navBorder} backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <a href="#" className="text-base font-semibold tracking-tight">
            ${theme.brandName}
          </a>
          <nav className="hidden items-center gap-7 text-sm ${mutedText} md:flex" aria-label="Primary navigation">
            <a href="#capabilities" className="hover:opacity-100 transition-opacity">Architecture</a>
            <a href="#testimonials" className="hover:opacity-100 transition-opacity">Studios</a>
            <a href="#contact" className="hover:opacity-100 transition-opacity">Audition</a>
          </nav>
          <a
            href="#contact"
            className="rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${theme.accentBgClass}"
          >
            Book Audition
          </a>
        </div>
      </header>

      <main>
        ${brokenImport ? '<MissingWidget />' : ''}
        ${heroRenderJsx}

        <section id="capabilities" className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
          <div className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-[0.18em] ${theme.accentTextClass}">
              01 · Engineering
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              Built for acoustic truth without room guesswork
            </h2>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="rounded-xl border p-6 lg:col-span-2 ${cardBg}">
              <Radio className="h-5 w-5 ${theme.accentTextClass}" aria-hidden="true" />
              <h3 className="mt-4 text-lg font-semibold">01. Coaxial Phase-Aligned Waveguide</h3>
              <p className="mt-2 max-w-xl text-sm leading-relaxed ${mutedText}">
                Single-point acoustic dispersion keeps transient timing locked across the full mixing sweet spot so stereo imaging translates reliably from nearfield rooms to club systems.
              </p>
            </div>
            <div className="rounded-xl border p-6 ${cardBg}">
              <Layers className="h-5 w-5 ${theme.accentTextClass}" aria-hidden="true" />
              <h3 className="mt-4 text-lg font-semibold">02. Machined Monoblock Chassis</h3>
              <p className="mt-2 text-sm leading-relaxed ${mutedText}">
                CNC-milled 6061 aluminum eliminates cabinet resonance across critical vocal bands.
              </p>
            </div>
            <div className="rounded-xl border p-6 lg:col-span-3 ${cardBg}">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <Wrench className="mt-0.5 h-5 w-5 shrink-0 ${theme.accentTextClass}" aria-hidden="true" />
                  <div>
                    <h3 className="text-base font-semibold">03. Modular Field-Serviceable Amplifier Stage</h3>
                    <p className="mt-1 text-sm ${mutedText}">
                      Every DSP board, transducer, and power module swaps in under five minutes using standard hex hardware.
                    </p>
                  </div>
                </div>
                <span className="font-mono text-xs tabular-nums ${mutedText} shrink-0">Theme: ${theme.paletteLabel}</span>
              </div>
            </div>
          </div>
        </section>

        ${testimonialsRenderJsx}

        <section id="contact" className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5">
              <p className="text-xs font-medium uppercase tracking-[0.18em] ${theme.accentTextClass}">
                Private Audition
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight">
                Test Series 04 inside your own studio
              </h2>
              <p className="mt-4 text-sm leading-relaxed ${mutedText}">
                Request a 14-day in-room evaluation pair with calibration microphone included. No commitment required.
              </p>
            </div>

            <div className="lg:col-span-7">
              {submitted ? (
                <div className="rounded-xl border p-6 ${cardBg}" role="status">
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="h-5 w-5 text-emerald-500" aria-hidden="true" />
                    <h3 className="text-base font-semibold">Audition request received</h3>
                  </div>
                  <p className="mt-2 text-sm ${mutedText}">
                    Thank you, {name}. Our acoustics team will send scheduling times for your {roomSize.toLowerCase()} to {email}.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate className="rounded-xl border p-6 space-y-4 ${cardBg}">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="audition-name" className="block text-xs font-medium ${mutedText}">Name</label>
                      <input
                        id="audition-name"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Alex Mercer"
                        className="mt-1.5 w-full rounded-lg border px-3.5 py-2.5 text-sm ${inputCls}"
                      />
                    </div>
                    <div>
                      <label htmlFor="audition-email" className="block text-xs font-medium ${mutedText}">Studio Email</label>
                      <input
                        id="audition-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="alex@studio.com"
                        className="mt-1.5 w-full rounded-lg border px-3.5 py-2.5 text-sm ${inputCls}"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="audition-room" className="block text-xs font-medium ${mutedText}">Room Type</label>
                    <select
                      id="audition-room"
                      value={roomSize}
                      onChange={(e) => setRoomSize(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border px-3.5 py-2.5 text-sm ${inputCls}"
                    >
                      <option>Compact edit suite (&lt; 18 m²)</option>
                      <option>Medium control room (18–35 m²)</option>
                      <option>Mastering or scoring stage (&gt; 35 m²)</option>
                    </select>
                  </div>
                  {error ? <p className="text-xs font-medium text-red-500" role="alert">{error}</p> : null}
                  <button
                    type="submit"
                    className="w-full rounded-lg px-5 py-3 text-sm font-semibold transition-colors sm:w-auto ${theme.accentBgClass}"
                  >
                    Request 14-Day Studio Audition
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t ${isLight ? 'border-zinc-200' : 'border-white/10'} py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 text-xs ${mutedText} sm:flex-row">
          <span>© 2026 ${theme.brandName}. Precision acoustic engineering.</span>
          <div className="flex items-center gap-6">
            <a href="#capabilities">Specifications</a>
            <a href="#testimonials">Studios</a>
            <a href="#contact">Contact</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
`;

  return files;
}

function formatFilesAsWebForgeBlocks(filesMap = {}) {
  return Object.entries(filesMap)
    .map(([filePath, code]) => {
      const ext = filePath.split('.').pop() || 'jsx';
      const lang = ext === 'css' ? 'css' : ext === 'tsx' ? 'tsx' : ext === 'ts' ? 'ts' : 'jsx';
      return `### FILE: ${filePath}\n\`\`\`${lang}\n${code.trim()}\n\`\`\``;
    })
    .join('\n\n');
}

function applySurgicalEditFromPrompt({ audit, visibleVfs, instruction }) {
  const updated = {};
  const lower = String(instruction || '').toLowerCase();
  const theme = deriveThemeFromPrompt(instruction);

  const appPath = visibleVfs['src/App.jsx'] !== undefined ? 'src/App.jsx' : (visibleVfs['src/App.tsx'] !== undefined ? 'src/App.tsx' : 'src/App.jsx');
  let appCode = visibleVfs[appPath] || '';

  const isUntouchedStarter = /WebForge App/i.test(appCode) && (/Clicked\s*\{count\}\s*times/i.test(appCode) || /React workspace compiling live/i.test(appCode));
  if (isUntouchedStarter && /\b(create|build|make|design|landing\s+page|website|homepage)\b/i.test(lower)) {
    return buildLandingAppFiles({ audit, instruction, brokenImport: false });
  }

  // Detect any newly injected UI library components on an EDIT turn
  const injected = audit.injectedLibraryComponents || [];
  for (const entry of injected) {
    const stemMatch = entry.importStatement.match(/import\s+(?:\{\s*)?([A-Za-z0-9_$]+)/);
    const exportName = stemMatch ? stemMatch[1] : 'LibrarySection';
    const isDefault = !/import\s+\{/.test(entry.importStatement);

    if (/testimonial/i.test(entry.category) || /testimonial/i.test(entry.componentName) || /testimonial/i.test(entry.path)) {
      if (audit.adherence !== 'strict') {
        const testiSrc = buildRestyledTestimonialsSource(exportName, theme);
        updated[entry.path] = isDefault
          ? testiSrc
          : testiSrc.replace(`export default function ${exportName}`, `export function ${exportName}`);
      }
      if (appCode && !appCode.includes(entry.importStatement)) {
        appCode = `${entry.importStatement}\n${appCode}`;
      }
      if (appCode && !appCode.includes(`<${exportName}`)) {
        appCode = appCode.replace(/<section id="contact"/, `<${exportName} />\n\n        <section id="contact"`);
      }
    } else if (/hero/i.test(entry.category) || /hero/i.test(entry.componentName) || /hero/i.test(entry.path)) {
      if (audit.adherence !== 'strict') {
        const heroSrc = buildRestyledHeroSource(exportName, theme);
        updated[entry.path] = isDefault
          ? heroSrc
          : heroSrc.replace(`export default function ${exportName}`, `export function ${exportName}`);
      }
      if (appCode && !appCode.includes(entry.importStatement)) {
        appCode = `${entry.importStatement}\n${appCode}`;
      }
    }
  }

  // Handle headline edit requests
  const headlineMatch = instruction.match(/headline\s+(?:to|says?)?\s*["“']([^"”']+)["”']/i)
    || instruction.match(/title\s+(?:to|says?)?\s*["“']([^"”']+)["”']/i);

  const heroFilePath = Object.keys(visibleVfs).find((p) => /hero/i.test(p) && /\.(jsx?|tsx?)$/i.test(p));
  if (heroFilePath) {
    let heroCode = updated[heroFilePath] || visibleVfs[heroFilePath];
    let heroChanged = false;

    if (headlineMatch?.[1]) {
      const nextHeadline = headlineMatch[1].trim();
      if (/headline\s*=\s*['"][^'"]+['"]/.test(heroCode)) {
        heroCode = heroCode.replace(/headline\s*=\s*['"][^'"]+['"]/, `headline = ${JSON.stringify(nextHeadline)}`);
        heroChanged = true;
      } else if (/<h1[^>]*>[\s\S]*?<\/h1>/.test(heroCode)) {
        heroCode = heroCode.replace(/(<h1[^>]*>)[\s\S]*?(<\/h1>)/, `$1${nextHeadline}$2`);
        heroChanged = true;
      }
    } else if (/edit|change|update|headline|copy|text/.test(lower) && /headline\s*=\s*['"][^'"]+['"]/.test(heroCode)) {
      heroCode = heroCode.replace(
        /headline\s*=\s*['"][^'"]+['"]/,
        `headline = 'Precision acoustics engineered for effortless clarity'`
      );
      heroChanged = true;
    }

    if (/emerald|green|cobalt|blue|sky|amber|theme|color|palette/.test(lower)) {
      heroCode = heroCode
        .replace(/text-(?:amber|sky|emerald)-[34567]00/g, theme.accentTextClass)
        .replace(/bg-(?:amber|sky|emerald)-[4567]00 hover:bg-(?:amber|sky|emerald)-[34568]00 text-(?:zinc-950|slate-950|white)/g, theme.accentBgClass)
        .replace(/backgroundColor:\s*'#[0-9A-Fa-f]{6}'/g, `backgroundColor: '${theme.accentHex}'`);
      heroChanged = true;
    }

    if (heroChanged) updated[heroFilePath] = heroCode;
  }

  // Handle testimonial additions or updates
  const testiFilePath = Object.keys(visibleVfs).find((p) => /testimonial/i.test(p) && /\.(jsx?|tsx?)$/i.test(p));
  if (testiFilePath && /testimonial|quote|review|emerald|cobalt|blue|amber|theme|color/.test(lower)) {
    let testiCode = updated[testiFilePath] || visibleVfs[testiFilePath];
    let testiChanged = false;
    if (/emerald|green|cobalt|blue|sky|amber|theme|color|palette/.test(lower)) {
      testiCode = testiCode.replace(/text-(?:amber|sky|emerald)-[34567]00/g, theme.accentTextClass);
      testiChanged = true;
    }
    if (/add.*testimonial|new testimonial|fourth testimonial/.test(lower) && testiCode.includes('const TESTIMONIALS = [')) {
      if (!testiCode.includes('Kenji Takahashi')) {
        testiCode = testiCode.replace(
          /(\n\];)/,
          `,\n  {\n    "quote": "Every acoustic nuance translates directly to theatrical playback without touching a single EQ band.",\n    "author": "Kenji Takahashi",\n    "role": "Re-Recording Mixer · Koto Sound Tokyo",\n    "metric": "+99% mix recall"\n  }$1`
        );
        testiChanged = true;
      }
    }
    if (testiChanged) updated[testiFilePath] = testiCode;
  }

  // Apply theme updates cleanly to src/App.jsx & src/index.css if requested
  if (appCode && (/emerald|green|cobalt|blue|sky|amber|theme|color|palette/.test(lower) || injected.length > 0)) {
    const nextApp = appCode
      .replace(/text-(?:amber|sky|emerald)-[34567]00/g, theme.accentTextClass)
      .replace(/bg-(?:amber|sky|emerald)-[4567]00 hover:bg-(?:amber|sky|emerald)-[34568]00 text-(?:zinc-950|slate-950|white)/g, theme.accentBgClass)
      .replace(/Theme:\s*[^<]+/, `Theme: ${theme.paletteLabel}`);
    if (nextApp !== appCode || injected.length > 0) {
      updated[appPath] = nextApp;
    }
  }

  if (visibleVfs['src/index.css'] && /emerald|green|cobalt|blue|sky|amber|theme|color|palette/.test(lower)) {
    updated['src/index.css'] = visibleVfs['src/index.css'].replace(
      /--site-accent:\s*#[0-9A-Fa-f]{6};/,
      `--site-accent: ${theme.accentHex};`
    );
  }

  // Fallback: if no specific file matched above, update src/App.jsx headline/footer note cleanly
  if (Object.keys(updated).length === 0) {
    if (appCode) {
      updated[appPath] = appCode.includes('Updated via')
        ? appCode
        : appCode.replace(
            'Precision acoustic engineering.',
            'Precision acoustic engineering · Refined edition.'
          );
    } else {
      Object.assign(updated, buildLandingAppFiles({ audit, instruction, brokenImport: false }));
    }
  }

  return updated;
}

function fixDebugIssuesFromPrompt({ visibleVfs, userPrompt }) {
  const updated = {};
  const promptStr = String(userPrompt || '');

  for (const [filePath, code] of Object.entries(visibleVfs)) {
    let next = code;
    // Remove known broken relative imports reported in static/preview checks
    if (/MissingWidget|NonExistentBanner/.test(next)) {
      next = next
        .replace(/^\s*import\s+MissingWidget\s+from\s+['"][^'"]+['"];?\s*\n?/gm, '')
        .replace(/^\s*<MissingWidget\s*\/>\s*\n?/gm, '');
    }
    const brokenMatch = promptStr.match(/Broken import in ([^:]+):\s*"([^"]+)"/i);
    if (brokenMatch && brokenMatch[1].trim() === filePath) {
      const badSpec = brokenMatch[2].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      next = next.replace(new RegExp(`^\\s*import\\s+[\\s\\S]*?from\\s+['"]${badSpec}['"];?\\s*\\n?`, 'gm'), '');
    }
    if (next !== code) {
      updated[filePath] = next;
    }
  }

  if (Object.keys(updated).length === 0 && visibleVfs['src/App.jsx']) {
    updated['src/App.jsx'] = visibleVfs['src/App.jsx'];
  }
  return updated;
}

/**
 * Generates a realistic simulated local-LLM response strictly from the outbound prompt payload.
 */
export function generateSimulatedLocalResponse({
  systemPrompt = '',
  userPrompt = '',
  history = [],
  model = 'strata-sim-coder-32b',
  scenario = 'clean',
  attemptNumber = 1,
} = {}) {
  const userText = flattenMessageText(userPrompt);
  const audit = parseBlindPayloadAudit({ systemPrompt, userPrompt: userText, history, model });
  const visibleVfs = extractVisibleVfsFromPrompt(userText);

  let effectiveScenario = normalizeSimulationScenario(scenario);
  if (model === 'strata-sim-7b-faults' && effectiveScenario === 'clean') {
    effectiveScenario = 'fail-once-then-recover';
  }

  // 1. Pipeline v2 JSON plan / slot fill calls
  if (audit.isV2SlotPlan) {
    return {
      reasoning: 'Evaluating requested page plan and slot mappings from Pipeline v2 prompt.',
      content: JSON.stringify(
        {
          title: 'Meridian Acoustics',
          themeId: 'obsidian-amber',
          slots: ['navbar', 'hero', 'features', 'testimonials', 'footer'],
        },
        null,
        2
      ),
      audit,
      injectedFault: null,
    };
  }

  // 2. WebForge Format-Repair retry (recover cleanly after prose-only fault!)
  if (audit.isFormatRepair) {
    const origMatch = userText.match(/Original request:\s*(.+)/i);
    const origInstr = origMatch ? origMatch[1].trim() : audit.userInstruction;
    const files = Object.keys(visibleVfs).length > 1
      ? applySurgicalEditFromPrompt({ audit, visibleVfs, instruction: origInstr })
      : buildLandingAppFiles({ audit, instruction: origInstr, brokenImport: false });
    return {
      reasoning: 'Format repair requested: converting output strictly into complete WebForge ### FILE: fenced blocks.',
      content: formatFilesAsWebForgeBlocks(files),
      audit,
      injectedFault: null,
    };
  }

  // 3. WebForge Truncated-File Continuation retry (recover cleanly after truncation!)
  if (audit.isContinuation) {
    const origMatch = userText.match(/Original request:\s*(.+)/i);
    const origInstr = origMatch ? origMatch[1].trim() : audit.userInstruction;
    const targetMatch = userText.match(/file block\(s\) for:\s*([^\n]+?)\s+using exact/i);
    const targetList = targetMatch
      ? targetMatch[1].split(',').map((s) => s.trim()).filter(Boolean)
      : ['src/App.jsx'];
    const allFiles = buildLandingAppFiles({ audit, instruction: origInstr, brokenImport: false });
    const subset = {};
    for (const tp of targetList) {
      subset[tp] = allFiles[tp] || allFiles['src/App.jsx'];
    }
    return {
      reasoning: `Completing truncated file block(s): ${targetList.join(', ')}.`,
      content: formatFilesAsWebForgeBlocks(subset),
      audit,
      injectedFault: null,
    };
  }

  // 4. DEBUG / Auto-Fix Mode (repair broken imports or runtime errors cleanly!)
  if (audit.isDebugAutoFix || audit.requestMode === 'DEBUG') {
    const fixed = fixDebugIssuesFromPrompt({ visibleVfs, userPrompt: userText });
    return {
      reasoning: 'Inspecting reported static/preview diagnostics and patching only the offending import/file.',
      content: formatFilesAsWebForgeBlocks(fixed),
      audit,
      injectedFault: null,
    };
  }

  // 5. DISCUSS / Hello Connectivity Check (brief conversational reply, NO file blocks)
  if (audit.requestMode === 'DISCUSS') {
    const modelTag = model || 'strata-sim-coder-32b';
    return {
      reasoning: 'User sent a greeting or conversational check (Mode: DISCUSS). Replying concisely without modifying workspace files.',
      content: `Hello! Connected via Local LLM Simulation (${modelTag}). Prompt pipeline, UI Library block injection, and preview verification are active and ready—tell me what landing page or edit you want to build next.`,
      audit,
      injectedFault: null,
    };
  }

  // 6. Determine whether to inject a realistic local-LLM failure on attempt 1
  const shouldTriggerFault =
    effectiveScenario !== 'clean' &&
    (effectiveScenario !== 'fail-once-then-recover' || attemptNumber <= 1);

  const chosenFault =
    effectiveScenario === 'fail-once-then-recover'
      ? (audit.requestMode === 'EDIT' ? 'prose-only' : 'broken-import')
      : effectiveScenario;

  if (shouldTriggerFault && chosenFault === 'prose-only') {
    return {
      reasoning: 'Simulated 7B local model forgot the ### FILE: block format and answered in plain prose.',
      content: `Sure! I can update the landing page for "${audit.userInstruction.slice(0, 90)}" by adjusting the theme variables in src/index.css and wiring the Hero and Testimonials blocks in src/App.jsx. Let me know if you'd like me to write out the files.`,
      audit,
      injectedFault: 'prose-only',
    };
  }

  const targetFiles =
    audit.requestMode === 'EDIT'
      ? applySurgicalEditFromPrompt({ audit, visibleVfs, instruction: audit.userInstruction })
      : buildLandingAppFiles({
          audit,
          instruction: audit.userInstruction,
          brokenImport: Boolean(shouldTriggerFault && chosenFault === 'broken-import'),
        });

  if (shouldTriggerFault && chosenFault === 'truncated') {
    const appKey = targetFiles['src/App.jsx'] ? 'src/App.jsx' : Object.keys(targetFiles)[0];
    const otherFiles = { ...targetFiles };
    const appFull = otherFiles[appKey] || '';
    delete otherFiles[appKey];
    const prefixBlocks = formatFilesAsWebForgeBlocks(otherFiles);
    const truncatedApp = `### FILE: ${appKey}\n\`\`\`jsx\n${appFull.slice(0, Math.max(240, Math.floor(appFull.length * 0.42)))}`;
    return {
      reasoning: 'Simulated local model hit max_tokens mid-file before closing the code fence.',
      content: [prefixBlocks, truncatedApp].filter(Boolean).join('\n\n'),
      audit,
      injectedFault: 'truncated',
    };
  }

  if (shouldTriggerFault && chosenFault === 'long-think') {
    const longReasoning = [
      '1. Inspecting system prompt contract: Tailwind CSS v4 is globally active, do not emit @import "tailwindcss".',
      `2. Checking visible VFS files (${audit.includedVfsPaths.length}): ${audit.includedVfsPaths.join(', ') || 'starter workspace'}.`,
      audit.injectedLibraryComponents.length
        ? `3. Found ${audit.injectedLibraryComponents.length} verbatim-injected UI Library component(s): ${audit.injectedLibraryComponents.map((c) => `${c.componentName} -> ${c.path}`).join('; ')}. Adherence: ${audit.adherence}.`
        : '3. No UI Library components attached; creating cohesive modular Hero + Testimonials landing sections.',
      '4. Planning 60-30-10 color tokens, responsive grid rhythm, accessible form validation, and clean tabular-nums metrics.',
      '5. Double-checking all relative imports against VFS paths so static check and esbuild/preview compile cleanly.',
    ].join('\n');

    return {
      reasoning: longReasoning,
      content: `<think>\n${longReasoning}\n</think>\n\n${formatFilesAsWebForgeBlocks(targetFiles)}`,
      audit,
      injectedFault: 'long-think',
    };
  }

  return {
    reasoning: audit.injectedLibraryComponents.length
      ? `Composing landing page using ${audit.injectedLibraryComponents.length} verbatim UI Library block(s) with cohesive theme tokens.`
      : `Generating clean ${audit.requestMode} output for workspace files (${Object.keys(targetFiles).join(', ')}).`,
    content: formatFilesAsWebForgeBlocks(targetFiles),
    audit,
    injectedFault: shouldTriggerFault && chosenFault === 'broken-import' ? 'broken-import' : null,
  };
}

/**
 * Streams a simulated local-LLM response chunk-by-chunk through the standard WebForge `onChunk` callback.
 */
export async function streamSimulatedResponse({
  content = '',
  reasoning = '',
  onChunk = null,
  signal = null,
  chunkSize = 180,
  delayMs = 12,
} = {}) {
  const fullText = String(content || '');
  const fullReasoning = String(reasoning || '');

  const checkAbort = () => {
    if (signal?.aborted) {
      const err = new Error('The operation was aborted.');
      err.name = 'AbortError';
      throw err;
    }
  };

  const pause = (ms) =>
    ms <= 0
      ? Promise.resolve()
      : new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            signal?.removeEventListener?.('abort', onAbort);
            resolve();
          }, ms);
          const onAbort = () => {
            clearTimeout(timer);
            const err = new Error('The operation was aborted.');
            err.name = 'AbortError';
            reject(err);
          };
          if (signal) {
            if (signal.aborted) return onAbort();
            signal.addEventListener('abort', onAbort, { once: true });
          }
        });

  let accReasoning = '';
  if (fullReasoning && !fullText.includes('<think>')) {
    const rChunkSize = Math.max(40, Math.floor(chunkSize * 0.75));
    for (let i = 0; i < fullReasoning.length; i += rChunkSize) {
      checkAbort();
      const rDelta = fullReasoning.slice(i, i + rChunkSize);
      accReasoning += rDelta;
      onChunk?.('', '', accReasoning, rDelta);
      await pause(Math.max(4, Math.floor(delayMs * 0.5)));
    }
  }

  let accContent = '';
  for (let i = 0; i < fullText.length; i += chunkSize) {
    checkAbort();
    const delta = fullText.slice(i, i + chunkSize);
    accContent += delta;
    onChunk?.(delta, accContent, accReasoning, '');
    await pause(delayMs);
  }

  if (!fullText && !accReasoning) {
    onChunk?.('', '', '', '');
  }

  return accContent;
}
