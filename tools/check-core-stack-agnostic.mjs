/**
 * WebForge v2 CI Guard — Stack-Agnostic Core Checker
 *
 * Fails if any file inside `/core/` mentions a framework, bundler, UI kit,
 * or package-manager name. Keeps the core generation pipeline 100% stack-agnostic.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export const FORBIDDEN_CORE_TERMS = Object.freeze([
  'react',
  'jsx',
  'tsx',
  'babel',
  'tailwind',
  'tailwindcss',
  'npm',
  'pnpm',
  'yarn',
  'vite',
  'esbuild',
  'sucrase',
  'webpack',
  'nextjs',
  'next.js',
  'vue',
  'svelte',
  'astro',
  'bun',
  'deno',
  'lucide',
  'shadcn',
  'radix',
  'framer-motion',
]);

function escapeRegex(term) {
  return term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const FORBIDDEN_PATTERNS = FORBIDDEN_CORE_TERMS.map((term) => ({
  term,
  regex: new RegExp(`(?<![A-Za-z0-9_])${escapeRegex(term)}(?![A-Za-z0-9_])`, 'i'),
}));

function walkFiles(dirPath, out = []) {
  if (!fs.existsSync(dirPath)) return out;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else if (/\.(m?js|ts|json)$/i.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

export function scanCoreDirectory(coreDir) {
  const resolvedDir = path.resolve(coreDir);
  const files = walkFiles(resolvedDir);
  const violations = [];

  for (const file of files) {
    const rel = path.relative(resolvedDir, file);
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      for (const { term, regex } of FORBIDDEN_PATTERNS) {
        if (regex.test(line)) {
          violations.push({
            file: rel,
            line: i + 1,
            term,
            snippet: line.trim().slice(0, 120),
          });
        }
      }
    }
  }

  return {
    ok: violations.length === 0,
    filesScanned: files.length,
    violations,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const coreDir = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..', 'core');
  const result = scanCoreDirectory(coreDir);
  if (!result.ok) {
    console.error(`[check-core-stack-agnostic] FAILED: ${result.violations.length} violation(s) found in ${coreDir}`);
    for (const v of result.violations) {
      console.error(`  ${v.file}:${v.line} — forbidden term "${v.term}": ${v.snippet}`);
    }
    process.exit(1);
  }
  console.log(`[check-core-stack-agnostic] PASS: scanned ${result.filesScanned} core file(s), 0 stack-specific terms found.`);
}
