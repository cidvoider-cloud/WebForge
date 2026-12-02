/**
 * WebForge Studio — Stream, Reasoning & VFS File Parser
 * Separates <think> / reasoning traces from code output and parses fenced & <wf-*> ops.
 */

export function normalizeGeneratedFileContent(content) {
  return String(content || '').replace(/^\r?\n/, '').replace(/\r?\n$/, '');
}

export function sanitizeVfsPath(path) {
  let clean = String(path || '')
    .trim()
    .replace(/^[`'"]+|[`'"]+$/g, '')
    .replace(/^\*\*|\*\*$/g, '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '');
  if (!clean || clean.startsWith('/') || clean.includes('..') || /[<>:"|?*]/.test(clean)) return '';
  return clean;
}

export function stripOptionalFence(content) {
  const text = String(content).replace(/^\r?\n/, '').replace(/\r?\n$/, '');
  const match = text.match(/^```[^\n]*\n([\s\S]*?)\n```\s*$/);
  return match ? match[1] : text;
}

/**
 * Separates embedded <think>...</think> or <reasoning>...</reasoning> blocks from streamed text.
 * Supports unclosed blocks while actively streaming.
 */
export function splitReasoningContent(rawText) {
  const text = String(rawText || '');
  const thinkingParts = [];
  let cleaned = '';
  let cursor = 0;
  let isThinking = false;

  const openRe = /<(think|reasoning)\b[^>]*>/gi;
  let match;
  while ((match = openRe.exec(text)) !== null) {
    if (match.index < cursor) continue;
    cleaned += text.slice(cursor, match.index);
    const tagName = match[1].toLowerCase();
    const closeRe = new RegExp(`</${tagName}>`, 'i');
    const afterOpen = match.index + match[0].length;
    const rest = text.slice(afterOpen);
    const closeMatch = closeRe.exec(rest);

    if (closeMatch) {
      const thought = rest.slice(0, closeMatch.index).trim();
      if (thought) thinkingParts.push(thought);
      cursor = afterOpen + closeMatch.index + closeMatch[0].length;
      openRe.lastIndex = cursor;
    } else {
      const partialThought = rest.trim();
      if (partialThought) thinkingParts.push(partialThought);
      isThinking = true;
      cursor = text.length;
      break;
    }
  }

  if (cursor < text.length) {
    cleaned += text.slice(cursor);
  }

  return {
    reasoning: thinkingParts.join('\n\n'),
    content: cleaned.trimStart(),
    isThinking,
  };
}

export function parseStructuredFileOps(rawText, opts = {}) {
  const includePartial = opts.includePartial !== false;
  const codeText = splitReasoningContent(rawText).content;
  const ops = { writes: {}, deletes: [], renames: [] };

  const writeRe = /<wf-write\s+path=["']([^"']+)["']\s*>([\s\S]*?)<\/wf-write>/gi;
  let match;
  while ((match = writeRe.exec(codeText)) !== null) {
    const path = sanitizeVfsPath(match[1]);
    if (!path) continue;
    ops.writes[path] = normalizeGeneratedFileContent(stripOptionalFence(match[2]));
  }

  if (includePartial) {
    const partialRe = /<wf-write\s+path=["']([^"']+)["']\s*>([\s\S]*)$/i;
    const partial = codeText.match(partialRe);
    if (partial && !codeText.slice(partial.index).includes('</wf-write>')) {
      const path = sanitizeVfsPath(partial[1]);
      if (path) ops.writes[path] = normalizeGeneratedFileContent(stripOptionalFence(partial[2]));
    }
  }

  const deleteRe = /<wf-delete\s+path=["']([^"']+)["']\s*\/?>(?:<\/wf-delete>)?/gi;
  while ((match = deleteRe.exec(codeText)) !== null) {
    const path = sanitizeVfsPath(match[1]);
    if (path) ops.deletes.push(path);
  }

  const renameRe = /<wf-rename\s+from=["']([^"']+)["']\s+to=["']([^"']+)["']\s*\/?>(?:<\/wf-rename>)?/gi;
  while ((match = renameRe.exec(codeText)) !== null) {
    const from = sanitizeVfsPath(match[1]);
    const to = sanitizeVfsPath(match[2]);
    if (from && to) ops.renames.push({ from, to });
  }

  return ops;
}

export function applyStructuredFileOps(vfs, rawText) {
  const ops = parseStructuredFileOps(rawText, { includePartial: false });
  for (const [path, content] of Object.entries(ops.writes)) {
    vfs[path] = content;
  }
  for (const { from, to } of ops.renames) {
    if (vfs[from] !== undefined && vfs[to] === undefined) vfs[to] = vfs[from];
    delete vfs[from];
  }
  for (const path of ops.deletes) {
    delete vfs[path];
  }
  return vfs;
}

function matchFileHeaderLine(line) {
  const s = String(line || '').trim();
  if (!s) return null;

  // Standard & heading variants: ### FILE: path, ## FILE: path, #### FILE: path, **FILE: path**, FILE: path
  const std = s.match(/^(?:#{1,6}\s*|\*\*)?FILE:\s*(.+?)(?:\*\*)?\s*$/i);
  if (std) {
    const p = sanitizeVfsPath(std[1]);
    if (p) return { path: p, inlineFence: false };
  }

  // Fenced code info strings carrying an explicit filename:
  // ```jsx filename="src/App.jsx"  or  ```tsx file=src/App.tsx  or  ```jsx path="src/App.jsx"  or  ```jsx src/App.jsx
  const fenceAttr = s.match(/^```[a-z0-9_-]*\s+(?:file(?:name)?|path)\s*=\s*["']?([^"'\s`]+)["']?/i);
  if (fenceAttr) {
    const p = sanitizeVfsPath(fenceAttr[1]);
    if (p) return { path: p, inlineFence: true };
  }

  const fenceBare = s.match(/^```(?:[a-z0-9_-]+)?\s+([A-Za-z0-9_./-]+\.(?:jsx|tsx|js|ts|mjs|css|html|json|svg|md))\s*$/i);
  if (fenceBare) {
    const p = sanitizeVfsPath(fenceBare[1]);
    if (p) return { path: p, inlineFence: true };
  }

  return null;
}

export function extractMarkdownFileBlocks(rawText, opts = {}) {
  const includePartial = opts.includePartial !== false;
  const codeText = splitReasoningContent(rawText).content;
  const normalized = String(codeText || '').replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const header = matchFileHeaderLine(lines[i]);
    if (!header) {
      i++;
      continue;
    }
    const { path, inlineFence } = header;
    let openIdx = -1;
    let nextHeaderIdx = lines.length;

    if (inlineFence) {
      openIdx = i;
    } else {
      i++;
      for (let j = i; j < lines.length; j++) {
        if (matchFileHeaderLine(lines[j])) {
          nextHeaderIdx = j;
          break;
        }
        if (/^\s*```/.test(lines[j])) {
          openIdx = j;
          break;
        }
      }
      if (openIdx === -1 || !path) {
        i = nextHeaderIdx;
        continue;
      }
    }

    let sectionEndIdx = lines.length;
    for (let j = openIdx + 1; j < lines.length; j++) {
      if (matchFileHeaderLine(lines[j])) {
        sectionEndIdx = j;
        break;
      }
    }

    let closeIdx = -1;
    for (let j = sectionEndIdx - 1; j > openIdx; j--) {
      if (/^\s*```\s*$/.test(lines[j])) {
        closeIdx = j;
        break;
      }
    }

    if (closeIdx !== -1) {
      blocks.push({
        path,
        content: normalizeGeneratedFileContent(lines.slice(openIdx + 1, closeIdx).join('\n')),
        complete: true,
      });
    } else if (includePartial) {
      blocks.push({
        path,
        content: normalizeGeneratedFileContent(lines.slice(openIdx + 1, sectionEndIdx).join('\n')),
        complete: false,
      });
    }
    i = sectionEndIdx;
  }

  return blocks;
}

export function getTruncatedFilePaths(rawText) {
  const mdTruncated = extractMarkdownFileBlocks(rawText, { includePartial: true })
    .filter((b) => !b.complete)
    .map((b) => b.path);

  const codeText = splitReasoningContent(rawText).content;
  const wfTruncated = [];
  const openRe = /<wf-write\s+path=["']([^"']+)["']\s*>/gi;
  let m;
  while ((m = openRe.exec(codeText)) !== null) {
    const after = codeText.slice(m.index + m[0].length);
    if (!/<\/wf-write>/i.test(after)) {
      const p = sanitizeVfsPath(m[1]);
      if (p) wfTruncated.push(p);
    }
  }

  return [...new Set([...mdTruncated, ...wfTruncated])];
}

export function hasTruncatedFileBlock(rawText) {
  return getTruncatedFilePaths(rawText).length > 0;
}

/**
 * Cleans up stale starter entry files when a model switches extensions (e.g. App.jsx -> App.tsx)
 * or writes a standalone index.html site over a React starter template.
 */
export function reconcileUpdatedVfs(prevVfs = {}, updatedPaths = [], nextVfs = {}) {
  const changed = new Set(Array.isArray(updatedPaths) ? updatedPaths : []);
  if (!changed.size) return nextVfs;

  const hasAppTsx = changed.has('src/App.tsx');
  const hasAppJsx = changed.has('src/App.jsx');
  if (hasAppTsx && !hasAppJsx && nextVfs['src/App.jsx'] !== undefined) {
    delete nextVfs['src/App.jsx'];
  } else if (hasAppJsx && !hasAppTsx && nextVfs['src/App.tsx'] !== undefined) {
    delete nextVfs['src/App.tsx'];
  }

  const hasMainTsx = changed.has('src/main.tsx');
  const hasMainJsx = changed.has('src/main.jsx');
  if (hasMainTsx && !hasMainJsx && nextVfs['src/main.jsx'] !== undefined) {
    delete nextVfs['src/main.jsx'];
  } else if (hasMainJsx && !hasMainTsx && nextVfs['src/main.tsx'] !== undefined) {
    delete nextVfs['src/main.tsx'];
  }

  const touchedReactEntry =
    changed.has('src/App.jsx') ||
    changed.has('src/App.tsx') ||
    changed.has('src/main.jsx') ||
    changed.has('src/main.tsx') ||
    [...changed].some((p) => p.startsWith('src/') && /\.(jsx|tsx|js|ts)$/i.test(p));

  if (changed.has('index.html') && !touchedReactEntry) {
    const html = String(nextVfs['index.html'] || '');
    const looksStandaloneHtml =
      /<!doctype\s+html|<html\b/i.test(html) &&
      !/src=["']\/?src\/main\.(?:jsx|tsx)["']/i.test(html);
    if (looksStandaloneHtml) {
      delete nextVfs['src/main.jsx'];
      delete nextVfs['src/main.tsx'];
      delete nextVfs['src/App.jsx'];
      delete nextVfs['src/App.tsx'];
    }
  }

  return nextVfs;
}

export function getParsedFilePaths(rawText, opts = {}) {
  const structured = parseStructuredFileOps(rawText, opts);
  const paths = [
    ...Object.keys(structured.writes),
    ...structured.deletes,
    ...structured.renames.map((r) => `${r.from} -> ${r.to}`),
  ];
  const mdBlocks = extractMarkdownFileBlocks(rawText, opts);
  for (const b of mdBlocks) paths.push(b.path);
  return [...new Set(paths)];
}

export function parseStreamedVFS(rawText, currentVfs = {}, opts = {}) {
  const newVfs = { ...currentVfs };
  const structured = parseStructuredFileOps(rawText, opts);
  Object.assign(newVfs, structured.writes);
  const mdBlocks = extractMarkdownFileBlocks(rawText, opts);
  for (const b of mdBlocks) {
    newVfs[b.path] = b.content;
  }
  return newVfs;
}

export function detectActiveWritingFile(text) {
  const src = splitReasoningContent(text).content;
  let lastPath = null;
  let lastIndex = -1;

  const lines = String(src || '').replace(/\r\n/g, '\n').split('\n');
  let offset = 0;
  for (const line of lines) {
    const hdr = matchFileHeaderLine(line);
    if (hdr && hdr.path && offset >= lastIndex) {
      lastIndex = offset;
      lastPath = hdr.path;
    }
    offset += line.length + 1;
  }

  const wfRe = /<wf-write\s+path=["']([^"']+)["']\s*>/gi;
  let m;
  while ((m = wfRe.exec(src)) !== null) {
    if (m.index >= lastIndex) {
      const p = sanitizeVfsPath(m[1]);
      if (p) {
        lastIndex = m.index;
        lastPath = p;
      }
    }
  }

  return lastPath;
}
