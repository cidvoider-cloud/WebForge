/**
 * WebForge v2 — React Sandbox Deterministic Level-1 Autofixers (Zero LLM Calls)
 *
 * Keyed by normalized diagnostic code so the stack-agnostic Repair Ladder can heal
 * common weak-model output bugs in < 50ms before spending a single repair token.
 */

const KNOWN_PACKAGE_REWRITES = Object.freeze({
  'react-hot-toast': 'sonner',
  '@heroicons/react/24/outline': 'lucide-react',
  '@heroicons/react/24/solid': 'lucide-react',
  '@heroicons/react/20/solid': 'lucide-react',
});

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function resolveRelativeStem(fromFile, spec) {
  const fromDir = String(fromFile || '').split('/').slice(0, -1);
  const parts = String(spec || '').split('/');
  const stack = [...fromDir];
  for (const p of parts) {
    if (!p || p === '.') continue;
    if (p === '..') stack.pop();
    else stack.push(p);
  }
  return stack.join('/');
}

/**
 * Strips leading/trailing markdown code fences (```jsx ... ```) and stray <think> blocks.
 */
function stripFencesAndReasoning(code = '') {
  let out = String(code ?? '');
  out = out
    .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '')
    .replace(/<reasoning\b[^>]*>[\s\S]*?<\/reasoning>/gi, '');

  const trimmed = out.trim();
  const fenceMatch = trimmed.match(/^```[a-zA-Z0-9_-]*\s*\r?\n([\s\S]*?)\r?\n```\s*$/);
  if (fenceMatch) {
    out = fenceMatch[1];
  } else {
    out = out
      .replace(/^\s*```[a-zA-Z0-9_-]*\s*\r?\n/, '')
      .replace(/\r?\n```\s*$/, '');
  }
  return out;
}

/**
 * Promotes a `.jsx` file containing TypeScript syntax to `.tsx` (or `.js` -> `.ts`)
 * and updates any explicit extension imports referencing the old path across the project.
 */
function autofixTsInJsx({ files, diagnostic, lockedPaths }) {
  const oldPath = diagnostic?.file;
  if (!oldPath || !files || typeof files[oldPath] !== 'string') return null;
  if (!/\.(jsx|js)$/i.test(oldPath)) return null;

  const newPath = oldPath.replace(/\.jsx$/i, '.tsx').replace(/\.js$/i, '.ts');
  if (newPath === oldPath) return null;
  if (lockedPaths && lockedPaths.has(oldPath)) return null;

  const oldBase = oldPath.split('/').pop();
  const newBase = newPath.split('/').pop();
  const nextFiles = { ...files };
  nextFiles[newPath] = nextFiles[oldPath];
  delete nextFiles[oldPath];

  const extRefRe = new RegExp(`(['"])([^'"]*?)${escapeRegExp(oldBase)}\\1`, 'g');
  for (const [filePath, content] of Object.entries(nextFiles)) {
    if (typeof content !== 'string') continue;
    if (lockedPaths && lockedPaths.has(filePath)) continue;
    if (!content.includes(oldBase)) continue;
    const updated = content.replace(extRefRe, (full, quote, prefix) => `${quote}${prefix}${newBase}${quote}`);
    if (updated !== content) {
      nextFiles[filePath] = updated;
    }
  }

  return {
    files: nextFiles,
    note: `Promoted ${oldPath} to ${newPath} so TypeScript syntax compiles natively with esbuild`,
  };
}

/**
 * Converts HTML comments (`<!-- ... -->`) inside JSX/TSX files into JSX comments (`{/* ... *\/}`).
 */
function autofixBrokenJsxComment({ files, diagnostic }) {
  const filePath = diagnostic?.file;
  if (!filePath || !files || typeof files[filePath] !== 'string') return null;
  if (!/\.(jsx|tsx)$/i.test(filePath)) return null;

  const src = files[filePath];
  if (!src.includes('<!--')) return null;

  const fixed = src.replace(/<!--([\s\S]*?)-->/g, (_match, inner) => `{/* ${String(inner).trim()} */}`);
  if (fixed === src) return null;

  return {
    path: filePath,
    content: fixed,
    note: `Converted HTML comments to JSX comments in ${filePath}`,
  };
}

/**
 * Removes competing vanilla root script (`script.js` / `app.js` / `main.js`) when React `src/` exists.
 */
function autofixOneStackViolation({ files, diagnostic }) {
  if (!files || !diagnostic?.file) return null;
  if (!Object.prototype.hasOwnProperty.call(files, diagnostic.file)) return null;
  const next = { ...files };
  delete next[diagnostic.file];
  return {
    files: next,
    note: `Removed competing root script ${diagnostic.file} to enforce one-stack React layout`,
  };
}

/**
 * Synthesizes `export default <Component>;` when an entry module exports only named components.
 */
function autofixMissingDefaultExport({ files, diagnostic }) {
  const filePath = diagnostic?.file;
  if (!filePath || !files || typeof files[filePath] !== 'string') return null;
  const src = files[filePath];
  if (/\bexport\s+default\b/.test(src)) return null;

  const match =
    src.match(/\b(?:export\s+)?function\s+([A-Z][A-Za-z0-9_]*)\s*\(/) ||
    src.match(/\b(?:export\s+)?const\s+([A-Z][A-Za-z0-9_]*)\s*(?::[^=]+)?=\s*(?:\(|function)/);
  if (!match || !match[1]) return null;

  const compName = match[1];
  const fixed = `${src.trimEnd()}\n\nexport default ${compName};\n`;
  return {
    path: filePath,
    content: fixed,
    note: `Added default export for ${compName} in ${filePath}`,
  };
}

/**
 * Repairs case-mismatched or extension-mismatched relative/alias imports when an exact
 * case-insensitive match exists in the candidate workspace.
 */
function autofixUnresolvedRelativeImport({ files, diagnostic }) {
  const filePath = diagnostic?.file;
  if (!filePath || !files || typeof files[filePath] !== 'string') return null;
  const src = files[filePath];

  const specMatch = String(diagnostic.message || '').match(/["']([^"']+)["']/);
  const badSpec = specMatch?.[1];
  if (!badSpec) return null;

  const targetStem = badSpec.startsWith('@/')
    ? `src/${badSpec.slice(2)}`
    : resolveRelativeStem(filePath, badSpec);
  const lowerStem = targetStem.replace(/\.(jsx?|tsx?|mjs)$/i, '').toLowerCase();

  const existingPaths = Object.keys(files);
  const matchedFile = existingPaths.find((p) => {
    const pLower = p.replace(/\.(jsx?|tsx?|mjs)$/i, '').toLowerCase();
    return pLower === lowerStem || pLower === `${lowerStem}/index`;
  });

  if (!matchedFile) return null;

  let fixedSpec = '';
  if (badSpec.startsWith('@/')) {
    fixedSpec = matchedFile.startsWith('src/') ? `@/${matchedFile.slice(4)}` : matchedFile;
  } else {
    const fromParts = filePath.split('/').slice(0, -1);
    const toParts = matchedFile.split('/');
    let common = 0;
    while (common < fromParts.length && common < toParts.length && fromParts[common] === toParts[common]) {
      common++;
    }
    const up = '../'.repeat(fromParts.length - common);
    const down = toParts.slice(common).join('/');
    fixedSpec = up ? `${up}${down}` : `./${down}`;
  }

  if (!fixedSpec || fixedSpec === badSpec) return null;

  const specRe = new RegExp(`(['"])${escapeRegExp(badSpec)}\\1`, 'g');
  const updated = src.replace(specRe, `$1${fixedSpec}$1`);
  if (updated === src) return null;

  return {
    path: filePath,
    content: updated,
    note: `Fixed import specifier "${badSpec}" -> "${fixedSpec}" in ${filePath}`,
  };
}

/**
 * Heals disallowed package imports by rewriting known aliases to shimmed packages
 * OR stripping dead unused imports cleanly.
 */
function autofixDisallowedPackageImport({ files, diagnostic }) {
  const filePath = diagnostic?.file;
  if (!filePath || !files || typeof files[filePath] !== 'string') return null;
  const src = files[filePath];

  const pkgMatch = String(diagnostic.message || '').match(/Package\s+"([^"]+)"/);
  const pkg = pkgMatch?.[1];
  if (!pkg) return null;

  // 1. Known shimmed equivalent rewrite
  if (KNOWN_PACKAGE_REWRITES[pkg]) {
    const target = KNOWN_PACKAGE_REWRITES[pkg];
    const pkgRe = new RegExp(`(['"])${escapeRegExp(pkg)}\\1`, 'g');
    const updated = src.replace(pkgRe, `$1${target}$1`);
    if (updated !== src) {
      return {
        path: filePath,
        content: updated,
        note: `Rewrote disallowed package "${pkg}" to shimmed "${target}" in ${filePath}`,
      };
    }
  }

  // 2. Unused import line removal
  const lines = src.split('\n');
  const lineIdx = Math.max(0, (Number(diagnostic.line || 1) || 1) - 1);
  const line = lines[lineIdx] || '';
  if (!line.includes(pkg) || !/^\s*import\b/.test(line)) return null;

  const restOfFile = lines.filter((_l, idx) => idx !== lineIdx).join('\n');
  const importedIdentifiers = [];
  const defaultMatch = line.match(/^\s*import\s+([A-Za-z_$][\w$]*)/);
  if (defaultMatch && defaultMatch[1] !== 'type') importedIdentifiers.push(defaultMatch[1]);
  const namedMatch = line.match(/\{([^}]+)\}/);
  if (namedMatch) {
    for (const part of namedMatch[1].split(',')) {
      const alias = part.trim().split(/\s+as\s+/i).pop()?.trim();
      if (alias && /^[A-Za-z_$][\w$]*$/.test(alias)) importedIdentifiers.push(alias);
    }
  }

  const anyUsed = importedIdentifiers.some((id) => new RegExp(`\\b${escapeRegExp(id)}\\b`).test(restOfFile));
  if (anyUsed) return null;

  lines.splice(lineIdx, 1);
  return {
    path: filePath,
    content: lines.join('\n'),
    note: `Removed unused disallowed import "${pkg}" in ${filePath}`,
  };
}

/**
 * Cleans accidental markdown code fences or stray reasoning tags wrapped around source files.
 */
function autofixFencesAndReasoning({ files, diagnostic }) {
  const filePath = diagnostic?.file;
  if (!filePath || !files || typeof files[filePath] !== 'string') return null;
  const src = files[filePath];
  const cleaned = stripFencesAndReasoning(src);
  if (cleaned === src) return null;
  return {
    path: filePath,
    content: cleaned,
    note: `Stripped stray markdown fences / reasoning tags from ${filePath}`,
  };
}

export function createReactSandboxAutofixers() {
  return {
    SYNTAX_TS_IN_JSX: autofixTsInJsx,
    SYNTAX_BROKEN_JSX_COMMENT: autofixBrokenJsxComment,
    ONE_STACK_VIOLATION: autofixOneStackViolation,
    MISSING_DEFAULT_EXPORT: autofixMissingDefaultExport,
    UNRESOLVED_RELATIVE_IMPORT: autofixUnresolvedRelativeImport,
    UNRESOLVED_ALIAS_IMPORT: autofixUnresolvedRelativeImport,
    DISALLOWED_PACKAGE_IMPORT: autofixDisallowedPackageImport,
    SYNTAX_MARKDOWN_FENCE: autofixFencesAndReasoning,
    SYNTAX_STRAY_REASONING: autofixFencesAndReasoning,
    SYNTAX_ERROR: autofixFencesAndReasoning,
    SYNTAX_TRUNCATED_FILE: autofixFencesAndReasoning,
  };
}
