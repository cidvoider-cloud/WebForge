/**
 * WebForge Studio — Verbatim UI Component VFS Injector & Auto-Fix Circuit Breaker
 *
 * Pure, DOM-free module powering:
 *  1. Verbatim injection of UI Library components (Hero, Navbar, Pricing, etc.) into the project VFS
 *     so the AI never rewrites or truncates library components from scratch.
 *  2. Exact export detection (default vs named React exports) so the AI receives the exact import line.
 *  3. Tight wiring-only prompt compilation ("import and mount this exact file; only update copy/links").
 *  4. Bounded Auto-Fix Circuit Breaker (strictly caps automatic repair attempts at 2 per user turn).
 */

export const MAX_AUTO_FIX_ATTEMPTS = 2;

export const DEFAULT_CN_UTILS_CODE = `import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export default cn;
`;

/**
 * Converts any UI library component title into a clean PascalCase component/file stem.
 */
export function toPascalComponentStem(name = '', fallback = 'LibrarySection') {
  const cleaned = String(name || '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');

  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `Section${cleaned}` : cleaned;
}

/**
 * Detects whether a React/TSX/JSX component source exports a default component,
 * a named PascalCase component, or plain HTML markup.
 */
export function detectComponentExports(code = '', fallbackName = 'LibrarySection') {
  const src = String(code || '').trim();
  const safeFallback = toPascalComponentStem(fallbackName, 'LibrarySection');
  if (!src) {
    return {
      kind: 'empty',
      isDefault: true,
      exportName: safeFallback,
      namedExports: [],
    };
  }

  // Detect pure HTML snippets (e.g., HyperUI / Awesome static HTML without JS exports)
  const looksLikeHtmlOnly =
    /^\s*</.test(src) &&
    !/\bexport\s+(?:default\s+)?(?:function|const|class|\{)/m.test(src) &&
    !/^\s*import\s+/m.test(src);

  if (looksLikeHtmlOnly) {
    return {
      kind: 'html',
      isDefault: true,
      exportName: safeFallback,
      namedExports: [safeFallback],
    };
  }

  const namedExports = [];
  const namedDeclRe = /\bexport\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Z][A-Za-z0-9_$]*)/g;
  let m;
  while ((m = namedDeclRe.exec(src)) !== null) {
    if (!namedExports.includes(m[1])) namedExports.push(m[1]);
  }

  const exportListRe = /\bexport\s*\{([^}]+)\}/g;
  while ((m = exportListRe.exec(src)) !== null) {
    const entries = m[1].split(',').map((s) => s.trim()).filter(Boolean);
    for (const entry of entries) {
      const aliasMatch = entry.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
      const exported = aliasMatch ? aliasMatch[2] : entry;
      if (/^[A-Z][A-Za-z0-9_$]*$/.test(exported) && !namedExports.includes(exported)) {
        namedExports.push(exported);
      }
    }
  }

  const defaultFuncMatch = src.match(/\bexport\s+default\s+(?:async\s+)?(?:function|class)\s+([A-Z][A-Za-z0-9_$]*)/);
  const defaultIdentMatch = src.match(/\bexport\s+default\s+([A-Z][A-Za-z0-9_$]*)\s*;?/);
  const hasAnyDefault = /\bexport\s+default\b/.test(src);

  if (hasAnyDefault) {
    const defaultName = defaultFuncMatch?.[1] || defaultIdentMatch?.[1] || namedExports[0] || safeFallback;
    return {
      kind: 'react',
      isDefault: true,
      exportName: defaultName,
      namedExports,
    };
  }

  if (namedExports.length > 0) {
    return {
      kind: 'react',
      isDefault: false,
      exportName: namedExports[0],
      namedExports,
    };
  }

  return {
    kind: 'react-fragment',
    isDefault: true,
    exportName: safeFallback,
    namedExports: [],
  };
}

/**
 * Wraps a raw HTML component snippet (e.g. HyperUI) into a clean, self-contained React component
 * so it can be imported and mounted verbatim in src/App.jsx without manual HTML-to-JSX translation errors.
 */
export function wrapHtmlSnippetAsReactComponent(htmlSnippet = '', componentName = 'LibrarySection') {
  const safeName = toPascalComponentStem(componentName, 'LibrarySection');
  const escapedTemplate = JSON.stringify(String(htmlSnippet || '').trim());
  return `import React from 'react';

const RAW_SECTION_HTML = ${escapedTemplate};

export default function ${safeName}() {
  return (
    <div
      className="w-full"
      dangerouslySetInnerHTML={{ __html: RAW_SECTION_HTML }}
    />
  );
}
`;
}

/**
 * Ensures any component file is clean, runnable inside WebForge's React/TSX sandbox,
 * and preserves 100% of the library component's visual markup, Tailwind classes, and animations.
 */
function prepareComponentSource(rawCode = '', componentName = 'LibrarySection') {
  const trimmed = String(rawCode || '').trim();
  const exportInfo = detectComponentExports(trimmed, componentName);

  if (exportInfo.kind === 'html') {
    return {
      code: wrapHtmlSnippetAsReactComponent(trimmed, componentName),
      ext: 'jsx',
      exportInfo: {
        kind: 'react',
        isDefault: true,
        exportName: toPascalComponentStem(componentName, 'LibrarySection'),
        namedExports: [],
      },
    };
  }

  // Strip Next.js directives that are unnecessary in browser React builds while preserving every other line verbatim
  const cleaned = trimmed
    .replace(/^\s*['"]use client['"];?\s*\r?\n?/gm, '')
    .replace(/^\s*['"]use server['"];?\s*\r?\n?/gm, '');

  const looksTs =
    /\binterface\s+[A-Z]|\btype\s+[A-Z]\w*\s*=|:\s*(?:React\.|FC<|string\b|number\b|boolean\b|JSX\.Element)|\bas\s+const\b/m.test(
      cleaned
    );

  // If the snippet has JSX/component code without an explicit export, append a default export
  if (exportInfo.kind === 'react-fragment') {
    const fnMatch = cleaned.match(/\b(?:function|const)\s+([A-Z][A-Za-z0-9_$]*)/);
    if (fnMatch) {
      return {
        code: `${cleaned}\n\nexport default ${fnMatch[1]};\n`,
        ext: looksTs ? 'tsx' : 'jsx',
        exportInfo: {
          kind: 'react',
          isDefault: true,
          exportName: fnMatch[1],
          namedExports: [fnMatch[1]],
        },
      };
    }
  }

  return {
    code: cleaned,
    ext: looksTs ? 'tsx' : 'jsx',
    exportInfo,
  };
}

/**
 * Normalizes auxiliary file paths from remote UI library bundles so they live cleanly under src/.
 */
function normalizeAuxVfsPath(rawPath = '', idx = 0) {
  let clean = String(rawPath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^@\/+/, 'src/')
    .replace(/^\/+/, '');
  if (!clean || clean.includes('..')) {
    return `src/components/library/aux/helper-${idx + 1}.tsx`;
  }
  if (!clean.startsWith('src/')) {
    clean = `src/${clean}`;
  }
  return clean;
}

/**
 * Injects one or more UI Library components verbatim into a copy of the project VFS.
 * Returns { nextVfs, injectedEntries, writtenPaths }.
 */
export function injectLibraryComponentsIntoVfs(vfs = {}, components = []) {
  const nextVfs = { ...(vfs || {}) };
  const list = Array.isArray(components)
    ? components.filter((c) => c && (c.code || c.jsxCode || c.tsxCode || c.demoCode || c.renderedHtml || c.previewHtml))
    : [];

  if (!list.length) {
    return { nextVfs, injectedEntries: [], writtenPaths: [] };
  }

  const writtenPaths = [];
  const injectedEntries = [];

  // Ensure src/lib/utils.js exists so `@/lib/utils` (`cn`) works both in sandbox and exported projects
  if (!nextVfs['src/lib/utils.js'] && !nextVfs['src/lib/utils.ts']) {
    nextVfs['src/lib/utils.js'] = DEFAULT_CN_UTILS_CODE;
    writtenPaths.push('src/lib/utils.js');
  }

  const usedStems = new Set();

  for (const item of list) {
    // Prefer full runnable React/TSX source; fall back to renderedHtml/previewHtml if HTML-only library
    const rawCode = String(
      item.code ||
      item.jsxCode ||
      item.tsxCode ||
      item.htmlCode ||
      item.renderedHtml ||
      item.previewHtml ||
      ''
    ).trim();

    if (!rawCode) continue;

    let stem = toPascalComponentStem(item.name || item.title || item.id, 'LibrarySection');
    if (usedStems.has(stem)) {
      let suffix = 2;
      while (usedStems.has(`${stem}${suffix}`)) suffix += 1;
      stem = `${stem}${suffix}`;
    }
    usedStems.add(stem);

    const prepared = prepareComponentSource(rawCode, stem);
    const vfsPath = `src/components/library/${stem}.${prepared.ext}`;
    nextVfs[vfsPath] = prepared.code;
    writtenPaths.push(vfsPath);

    // Inject auxiliary files if provided by the catalog bundle (e.g., sub-primitives, data, animations)
    const auxPaths = [];
    const auxFiles = Array.isArray(item.auxiliaryFiles)
      ? item.auxiliaryFiles
      : Array.isArray(item.rawElement?.auxiliaryFiles)
        ? item.rawElement.auxiliaryFiles
        : [];

    for (let i = 0; i < auxFiles.length; i += 1) {
      const af = auxFiles[i];
      if (!af || !af.code) continue;
      const auxPath = normalizeAuxVfsPath(af.path, i);
      if (auxPath === vfsPath) continue;
      if (nextVfs[auxPath] === undefined) {
        nextVfs[auxPath] = String(af.code)
          .replace(/^\s*['"]use client['"];?\s*\r?\n?/gm, '')
          .replace(/^\s*['"]use server['"];?\s*\r?\n?/gm, '');
        writtenPaths.push(auxPath);
      }
      auxPaths.push(auxPath);
    }

    const importRelPath = `./components/library/${stem}`;
    const exportName = prepared.exportInfo.exportName || stem;
    const isDefault = Boolean(prepared.exportInfo.isDefault);
    const importStatement = isDefault
      ? `import ${exportName} from '${importRelPath}';`
      : `import { ${exportName} } from '${importRelPath}';`;

    const demoCode = String(item.demoCode || item.rawElement?.demoCode || '').trim();

    injectedEntries.push({
      path: vfsPath,
      stem,
      exportName,
      isDefault,
      namedExports: prepared.exportInfo.namedExports || [],
      importStatement,
      componentName: String(item.name || item.title || stem),
      libraryName: String(item.libraryName || item.libraryId || 'UI Library'),
      category: String(item.category || 'section'),
      auxPaths,
      demoSnippet: demoCode ? demoCode.slice(0, 1400) : '',
    });
  }

  return { nextVfs, injectedEntries, writtenPaths };
}

/**
 * Builds a concise, strict wiring prompt for verbatim-injected UI Library components
 * so the AI imports and mounts the exact library file instead of rewriting it from scratch.
 */
export function buildInjectedComponentPrompt(
  injectedEntries = [],
  { targetSlot = '', targetLabel = '', domContext = '', adherence = 'strict', customNotes = '' } = {}
) {
  if (!Array.isArray(injectedEntries) || !injectedEntries.length) return '';

  const sectionLabel = targetLabel || (targetSlot ? `${targetSlot} section` : 'targeted section');
  const isAdapt = adherence === 'adapt';

  const entryLines = injectedEntries.map((entry, idx) => {
    const lines = [
      `${idx + 1}. "${entry.componentName}" (from ${entry.libraryName} · ${entry.category})`,
      `   - ALREADY INJECTED VERBATIM AT: \`${entry.path}\``,
      `   - EXACT IMPORT STATEMENT (from \`src/App.jsx\`): \`${entry.importStatement}\``,
    ];
    if (entry.auxPaths.length) {
      lines.push(`   - Supporting files already injected: ${entry.auxPaths.map((p) => `\`${p}\``).join(', ')}`);
    }
    if (entry.demoSnippet) {
      lines.push(`   - Usage example from library:\n\`\`\`tsx\n${entry.demoSnippet}\n\`\`\``);
    }
    return lines.join('\n');
  });

  const rules = [
    '## VERBATIM UI LIBRARY COMPONENT INTEGRATION (MANDATORY)',
    'The exact UI Library component file(s) listed below have ALREADY been written verbatim into the project VFS.',
    '',
    ...entryLines,
    '',
    'CRITICAL RULES:',
    `1. DO NOT recreate, simplify, or rewrite the ${sectionLabel} from scratch inside \`src/App.jsx\`.`,
    '2. Import and render the injected component directly using the exact import statement above in place of the targeted section.',
    '3. Preserve 100% of the injected component\'s layout, Tailwind utility classes, visual hierarchy, and animations.',
    isAdapt
      ? '4. You may update domain copy, links, props, or minor color tokens inside the injected file so it fits the site brand, while keeping its exact structure and visual craft intact.'
      : '4. Only update domain copy/text/links or pass required props—do NOT alter the component\'s structure, classes, or styling. If no copy edits are needed inside the injected file, do NOT re-output it; only output `src/App.jsx` (and any other file you modify to wire it in).',
    '5. All standard packages used by UI library components (`framer-motion`, `motion/react`, `lucide-react`, `clsx`, `tailwind-merge`, `class-variance-authority`, `@/lib/utils`, Radix UI) are supported natively in the sandbox—do NOT strip them out.',
  ];

  if (domContext) {
    rules.push('', domContext);
  }
  if (customNotes && String(customNotes).trim()) {
    rules.push('', `Additional user note: ${String(customNotes).trim()}`);
  }

  return rules.join('\n');
}

/**
 * Pure Auto-Fix Circuit Breaker evaluation.
 * Prevents infinite error-fixing loops by capping automatic repair attempts at MAX_AUTO_FIX_ATTEMPTS (2).
 */
export function evaluateAutoFixCircuit({
  attempts = 0,
  maxAttempts = MAX_AUTO_FIX_ATTEMPTS,
  previewErrors = [],
  staticIssues = [],
  isGenerating = false,
  autoFixInFlight = false,
  userStopped = false,
} = {}) {
  const errorCount = (Array.isArray(previewErrors) ? previewErrors.length : 0) + (Array.isArray(staticIssues) ? staticIssues.length : 0);
  if (errorCount === 0) {
    return { action: 'clean', attemptNumber: attempts, remaining: Math.max(0, maxAttempts - attempts), errorCount: 0 };
  }
  if (isGenerating || autoFixInFlight || userStopped) {
    return { action: 'skip', attemptNumber: attempts, remaining: Math.max(0, maxAttempts - attempts), errorCount };
  }
  if (attempts >= maxAttempts) {
    return { action: 'paused', attemptNumber: attempts, remaining: 0, errorCount };
  }
  const nextAttempt = attempts + 1;
  return {
    action: 'autofix',
    attemptNumber: nextAttempt,
    maxAttempts,
    remaining: Math.max(0, maxAttempts - nextAttempt),
    errorCount,
  };
}
