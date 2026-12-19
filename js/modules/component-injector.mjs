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
 * Normalizes UI library component imports so registry/relative paths resolve cleanly
 * against WebForge's sandbox shims (@/components/ui/*, @/components/base-ui/*, @/lib/utils,
 * react-icons/*, motion/react, framer-motion, lucide-react, @radix-ui/*, @base-ui/react/*).
 */
export function normalizeLibraryComponentSource(rawCode = '') {
  let code = String(rawCode || '').trim();
  if (!code) return '';
  // Strip Next.js server/client directives
  code = code
    .replace(/^\s*['"]use client['"];?\s*\r?\n?/gm, '')
    .replace(/^\s*['"]use server['"];?\s*\r?\n?/gm, '');

  // Rewrite registry-prefixed paths (e.g. @/registry/default/ui/button -> @/components/ui/button)
  code = code
    .replace(/(['"])@\/registry\/[^'"]*?\/base-ui\/([^'"]+)\1/g, '$1@/components/base-ui/$2$1')
    .replace(/(['"])@\/registry\/[^'"]*?\/ui\/([^'"]+)\1/g, '$1@/components/ui/$2$1')
    .replace(/(['"])@\/registry\/[^'"]*?\/lib\/utils\1/g, '$1@/lib/utils$1')
    .replace(/(['"])@\/lib\/cn\1/g, '$1@/lib/utils$1');

  // Rewrite relative references to shared ui/base-ui/utils helpers into shimmed aliases
  code = code
    .replace(/(\bfrom\s+['"])(?:\.\.\/|\.\/)+(?:components\/)?base-ui\/([^'"]+)(['"])/g, '$1@/components/base-ui/$2$3')
    .replace(/(\bfrom\s+['"])(?:\.\.\/|\.\/)+(?:components\/)?ui\/([^'"]+)(['"])/g, '$1@/components/ui/$2$3')
    .replace(/(\bfrom\s+['"])(?:\.\.\/|\.\/)+(?:lib\/)?(?:utils|cn)(?:\.[jt]s)?(['"])/g, '$1@/lib/utils$2');

  return code.trim();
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

  const cleaned = normalizeLibraryComponentSource(trimmed);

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
        nextVfs[auxPath] = normalizeLibraryComponentSource(String(af.code));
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
      slotId: String(item.slotId || ''),
      slotLabel: String(item.slotLabel || ''),
      auxPaths,
      demoSnippet: demoCode ? demoCode.slice(0, 1400) : '',
    });
  }

  return { nextVfs, injectedEntries, writtenPaths };
}

const OFF_DOMAIN_COPY_PATTERNS = [
  { label: 'Watermelon UI branding', re: /\bWatermelon\b/i },
  { label: 'Fintech placeholder copy ("Send and receive money")', re: /Send and receive money|payment issues|instant payouts/i },
  { label: 'Generic cloud/SaaS mega-menu copy ("Compute Engine / Pipelines")', re: /Compute Engine|train and deploy models/i },
  { label: 'Third-party demo logos (Telia Cygate / Medtronic / Fastmail)', re: /Telia Cygate|Medtronic|Fastmail|customer\.io/i },
  { label: 'Lorem ipsum placeholder copy', re: /lorem ipsum|dolor sit amet/i },
];

/**
 * Deterministically inspects injected UI library components for cross-slot visual/structural clashes
 * (duplicate navbars inside heroes, mixed border-radius systems, light/dark surface conflicts,
 * contrast traps, hardcoded off-domain template copy, and dead placeholder links).
 */
export function analyzeComponentHarmony(injectedEntries = [], vfs = {}) {
  const entries = Array.isArray(injectedEntries) ? injectedEntries : [];
  if (!entries.length) {
    return {
      conflicts: [],
      radiusFamilies: [],
      hasDuplicateHeroNav: false,
      hasMixedSurfacePolarity: false,
      offDomainFiles: [],
    };
  }

  const conflicts = [];
  const hasNavbarSlot = entries.some((e) => {
    const slot = String(e.slotId || e.slotLabel || e.category || '').toLowerCase();
    return /nav|header/.test(slot);
  });

  const radiusHits = { sharp: [], soft: [], pill: [] };
  const lightSurfaceFiles = [];
  const darkSurfaceFiles = [];
  const contrastTrapFiles = [];
  const offDomainFiles = [];
  let hasDuplicateHeroNav = false;

  for (const entry of entries) {
    const src = String(vfs?.[entry.path] || '');
    if (!src) continue;
    const slot = String(entry.slotId || entry.slotLabel || entry.category || '').toLowerCase();

    // 1. Duplicate internal <nav> inside a Hero block when a Navbar slot is already present
    if (hasNavbarSlot && /hero/.test(slot) && /<(?:motion\.)?nav\b|<header\b/i.test(src)) {
      hasDuplicateHeroNav = true;
      conflicts.push(
        `DUPLICATE NAVIGATION: \`${entry.path}\` (${entry.componentName}) contains its own internal \`<nav>\` even though a dedicated Navbar slot is already mounted. Remove or hide the internal \`<nav>\` inside \`${entry.path}\` so the page has ONE unified header.`
      );
    }

    // 2. Corner radius family detection
    if (/\brounded-none\b/.test(src)) radiusHits.sharp.push(entry.componentName);
    if (/\brounded-(?:md|lg|xl|2xl)\b/.test(src)) radiusHits.soft.push(entry.componentName);
    if (/\brounded-(?:3xl|full)\b/.test(src)) radiusHits.pill.push(entry.componentName);

    // 3. Surface polarity & dark-mode contrast traps
    if (/\bbg-white(?:\/|\b)|\bbg-neutral-50\b|\bbg-zinc-50\b|\bbg-slate-50\b/.test(src)) {
      lightSurfaceFiles.push(entry.componentName);
    }
    if (/\bbg-black(?:\/|\b)|\bbg-neutral-950\b|\bbg-zinc-950\b|\bbg-slate-950\b/.test(src)) {
      darkSurfaceFiles.push(entry.componentName);
    }
    if (/\bbg-primary\b[^"'\n]{0,80}\btext-white\b|\btext-white\b[^"'\n]{0,80}\bbg-primary\b/.test(src)) {
      contrastTrapFiles.push(entry.path);
    }

    // 4. Hardcoded off-domain template text / logos
    const matchedLabels = OFF_DOMAIN_COPY_PATTERNS.filter((p) => p.re.test(src)).map((p) => p.label);
    if (matchedLabels.length) {
      offDomainFiles.push({ path: entry.path, componentName: entry.componentName, labels: matchedLabels });
    }
  }

  const activeRadiusFamilies = Object.entries(radiusHits)
    .filter(([, list]) => list.length > 0)
    .map(([family]) => family);

  if (activeRadiusFamilies.length >= 2 && entries.length >= 2) {
    const details = activeRadiusFamilies
      .map((f) => `${f} (${radiusHits[f].slice(0, 3).join(', ')})`)
      .join(' vs ');
    conflicts.push(
      `CLASHING CORNER RADII: Picked blocks mix ${details}. Standardize cards, buttons, and inputs across ALL injected components to ONE consistent corner radius matching the brand's aesthetic.`
    );
  }

  const hasMixedSurfacePolarity = lightSurfaceFiles.length > 0 && darkSurfaceFiles.length > 0 && entries.length >= 2;
  if (hasMixedSurfacePolarity) {
    conflicts.push(
      `MIXED LIGHT/DARK SURFACES: Light blocks (${lightSurfaceFiles.slice(0, 3).join(', ')}) clash with dark blocks (${darkSurfaceFiles.slice(0, 3).join(', ')}). Establish ONE cohesive surface palette in \`src/index.css\` and harmonize every injected component's background, text, border, and card tokens so all sections feel designed as one product.`
    );
  }

  if (contrastTrapFiles.length) {
    conflicts.push(
      `BUTTON CONTRAST TRAP: ${contrastTrapFiles.join(', ')} uses \`bg-primary\` paired with \`text-white\`, which can turn invisible on light primary tokens. Replace with explicit high-contrast brand accent classes (\`bg-[var(--accent)] text-[var(--on-accent)]\`).`
    );
  }

  if (offDomainFiles.length) {
    const summary = offDomainFiles
      .map((f) => `\`${f.path}\` (${f.labels.join('; ')})`)
      .join(', ');
    conflicts.push(
      `OFF-DOMAIN TEMPLATE COPY DETECTED: ${summary}. Replace 100% of unrelated template copy, brand names, demo partner logos, and dummy items with authentic copy & photography for the user's actual business.`
    );
  }

  return {
    conflicts,
    radiusFamilies: activeRadiusFamilies,
    hasDuplicateHeroNav,
    hasMixedSurfacePolarity,
    offDomainFiles,
  };
}

/**
 * Builds a mode-aware component integration prompt for injected UI Library components:
 *  - `guided` / `adapt` (L2 Default): Cohesive Product Synthesis — keeps each chosen component's
 *    recognizable silhouette and file as an anchor, while empowering the AI to harmonize theme,
 *    corners, typography, remove duplicate navbars, purge off-domain boilerplate, wire real
 *    domain state/workflows, and call `ask_user` when product workflows are ambiguous.
 *  - `strict` (L1): Verbatim Blueprint Adherence — preserves structure/animations while still
 *    resolving Harmony Audit clashes (duplicate navbars, contrast traps, off-domain copy).
 *  - `creative` (L3): Flexible Remix — treats injected blocks as aesthetic inspiration.
 */
export function buildInjectedComponentPrompt(
  injectedEntries = [],
  { targetSlot = '', targetLabel = '', domContext = '', adherence = 'guided', customNotes = '', vfs = null } = {}
) {
  if (!Array.isArray(injectedEntries) || !injectedEntries.length) return '';

  const sectionLabel = targetLabel || (targetSlot ? `${targetSlot} section` : 'targeted section');
  const normAdherence = String(adherence || 'guided').toLowerCase();
  const isStrict = normAdherence === 'strict';
  const isCreative = normAdherence === 'creative';
  const isGuided = !isStrict && !isCreative;

  const hasMultipleSlots = injectedEntries.some((e) => e.slotLabel);
  const harmony = vfs ? analyzeComponentHarmony(injectedEntries, vfs) : { conflicts: [] };

  const entryLines = injectedEntries.map((entry, idx) => {
    const slotPrefix = entry.slotLabel ? `[${entry.slotLabel.toUpperCase()} SLOT] ` : '';
    const lines = [
      `${idx + 1}. ${slotPrefix}"${entry.componentName}" (from ${entry.libraryName} · ${entry.category})`,
      `   - INJECTED & IMPORT-NORMALIZED AT: \`${entry.path}\``,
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

  const harmonyBlock = harmony.conflicts.length
    ? [
        '',
        '### AUTOMATED CROSS-COMPONENT HARMONY AUDIT (FIX ALL BEFORE FINISHING)',
        ...harmony.conflicts.map((c, idx) => `${idx + 1}. ${c}`),
      ]
    : [];

  let rules;
  if (isGuided) {
    rules = [
      '## GUIDED UI COMPONENT SYNTHESIS & PRODUCT HARMONIZATION (DEFAULT L2)',
      hasMultipleSlots
        ? 'The user picked the UI Library components below as **structural & visual anchors** in Mix & Match. They have already been installed into `src/components/library/`. Your job is NOT to paste disconnected templates side-by-side — your job is to **fuse them into ONE cohesive, product-ready application** tailored to the user\'s actual business.'
        : `The user selected the UI Library component below as the anchor for the ${sectionLabel}. It is already installed in \`src/components/library/\`. Harmonize it seamlessly with the rest of the site's visual system and product behavior.`,
      '',
      ...entryLines,
      ...harmonyBlock,
      '',
      'GUIDED SYNTHESIS RULES (COHESION + PRODUCT CRAFT):',
      '1. **Keep the User\'s Picks Recognizable**: Import and use EVERY injected component file in `src/components/library/` in its intended page slot — do NOT throw away the user\'s picks or leave unused files behind.',
      '2. **Refactor & Harmonize Into ONE Design System**: You have FULL AUTHORITY to edit each file inside `src/components/library/` (using `patch_file` or `write_file`) so ALL sections share ONE unified color palette, light/dark polarity, font pairing, border-radius scale, button contrast, and spacing rhythm defined in `src/index.css`.',
      '3. **Eliminate "Pasted Template" Seams**: Remove duplicate internal `<nav>` headers inside Hero components whenever a Navbar is already present, purge 100% of unrelated template brand names/logos/copy, and use `search_images` to replace generic or mismatched visuals with real photography for the user\'s exact domain.',
      '4. **Wire Real Product Mechanics**: Convert static template buttons/links (`href="#"`) into live interactive product controls by passing shared state/callbacks from `src/App.jsx` into the refactored library components (e.g., for a food delivery or storefront app: live dish/product catalog, category & dietary filters, delivery/pickup switcher, add-to-cart buttons, live cart badge in Navbar, and a working Cart/Order Drawer or Booking flow).',
      '5. **Ask Before Guessing Missing Product Workflows**: If the user picked visual UI blocks for a business (like a food delivery app or booking platform) but did NOT specify key product details (e.g., how dishes/products are browsed, delivery vs pickup options, or ordering flow), call `ask_user` FIRST with 1–3 brief questions, clear recommended choices (marking one `recommended: true`), and custom input enabled — then build immediately from their answers!',
      '6. **Sandbox Shims**: `@/components/ui/*`, `@/components/base-ui/*`, `@/components/watermelon/*`, `@/assets/*`, `@/lib/utils`, `react-icons/*`, `lucide-react`, `framer-motion`, `motion/react`, `next/link`, `next/image`, `clsx`, `tailwind-merge`, `class-variance-authority`, `@radix-ui/*`, and `@base-ui/react/*` are natively shimmed in the preview sandbox — do NOT create manual shim files for them.',
      '7. **Verify Visually**: After harmonizing the components and wiring `src/App.jsx`, call `inspect_preview` (with `check_interactions: true`) to confirm zero errors, zero broken images, clean contrast, and working interactive product flows.',
    ];
  } else if (isCreative) {
    rules = [
      '## CREATIVE UI COMPONENT REMIX (L3)',
      'The user attached the UI Library components below as **aesthetic inspiration** in `src/components/library/`.',
      '',
      ...entryLines,
      ...harmonyBlock,
      '',
      'CREATIVE REMIX RULES:',
      '1. Use these components as creative starting points — feel free to heavily remix, merge, or refactor them into a unified, distinctive product experience.',
      '2. Resolve every Harmony Audit issue above so there are zero duplicate navbars, clashing themes, or off-domain template strings.',
      '3. Wire real domain features, real photography via `search_images`, and interactive workflows, and call `ask_user` if major product decisions are ambiguous.',
    ];
  } else {
    // Strict (L1) — preserve verbatim component geometry/animations while STILL fixing broken seams
    rules = [
      '## STRICT UI LIBRARY BLUEPRINT INTEGRATION (L1)',
      hasMultipleSlots
        ? 'The exact Mix & Match UI Library slot components listed below have ALREADY been written and import-normalized into `src/components/library/`.'
        : 'The exact UI Library component file(s) listed below have ALREADY been written verbatim into the project VFS.',
      '',
      ...entryLines,
      ...harmonyBlock,
      '',
      'STRICT BLUEPRINT RULES:',
      hasMultipleSlots
        ? '1. DO NOT discard or rewrite these components from scratch inside `src/App.jsx`. Compose `src/App.jsx` by importing and rendering every injected slot component in vertical page order.'
        : `1. DO NOT recreate, simplify, or rewrite the ${sectionLabel} from scratch inside \`src/App.jsx\`.`,
      '2. Import and render each injected component directly using the exact import statement above, preserving its layout grid, typography hierarchy, and motion animations.',
      '3. You MUST still resolve every item in the Automated Cross-Component Harmony Audit above using targeted `patch_file` edits (strip any duplicate `<nav>` inside a Hero when a Navbar slot is mounted, fix unreadable button contrast, and replace 100% of off-domain template copy/logos with the user\'s brand).',
      '4. Wire primary navigation links and CTA buttons to real sections or interactive modals/drawers rather than dead `href="#"` placeholders.',
      '5. All imports used by these UI library files (`@/components/ui/*`, `@/components/base-ui/*`, `@/components/watermelon/*`, `@/assets/*`, `@/lib/utils`, `react-icons/*`, `lucide-react`, `framer-motion`, `motion/react`, `next/link`, `next/image`, `clsx`, `tailwind-merge`, `class-variance-authority`, `@radix-ui/*`, `@base-ui/react/*`) are natively shimmed in the preview sandbox — do NOT strip or recreate shim files for them.',
      '6. Call `inspect_preview` after wiring to confirm zero runtime errors, zero broken images, and crisp visual contrast.',
    ];
  }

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
