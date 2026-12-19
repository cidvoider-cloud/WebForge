import test from 'node:test';
import assert from 'node:assert/strict';

import { getWatermelonBlockCategoryForSlot, mapBlockCategoryToSlot } from '../js/modules/watermelon-ecosystem.mjs';
import { classifyRequestMode, buildFileContext } from '../js/modules/context-budget.mjs';
import {
  normalizeLibraryComponentSource,
  injectLibraryComponentsIntoVfs,
  buildInjectedComponentPrompt,
} from '../js/modules/component-injector.mjs';
import { formatSlotSelectionsForPrompt } from '../js/modules/section-swap.mjs';
import { runAgentHarness, buildAgentToolSchemas } from '../core/agent-harness.mjs';
import { detectDeterministicDefects } from '../js/modules/sub-agents.mjs';
import { mapTurnToolCallsToKokonut } from '../src/editor/lib/chat-activity.ts';

test('getWatermelonBlockCategoryForSlot accurately maps all 10 Mix & Match slots', () => {
  assert.equal(getWatermelonBlockCategoryForSlot('navbar'), 'navigation');
  assert.equal(getWatermelonBlockCategoryForSlot('hero'), 'hero');
  assert.equal(getWatermelonBlockCategoryForSlot('features'), 'feature');
  assert.equal(getWatermelonBlockCategoryForSlot('cards'), 'bento');
  assert.equal(getWatermelonBlockCategoryForSlot('benchmark'), 'stats');
  assert.equal(getWatermelonBlockCategoryForSlot('pricing'), 'pricing');
  assert.equal(getWatermelonBlockCategoryForSlot('proof'), 'testimonials');
  assert.equal(getWatermelonBlockCategoryForSlot('faq'), 'faq');
  assert.equal(getWatermelonBlockCategoryForSlot('cta'), 'cta');
  assert.equal(getWatermelonBlockCategoryForSlot('footer'), 'footer');

  assert.equal(mapBlockCategoryToSlot('pricing'), 'pricing');
  assert.equal(mapBlockCategoryToSlot('bento'), 'cards');
  assert.equal(mapBlockCategoryToSlot('testimonials'), 'proof');
  assert.equal(mapBlockCategoryToSlot('stats'), 'benchmark');
  assert.equal(mapBlockCategoryToSlot('faq'), 'faq');
});

test('classifyRequestMode keeps Prompt Studio blueprints in BUILD mode despite incidental words like error/fix', () => {
  const blueprintPrompt = [
    'ROLE',
    'You are a senior front-end engineer. Build a saas / landing page for Kinetix Cloud.',
    'FREEDOM LEVEL: L1 — Strict Blueprint',
    'ONLY update copy/links and fix broken imports or syntax.',
    'Newsletter: inline error and success text.',
  ].join('\n');

  assert.equal(classifyRequestMode(blueprintPrompt, false, [], { isStarterVfs: true }), 'BUILD');
  assert.equal(
    classifyRequestMode('fix broken imports', true, [], { forceMode: 'BUILD' }),
    'BUILD'
  );
  // Real bug report on an existing project still routes to DEBUG
  assert.equal(
    classifyRequestMode('Fix the Babel syntax error in src/App.jsx', true, [], { isStarterVfs: false }),
    'DEBUG'
  );
  assert.equal(
    classifyRequestMode('Update hero heading', true, ['SyntaxError: Unexpected token'], { isStarterVfs: false }),
    'DEBUG'
  );
});

test('normalizeLibraryComponentSource rewrites registry and relative paths for Watermelon UI blocks', () => {
  const raw = `'use client';
import { cn } from '../lib/utils';
import { Card } from '@/registry/default/base-ui/card';
import { NavigationMenu } from './ui/navigation-menu';
import { HiLightBulb } from 'react-icons/hi';

export function Feature1() {
  return <Card className={cn('p-6')}><HiLightBulb /></Card>;
}
`;
  const normalized = normalizeLibraryComponentSource(raw);
  assert.ok(!normalized.includes('use client'));
  assert.ok(normalized.includes("from '@/lib/utils'"));
  assert.ok(normalized.includes("from '@/components/base-ui/card'"));
  assert.ok(normalized.includes("from '@/components/ui/navigation-menu'"));
  assert.ok(normalized.includes("from 'react-icons/hi'"));
});

test('injectLibraryComponentsIntoVfs writes normalized slot files and builds ordered wiring prompt', () => {
  const vfs = { 'src/App.jsx': 'export default function App() { return <div />; }' };
  const components = [
    {
      id: 'navigation-5',
      name: 'Navigation-5',
      libraryId: 'watermelon-ui',
      libraryName: 'Watermelon UI',
      slotId: 'navbar',
      slotLabel: 'Navbar',
      code: `'use client';\nimport { cn } from '@/lib/cn';\nexport default function Navigation5() { return <nav className={cn('w-full')}>Nav</nav>; }`,
    },
    {
      id: 'hero-31',
      name: 'Hero 31',
      libraryId: 'watermelon-ui',
      libraryName: 'Watermelon UI',
      slotId: 'hero',
      slotLabel: 'Hero',
      code: `export function Hero31() { return <section><h1>Hero</h1></section>; }`,
    },
  ];

  const { nextVfs, injectedEntries, writtenPaths } = injectLibraryComponentsIntoVfs(vfs, components);
  assert.equal(injectedEntries.length, 2);
  assert.ok(writtenPaths.includes('src/lib/utils.js'));
  assert.ok(nextVfs['src/components/library/Navigation5.jsx'].includes("from '@/lib/utils'"));
  assert.equal(injectedEntries[0].slotLabel, 'Navbar');
  assert.equal(injectedEntries[1].slotLabel, 'Hero');

  const wiring = buildInjectedComponentPrompt(injectedEntries, { adherence: 'strict' });
  assert.ok(wiring.includes('[NAVBAR SLOT]'));
  assert.ok(wiring.includes('[HERO SLOT]'));
  assert.ok(wiring.includes("import Navigation5 from './components/library/Navigation5';"));
  assert.ok(wiring.includes("import { Hero31 } from './components/library/Hero31';"));
});

test('formatSlotSelectionsForPrompt omits raw TSX snippets when omitCode is true', () => {
  const text = formatSlotSelectionsForPrompt(
    {
      navbar: { name: 'Navigation-5', libraryName: 'Watermelon UI', code: 'export default function Navigation5(){return <nav/>;}' },
      hero: { name: 'Hero 31', libraryName: 'Watermelon UI', code: 'export default function Hero31(){return <section/>;}' },
    },
    1,
    { omitCode: true }
  );
  assert.ok(text.includes('NAVBAR SLOT'));
  assert.ok(text.includes('HERO SLOT'));
  assert.ok(!text.includes('```tsx'));
});

test('agent harness executes search_ui_library -> install_ui_component -> write_file cleanly', async () => {
  const schemas = buildAgentToolSchemas({ allowUiLibrary: true });
  assert.ok(schemas.some((t) => t.function.name === 'search_ui_library'));
  assert.ok(schemas.some((t) => t.function.name === 'install_ui_component'));

  let round = 0;
  const mockProvider = {
    async generateWithTools() {
      round += 1;
      if (round === 1) {
        return {
          content: '',
          toolCalls: [
            {
              id: 'u1',
              type: 'function',
              function: {
                name: 'search_ui_library',
                arguments: JSON.stringify({ query: 'hero', collection: 'blocks', block_category: 'hero' }),
              },
            },
          ],
        };
      }
      if (round === 2) {
        return {
          content: '',
          toolCalls: [
            {
              id: 'u2',
              type: 'function',
              function: {
                name: 'install_ui_component',
                arguments: JSON.stringify({ id: 'hero-31', slot: 'hero' }),
              },
            },
          ],
        };
      }
      if (round === 3) {
        return {
          content: '',
          toolCalls: [
            {
              id: 'u3',
              type: 'function',
              function: {
                name: 'write_file',
                arguments: JSON.stringify({
                  path: 'src/App.jsx',
                  content: "import Hero31 from './components/library/Hero31';\nexport default function App() { return <Hero31 />; }\n",
                }),
              },
            },
          ],
        };
      }
      return { content: 'Installed Hero 31 from Watermelon UI and wired src/App.jsx.', toolCalls: [] };
    },
  };

  const vfs = { 'src/App.jsx': '' };
  const res = await runAgentHarness({
    provider: mockProvider,
    systemPrompt: 'Build app',
    userContent: 'Build a SaaS landing page with Watermelon UI',
    vfs,
    allowUiLibrary: true,
    searchUiLibrary: async () => ({
      libraryName: 'Watermelon UI',
      total: 1,
      items: [{ id: 'hero-31', name: 'Hero 31', collection: 'blocks', category: 'hero' }],
    }),
    installUiComponent: async ({ id, slot, vfs: targetVfs }) => {
      const { nextVfs, injectedEntries, writtenPaths } = injectLibraryComponentsIntoVfs(targetVfs, [
        {
          id,
          name: 'Hero 31',
          libraryId: 'watermelon-ui',
          libraryName: 'Watermelon UI',
          slotId: slot,
          slotLabel: 'Hero',
          code: 'export default function Hero31() { return <section><h1>Hero 31</h1></section>; }',
        },
      ]);
      Object.assign(targetVfs, nextVfs);
      return {
        ok: true,
        componentName: injectedEntries[0].componentName,
        path: injectedEntries[0].path,
        importStatement: injectedEntries[0].importStatement,
        exportName: injectedEntries[0].exportName,
        writtenPaths,
      };
    },
  });

  assert.equal(res.toolHistory.length, 3);
  assert.equal(res.toolHistory[0].name, 'search_ui_library');
  assert.equal(res.toolHistory[1].name, 'install_ui_component');
  assert.ok(vfs['src/components/library/Hero31.jsx']);
  assert.ok(res.touchedFiles.includes('src/components/library/Hero31.jsx'));
  assert.ok(res.touchedFiles.includes('src/App.jsx'));
});

test('detectDeterministicDefects allows SVG-rich SaaS dashboards without img tags while enforcing photos on roastery sites', () => {
  const saasDefects = detectDeterministicDefects(
    { errors: [], textLength: 450, imgCount: 0, brokenImgs: 0, richSvgCount: 2, canvasCount: 0, horizontalOverflow: false },
    'Build a dark edge observability SaaS platform landing page with live telemetry charts'
  );
  assert.equal(saasDefects.length, 0);

  const roasteryDefects = detectDeterministicDefects(
    { errors: [], textLength: 450, imgCount: 0, brokenImgs: 0, richSvgCount: 1, canvasCount: 0, horizontalOverflow: false },
    'Build a warm Kyoto specialty coffee roastery website'
  );
  assert.ok(roasteryDefects.some((d) => d.code === 'MISSING_IMAGERY'));
});

test('mapTurnToolCallsToKokonut labels search_images and UI library tools accurately', () => {
  const mapped = mapTurnToolCallsToKokonut({
    status: 'done',
    attempts: [
      {
        id: 'a1',
        events: [
          { id: '1', type: 'tool_call', tool: 'search_images', status: 'done', argsSummary: '"kyoto coffee"' },
          { id: '2', type: 'tool_call', tool: 'search_ui_library', status: 'done', argsSummary: 'hero: "hero"' },
          { id: '3', type: 'tool_call', tool: 'install_ui_component', status: 'done', argsSummary: 'hero-31' },
          { id: '4', type: 'tool_call', tool: 'web_search', status: 'done', argsSummary: '"react 19"' },
        ],
      },
    ],
  });
  assert.equal(mapped[0].done, 'Searched images');
  assert.equal(mapped[1].done, 'Searched UI library');
  assert.equal(mapped[2].done, 'Installed UI component');
  assert.equal(mapped[3].done, 'Searched the web');
});

test('buildFileContext omits pre-injected library files when omitPaths is provided', () => {
  const vfs = {
    'src/App.jsx': 'export default function App() { return <div />; }',
    'src/index.css': '@import "tailwindcss";',
    'src/components/library/Hero31.tsx': 'export default function Hero31() { return <section>Big TSX</section>; }',
    'src/components/library/Navigation5.jsx': 'export function Navigation5() { return <nav>Big Nav</nav>; }',
  };
  const ctx = buildFileContext({
    vfs,
    mode: 'BUILD',
    omitPaths: ['src/components/library/Hero31.tsx', 'src/components/library/Navigation5.jsx'],
  });
  assert.deepEqual(ctx.includedPaths.sort(), ['src/App.jsx', 'src/index.css']);
  assert.deepEqual(ctx.omittedPaths.sort(), [
    'src/components/library/Hero31.tsx',
    'src/components/library/Navigation5.jsx',
  ]);
  assert.ok(!ctx.contextText.includes('Big TSX'));
  assert.ok(!ctx.contextText.includes('Big Nav'));
});

