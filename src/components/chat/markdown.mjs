/**
 * WebForge Workspace Chat — Streaming-Safe Markdown & Code Block Renderer (Phase 2)
 *
 * Pure ES module (zero DOM dependencies). Safely renders partial or complete
 * markdown prose at 14px/1.6 with XSS protection and fenced code blocks that
 * display optional filenames and a one-click Copy button.
 */

import { escapeHtml } from './wrappers.mjs';

function sanitizeUrl(raw = '') {
  const trimmed = String(raw || '').trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '';
}

function parseFenceMeta(rawInfo = '') {
  const info = String(rawInfo || '').trim();
  if (!info) return { lang: '', filename: '' };

  // Support ```jsx file=src/App.jsx or ```tsx filename="src/Hero.tsx"
  const attrMatch = info.match(/^([a-zA-Z0-9_+-]*)\s+(?:file(?:name)?|path)\s*=\s*["']?([^"'\s`]+)["']?/i);
  if (attrMatch) {
    return { lang: attrMatch[1].toLowerCase(), filename: attrMatch[2] };
  }

  // Support ```jsx src/App.jsx or ```css styles/tokens.css
  const parts = info.split(/\s+/).filter(Boolean);
  if (parts.length >= 2 && /[./]/.test(parts[1])) {
    return { lang: parts[0].toLowerCase(), filename: parts[1] };
  }

  // Support ```src/App.jsx directly
  if (parts.length === 1 && /[./]/.test(parts[0])) {
    const ext = parts[0].split('.').pop()?.toLowerCase() || '';
    return { lang: ext, filename: parts[0] };
  }

  return { lang: parts[0].toLowerCase(), filename: '' };
}

function renderInlineMarkdown(text = '') {
  // Split out inline code spans first so markdown markers inside `code` stay untouched
  const segments = String(text || '').split(/(`[^`\n]+`)/g);
  return segments
    .map((seg) => {
      if (seg.startsWith('`') && seg.endsWith('`') && seg.length >= 2) {
        return `<code class="wf-md-inline-code">${escapeHtml(seg.slice(1, -1))}</code>`;
      }
      let out = escapeHtml(seg);
      // Safe links [label](https://...)
      out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
        const safe = sanitizeUrl(url);
        if (!safe) return label;
        return `<a class="wf-source-link" href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
      });
      // Bold **text**
      out = out.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
      // Italic *text*
      out = out.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
      return out;
    })
    .join('');
}

function renderCodeBlock({ lang = '', filename = '', code = '', streaming = false } = {}) {
  const headerLabel = filename || lang || 'code';
  const encoded = encodeURIComponent(code);
  const copyLabel = filename ? `Copy ${filename}` : 'Copy code';
  return `
    <div class="wf-md-code" data-streaming="${streaming ? 'true' : 'false'}">
      <div class="wf-md-code-head">
        <span class="wf-md-code-name wf-mono">${escapeHtml(headerLabel)}</span>
        <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-chat-action="copy-code" data-code-raw="${escapeHtml(encoded)}" aria-label="${escapeHtml(copyLabel)}">Copy</button>
      </div>
      <pre class="wf-md-pre"><code class="wf-mono">${escapeHtml(code)}</code></pre>
    </div>
  `;
}

/**
 * Renders streaming-safe markdown to clean HTML.
 * Gracefully handles unclosed triple-backtick fences mid-stream.
 */
export function renderStreamingMarkdown(rawText = '') {
  const raw = String(rawText || '');
  const src = raw.includes('\r') ? raw.replace(/\r\n/g, '\n') : raw;
  if (!src.trim()) return '';

  const lines = src.split('\n');
  const html = [];
  let inCode = false;
  let codeMeta = { lang: '', filename: '' };
  let codeLines = [];
  let listType = null; // 'ul' | 'ol' | null
  let paragraphLines = [];

  const flushParagraph = () => {
    if (!paragraphLines.length) return;
    html.push(`<p class="wf-md-p">${renderInlineMarkdown(paragraphLines.join('\n')).replace(/\n/g, '<br>')}</p>`);
    paragraphLines = [];
  };

  const flushList = () => {
    if (!listType) return;
    html.push(listType === 'ol' ? '</ol>' : '</ul>');
    listType = null;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    // Toggle fenced code block
    const fenceMatch = line.match(/^\s*```(.*)$/);
    if (fenceMatch) {
      if (!inCode) {
        flushParagraph();
        flushList();
        inCode = true;
        codeMeta = parseFenceMeta(fenceMatch[1]);
        codeLines = [];
      } else {
        html.push(
          renderCodeBlock({
            ...codeMeta,
            code: codeLines.join('\n'),
            streaming: false,
          })
        );
        inCode = false;
        codeMeta = { lang: '', filename: '' };
        codeLines = [];
      }
      continue;
    }

    if (inCode) {
      codeLines.push(line);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph();
      flushList();
      continue;
    }

    // Headings (# .. ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      flushList();
      const level = Math.min(4, Math.max(2, headingMatch[1].length + 1));
      html.push(`<h${level} class="wf-md-h">${renderInlineMarkdown(headingMatch[2])}</h${level}>`);
      continue;
    }

    // Blockquote
    const quoteMatch = trimmed.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      flushParagraph();
      flushList();
      html.push(`<blockquote class="wf-md-quote">${renderInlineMarkdown(quoteMatch[1])}</blockquote>`);
      continue;
    }

    // Unordered list item
    const ulMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      flushParagraph();
      if (listType !== 'ul') {
        flushList();
        listType = 'ul';
        html.push('<ul class="wf-md-list">');
      }
      html.push(`<li>${renderInlineMarkdown(ulMatch[1])}</li>`);
      continue;
    }

    // Ordered list item
    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      flushParagraph();
      if (listType !== 'ol') {
        flushList();
        listType = 'ol';
        html.push('<ol class="wf-md-list wf-md-ol">');
      }
      html.push(`<li>${renderInlineMarkdown(olMatch[1])}</li>`);
      continue;
    }

    flushList();
    paragraphLines.push(trimmed);
  }

  // Streaming-safe close: if a fence is still open mid-stream, render it cleanly
  if (inCode) {
    html.push(
      renderCodeBlock({
        ...codeMeta,
        code: codeLines.join('\n'),
        streaming: true,
      })
    );
  } else {
    flushParagraph();
    flushList();
  }

  return `<div class="wf-md-prose">${html.join('')}</div>`;
}
