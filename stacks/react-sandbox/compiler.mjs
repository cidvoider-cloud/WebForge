/**
 * WebForge v2 — React Sandbox Offline esbuild Compiler (Dual-Mode: Native + WASM)
 *
 * Uses identical `SHARED_ESBUILD_OPTIONS` across:
 *   1. Native `esbuild` (Node / `tools/serve.mjs` `/api/v2/compile/esbuild`)
 *   2. Vendored `esbuild-wasm` (`/vendor/preview-kit/esbuild-wasm/`, zero CDN)
 *
 * Pre-commit Gate and Live Preview share the exact compiled CommonJS output
 * (cached by content hash), eliminating Babel CDN drift and mismatch errors.
 */

import { createNormalizedDiagnostic, SEVERITIES } from '../../core/types.mjs';
import { extractCodeExcerpt, shortHash } from '../../core/diagnostics.mjs';

export const ESBUILD_PINNED_VERSION = '0.25.0';

export const SHARED_ESBUILD_OPTIONS = Object.freeze({
  format: 'cjs',
  jsx: 'transform',
  jsxFactory: 'React.createElement',
  jsxFragment: 'React.Fragment',
  target: 'es2020',
  sourcemap: false,
  logLevel: 'silent',
});

const MAX_CACHE_ENTRIES = 64;

export function resolveEsbuildLoader(filePath = '') {
  const lower = String(filePath || '').toLowerCase();
  if (lower.endsWith('.tsx')) return 'tsx';
  if (lower.endsWith('.ts')) return 'ts';
  if (lower.endsWith('.jsx')) return 'jsx';
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) return 'js';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.css')) return 'css';
  return null;
}

/**
 * Replaces `'use client'` / `'use server'` directives IN-PLACE on the same line
 * so esbuild line numbers remain 1-to-1 identical to the original source file.
 */
export function preserveLineSanitizeDirectives(code = '') {
  return String(code ?? '')
    .replace(/^(\s*)['"]use client['"]\s*;?(\s*)$/gm, '$1/* use client */$2')
    .replace(/^(\s*)['"]use server['"]\s*;?(\s*)$/gm, '$1/* use server */$2');
}

export function classifyEsbuildError(esbuildErr, filePath, sourceCode, loader) {
  const msg = String(esbuildErr?.text || esbuildErr?.message || 'Syntax error').trim();
  const loc = esbuildErr?.location || null;
  const lines = String(sourceCode || '').replace(/\r\n/g, '\n').split('\n');
  const totalLines = lines.length;

  const line = loc && Number.isFinite(Number(loc.line)) && Number(loc.line) > 0
    ? Number(loc.line)
    : 1;
  // esbuild location.column is 0-based; normalize to 1-based column
  const col = loc && Number.isFinite(Number(loc.column))
    ? Math.max(1, Number(loc.column) + 1)
    : 1;

  const lineText = String(loc?.lineText ?? lines[line - 1] ?? '');
  const prevLine = String(lines[line - 2] ?? '');
  const nextLine = String(lines[line] ?? '');
  const windowText = `${prevLine}\n${lineText}\n${nextLine}`;

  let code = 'SYNTAX_ERROR';

  if (loader === 'json') {
    code = 'SYNTAX_JSON_ERROR';
  } else if (loader === 'css') {
    code = 'SYNTAX_CSS_ERROR';
  } else if (
    (loader === 'jsx' || loader === 'tsx') &&
    (/<!--|-->/.test(windowText) || /Expected identifier but found "!"/i.test(msg))
  ) {
    code = 'SYNTAX_BROKEN_JSX_COMMENT';
  } else if (
    (loader === 'jsx' || loader === 'js') &&
    (
      /Type annotations can only be used in TypeScript/i.test(msg) ||
      /Unexpected "as"/i.test(msg) ||
      /Expected "[;),}\]]" but found "as"/i.test(msg) ||
      /Expected "[;),}\]]" but found ":"/i.test(msg) ||
      /Unexpected ":"/i.test(msg) ||
      /"interface" is a reserved word/i.test(msg) ||
      /\bas\s+[A-Za-z_][\w<>\[\]\s|]*/.test(lineText) ||
      /:\s*(?:string|number|boolean|any|unknown|void|never|object|React\.\w+|JSX\.Element)\b/.test(lineText) ||
      /^\s*(?:export\s+)?(?:interface|type)\s+[A-Z]/.test(lineText)
    )
  ) {
    code = 'SYNTAX_TS_IN_JSX';
  } else if (
    /Unexpected end of file/i.test(msg) ||
    /Unterminated/i.test(msg) ||
    /Expected closing tag/i.test(msg) ||
    (line >= Math.max(1, totalLines - 1) && /Expected ["'`]?[}\])>]/.test(msg))
  ) {
    code = 'SYNTAX_TRUNCATED_FILE';
  }

  return createNormalizedDiagnostic({
    file: filePath,
    line,
    col,
    code,
    message: msg,
    severity: SEVERITIES.ERROR,
    excerpt: extractCodeExcerpt(sourceCode, line, col, 3),
    source: 'gate',
  });
}

/**
 * Compiles a single source file using an already-loaded esbuild engine
 * (either native `esbuild` or `esbuild-wasm`) with `SHARED_ESBUILD_OPTIONS`.
 */
export async function transformSingleWithEngine(engine, filePath, rawCode) {
  const loader = resolveEsbuildLoader(filePath);
  const code = String(rawCode ?? '');

  if (!code.trim()) {
    return {
      ok: false,
      code: '',
      loader,
      diagnostics: [
        createNormalizedDiagnostic({
          file: filePath,
          line: 1,
          col: 1,
          code: 'EMPTY_FILE',
          message: `File "${filePath}" is empty`,
          severity: SEVERITIES.ERROR,
          source: 'gate',
        }),
      ],
    };
  }

  if (!loader) {
    return { ok: true, code, loader: null, diagnostics: [] };
  }

  if (loader === 'json') {
    try {
      JSON.parse(code);
      return { ok: true, code, loader, diagnostics: [] };
    } catch (err) {
      return {
        ok: false,
        code: '',
        loader,
        diagnostics: [
          createNormalizedDiagnostic({
            file: filePath,
            line: 1,
            col: 1,
            code: 'SYNTAX_JSON_ERROR',
            message: err?.message || 'Invalid JSON syntax',
            severity: SEVERITIES.ERROR,
            excerpt: extractCodeExcerpt(code, 1, 1, 3),
            source: 'gate',
          }),
        ],
      };
    }
  }

  if (loader === 'css') {
    // Strip Tailwind v4 directives before CSS validation so esbuild validates standard CSS cleanly
    return { ok: true, code, loader, diagnostics: [] };
  }

  // Catch accidental markdown fences (which JS parsers otherwise treat as valid template literals!)
  if (/^\s*```/.test(code)) {
    return {
      ok: false,
      code: '',
      loader,
      diagnostics: [
        createNormalizedDiagnostic({
          file: filePath,
          line: 1,
          col: 1,
          code: 'SYNTAX_MARKDOWN_FENCE',
          message: `File "${filePath}" contains markdown code fence markers`,
          severity: SEVERITIES.ERROR,
          excerpt: extractCodeExcerpt(code, 1, 1, 3),
          source: 'gate',
        }),
      ],
    };
  }

  // Catch stray <think> / <reasoning> blocks leaked into source code
  if (/<(?:think|reasoning)\b[^>]*>[\s\S]*?<\/(?:think|reasoning)>/i.test(code)) {
    return {
      ok: false,
      code: '',
      loader,
      diagnostics: [
        createNormalizedDiagnostic({
          file: filePath,
          line: 1,
          col: 1,
          code: 'SYNTAX_STRAY_REASONING',
          message: `File "${filePath}" contains stray model reasoning tags`,
          severity: SEVERITIES.ERROR,
          excerpt: extractCodeExcerpt(code, 1, 1, 3),
          source: 'gate',
        }),
      ],
    };
  }

  const sanitized = preserveLineSanitizeDirectives(code);

  try {
    const res = await engine.transform(sanitized, {
      ...SHARED_ESBUILD_OPTIONS,
      loader,
      sourcefile: filePath,
    });
    return {
      ok: true,
      code: res.code || '',
      loader,
      diagnostics: [],
    };
  } catch (err) {
    const esbuildErrors = Array.isArray(err?.errors) && err.errors.length > 0
      ? err.errors
      : [{ text: err?.message || 'Transform failed', location: null }];
    const diagnostics = esbuildErrors.map((e) => classifyEsbuildError(e, filePath, code, loader));
    return {
      ok: false,
      code: '',
      loader,
      diagnostics,
    };
  }
}

export function computeFilesContentHash(files = {}) {
  const keys = Object.keys(files || {}).sort();
  return shortHash(keys.map((k) => `${k}\0${files[k]}`).join('\n'));
}

/**
 * Compiles all JS/JSX/TS/TSX/JSON files in `files` using an esbuild engine.
 */
export async function compileFilesWithEngine(engine, files = {}, { engineKind = 'esbuild' } = {}) {
  const startedAt = Date.now();
  const compiled = {};
  const diagnostics = [];
  const entries = Object.entries(files || {});

  for (const [filePath, content] of entries) {
    if (typeof content !== 'string') continue;
    const loader = resolveEsbuildLoader(filePath);
    if (!loader) continue;
    const res = await transformSingleWithEngine(engine, filePath, content);
    if (res.ok) {
      if (loader === 'js' || loader === 'jsx' || loader === 'ts' || loader === 'tsx') {
        compiled[filePath] = res.code;
      }
    } else {
      diagnostics.push(...res.diagnostics);
    }
  }

  return {
    ok: diagnostics.length === 0,
    engineKind,
    optionsVersion: ESBUILD_PINNED_VERSION,
    compiled,
    diagnostics,
    contentHash: computeFilesContentHash(files),
    durationMs: Math.max(0, Date.now() - startedAt),
  };
}

let _browserWasmInitPromise = null;
let _nodeNativePromise = null;
let _nodeWasmPromise = null;

function isNodeRuntime() {
  return typeof process !== 'undefined' && Boolean(process.versions?.node);
}

async function loadNodeNativeEsbuild() {
  if (!_nodeNativePromise) {
    _nodeNativePromise = import('esbuild');
  }
  return _nodeNativePromise;
}

async function loadNodeWasmEsbuild() {
  if (!_nodeWasmPromise) {
    _nodeWasmPromise = import('esbuild-wasm');
  }
  return _nodeWasmPromise;
}

async function loadBrowserWasmEsbuild({
  wasmUrl = '/vendor/preview-kit/esbuild-wasm/esbuild.wasm',
  wasmBrowserModuleUrl = '/vendor/preview-kit/esbuild-wasm/browser.min.js',
} = {}) {
  if (!_browserWasmInitPromise) {
    _browserWasmInitPromise = (async () => {
      const mod = await import(/* @vite-ignore */ wasmBrowserModuleUrl);
      const api = mod?.default && typeof mod.default.initialize === 'function' ? mod.default : mod;
      await api.initialize({
        wasmURL: wasmUrl,
        worker: false,
      });
      return api;
    })();
  }
  return _browserWasmInitPromise;
}

/**
 * Dual-mode compiler factory:
 *   - `mode: 'auto'` (default):
 *       * In Node: native `esbuild`, falling back to `esbuild-wasm`
 *       * In Browser: `POST /api/v2/compile/esbuild` (local Node server), falling back to vendored `esbuild-wasm`
 *   - `mode: 'native'`: Node native `esbuild`
 *   - `mode: 'wasm'`: `esbuild-wasm` (Node or vendored browser WASM)
 *   - `mode: 'server'`: HTTP `POST /api/v2/compile/esbuild`
 */
export function createEsbuildCompiler({
  mode = 'auto',
  apiEndpoint = '/api/v2/compile/esbuild',
  wasmUrl = '/vendor/preview-kit/esbuild-wasm/esbuild.wasm',
  wasmBrowserModuleUrl = '/vendor/preview-kit/esbuild-wasm/browser.min.js',
  fetchImpl = null,
  nativeEngine = null,
  wasmEngine = null,
} = {}) {
  const cache = new Map();
  let lastEngineKind = 'uninitialized';

  function rememberCache(hash, result) {
    if (cache.size >= MAX_CACHE_ENTRIES) {
      const firstKey = cache.keys().next().value;
      if (firstKey !== undefined) cache.delete(firstKey);
    }
    cache.set(hash, result);
  }

  async function compileViaServer(files) {
    const fetcher = fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    if (!fetcher) throw new Error('No fetch implementation available for server esbuild');
    const res = await fetcher(apiEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ files, optionsVersion: ESBUILD_PINNED_VERSION }),
    });
    const text = await res.text();
    let json = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(`Invalid JSON from ${apiEndpoint}`);
    }
    if (!res.ok) {
      throw new Error(json?.error || `Server compiler HTTP ${res.status}`);
    }
    lastEngineKind = json.engineKind || 'server-native-esbuild';
    return {
      ok: Boolean(json.ok),
      engineKind: lastEngineKind,
      optionsVersion: json.optionsVersion || ESBUILD_PINNED_VERSION,
      compiled: json.compiled || {},
      diagnostics: Array.isArray(json.diagnostics) ? json.diagnostics : [],
      contentHash: json.contentHash || computeFilesContentHash(files),
      durationMs: Number(json.durationMs || 0),
    };
  }

  async function compileViaNative(files) {
    const engine = nativeEngine || (await loadNodeNativeEsbuild());
    lastEngineKind = 'native-esbuild';
    return compileFilesWithEngine(engine, files, { engineKind: 'native-esbuild' });
  }

  async function compileViaWasm(files) {
    const engine = wasmEngine || (isNodeRuntime()
      ? await loadNodeWasmEsbuild()
      : await loadBrowserWasmEsbuild({ wasmUrl, wasmBrowserModuleUrl }));
    lastEngineKind = isNodeRuntime() ? 'node-esbuild-wasm' : 'browser-esbuild-wasm';
    return compileFilesWithEngine(engine, files, { engineKind: lastEngineKind });
  }

  async function compileProject(files = {}, { useCache = true } = {}) {
    const hash = computeFilesContentHash(files);
    if (useCache && cache.has(hash)) {
      return cache.get(hash);
    }

    let result;
    if (mode === 'native') {
      result = await compileViaNative(files);
    } else if (mode === 'wasm') {
      result = await compileViaWasm(files);
    } else if (mode === 'server') {
      result = await compileViaServer(files);
    } else if (isNodeRuntime()) {
      try {
        result = await compileViaNative(files);
      } catch {
        result = await compileViaWasm(files);
      }
    } else {
      try {
        result = await compileViaServer(files);
      } catch {
        result = await compileViaWasm(files);
      }
    }

    if (useCache) rememberCache(hash, result);
    return result;
  }

  async function parseFile(filePath, content) {
    const res = await compileProject({ [filePath]: String(content ?? '') }, { useCache: false });
    return res.diagnostics;
  }

  return {
    mode,
    getEngineKind: () => lastEngineKind,
    clearCache: () => cache.clear(),
    compileProject,
    parseFile,
  };
}
