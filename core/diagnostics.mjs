/**
 * WebForge v2 Core — Normalized Diagnostics, Signatures & Excerpt Formatting
 * Strictly stack-agnostic: zero framework, compiler, or bundler references.
 */

import { createNormalizedDiagnostic, SEVERITIES } from './types.mjs';

/**
 * Deterministic 64-bit FNV-1a hex hash (isomorphic across server & browser).
 */
export function shortHash(input = '') {
  const str = String(input || '');
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 255);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Strips raw stack frames ("    at fn (file:1:2)") and collapses whitespace
 * so diagnostic messages stay clean, single-line, and stable for signature hashing.
 */
export function stripStackNoise(rawMessage = '') {
  const lines = String(rawMessage || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0)
    .filter((l) => !/^\s*at\s+/.test(l))
    .filter((l) => !/^\s*\d+\s*\|/.test(l));
  return (lines[0] || 'Unknown error').trim().slice(0, 320);
}

/**
 * Extracts a narrow, line-numbered code excerpt centered around `line` with a column caret.
 */
export function extractCodeExcerpt(source = '', line = 1, col = 0, radius = 4) {
  const text = String(source || '');
  if (!text) return '';
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const safeLine = Math.max(1, Math.min(lines.length, Number(line) || 1));
  const start = Math.max(1, safeLine - Math.max(0, radius));
  const end = Math.min(lines.length, safeLine + Math.max(0, radius));
  const width = String(end).length;
  const out = [];

  for (let ln = start; ln <= end; ln++) {
    const marker = ln === safeLine ? '>' : ' ';
    const num = String(ln).padStart(width, ' ');
    out.push(`${marker} ${num} | ${lines[ln - 1] ?? ''}`);
    if (ln === safeLine && col > 0) {
      const caretPad = ' '.repeat(Math.max(0, Math.min(120, col - 1)));
      out.push(`  ${' '.repeat(width)} | ${caretPad}^`);
    }
  }
  return out.join('\n').slice(0, 600);
}

export function normalizeDiagnostic(raw, { fileContent = '' } = {}) {
  const msg = stripStackNoise(raw?.message || raw?.error || String(raw || ''));
  const line = Math.max(0, Number(raw?.line || 0) || 0);
  const col = Math.max(0, Number(raw?.col || raw?.column || 0) || 0);
  const excerpt = raw?.excerpt
    ? String(raw.excerpt).slice(0, 600)
    : fileContent && line > 0
      ? extractCodeExcerpt(fileContent, line, col, 3)
      : '';

  return createNormalizedDiagnostic({
    file: raw?.file || '<unknown>',
    line,
    col,
    code: raw?.code || 'SYNTAX_ERROR',
    message: msg,
    severity: raw?.severity === SEVERITIES.WARNING ? SEVERITIES.WARNING : SEVERITIES.ERROR,
    excerpt,
    source: raw?.source || 'gate',
  });
}

/**
 * Stable signature for repeat-error / loop detection.
 * Normalizes line numbers inside messages so minor line shifts still match the same root error.
 */
export function computeDiagnosticSignature(diag) {
  const normalizedMsg = stripStackNoise(diag?.message || '')
    .toLowerCase()
    .replace(/\bline\s+\d+\b/g, 'line N')
    .replace(/:\d+:\d+/g, ':N:N')
    .replace(/\s+/g, ' ')
    .trim();
  const payload = `${String(diag?.file || '').toLowerCase()}|${String(diag?.code || '').toUpperCase()}|${normalizedMsg}`;
  return shortHash(payload);
}

export function dedupeDiagnostics(diagnostics = []) {
  const seen = new Set();
  const out = [];
  for (const item of Array.isArray(diagnostics) ? diagnostics : []) {
    if (!item) continue;
    const norm = createNormalizedDiagnostic(item);
    const key = `${norm.file}:${norm.line}:${norm.col}:${norm.code}:${norm.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(norm);
  }
  return out;
}

export function countErrorDiagnostics(diagnostics = []) {
  return (Array.isArray(diagnostics) ? diagnostics : []).filter(
    (d) => d && d.severity !== SEVERITIES.WARNING
  ).length;
}

/**
 * Clean, stack-noise-free summary suitable for model repair prompts or "Copy diagnostics".
 */
export function formatCleanDiagnosticsSummary(diagnostics = [], maxItems = 8) {
  const list = dedupeDiagnostics(diagnostics).slice(0, maxItems);
  if (!list.length) return 'No diagnostics.';
  return list
    .map((d) => {
      const loc = d.line > 0 ? `${d.file}:${d.line}${d.col > 0 ? `:${d.col}` : ''}` : d.file;
      const head = `[${d.severity.toUpperCase()} ${d.code}] ${loc} — ${d.message}`;
      return d.excerpt ? `${head}\n${d.excerpt}` : head;
    })
    .join('\n\n');
}
