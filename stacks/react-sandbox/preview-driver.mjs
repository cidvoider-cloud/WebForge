/**
 * WebForge v2 — React Sandbox Offline Preview Driver (Zero Babel / Zero CDN)
 *
 * Executes the EXACT pre-compiled CommonJS modules produced by `esbuild`
 * (native or vendored `esbuild-wasm`) inside an offline sandbox iframe using:
 *   - Local vendored React 18, ReactDOM 18, Tailwind v4 browser runtime, Lucide
 *   - Shared component shims (`buildSharedPreviewShimCode()`)
 *   - React ErrorBoundary + global runtime error & console capture emitting
 *     normalized diagnostics `{ file, line, col, code, message, severity, source: 'preview' }`
 */

import { createNormalizedDiagnostic, SEVERITIES } from '../../core/types.mjs';
import { SHADCN_THEME_VARS_CSS } from '../../js/modules/ui-preview-builder.mjs';
import { buildSharedPreviewShimCode } from '../../js/modules/ui-tsx-sandbox.mjs';
import { buildPreviewNavGuardScript } from '../../js/modules/preview-nav-guard.mjs';

export const OFFLINE_PREVIEW_ASSETS = Object.freeze({
  react: '/vendor/preview-kit/react.production.min.js',
  reactDom: '/vendor/preview-kit/react-dom.production.min.js',
  tailwind: '/vendor/preview-kit/tailwind-browser.js',
  lucide: '/vendor/preview-kit/lucide.min.js',
});

function toBase64Utf8(str) {
  const input = String(str ?? '');
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(input, 'utf8').toString('base64');
  }
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function escapeHtmlTitle(text) {
  return String(text ?? 'WebForge Preview')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripTailwindDirectives(css = '') {
  return String(css || '')
    .replace(/^\s*@import\s+(?:url\()?['"]tailwindcss(?:\/[^'"]*)?['"]\)?\s*;?\s*$/gim, '')
    .replace(/^\s*@import\s+(?:url\()?['"]\.{1,2}\/[^'"]+\.css['"]\)?\s*;?\s*$/gim, '')
    .replace(/^\s*@tailwind\s+[a-z-]+\s*;?\s*$/gim, '');
}

/**
 * Builds an offline-only preview HTML document that runs pre-compiled esbuild CJS modules.
 * Contains ZERO `@babel/standalone` and ZERO remote CDN URLs.
 */
export function buildEsbuildPreviewSrcdoc({
  files = {},
  compiled = {},
  title = 'WebForge Preview',
  assetBase = '',
  theme = 'dark',
} = {}) {
  const base = String(assetBase || '').replace(/\/+$/, '');
  const assetUrl = (p) => `${base}${p}`;

  const rawCssParts = [];
  const cssEntries = Object.entries(files || {})
    .filter(([filePath, content]) => filePath.toLowerCase().endsWith('.css') && typeof content === 'string')
    .sort(([a], [b]) => {
      const aTok = a.includes('tokens') ? 0 : 1;
      const bTok = b.includes('tokens') ? 0 : 1;
      return aTok - bTok || a.localeCompare(b);
    });
  for (const [filePath, content] of cssEntries) {
    rawCssParts.push(`/* ${filePath} */\n${stripTailwindDirectives(content)}`);
  }

  // Base64-encode JSON payload so </script>, quotes, or unicode in user files can NEVER break the HTML document
  const payloadB64 = toBase64Utf8(
    JSON.stringify({
      files: files || {},
      compiled: compiled || {},
    })
  );

  const sharedShimsCode = buildSharedPreviewShimCode();
  const navGuardCode = buildPreviewNavGuardScript({ allowAskAi: true, appOrigin: base });
  const safeTheme = theme === 'light' ? 'light' : 'dark';

  return `<!doctype html>
<html lang="en" class="${safeTheme === 'dark' ? 'dark' : ''}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlTitle(title)}</title>
  <script src="${assetUrl(OFFLINE_PREVIEW_ASSETS.tailwind)}"></script>
  <script src="${assetUrl(OFFLINE_PREVIEW_ASSETS.react)}"></script>
  <script src="${assetUrl(OFFLINE_PREVIEW_ASSETS.reactDom)}"></script>
  <script src="${assetUrl(OFFLINE_PREVIEW_ASSETS.lucide)}"></script>
  <style id="wf-theme-vars">${SHADCN_THEME_VARS_CSS}</style>
  <style id="wf-project-css">${rawCssParts.join('\n\n')}</style>
  <style>
    html, body, #root { min-height: 100%; margin: 0; }
    #wf-error-overlay {
      display: none;
      padding: 20px;
      margin: 16px;
      border-radius: 10px;
      border: 1px solid rgba(239, 68, 68, 0.35);
      background: #140d0e;
      color: #fecaca;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 13px;
      line-height: 1.5;
      white-space: pre-wrap;
    }
  </style>
</head>
<body>
  <div id="root"></div>
  <div id="wf-error-overlay" role="alert"></div>
  <script>
    (function() {
      function decodePayloadB64(b64) {
        var bin = atob(b64);
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return JSON.parse(new TextDecoder('utf-8').decode(bytes));
      }

      function post(msg) {
        try {
          if (window.parent && window.parent !== window) {
            window.parent.postMessage(msg, '*');
          }
        } catch (_e) {}
      }

      function reportPreviewDiagnostic(code, message, file, line, col) {
        var diag = {
          file: String(file || '<runtime>'),
          line: Number(line || 0) || 0,
          col: Number(col || 0) || 0,
          code: String(code || 'PREVIEW_RUNTIME_ERROR'),
          message: String(message || 'Preview runtime error').split(/\\r?\\n/)[0].slice(0, 320),
          severity: 'error',
          excerpt: '',
          source: 'preview'
        };
        var overlay = document.getElementById('wf-error-overlay');
        if (overlay) {
          overlay.style.display = 'block';
          overlay.textContent = '[' + diag.code + '] ' + diag.file + (diag.line ? ':' + diag.line : '') + '\\n' + diag.message;
        }
        post({ type: 'wf-v2-preview-error', diagnostic: diag });
        post({ type: 'preview-error', title: diag.code, message: diag.message, error: diag });
      }

      // Console forwarding
      ['log', 'warn', 'error'].forEach(function(level) {
        var orig = console[level];
        console[level] = function() {
          try {
            var args = Array.prototype.slice.call(arguments).map(function(a) {
              if (typeof a === 'string') return a;
              try { return JSON.stringify(a); } catch (_e) { return String(a); }
            });
            post({ type: 'wf-v2-preview-console', level: level, text: args.join(' ') });
            post({ type: 'preview-console', level: level, args: args });
          } catch (_e) {}
          if (typeof orig === 'function') return orig.apply(console, arguments);
        };
      });

      window.addEventListener('error', function(e) {
        if (!e || !e.message) return;
        reportPreviewDiagnostic('PREVIEW_RUNTIME_ERROR', e.message, e.filename || '<runtime>', e.lineno || 0, e.colno || 0);
      });
      window.addEventListener('unhandledrejection', function(e) {
        var reason = e && e.reason;
        reportPreviewDiagnostic('PREVIEW_UNHANDLED_REJECTION', (reason && reason.message) || String(reason || 'Unhandled promise rejection'), '<runtime>', 0, 0);
      });

      ${navGuardCode}

      if (!window.React || !window.ReactDOM) {
        reportPreviewDiagnostic('PREVIEW_RUNTIME_MISSING', 'Local vendored React or ReactDOM failed to load.', '<runtime>', 0, 0);
        return;
      }

      ${sharedShimsCode}

      var shims = window.__wfCreatePreviewShims(window.React, window.ReactDOM, {
        showToast: function(msg) { console.log('[Toast]', msg); }
      });
      var SafeReact = shims.SafeReact;

      var payload = decodePayloadB64(${JSON.stringify(payloadB64)});
      var files = payload.files || {};
      var compiled = payload.compiled || {};
      var cache = {};

      class PreviewErrorBoundary extends SafeReact.Component {
        constructor(props) {
          super(props);
          this.state = { error: null };
        }
        static getDerivedStateFromError(error) {
          return { error: error };
        }
        componentDidCatch(error) {
          reportPreviewDiagnostic('PREVIEW_RENDER_ERROR', (error && error.message) || String(error), 'src/App.jsx', 0, 0);
        }
        render() {
          if (this.state.error) return null;
          return this.props.children;
        }
      }

      function resolvePath(currentPath, importPath) {
        var candidates = [];
        if (importPath.startsWith('@/')) {
          var rest = importPath.slice(2);
          candidates = [
            'src/' + rest, 'src/' + rest + '.tsx', 'src/' + rest + '.ts',
            'src/' + rest + '.jsx', 'src/' + rest + '.js', 'src/' + rest + '.json',
            'src/' + rest + '.css', 'src/' + rest + '/index.tsx', 'src/' + rest + '/index.ts',
            'src/' + rest + '/index.jsx', 'src/' + rest + '/index.js'
          ];
        } else if (importPath.startsWith('.')) {
          var parts = String(currentPath || '').split('/');
          parts.pop();
          var segs = importPath.split('/');
          for (var i = 0; i < segs.length; i++) {
            if (segs[i] === '.' || !segs[i]) continue;
            if (segs[i] === '..') parts.pop();
            else parts.push(segs[i]);
          }
          var base = parts.join('/');
          var exts = ['', '.tsx', '.ts', '.jsx', '.js', '.mjs', '.json', '.css', '/index.tsx', '/index.ts', '/index.jsx', '/index.js'];
          for (var j = 0; j < exts.length; j++) candidates.push(base + exts[j]);
        }
        for (var k = 0; k < candidates.length; k++) {
          if (Object.prototype.hasOwnProperty.call(compiled, candidates[k]) || Object.prototype.hasOwnProperty.call(files, candidates[k])) {
            return candidates[k];
          }
        }
        return null;
      }

      var didMountRoot = false;

      function resolveComponentExport(mod) {
        if (!mod) return null;
        if (typeof mod === 'function') return mod;
        if (typeof mod.default === 'function') return mod.default;
        if (mod.default && typeof mod.default === 'object' && mod.default.$$typeof) return mod.default;
        if (typeof mod.App === 'function') return mod.App;
        var keys = Object.keys(mod);
        for (var i = 0; i < keys.length; i++) {
          if (/^[A-Z]/.test(keys[i]) && typeof mod[keys[i]] === 'function') return mod[keys[i]];
        }
        return null;
      }

      function createRequire(currentPath) {
        return function(spec) {
          if (spec === 'react') {
            return Object.assign({ __esModule: true, default: SafeReact }, SafeReact);
          }
          if (spec === 'react-dom' || spec === 'react-dom/client') {
            var wrapped = {
              createRoot: function(el) {
                return {
                  render: function(node) {
                    didMountRoot = true;
                    var root = window.ReactDOM.createRoot(el || document.getElementById('root'));
                    root.render(SafeReact.createElement(PreviewErrorBoundary, null, node));
                  }
                };
              }
            };
            return Object.assign({ __esModule: true, default: wrapped }, window.ReactDOM, wrapped);
          }

          var isLocal = spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('@/');
          var resolved = isLocal ? resolvePath(currentPath, spec) : null;

          if (resolved && cache[resolved]) return cache[resolved].exports;

          if (resolved && resolved.endsWith('.json') && typeof files[resolved] === 'string') {
            var parsed = JSON.parse(files[resolved]);
            cache[resolved] = { exports: parsed };
            return parsed;
          }

          if (resolved && resolved.endsWith('.css')) {
            return {};
          }

          if (resolved && typeof compiled[resolved] === 'string') {
            var mod = { exports: {} };
            cache[resolved] = mod;
            var fn = new Function('require', 'module', 'exports', 'React', 'cn', compiled[resolved]);
            fn(createRequire(resolved), mod, mod.exports, SafeReact, shims.cn);
            return mod.exports;
          }

          if (!spec.startsWith('./') && !spec.startsWith('../')) {
            return shims.resolveShimModule(spec);
          }

          if (/\\.(css|scss|sass|less)$/i.test(spec)) return {};
          throw new Error('Module not found: ' + spec);
        };
      }

      try {
        var entry = ['src/main.tsx', 'src/main.jsx', 'src/App.tsx', 'src/App.jsx'].find(function(p) {
          return typeof compiled[p] === 'string';
        });
        if (!entry) {
          reportPreviewDiagnostic('MISSING_ENTRY_POINT', 'No compiled React entry point found (src/main.jsx or src/App.jsx).', 'src/App.jsx', 0, 0);
          return;
        }
        var modOut = createRequire('')('./' + entry);
        if (!didMountRoot) {
          var appEntry = ['src/App.tsx', 'src/App.jsx'].find(function(p) { return typeof compiled[p] === 'string'; });
          var appMod = appEntry === entry ? modOut : (appEntry ? createRequire('')('./' + appEntry) : modOut);
          var AppComp = resolveComponentExport(appMod);
          if (!AppComp) {
            reportPreviewDiagnostic('MISSING_DEFAULT_EXPORT', 'Entry module does not export a React component.', appEntry || entry, 0, 0);
            return;
          }
          var root = window.ReactDOM.createRoot(document.getElementById('root'));
          root.render(SafeReact.createElement(PreviewErrorBoundary, null, SafeReact.createElement(AppComp)));
          didMountRoot = true;
        }
        function describeElement(el) {
          if (!el || !el.tagName) return '<el>';
          var tag = el.tagName.toLowerCase();
          if (el.id) return tag + '#' + el.id;
          var marker = el.getAttribute && el.getAttribute('data-wf-component');
          if (marker) return tag + '[data-wf-component="' + marker + '"]';
          var cls = typeof el.className === 'string'
            ? el.className.trim().split(/\\s+/).filter(Boolean).slice(0, 2).join('.')
            : '';
          return cls ? (tag + '.' + cls) : tag;
        }

        function parseRgba(str) {
          if (!str || str === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
          var m = String(str).match(/rgba?\\(\\s*([\\d.]+)[,\\s]+([\\d.]+)[,\\s]+([\\d.]+)(?:\\s*[,\\/]\\s*([\\d.]+%?))?\\s*\\)/i);
          if (!m) return null;
          var a = 1;
          if (m[4] !== undefined) {
            a = String(m[4]).endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
            if (!isFinite(a)) a = 1;
          }
          return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: Math.max(0, Math.min(1, a)) };
        }

        function compositeOver(top, bottom) {
          var a = top.a;
          return {
            r: Math.round(top.r * a + bottom.r * (1 - a)),
            g: Math.round(top.g * a + bottom.g * (1 - a)),
            b: Math.round(top.b * a + bottom.b * (1 - a)),
            a: 1
          };
        }

        function resolveEffectiveBg(el) {
          var chain = [];
          var cur = el;
          while (cur && cur.nodeType === 1) {
            var style = window.getComputedStyle(cur);
            var parsed = parseRgba(style.backgroundColor);
            if (parsed && parsed.a > 0.01) {
              chain.push(parsed);
              if (parsed.a >= 0.999) break;
            }
            cur = cur.parentElement;
          }
          var base = { r: 255, g: 255, b: 255, a: 1 };
          var docBg = parseRgba(window.getComputedStyle(document.documentElement).backgroundColor);
          if (docBg && docBg.a >= 0.99) base = docBg;
          for (var i = chain.length - 1; i >= 0; i--) {
            base = compositeOver(chain[i], base);
          }
          return 'rgb(' + base.r + ', ' + base.g + ', ' + base.b + ')';
        }

        function runQaProbe() {
          var rootEl = document.getElementById('root');
          var textContent = rootEl ? String(rootEl.innerText || rootEl.textContent || '').trim() : '';
          var mounted = Boolean(rootEl && (rootEl.children.length > 0 || textContent.length > 0));

          var markerSet = {};
          var markerNodes = document.querySelectorAll('[data-wf-component], [data-wf-component-id]');
          for (var m = 0; m < markerNodes.length; m++) {
            var mk = markerNodes[m].getAttribute('data-wf-component');
            var mkId = markerNodes[m].getAttribute('data-wf-component-id');
            if (mk) markerSet[mk] = true;
            if (mkId) markerSet[mkId] = true;
          }

          var contrastSamples = [];
          if (rootEl) {
            var textNodes = rootEl.querySelectorAll('h1, h2, h3, h4, h5, h6, p, a, button, span, li, label, td, th, dt, dd');
            for (var i = 0; i < textNodes.length && contrastSamples.length < 120; i++) {
              var el = textNodes[i];
              // Only sample elements that directly own visible text
              var directText = '';
              for (var c = 0; c < el.childNodes.length; c++) {
                if (el.childNodes[c].nodeType === 3) {
                  directText += el.childNodes[c].nodeValue || '';
                }
              }
              directText = directText.replace(/\\s+/g, ' ').trim();
              if (!directText) continue;

              var cs = window.getComputedStyle(el);
              if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') < 0.05) continue;
              var rect = el.getBoundingClientRect();
              if (rect.width < 1 || rect.height < 1) continue;

              contrastSamples.push({
                selector: describeElement(el),
                text: directText.slice(0, 60),
                fg: cs.color || '',
                bg: resolveEffectiveBg(el),
                fontSizePx: parseFloat(cs.fontSize || '16') || 16,
                fontWeight: parseInt(cs.fontWeight || '400', 10) || 400
              });
            }
          }

          var clientWidth = document.documentElement.clientWidth || window.innerWidth || 0;
          var scrollWidth = Math.max(
            document.documentElement.scrollWidth || 0,
            document.body ? (document.body.scrollWidth || 0) : 0
          );
          var offendingSelector = '';
          if (scrollWidth > clientWidth + 1 && rootEl) {
            var maxRight = clientWidth;
            var allEls = rootEl.querySelectorAll('*');
            for (var j = 0; j < allEls.length; j++) {
              var r = allEls[j].getBoundingClientRect();
              if (r.right > maxRight + 1) {
                maxRight = r.right;
                offendingSelector = describeElement(allEls[j]);
              }
            }
          }

          return {
            mounted: mounted,
            textLength: textContent.length,
            renderedMarkers: Object.keys(markerSet),
            contrastSamples: contrastSamples,
            mobileViewport: {
              viewportWidth: window.innerWidth || clientWidth,
              clientWidth: clientWidth,
              scrollWidth: scrollWidth,
              offendingSelector: offendingSelector
            }
          };
        }

        window.__wfRunQaProbe = runQaProbe;

        window.addEventListener('message', function(ev) {
          var data = ev && ev.data;
          if (!data || data.type !== 'wf-v2-run-qa') return;
          try {
            post({
              type: 'wf-v2-preview-qa',
              requestId: data.requestId || '',
              snapshot: runQaProbe()
            });
          } catch (probeErr) {
            reportPreviewDiagnostic('PREVIEW_QA_PROBE_ERROR', (probeErr && probeErr.message) || String(probeErr), '<preview>', 0, 0);
          }
        });

        setTimeout(function() {
          var snapshot = runQaProbe();
          post({ type: 'wf-v2-preview-ready', ok: snapshot.mounted, engine: 'esbuild-offline' });
          post({ type: 'wf-v2-preview-qa', requestId: 'initial', snapshot: snapshot });
          post({ type: 'preview-success', mounted: snapshot.mounted });
        }, 60);
      } catch (err) {
        reportPreviewDiagnostic('PREVIEW_EXECUTION_ERROR', (err && err.message) || String(err), 'src/App.jsx', 0, 0);
      }
    })();
  </script>
</body>
</html>`;
}

/**
 * Stateful preview driver implementing `StackProfile.preview`.
 */
export function createReactPreviewDriver({ compiler, getIframe = null } = {}) {
  let running = false;
  let startedAt = 0;
  let lastHtml = '';
  let lastDiagnostics = [];
  let lastEngineKind = 'esbuild-offline';
  let messageListener = null;

  let lastQaSnapshot = null;
  const pendingQaResolvers = new Map();

  function attachListener() {
    if (typeof window === 'undefined' || messageListener) return;
    messageListener = (e) => {
      const data = e?.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'wf-v2-preview-error' && data.diagnostic) {
        lastDiagnostics.push(
          createNormalizedDiagnostic({
            ...data.diagnostic,
            severity: SEVERITIES.ERROR,
            source: 'preview',
          })
        );
      } else if (data.type === 'wf-v2-preview-console' && data.level === 'error') {
        lastDiagnostics.push(
          createNormalizedDiagnostic({
            file: '<console>',
            line: 0,
            col: 0,
            code: 'PREVIEW_CONSOLE_ERROR',
            message: String(data.text || 'console.error emitted in preview'),
            severity: SEVERITIES.ERROR,
            source: 'preview',
          })
        );
      } else if (data.type === 'wf-v2-preview-qa' && data.snapshot) {
        lastQaSnapshot = data.snapshot;
        const reqId = String(data.requestId || '');
        if (reqId && pendingQaResolvers.has(reqId)) {
          const resolve = pendingQaResolvers.get(reqId);
          pendingQaResolvers.delete(reqId);
          resolve(data.snapshot);
        }
      }
    };
    window.addEventListener('message', messageListener);
  }

  function detachListener() {
    if (typeof window !== 'undefined' && messageListener) {
      window.removeEventListener('message', messageListener);
      messageListener = null;
    }
    pendingQaResolvers.clear();
  }

  async function measureOffscreenMobile375(html, timeoutMs = 4000) {
    if (typeof document === 'undefined' || !document.body || !html) return null;
    return await new Promise((resolve) => {
      const probeFrame = document.createElement('iframe');
      probeFrame.setAttribute('aria-hidden', 'true');
      probeFrame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
      probeFrame.style.cssText =
        'position:fixed;left:-9999px;top:0;width:375px;height:812px;border:0;visibility:hidden;pointer-events:none;';

      let done = false;
      const finish = (val) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        window.removeEventListener('message', onMsg);
        try { probeFrame.remove(); } catch {}
        resolve(val);
      };

      const onMsg = (ev) => {
        if (ev.source !== probeFrame.contentWindow) return;
        if (ev.data && ev.data.type === 'wf-v2-preview-qa' && ev.data.snapshot) {
          finish(ev.data.snapshot.mobileViewport || null);
        }
      };

      const timer = setTimeout(() => finish(null), Math.max(500, Number(timeoutMs) || 4000));
      window.addEventListener('message', onMsg);
      probeFrame.srcdoc = html;
      document.body.appendChild(probeFrame);
    });
  }

  return {
    async start(files = {}, opts = {}) {
      attachListener();
      running = true;
      startedAt = Date.now();
      return this.reload(files, opts);
    },

    async stop() {
      running = false;
      detachListener();
      return { ok: true };
    },

    async reload(files = {}, { compiled = null, title = 'WebForge Preview', assetBase = '', theme = 'dark' } = {}) {
      lastDiagnostics = [];
      let compiledMap = compiled;

      if (!compiledMap) {
        if (!compiler) {
          throw new Error('React preview driver requires a compiler when pre-compiled artifacts are not supplied');
        }
        const res = await compiler.compileProject(files);
        lastEngineKind = res.engineKind;
        if (!res.ok) {
          lastDiagnostics = res.diagnostics;
          return { ok: false, diagnostics: res.diagnostics, html: '' };
        }
        compiledMap = res.compiled;
      }

      lastHtml = buildEsbuildPreviewSrcdoc({
        files,
        compiled: compiledMap,
        title,
        assetBase,
        theme,
      });

      const iframe = typeof getIframe === 'function' ? getIframe() : null;
      if (iframe && 'srcdoc' in iframe) {
        iframe.srcdoc = lastHtml;
      }

      running = true;
      if (!startedAt) startedAt = Date.now();
      return {
        ok: true,
        url: 'about:srcdoc',
        engineKind: lastEngineKind,
        html: lastHtml,
        diagnostics: [],
      };
    },

    async health() {
      return {
        ok: running && lastDiagnostics.length === 0,
        kind: 'browser-transform',
        engineKind: lastEngineKind,
        startedAt,
        errorCount: lastDiagnostics.length,
      };
    },

    captureConsoleErrors() {
      return lastDiagnostics.slice();
    },

    async collectQaSnapshot({ timeoutMs = 4000, measureMobile375 = true } = {}) {
      const iframe = typeof getIframe === 'function' ? getIframe() : null;
      let snap = null;

      if (iframe?.contentWindow) {
        try {
          if (typeof iframe.contentWindow.__wfRunQaProbe === 'function') {
            snap = iframe.contentWindow.__wfRunQaProbe();
          }
        } catch {
          // Cross-origin or sandboxed fallback below
        }

        if (!snap && typeof window !== 'undefined') {
          const requestId = `qa_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          snap = await new Promise((resolve) => {
            const timer = setTimeout(() => {
              pendingQaResolvers.delete(requestId);
              resolve(lastQaSnapshot);
            }, Math.max(400, Number(timeoutMs) || 4000));

            pendingQaResolvers.set(requestId, (received) => {
              clearTimeout(timer);
              resolve(received);
            });
            try {
              iframe.contentWindow.postMessage({ type: 'wf-v2-run-qa', requestId }, '*');
            } catch {
              clearTimeout(timer);
              pendingQaResolvers.delete(requestId);
              resolve(lastQaSnapshot);
            }
          });
        }
      } else {
        snap = lastQaSnapshot;
      }

      if (snap && measureMobile375 && lastHtml && snap.mobileViewport?.viewportWidth !== 375) {
        const mobile375 = await measureOffscreenMobile375(lastHtml, timeoutMs);
        if (mobile375) {
          snap = { ...snap, mobileViewport: mobile375 };
        }
      }

      return snap;
    },

    async captureScreenshot() {
      return null;
    },

    getLastHtml() {
      return lastHtml;
    },
  };
}
