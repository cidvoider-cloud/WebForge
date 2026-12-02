import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SkillManager,
  DEFAULT_BASE_SYSTEM_PROMPT,
  LEGACY_DEFAULT_PROMPT_PREFIX,
} from '../js/modules/skills.mjs';
import { UILibraryManager } from '../js/modules/ui-library.mjs';
import { AIProvider } from '../js/modules/providers.mjs';
import {
  extractMarkdownFileBlocks,
  detectActiveWritingFile,
  hasTruncatedFileBlock,
  getTruncatedFilePaths,
  reconcileUpdatedVfs,
} from '../js/modules/stream-parser.mjs';
import { PreviewManager } from '../js/modules/preview.mjs';

function installMemoryStorage(seed = {}) {
  const store = new Map(Object.entries(seed));
  globalThis.localStorage = {
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    },
    clear() {
      store.clear();
    },
  };
  return store;
}

test('SkillManager defaults to 0 active skills and disables all on v2->v3 migration', () => {
  installMemoryStorage();
  const sm = new SkillManager();
  assert.equal(sm.getActiveCount(), 0, 'fresh SkillManager must have 0 active skills');
  assert.ok(sm.skills.length >= 10, 'built-in skills remain available to opt into');
  assert.ok(sm.skills.every((s) => s.enabled === false), 'every built-in skill starts disabled');

  // Legacy v2 storage with built-in + custom skills active should migrate cleanly to 0 active
  installMemoryStorage({
    wf_skills: JSON.stringify({
      defaultsVersion: 2,
      toggles: { impeccable: true, ponytail: true, 'custom-1': true },
      custom: [
        { id: 'custom-1', name: 'My Custom', enabled: true, builtin: false, prompt: 'custom rule' },
      ],
    }),
  });
  const migrated = new SkillManager();
  assert.equal(migrated.getActiveCount(), 0, 'v3 migration disables both built-in and custom skills');
  const custom = migrated.skills.find((s) => s.id === 'custom-1');
  assert.ok(custom, 'custom skill is preserved during migration');
  assert.equal(custom.enabled, false);

  // Manual toggle + disableAll
  migrated.toggle('impeccable');
  migrated.toggle('custom-1');
  assert.equal(migrated.getActiveCount(), 2);
  migrated.disableAll();
  assert.equal(migrated.getActiveCount(), 0);
});

test('SkillManager uses WebForge-native compact default system prompt and upgrades untouched legacy prompt', () => {
  assert.ok(DEFAULT_BASE_SYSTEM_PROMPT.includes('src/App.jsx'));
  assert.ok(DEFAULT_BASE_SYSTEM_PROMPT.includes('@import "tailwindcss";'));
  assert.ok(DEFAULT_BASE_SYSTEM_PROMPT.includes('src/components/ui.jsx'));
  assert.ok(!DEFAULT_BASE_SYSTEM_PROMPT.startsWith(LEGACY_DEFAULT_PROMPT_PREFIX));

  // Untouched legacy prompt auto-upgrades
  installMemoryStorage({
    wf_system_base: `${LEGACY_DEFAULT_PROMPT_PREFIX}\nOld rules here.`,
  });
  const upgraded = new SkillManager();
  assert.equal(upgraded.baseInstructions, DEFAULT_BASE_SYSTEM_PROMPT);

  // Custom user prompt is preserved untouched
  installMemoryStorage({
    wf_system_base: 'Custom studio prompt: always build brutalist posters.',
  });
  const customSm = new SkillManager();
  assert.equal(customSm.baseInstructions, 'Custom studio prompt: always build brutalist posters.');
});

test('UILibraryManager.buildPromptGuide emits strict reuse contract and exact exported prop signatures', () => {
  installMemoryStorage();
  const mgr = new UILibraryManager();
  const active = mgr.getActiveLibrary();
  assert.ok(active, 'a default UI library is active');
  const guide = mgr.buildPromptGuide(active.id);
  assert.ok(guide.includes('STRICT ACTIVE UI LIBRARY CONTRACT'));
  assert.ok(guide.includes('import and compose components directly from `./components/ui`'));
  assert.ok(guide.includes('wf-ui-scope min-h-screen'));
  assert.ok(guide.includes('HeroShell({ kicker, title, subtitle, primaryAction, secondaryAction, children })'));
  assert.ok(guide.includes("PricingCard({ name, price, cadence = '/ mo', highlighted = false, features = ['...'], ctaLabel, onSelect })"));
  assert.ok(guide.includes('Accordion({ items = [{ q, a }] })'));
});

test('AIProvider.parseSseLine parses SSE data frames with or without space after data:', () => {
  installMemoryStorage();
  const provider = new AIProvider();
  const noSpace = provider.parseSseLine('data:{"choices":[{"delta":{"content":"Hi"}}]}');
  assert.equal(noSpace?.contentDelta, 'Hi');

  const withSpace = provider.parseSseLine('data: {"choices":[{"delta":{"content":"There"}}]}');
  assert.equal(withSpace?.contentDelta, 'There');

  assert.equal(provider.parseSseLine('data:[DONE]'), null);
  assert.equal(provider.parseSseLine('data: [DONE]'), null);
  assert.equal(provider.parseSseLine(': keep-alive'), null);
});

test('stream-parser recognizes flexible local-model headers, detects truncation, and reconciles VFS', () => {
  const sample = [
    '## FILE: src/styles.css',
    '```css',
    'body { margin: 0; }',
    '```',
    '',
    '**FILE: src/utils.js**',
    '```js',
    'export const add = (a, b) => a + b;',
    '```',
    '',
    '```jsx filename="src/App.jsx"',
    'export default function App() { return <div>Live</div>; }',
    '```',
  ].join('\n');

  const blocks = extractMarkdownFileBlocks(sample, { includePartial: false });
  assert.deepEqual(
    blocks.map((b) => b.path),
    ['src/styles.css', 'src/utils.js', 'src/App.jsx']
  );
  assert.equal(detectActiveWritingFile(sample), 'src/App.jsx');
  assert.equal(hasTruncatedFileBlock(sample), false);

  const truncated = [
    '### FILE: src/index.css',
    '```css',
    'body { color: #fff; }',
    '```',
    '### FILE: src/App.jsx',
    '```jsx',
    'export default function App() {',
    '  return <main>Halfway...',
  ].join('\n');

  assert.equal(hasTruncatedFileBlock(truncated), true);
  assert.deepEqual(getTruncatedFilePaths(truncated), ['src/App.jsx']);

  // Switching App.jsx -> App.tsx removes stale starter App.jsx
  const vfs1 = {
    'src/main.jsx': 'import App from "./App";',
    'src/App.jsx': 'export default function OldStarter() {}',
    'src/App.tsx': 'export default function NewApp() {}',
  };
  reconcileUpdatedVfs({}, ['src/App.tsx'], vfs1);
  assert.equal(vfs1['src/App.jsx'], undefined);
  assert.ok(vfs1['src/App.tsx']);

  // Standalone index.html removes stale React starter files
  const vfs2 = {
    'src/main.jsx': 'import App from "./App";',
    'src/App.jsx': 'export default function OldStarter() {}',
    'index.html': '<!doctype html><html><body><h1>Static</h1></body></html>',
  };
  reconcileUpdatedVfs({}, ['index.html'], vfs2);
  assert.equal(vfs2['src/main.jsx'], undefined);
  assert.equal(vfs2['src/App.jsx'], undefined);
  assert.ok(vfs2['index.html']);
});

test('PreviewManager sandbox strips @tailwind directives, supports named exports, React 17 render, and Blank-Screen Guard', () => {
  const html = PreviewManager.prototype._getRunnerTemplate.call(
    {
      inspectMode: false,
      _buildSharedRuntimeBridge: PreviewManager.prototype._buildSharedRuntimeBridge,
    },
    {
      'src/main.jsx': "import ReactDOM from 'react-dom/client'; import App from './App'; import './index.css'; ReactDOM.createRoot(document.getElementById('root')).render(<App />);",
      'src/App.jsx': 'export function App() { return <h1>Named Export App</h1>; }',
      'src/index.css': '@import "tailwindcss";\n@tailwind base;\nbody { background: #111; }',
    }
  );

  assert.ok(html.includes('resolveComponentExport'), 'includes named-export component resolver');
  assert.ok(html.includes('tryMountAppFallback'), 'includes auto-mount fallback');
  assert.ok(html.includes('Empty Render Output'), 'includes Blank-Screen Guard');
  assert.ok(html.includes('tailwindcss'), 'strips @import "tailwindcss" and @tailwind directives');
  assert.ok(html.includes('render: function(component, el)'), 'includes React 17 ReactDOM.render shim');
});
