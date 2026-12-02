/**
 * WebForge v2 Stack Profile — React + Tailwind Browser Sandbox (`react-sandbox`)
 *
 * Phase 2 skeleton implementing the full StackProfile contract validated by `assertStackProfile()`.
 * Phase 3 replaces the Phase 2 lightweight parse pre-check with real esbuild (native + vendored wasm).
 * Phase 4 expands `autofixers` and deterministic repair transforms.
 */

import { createNormalizedDiagnostic, SEVERITIES } from '../../core/types.mjs';
import { extractCodeExcerpt, dedupeDiagnostics } from '../../core/diagnostics.mjs';
import { createEsbuildCompiler, ESBUILD_PINNED_VERSION } from './compiler.mjs';
import { createReactPreviewDriver } from './preview-driver.mjs';
import { createReactSandboxAutofixers } from './autofixers.mjs';
import { createReactLibraryAdapter } from './library-adapter.mjs';
import { REACT_THEME_PRESETS } from './theme-presets.mjs';

export const REACT_SANDBOX_PINNED_VERSIONS = Object.freeze({
  react: '18.3.1',
  'react-dom': '18.3.1',
  tailwindcss: '4.1.11',
  '@tailwindcss/browser': '4.1.11',
  '@tailwindcss/vite': '4.1.11',
  vite: '6.1.0',
  '@vitejs/plugin-react': '4.3.4',
  esbuild: '0.25.0',
  'lucide-react': '0.556.0',
  clsx: '2.1.1',
  'tailwind-merge': '3.4.0',
  'class-variance-authority': '0.7.1',
  'framer-motion': '12.23.25',
  motion: '12.23.25',
});

export const REACT_SANDBOX_ALLOWED_PACKAGES = Object.freeze([
  'react',
  'react-dom',
  'react-dom/client',
  'clsx',
  'tailwind-merge',
  'class-variance-authority',
  'lucide-react',
  'motion',
  'motion/react',
  'framer-motion',
  'radix-ui',
  '@radix-ui/react-*',
  '@base-ui/react/*',
  'react-icons/*',
  '@hugeicons/*',
  '@tabler/icons-react',
  '@aliimam/icons',
  'phosphor-react',
  'hugeicons-react',
  'sonner',
  'cmdk',
  'vaul',
  'input-otp',
  'recharts',
  'react-day-picker',
  'date-fns',
  'zod',
  'react-hook-form',
  '@hookform/resolvers',
  'react-use-measure',
  'next-themes',
  '@number-flow/react',
  'embla-carousel-react',
  'embla-carousel-autoplay',
  'react-resizable-panels',
  'canvas-confetti',
  'nanoid',
  'shiki',
  'tunnel-rat',
  'wavesurfer.js',
  'matter-js',
  '@dnd-kit/*',
  '@floating-ui/*',
  'react-aria-components',
  'react-router-dom',
  'react-router',
  'react-payment-inputs',
  'use-mask-input',
  'next/link',
  'next/image',
  'next/navigation',
  'next/router',
  'next/font/*',
]);

function normalizeFilesInput(project) {
  if (!project || typeof project !== 'object') return {};
  if (project.files && typeof project.files === 'object') return project.files;
  return project;
}

function isPackageAllowed(specifier, allowedList = REACT_SANDBOX_ALLOWED_PACKAGES) {
  const clean = String(specifier || '').trim();
  if (!clean) return false;
  for (const pattern of allowedList) {
    if (pattern.endsWith('*')) {
      const prefix = pattern.slice(0, -1);
      if (clean.startsWith(prefix)) return true;
    } else if (clean === pattern || clean.startsWith(`${pattern}/`)) {
      return true;
    }
  }
  return false;
}

function resolveRelativePath(fromFile, specifier) {
  const fromDirParts = String(fromFile || '').split('/').slice(0, -1);
  const specParts = String(specifier || '').split('/');
  const stack = [...fromDirParts];
  for (const part of specParts) {
    if (!part || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return stack.join('/');
}

function findMatchingRelativeFile(basePath, allFiles) {
  const candidates = [
    basePath,
    `${basePath}.js`,
    `${basePath}.jsx`,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    `${basePath}.mjs`,
    `${basePath}.css`,
    `${basePath}.json`,
    `${basePath}/index.js`,
    `${basePath}/index.jsx`,
    `${basePath}/index.ts`,
    `${basePath}/index.tsx`,
  ];
  for (const c of candidates) {
    if (Object.prototype.hasOwnProperty.call(allFiles, c)) return c;
  }
  return null;
}

function extractStaticImports(content) {
  const results = [];
  const lines = String(content || '').split(/\r?\n/);
  const fromRe = /^\s*(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/;
  const sideEffectRe = /^\s*import\s+['"]([^'"]+)['"]/;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const match = line.match(fromRe) || line.match(sideEffectRe);
    if (match && match[1]) {
      results.push({
        specifier: match[1],
        line: i + 1,
        col: Math.max(1, line.indexOf(match[1]) + 1),
      });
    }
  }
  return results;
}

export function createReactSandboxProfile({
  compilerMode = 'auto',
  apiEndpoint = '/api/v2/compile/esbuild',
  getIframe = null,
  fetchImpl = null,
} = {}) {
  const compiler = createEsbuildCompiler({
    mode: compilerMode,
    apiEndpoint,
    fetchImpl,
  });
  const previewDriver = createReactPreviewDriver({
    compiler,
    getIframe,
  });

  return {
    id: 'react-sandbox',
    label: 'React + Tailwind Sandbox',
    version: `2.0.0-esbuild-${ESBUILD_PINNED_VERSION}`,
    pinnedVersions: REACT_SANDBOX_PINNED_VERSIONS,
    compiler,

    detect(project) {
      const files = normalizeFilesInput(project);
      const keys = Object.keys(files);
      const hasReactEntry = keys.some((k) => /^src\/(App|main)\.(jsx|tsx)$/.test(k));
      const hasAnyJsx = keys.some((k) => /\.(jsx|tsx)$/.test(k));
      const hasStandaloneScript = keys.includes('script.js') && !hasAnyJsx;

      if (hasReactEntry) {
        return { match: true, confidence: 0.95, reason: 'Found React entry point under src/' };
      }
      if (hasAnyJsx) {
        return { match: true, confidence: 0.8, reason: 'Found JSX/TSX source files' };
      }
      if (files['package.json']) {
        try {
          const pkg = JSON.parse(files['package.json']);
          if (pkg?.dependencies?.react || pkg?.devDependencies?.react) {
            return { match: true, confidence: 0.85, reason: 'package.json declares react dependency' };
          }
        } catch {
          // ignore malformed package.json during detection
        }
      }
      if (hasStandaloneScript) {
        return { match: false, confidence: 0, reason: 'Static HTML/JS project without React files' };
      }
      return { match: false, confidence: 0, reason: 'No React files detected' };
    },

    scaffold(plan = {}) {
      const title = String(plan?.brand?.name || plan?.title || 'WebForge App').trim();
      const files = {
        'index.html': `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title.replace(/[<>&"]/g, '')}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
`,
        'src/index.css': `@import "tailwindcss";\n\n:root {\n  color-scheme: dark;\n}\n`,
        'src/main.jsx': `import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
`,
        'src/App.jsx': `import React from 'react';

export default function App() {
  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100 flex items-center justify-center p-8">
      <div className="max-w-xl text-center space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight">${title.replace(/[<>&"`${}]/g, '')}</h1>
        <p className="text-neutral-400">Scaffold ready for section assembly.</p>
      </div>
    </main>
  );
}
`,
      };
      return {
        files,
        dependencies: {
          react: REACT_SANDBOX_PINNED_VERSIONS.react,
          'react-dom': REACT_SANDBOX_PINNED_VERSIONS['react-dom'],
          'lucide-react': REACT_SANDBOX_PINNED_VERSIONS['lucide-react'],
          clsx: REACT_SANDBOX_PINNED_VERSIONS.clsx,
          'tailwind-merge': REACT_SANDBOX_PINNED_VERSIONS['tailwind-merge'],
        },
      };
    },

    runtime: {
      kind: 'browser-transform',
      engine: 'node',
    },

    packageManager: {
      id: 'npm',
      installCmd: 'npm install',
      addCmd: 'npm install',
      removeCmd: 'npm uninstall',
    },

    commands: {
      dev: 'npm run dev',
      build: 'npm run build',
      test: '',
      typecheck: '',
    },

    gate: {
      allowedPackages: REACT_SANDBOX_ALLOWED_PACKAGES,
      fileConventions: {
        extensions: ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.css', '.json', '.html'],
        entryPoints: ['src/App.jsx', 'src/App.tsx'],
        oneStackCheck(files = {}) {
          const diagnostics = [];
          const paths = Object.keys(files || {});
          const hasReactSrc = paths.some((p) => /^src\/.+\.(jsx|tsx)$/.test(p));
          const competingVanilla = paths.filter((p) => /^(script|app|main)\.js$/i.test(p));
          if (hasReactSrc && competingVanilla.length > 0) {
            for (const badPath of competingVanilla) {
              diagnostics.push(
                createNormalizedDiagnostic({
                  file: badPath,
                  line: 1,
                  col: 1,
                  code: 'ONE_STACK_VIOLATION',
                  message: `Competing root script "${badPath}" cannot coexist with React files under src/`,
                  severity: SEVERITIES.ERROR,
                  excerpt: extractCodeExcerpt(files[badPath], 1, 1),
                  source: 'gate',
                })
              );
            }
          }
          if (hasReactSrc && !paths.includes('src/App.jsx') && !paths.includes('src/App.tsx')) {
            diagnostics.push(
              createNormalizedDiagnostic({
                file: 'src/App.jsx',
                line: 1,
                col: 1,
                code: 'MISSING_ENTRY_POINT',
                message: 'React project must contain src/App.jsx or src/App.tsx',
                severity: SEVERITIES.ERROR,
                source: 'gate',
              })
            );
          }
          return diagnostics;
        },
      },

      /**
       * Parses a single source file using esbuild (native or vendored wasm) with SHARED_ESBUILD_OPTIONS.
       */
      async parse(filePath, content) {
        return compiler.parseFile(filePath, content);
      },

      /**
       * Runs the full pre-commit gate on a candidate file map:
       *   1. One-stack check
       *   2. Static import & allowed-package resolution
       *   3. Full offline esbuild compile (shared cache with preview)
       */
      async compileProject(files = {}) {
        const diagnostics = [];
        diagnostics.push(...this.fileConventions.oneStackCheck(files));

        for (const [filePath, content] of Object.entries(files || {})) {
          if (typeof content !== 'string') continue;
          diagnostics.push(...this.resolveImports(filePath, content, files));
        }

        const buildRes = await compiler.compileProject(files);
        diagnostics.push(...buildRes.diagnostics);

        const unique = dedupeDiagnostics(diagnostics);
        const errorCount = unique.filter((d) => d.severity !== SEVERITIES.WARNING).length;

        return {
          passed: errorCount === 0,
          ok: errorCount === 0,
          engineKind: buildRes.engineKind,
          optionsVersion: buildRes.optionsVersion,
          compiled: errorCount === 0 ? buildRes.compiled : {},
          diagnostics: unique,
          contentHash: buildRes.contentHash,
          durationMs: buildRes.durationMs,
        };
      },

      resolveImports(filePath, content, allFiles = {}) {
        const diagnostics = [];
        if (!/\.(js|jsx|ts|tsx|mjs)$/.test(filePath)) return diagnostics;

        const imports = extractStaticImports(content);
        for (const imp of imports) {
          const spec = imp.specifier;
          if (spec.startsWith('./') || spec.startsWith('../')) {
            const targetBase = resolveRelativePath(filePath, spec);
            const found = findMatchingRelativeFile(targetBase, allFiles);
            if (!found) {
              diagnostics.push(
                createNormalizedDiagnostic({
                  file: filePath,
                  line: imp.line,
                  col: imp.col,
                  code: 'UNRESOLVED_RELATIVE_IMPORT',
                  message: `Cannot resolve relative import "${spec}" from "${filePath}"`,
                  severity: SEVERITIES.ERROR,
                  excerpt: extractCodeExcerpt(content, imp.line, imp.col),
                  source: 'gate',
                })
              );
            }
          } else if (spec.startsWith('@/')) {
            const targetBase = `src/${spec.slice(2)}`;
            const found = findMatchingRelativeFile(targetBase, allFiles);
            if (!found) {
              diagnostics.push(
                createNormalizedDiagnostic({
                  file: filePath,
                  line: imp.line,
                  col: imp.col,
                  code: 'UNRESOLVED_ALIAS_IMPORT',
                  message: `Cannot resolve alias import "${spec}" (expected under src/)`,
                  severity: SEVERITIES.ERROR,
                  excerpt: extractCodeExcerpt(content, imp.line, imp.col),
                  source: 'gate',
                })
              );
            }
          } else if (!isPackageAllowed(spec)) {
            diagnostics.push(
              createNormalizedDiagnostic({
                file: filePath,
                line: imp.line,
                col: imp.col,
                code: 'DISALLOWED_PACKAGE_IMPORT',
                message: `Package "${spec}" is not available in the react-sandbox runtime`,
                severity: SEVERITIES.ERROR,
                excerpt: extractCodeExcerpt(content, imp.line, imp.col),
                source: 'gate',
              })
            );
          }
        }
        return diagnostics;
      },
    },

    autofixers: createReactSandboxAutofixers(),

    preview: previewDriver,

    qa: {
      tokenDefinitionPaths: ['src/styles/ui-tokens.css', 'src/index.css'],
    },

    themePresets: REACT_THEME_PRESETS,

    libraryAdapter: createReactLibraryAdapter({ isPackageAllowed }),

    promptPack: {
      syntaxRules:
        'React 18 + Tailwind CSS v4. Entry point is src/App.jsx (or src/App.tsx). Do NOT mix root script.js with src/*.jsx. Do NOT rewrite locked library files under src/components/ui/.',
      forbiddenPatterns: ['script.js alongside src/App.jsx', 'unshimmed npm imports', 'remote CDN scripts'],
      slotRules:
        'When filling slot content, return strict JSON matching the slot schema only. Never emit markdown fences or partial JSX fragments in slot-only mode.',
    },

    exportLayout: {
      buildZipEntries(files = {}, projectMeta = {}) {
        const entries = { ...files };
        if (!entries['package.json']) {
          entries['package.json'] = JSON.stringify(
            {
              name: String(projectMeta?.name || 'webforge-app')
                .toLowerCase()
                .replace(/[^a-z0-9-]+/g, '-')
                .replace(/^-+|-+$/g, '') || 'webforge-app',
              private: true,
              version: '0.1.0',
              type: 'module',
              scripts: {
                dev: 'vite',
                build: 'vite build',
                preview: 'vite preview',
              },
              dependencies: {
                react: REACT_SANDBOX_PINNED_VERSIONS.react,
                'react-dom': REACT_SANDBOX_PINNED_VERSIONS['react-dom'],
                'lucide-react': REACT_SANDBOX_PINNED_VERSIONS['lucide-react'],
                clsx: REACT_SANDBOX_PINNED_VERSIONS.clsx,
                'tailwind-merge': REACT_SANDBOX_PINNED_VERSIONS['tailwind-merge'],
              },
              devDependencies: {
                vite: REACT_SANDBOX_PINNED_VERSIONS.vite,
                '@vitejs/plugin-react': REACT_SANDBOX_PINNED_VERSIONS['@vitejs/plugin-react'],
                tailwindcss: REACT_SANDBOX_PINNED_VERSIONS.tailwindcss,
                '@tailwindcss/vite': REACT_SANDBOX_PINNED_VERSIONS['@tailwindcss/vite'],
              },
            },
            null,
            2
          );
        }
        return entries;
      },
      runInstructions: 'Run `npm install` followed by `npm run dev` to start the local Vite dev server.',
    },
  };
}

export const reactSandboxProfile = createReactSandboxProfile();
