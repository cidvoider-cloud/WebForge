import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_AUTO_FIX_ATTEMPTS,
  toPascalComponentStem,
  detectComponentExports,
  wrapHtmlSnippetAsReactComponent,
  injectLibraryComponentsIntoVfs,
  buildInjectedComponentPrompt,
  evaluateAutoFixCircuit,
} from '../js/modules/component-injector.mjs';

import {
  shouldAutoRunWebSearch,
  extractSearchQuery,
  SEARCH_PROVIDERS,
} from '../js/modules/web-search.mjs';

import {
  ALLOWED_SEARCH_PROVIDERS,
  isValidHttpUrl,
  isDuckDuckGoBotChallenge,
  parseBingRss,
  parseBingHtml,
  parseBraveHtml,
  dedupeSearchResults,
} from '../tools/search-engine.mjs';

import { collectStaticProjectIssues } from '../js/modules/context-budget.mjs';
import { shouldUseSubAgents } from '../js/modules/sub-agents.mjs';
import { SkillManager, BUILTIN_SKILLS } from '../js/modules/skills.mjs';

test('Smart Web Search stays strictly OFF by default and skips UI/swap/debug prompts when ON', () => {
  // OFF by default: never triggers, even on factual or /search prompts
  assert.equal(shouldAutoRunWebSearch({ enabled: false, userMessage: 'Latest React 19 features 2026' }), false);
  assert.equal(shouldAutoRunWebSearch({ enabled: false, userMessage: '/search vite 6 release notes' }), false);
  assert.equal(shouldAutoRunWebSearch({ enabled: false, userMessage: 'Build a landing page for Stripe' }), false);

  // When ON: explicit /search triggers
  assert.equal(shouldAutoRunWebSearch({ enabled: true, userMessage: '/search tailwindcss v4 release' }), true);
  assert.equal(extractSearchQuery('/search tailwindcss v4 release'), 'tailwindcss v4 release');

  // When ON: skips debug, section swaps, attached UI components, and routine styling tweaks
  assert.equal(shouldAutoRunWebSearch({ enabled: true, userMessage: 'DEBUG MODE: fix ReferenceError in Hero' }), false);
  assert.equal(shouldAutoRunWebSearch({ enabled: true, userMessage: 'VERIFY & FIX MODE: check imports' }), false);
  assert.equal(shouldAutoRunWebSearch({ enabled: true, userMessage: 'SURGICAL SECTION SWAP: replace Hero' }), false);
  assert.equal(shouldAutoRunWebSearch({ enabled: true, userMessage: 'Replace the hero section with Hero Shader', isSectionSwap: true }), false);
  assert.equal(shouldAutoRunWebSearch({ enabled: true, userMessage: 'Add this component to the hero', hasComponentAttachments: true }), false);
  assert.equal(shouldAutoRunWebSearch({ enabled: true, userMessage: 'Change the button color to emerald and add padding' }), false);
  assert.equal(shouldAutoRunWebSearch({ enabled: true, userMessage: 'Make the navbar sticky and increase font size' }), false);

  // When ON: triggers for factual/current/brand/docs queries
  assert.equal(shouldAutoRunWebSearch({ enabled: true, userMessage: 'Build a pricing comparison page with latest 2026 Stripe API pricing' }), true);
  assert.equal(shouldAutoRunWebSearch({ enabled: true, userMessage: 'Research docs for Next.js 15 app router changes' }), true);
});

test('Real web search parsers extract real web results (Bing RSS, Bing HTML, Brave HTML) and detect DDG bot walls', () => {
  assert.ok(ALLOWED_SEARCH_PROVIDERS.includes('free'));
  assert.ok(ALLOWED_SEARCH_PROVIDERS.includes('tavily'));
  assert.ok(ALLOWED_SEARCH_PROVIDERS.includes('brave'));
  assert.ok(ALLOWED_SEARCH_PROVIDERS.includes('serper'));
  assert.equal(SEARCH_PROVIDERS.length, 4);

  // URL validator rejects javascript:/file:/data: schemes
  assert.equal(isValidHttpUrl('https://react.dev/blog'), true);
  assert.equal(isValidHttpUrl('http://example.com/page'), true);
  assert.equal(isValidHttpUrl('javascript:alert(1)'), false);
  assert.equal(isValidHttpUrl('data:text/html,<script>alert(1)</script>'), false);

  // Bot wall detector catches DDG anomaly/captcha pages
  assert.equal(isDuckDuckGoBotChallenge('<div class="anomaly-modal">Unfortunately, bots use DuckDuckGo too</div>'), true);
  assert.equal(isDuckDuckGoBotChallenge('<div class="result"><a class="result__a" href="https://react.dev">React</a></div>'), false);

  // Bing RSS parser
  const bingRss = `<?xml version="1.0"?><rss><channel>
    <item>
      <title>React 19 Release Notes</title>
      <link>https://react.dev/blog/2024/12/05/react-19</link>
      <description>React 19 is now available on npm with Actions and Server Components.</description>
    </item>
    <item>
      <title>Unsafe Link</title>
      <link>javascript:void(0)</link>
      <description>Should be skipped</description>
    </item>
  </channel></rss>`;
  const rssResults = parseBingRss(bingRss, 5);
  assert.equal(rssResults.length, 1);
  assert.equal(rssResults[0].title, 'React 19 Release Notes');
  assert.equal(rssResults[0].url, 'https://react.dev/blog/2024/12/05/react-19');
  assert.equal(rssResults[0].source, 'Bing Web');

  // Bing HTML parser
  const bingHtml = `<ol id="b_results"><li class="b_algo"><h2><a href="https://tailwindcss.com/blog/tailwindcss-v4">Tailwind CSS v4.0</a></h2><div class="b_caption"><p>A new high-performance engine built for the modern web.</p></div></li></ol>`;
  const htmlResults = parseBingHtml(bingHtml, 5);
  assert.equal(htmlResults.length, 1);
  assert.equal(htmlResults[0].url, 'https://tailwindcss.com/blog/tailwindcss-v4');

  // Brave HTML parser
  const braveHtml = `<div class="snippet" data-type="web"><a href="https://vite.dev/guide/"><div class="title">Vite Getting Started</div></a><div class="snippet-description">Next generation frontend tooling.</div></div>`;
  const braveResults = parseBraveHtml(braveHtml, 5);
  assert.equal(braveResults.length, 1);
  assert.equal(braveResults[0].title, 'Vite Getting Started');

  // Deduplication keeps unique URLs
  const deduped = dedupeSearchResults([...rssResults, ...rssResults, ...htmlResults], 5);
  assert.equal(deduped.length, 2);
});

test('Verbatim UI component injector writes exact file + auxiliary files into VFS and builds tight wiring prompt', () => {
  assert.equal(toPascalComponentStem('hero-shader-01'), 'HeroShader01');
  assert.equal(toPascalComponentStem('3d card glow'), 'Section3dCardGlow');

  const heroTsx = `'use client';
import React from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

export function HeroShader({ title = 'Build faster' }: { title?: string }) {
  return (
    <section className={cn('py-24 bg-zinc-950 text-white')}>
      <motion.h1 initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{title}</motion.h1>
    </section>
  );
}`;

  const detected = detectComponentExports(heroTsx, 'HeroShader');
  assert.equal(detected.kind, 'react');
  assert.equal(detected.isDefault, false);
  assert.equal(detected.exportName, 'HeroShader');

  const vfs = {
    'src/App.jsx': 'export default function App() { return <div>Old Hero</div>; }',
    'src/main.jsx': 'import App from "./App";',
  };

  const { nextVfs, injectedEntries, writtenPaths } = injectLibraryComponentsIntoVfs(vfs, [
    {
      name: 'Hero Shader',
      libraryName: 'Watermelon UI',
      category: 'hero',
      code: heroTsx,
      auxiliaryFiles: [
        { path: 'src/components/ui/glow-badge.tsx', code: 'export function GlowBadge() { return <span>New</span>; }' },
      ],
    },
  ]);

  assert.equal(injectedEntries.length, 1);
  assert.equal(injectedEntries[0].path, 'src/components/library/HeroShader.tsx');
  assert.ok(nextVfs['src/components/library/HeroShader.tsx'].includes('export function HeroShader'));
  assert.ok(!nextVfs['src/components/library/HeroShader.tsx'].includes("'use client'"));
  assert.ok(nextVfs['src/components/ui/glow-badge.tsx'].includes('GlowBadge'));
  assert.ok(nextVfs['src/lib/utils.js'].includes('export function cn'));
  assert.ok(writtenPaths.includes('src/components/library/HeroShader.tsx'));

  const prompt = buildInjectedComponentPrompt(injectedEntries, { targetSlot: 'hero', adherence: 'strict' });
  assert.ok(prompt.includes("import { HeroShader } from './components/library/HeroShader';"));
  assert.ok(prompt.includes('DO NOT recreate, simplify, or rewrite'));
});

test('HTML-only library snippet is safely wrapped into a valid React component file', () => {
  const htmlOnly = '<section class="py-16"><h1 class="text-4xl">Welcome</h1><img src="hero.png" alt="Hero"></section>';
  const wrapped = wrapHtmlSnippetAsReactComponent(htmlOnly, 'ClassicHero');
  assert.ok(wrapped.includes('export default function ClassicHero'));
  assert.ok(wrapped.includes('dangerouslySetInnerHTML'));
  assert.ok(wrapped.includes('Welcome'));

  const { nextVfs, injectedEntries } = injectLibraryComponentsIntoVfs({}, [
    { name: 'Classic Hero', libraryName: 'HyperUI', renderedHtml: htmlOnly },
  ]);
  assert.equal(injectedEntries.length, 1);
  assert.equal(injectedEntries[0].path, 'src/components/library/ClassicHero.jsx');
  assert.ok(nextVfs['src/components/library/ClassicHero.jsx'].includes('export default function ClassicHero'));
});

test('Auto-fix circuit breaker caps retries at 2 attempts and pauses on the 3rd', () => {
  assert.equal(MAX_AUTO_FIX_ATTEMPTS, 2);

  // Clean build -> clean
  const clean = evaluateAutoFixCircuit({ attempts: 0, previewErrors: [], staticIssues: [] });
  assert.equal(clean.action, 'clean');

  // 1st error -> autofix attempt 1
  const first = evaluateAutoFixCircuit({
    attempts: 0,
    previewErrors: [{ title: 'Runtime Error', message: 'foo is not defined' }],
    staticIssues: [],
  });
  assert.equal(first.action, 'autofix');
  assert.equal(first.attemptNumber, 1);

  // 2nd error -> autofix attempt 2
  const second = evaluateAutoFixCircuit({
    attempts: 1,
    previewErrors: [{ title: 'Runtime Error', message: 'foo is not defined' }],
    staticIssues: [],
  });
  assert.equal(second.action, 'autofix');
  assert.equal(second.attemptNumber, 2);

  // 3rd error after 2 attempts -> PAUSED (never loops infinitely!)
  const paused = evaluateAutoFixCircuit({
    attempts: 2,
    previewErrors: [{ title: 'Runtime Error', message: 'foo is not defined' }],
    staticIssues: [],
  });
  assert.equal(paused.action, 'paused');
  assert.equal(paused.errorCount, 1);

  // User stopped generation -> skip
  const stopped = evaluateAutoFixCircuit({
    attempts: 0,
    previewErrors: [{ title: 'Error', message: 'x' }],
    userStopped: true,
  });
  assert.equal(stopped.action, 'skip');
});

test('Static analyzer ignores sandbox-shimmed aliases while catching genuine missing relative imports', () => {
  const vfsWithShims = {
    'src/main.jsx': 'import App from "./App";',
    'src/App.jsx': `
      import { cn } from '@/lib/utils';
      import { Button } from '@/components/ui/button';
      import { useToast } from '@/hooks/use-toast';
      export default function App() { return <Button className={cn('p-2')}>Hi</Button>; }
    `,
  };
  assert.deepEqual(collectStaticProjectIssues(vfsWithShims), []);

  const vfsWithBrokenRel = {
    'src/main.jsx': 'import App from "./App";',
    'src/App.jsx': `
      import MissingHero from './components/MissingHero';
      export default function App() { return <MissingHero />; }
    `,
  };
  const issues = collectStaticProjectIssues(vfsWithBrokenRel);
  assert.equal(issues.length, 1);
  assert.ok(issues[0].includes('MissingHero'));
});

test('Sub-agents default OFF and always bypass on UI component/section swaps', () => {
  // Default enabled is false
  assert.equal(shouldUseSubAgents({ mode: 'BUILD', userMessage: 'Build a SaaS landing page' }), false);
  // Even when explicitly enabled, component attachments or section swaps force single-agent mode
  assert.equal(
    shouldUseSubAgents({
      mode: 'BUILD',
      userMessage: 'Build a SaaS landing page',
      enabled: true,
      hasComponentAttachments: true,
    }),
    false
  );
  assert.equal(
    shouldUseSubAgents({
      mode: 'BUILD',
      userMessage: 'Replace the hero section',
      enabled: true,
      isSectionSwap: true,
    }),
    false
  );
  // When explicitly enabled with no attachments on fresh BUILD -> true
  assert.equal(
    shouldUseSubAgents({
      mode: 'BUILD',
      userMessage: 'Build a SaaS landing page',
      enabled: true,
    }),
    true
  );
});

test('All built-in skills default to disabled (opt-in manually)', () => {
  const enabledByDefault = BUILTIN_SKILLS.filter((s) => s.enabled).map((s) => s.id);
  assert.deepEqual(enabledByDefault, []);
  const sm = new SkillManager();
  assert.equal(sm.getActiveCount(), 0);
  assert.equal(sm.isSkillEnabled('impeccable'), false);
  assert.equal(sm.isSkillEnabled('restraint-design'), false);
});
