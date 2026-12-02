/**
 * WebForge v2 Core — Strict-to-Trimmed SEARCH/REPLACE Patch Applier
 * Strictly stack-agnostic: operates on plain text files with zero language or framework knowledge.
 *
 * Matching cascade (deterministic, rejects ambiguous edits):
 *   1. Exact string match (disambiguated by `hintLine` only if a single match lies within +/-20 lines)
 *   2. Line-trimmed match (ignores leading/trailing whitespace per line)
 *   3. Indentation-normalized match (strips common leading indent, re-indents replacement)
 */

import { stripStackNoise } from './diagnostics.mjs';

/**
 * Removes inline reasoning blocks (<think>...</think>, <reasoning>...</reasoning>)
 * before extracting structured patches or payloads.
 */
export function stripReasoningBlocks(rawText = '') {
  return String(rawText ?? '')
    .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '')
    .replace(/<reasoning\b[^>]*>[\s\S]*?<\/reasoning>/gi, '')
    .trim();
}

/**
 * Extracts SEARCH/REPLACE blocks from model output.
 * Supports standard `<<<<<<< SEARCH` / `=======` / `>>>>>>> REPLACE` markers
 * as well as shorter `<<< SEARCH` / `===` / `>>> REPLACE` variants.
 */
export function parseSearchReplaceBlocks(rawText = '') {
  const cleaned = stripReasoningBlocks(rawText);
  const blocks = [];
  const blockRe = /<{3,}\s*SEARCH[^\n]*\r?\n([\s\S]*?)\r?\n={3,}[^\n]*\r?\n([\s\S]*?)\r?\n>{3,}\s*REPLACE/g;
  let match;
  while ((match = blockRe.exec(cleaned)) !== null) {
    blocks.push({
      search: match[1],
      replace: match[2],
    });
  }
  return blocks;
}

function normalizeNewlines(text = '') {
  return String(text ?? '').replace(/\r\n/g, '\n');
}

function countLeadingSpaces(line = '') {
  const m = line.match(/^([ \t]*)/);
  return m ? m[1] : '';
}

function commonIndent(lines = []) {
  const nonEmpty = lines.filter((l) => l.trim().length > 0);
  if (!nonEmpty.length) return '';
  let prefix = countLeadingSpaces(nonEmpty[0]);
  for (let i = 1; i < nonEmpty.length; i++) {
    const cur = countLeadingSpaces(nonEmpty[i]);
    let j = 0;
    while (j < prefix.length && j < cur.length && prefix[j] === cur[j]) j++;
    prefix = prefix.slice(0, j);
    if (!prefix) break;
  }
  return prefix;
}

function stripPrefix(lines = [], prefix = '') {
  if (!prefix) return lines.slice();
  return lines.map((l) => (l.startsWith(prefix) ? l.slice(prefix.length) : l.trimStart()));
}

function reindentLines(lines = [], baseIndent = '') {
  if (!baseIndent) return lines.slice();
  return lines.map((l) => (l.trim().length > 0 ? `${baseIndent}${l}` : l));
}

function pickUniqueByHint(matches, hintLine = 0, radius = 20) {
  if (matches.length === 1) return matches[0];
  if (matches.length === 0 || !hintLine || hintLine <= 0) return null;
  const nearby = matches.filter((m) => Math.abs(m.line - hintLine) <= radius);
  return nearby.length === 1 ? nearby[0] : null;
}

function lineNumberAtOffset(text, offset) {
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

/**
 * Applies a single SEARCH/REPLACE block using a strict-to-trimmed cascade.
 */
export function applyPatchBlock(source = '', search = '', replace = '', { hintLine = 0 } = {}) {
  const src = normalizeNewlines(source);
  const needle = normalizeNewlines(search);
  const replacement = normalizeNewlines(replace);

  if (!needle) {
    return { ok: false, reason: 'EMPTY_SEARCH', content: src };
  }

  // 1. Exact match
  const exactMatches = [];
  let idx = src.indexOf(needle);
  while (idx !== -1) {
    exactMatches.push({ index: idx, line: lineNumberAtOffset(src, idx) });
    idx = src.indexOf(needle, idx + 1);
  }
  if (exactMatches.length > 0) {
    const chosen = pickUniqueByHint(exactMatches, hintLine);
    if (!chosen) {
      return {
        ok: false,
        reason: 'AMBIGUOUS_MATCH',
        occurrences: exactMatches.length,
        content: src,
      };
    }
    const next = src.slice(0, chosen.index) + replacement + src.slice(chosen.index + needle.length);
    return { ok: true, strategy: 'exact', line: chosen.line, content: next };
  }

  const srcLines = src.split('\n');
  const needleLines = needle.split('\n');
  const repLines = replacement.split('\n');

  if (needleLines.length > srcLines.length) {
    return { ok: false, reason: 'NO_MATCH', content: src };
  }

  // 2. Line-trimmed match
  const trimmedNeedle = needleLines.map((l) => l.trim());
  const trimmedMatches = [];
  for (let i = 0; i <= srcLines.length - needleLines.length; i++) {
    let allEqual = true;
    for (let j = 0; j < needleLines.length; j++) {
      if (srcLines[i + j].trim() !== trimmedNeedle[j]) {
        allEqual = false;
        break;
      }
    }
    if (allEqual) {
      trimmedMatches.push({ startLineIdx: i, line: i + 1 });
    }
  }
  if (trimmedMatches.length > 0) {
    const chosen = pickUniqueByHint(trimmedMatches, hintLine);
    if (!chosen) {
      return {
        ok: false,
        reason: 'AMBIGUOUS_MATCH',
        occurrences: trimmedMatches.length,
        content: src,
      };
    }
    const matchedSlice = srcLines.slice(chosen.startLineIdx, chosen.startLineIdx + needleLines.length);
    const targetBaseIndent = commonIndent(matchedSlice);
    const repBaseIndent = commonIndent(repLines);
    const alignedRep = targetBaseIndent && !repBaseIndent
      ? reindentLines(repLines, targetBaseIndent)
      : repLines;

    const outLines = [
      ...srcLines.slice(0, chosen.startLineIdx),
      ...alignedRep,
      ...srcLines.slice(chosen.startLineIdx + needleLines.length),
    ];
    return { ok: true, strategy: 'line-trimmed', line: chosen.line, content: outLines.join('\n') };
  }

  // 3. Indentation-normalized match
  const needleIndent = commonIndent(needleLines);
  const normNeedle = stripPrefix(needleLines, needleIndent);
  const normMatches = [];
  for (let i = 0; i <= srcLines.length - needleLines.length; i++) {
    const windowLines = srcLines.slice(i, i + needleLines.length);
    const winIndent = commonIndent(windowLines);
    const normWin = stripPrefix(windowLines, winIndent);
    let allEqual = true;
    for (let j = 0; j < normNeedle.length; j++) {
      if (normWin[j] !== normNeedle[j]) {
        allEqual = false;
        break;
      }
    }
    if (allEqual) {
      normMatches.push({ startLineIdx: i, line: i + 1, winIndent });
    }
  }
  if (normMatches.length > 0) {
    const chosen = pickUniqueByHint(normMatches, hintLine);
    if (!chosen) {
      return {
        ok: false,
        reason: 'AMBIGUOUS_MATCH',
        occurrences: normMatches.length,
        content: src,
      };
    }
    const repIndent = commonIndent(repLines);
    const strippedRep = stripPrefix(repLines, repIndent);
    const alignedRep = reindentLines(strippedRep, chosen.winIndent);
    const outLines = [
      ...srcLines.slice(0, chosen.startLineIdx),
      ...alignedRep,
      ...srcLines.slice(chosen.startLineIdx + needleLines.length),
    ];
    return { ok: true, strategy: 'indent-normalized', line: chosen.line, content: outLines.join('\n') };
  }

  return { ok: false, reason: 'NO_MATCH', content: src };
}

/**
 * Parses and applies all SEARCH/REPLACE blocks sequentially against `source`.
 * Atomic: if any block fails, returns `{ ok: false }` with the original unmodified `source`.
 */
export function applyPatchSet(source = '', rawPatchText = '', { hintLine = 0 } = {}) {
  const blocks = parseSearchReplaceBlocks(rawPatchText);
  if (!blocks.length) {
    return {
      ok: false,
      reason: 'NO_PATCH_BLOCKS',
      content: normalizeNewlines(source),
      appliedCount: 0,
      strategies: [],
    };
  }

  let current = normalizeNewlines(source);
  const strategies = [];

  for (let i = 0; i < blocks.length; i++) {
    const res = applyPatchBlock(current, blocks[i].search, blocks[i].replace, { hintLine });
    if (!res.ok) {
      return {
        ok: false,
        reason: res.reason,
        failedBlockIndex: i,
        occurrences: res.occurrences || 0,
        content: normalizeNewlines(source),
        appliedCount: 0,
        strategies: [],
      };
    }
    current = res.content;
    strategies.push(res.strategy);
  }

  return {
    ok: true,
    reason: null,
    content: current,
    appliedCount: blocks.length,
    strategies,
  };
}

/**
 * Builds a clean, compact +/-15-line numbered window around `diagnostic.line`
 * for Level 2 targeted repair prompts (never sends whole files or stack frames).
 */
export function buildTargetedPatchContext(source = '', diagnostic = {}, { windowRadius = 15 } = {}) {
  const src = normalizeNewlines(source);
  const lines = src.split('\n');
  const targetLine = Math.max(1, Math.min(lines.length || 1, Number(diagnostic?.line || 1) || 1));
  const startLine = Math.max(1, targetLine - Math.max(1, Number(windowRadius) || 15));
  const endLine = Math.min(lines.length, targetLine + Math.max(1, Number(windowRadius) || 15));
  const width = String(endLine).length;

  const excerptLines = [];
  for (let ln = startLine; ln <= endLine; ln++) {
    const marker = ln === targetLine ? '>' : ' ';
    excerptLines.push(`${marker} ${String(ln).padStart(width, ' ')} | ${lines[ln - 1] ?? ''}`);
  }

  const cleanMessage = stripStackNoise(diagnostic?.message || 'Error');
  const loc = `${diagnostic?.file || '<unknown>'}:${targetLine}${diagnostic?.col ? `:${diagnostic.col}` : ''}`;

  return {
    file: String(diagnostic?.file || '<unknown>'),
    line: targetLine,
    col: Number(diagnostic?.col || 0) || 0,
    code: String(diagnostic?.code || 'SYNTAX_ERROR'),
    message: cleanMessage,
    header: `[${String(diagnostic?.code || 'SYNTAX_ERROR')}] ${loc} — ${cleanMessage}`,
    startLine,
    endLine,
    excerptWindow: excerptLines.join('\n'),
  };
}
