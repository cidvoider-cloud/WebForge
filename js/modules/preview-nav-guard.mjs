/**
 * WebForge Studio — Preview Sandbox Navigation Guard
 *
 * Prevents unbuilt links (<a href="/workflows">) and unwired <form> submissions
 * inside the preview srcdoc iframe from navigating to WebForge Studio's own dev
 * server (which would render a nested clone of WebForge Studio inside the preview).
 *
 * Instead, unprevented internal navigations render a non-destructive 404 /
 * "Nothing here yet" overlay with a Back button (preserving preview DOM & React
 * state underneath) and an optional "Ask AI to build" action.
 */

const PASSTHROUGH_SCHEMES = /^(mailto|tel|sms|blob|data):/i;
const JS_SCHEME = /^javascript:/i;
const HTTP_SCHEME = /^https?:\/\//i;

function normalizeOrigin(origin) {
  const raw = String(origin || '').trim().replace(/\/+$/, '');
  if (!raw || raw === 'null') return '';
  return raw.toLowerCase();
}

/**
 * Pure link classifier used by unit tests and mirrored inside the sandbox runtime.
 *
 * @param {string} rawHref
 * @param {{ appOrigin?: string, hasHashTarget?: (id: string) => boolean }} [options]
 * @returns {{ action: 'noop' | 'noop-js' | 'passthrough' | 'hash-scroll' | 'hash-missing' | 'external' | 'internal-missing', path: string, hashId?: string, externalUrl?: string }}
 */
export function classifyPreviewLinkHref(rawHref, options = {}) {
  const href = String(rawHref ?? '').trim();
  const appOrigin = normalizeOrigin(options.appOrigin);
  const hasHashTarget =
    typeof options.hasHashTarget === 'function' ? options.hasHashTarget : () => false;

  if (!href || href === '#') {
    return { action: 'noop', path: href || '#' };
  }

  if (JS_SCHEME.test(href)) {
    return { action: 'noop-js', path: href };
  }

  if (PASSTHROUGH_SCHEMES.test(href)) {
    return { action: 'passthrough', path: href };
  }

  if (href.startsWith('#')) {
    const rawId = href.slice(1);
    let decodedId = rawId;
    try {
      decodedId = decodeURIComponent(rawId);
    } catch {
      decodedId = rawId;
    }
    if (!decodedId) {
      return { action: 'noop', path: '#' };
    }
    if (hasHashTarget(decodedId) || (decodedId !== rawId && hasHashTarget(rawId))) {
      return { action: 'hash-scroll', path: href, hashId: decodedId };
    }
    return { action: 'hash-missing', path: href, hashId: decodedId };
  }

  if (HTTP_SCHEME.test(href) || href.startsWith('//')) {
    try {
      const normalized = href.startsWith('//') ? `https:${href}` : href;
      const parsed = new URL(normalized);
      const targetOrigin = normalizeOrigin(parsed.origin);
      if (appOrigin && targetOrigin === appOrigin) {
        const internalPath = `${parsed.pathname || '/'}${parsed.search || ''}${parsed.hash || ''}`;
        return { action: 'internal-missing', path: internalPath };
      }
      return { action: 'external', path: parsed.href, externalUrl: parsed.href };
    } catch {
      return { action: 'internal-missing', path: href };
    }
  }

  // Relative route (/workflows, workflows, ./pricing.html, ../about, ?tab=2)
  const displayPath =
    href.startsWith('/') || href.startsWith('?')
      ? href
      : `/${href.replace(/^\.\/+/, '')}`;
  return { action: 'internal-missing', path: displayPath };
}

/**
 * Formats a clean chat prompt when the user clicks "Ask AI to build" from the
 * preview 404 overlay.
 */
export function formatBuildMissingRoutePrompt({ path = '', label = '', kind = 'route' } = {}) {
  const cleanPath = String(path || '').trim();
  const cleanLabel = String(label || '').replace(/\s+/g, ' ').trim().slice(0, 60);

  if (kind === 'form') {
    const targetDesc = cleanPath && cleanPath !== '#' ? ` (${cleanPath})` : '';
    const labelDesc = cleanLabel ? `"${cleanLabel}" ` : '';
    return `Wire up the ${labelDesc}form${targetDesc} with interactive client-side state, validation, and confirmation feedback.`;
  }

  if (kind === 'hash' || cleanPath.startsWith('#')) {
    const sectionName = cleanLabel || cleanPath.replace(/^#/, '') || 'requested';
    const hashPart = cleanPath ? ` (${cleanPath})` : '';
    return `Build the "${sectionName}" section${hashPart} and connect the navigation link to scroll smoothly to it.`;
  }

  const pageName = cleanLabel || cleanPath.replace(/^\/+/, '') || 'missing';
  const routePart = cleanPath ? ` (${cleanPath})` : '';
  return `Build the "${pageName}" page/view${routePart} with full interactive UI and connect the navigation link to switch to it without reloading.`;
}

/**
 * Returns a self-contained ES5-safe JS snippet to inject inside preview sandbox
 * runtimes (Babel React runner, static HTML preview, and v2 esbuild runner).
 *
 * Uses bubble-phase listeners so app-level React/JS handlers that call
 * `e.preventDefault()` always run first and work normally.
 */
export function buildPreviewNavGuardScript({ allowAskAi = true, appOrigin = '' } = {}) {
  const cfg = JSON.stringify({
    allowAskAi: Boolean(allowAskAi),
    appOrigin: normalizeOrigin(appOrigin),
  });

  return `
    (function() {
      if (window.__wfNavGuardInstalled) return;
      window.__wfNavGuardInstalled = true;

      var WF_NAV_CFG = ${cfg};
      var OVERLAY_ID = 'wf-preview-404-overlay';
      var STYLE_ID = 'wf-preview-404-style';
      var PASSTHROUGH_RE = /^(mailto|tel|sms|blob|data):/i;
      var JS_RE = /^javascript:/i;
      var HTTP_RE = /^https?:\\/\\//i;

      function getAppOrigin() {
        var o = WF_NAV_CFG.appOrigin || window.__WF_ORIGIN__ || '';
        if (!o) {
          try {
            if (window.parent && window.parent !== window && window.parent.location && window.parent.location.origin) {
              o = window.parent.location.origin;
            }
          } catch (_e) {}
        }
        if (!o && window.location && window.location.origin && window.location.origin !== 'null') {
          o = window.location.origin;
        }
        return String(o || '').trim().replace(/\\/+$/, '').toLowerCase();
      }

      function findHashTarget(id) {
        if (!id) return null;
        var el = document.getElementById(id);
        if (el) return el;
        try {
          var escaped = (window.CSS && typeof window.CSS.escape === 'function')
            ? window.CSS.escape(id)
            : id.replace(/["\\\\]/g, '\\\\$&');
          return document.querySelector('[name="' + escaped + '"]');
        } catch (_e) {
          return null;
        }
      }

      function parseBgLuminance(el) {
        if (!el || !window.getComputedStyle) return null;
        var bg = window.getComputedStyle(el).backgroundColor || '';
        var m = bg.match(/rgba?\\((\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)(?:\\s*,\\s*([\\d.]+))?/);
        if (!m) return null;
        if (m[4] !== undefined && Number(m[4]) < 0.15) return null;
        var r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
        return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      }

      function isPreviewDark() {
        try {
          var rootEl = document.documentElement;
          if (rootEl && (rootEl.classList.contains('dark') || rootEl.getAttribute('data-theme') === 'dark')) {
            return true;
          }
          var appRoot = document.getElementById('root');
          var appFirst = appRoot && appRoot.firstElementChild;
          var candidates = [appFirst, appRoot, document.body, rootEl];
          for (var i = 0; i < candidates.length; i++) {
            var lum = parseBgLuminance(candidates[i]);
            if (lum !== null) return lum < 0.45;
          }
        } catch (_e) {}
        return true;
      }

      function hasFormSubmitHandler(form) {
        if (!form) return false;
        if (typeof form.onsubmit === 'function') return true;
        try {
          var keys = Object.keys(form);
          for (var i = 0; i < keys.length; i++) {
            if (keys[i].indexOf('__reactProps$') === 0) {
              var props = form[keys[i]];
              if (props && typeof props.onSubmit === 'function') return true;
            }
          }
        } catch (_e) {}
        return false;
      }

      function ensureStyles() {
        if (document.getElementById(STYLE_ID)) return;
        var style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = [
          '#' + OVERLAY_ID + ' {',
          '  position: fixed; inset: 0; z-index: 2147483646;',
          '  display: flex; align-items: center; justify-content: center; padding: 24px;',
          '  font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;',
          '  backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);',
          '  animation: wfNavFadeIn 160ms cubic-bezier(0.16, 1, 0.3, 1);',
          '}',
          '#' + OVERLAY_ID + '[data-tone="dark"] { background: rgba(9, 9, 11, 0.78); color: #f4f4f5; }',
          '#' + OVERLAY_ID + '[data-tone="light"] { background: rgba(248, 250, 252, 0.82); color: #0f172a; }',
          '#' + OVERLAY_ID + ' .wf404-card {',
          '  width: 100%; max-width: 440px; border-radius: 18px; padding: 28px 26px 24px;',
          '  text-align: center; box-sizing: border-box;',
          '  animation: wfNavPopIn 200ms cubic-bezier(0.16, 1, 0.3, 1);',
          '}',
          '#' + OVERLAY_ID + '[data-tone="dark"] .wf404-card {',
          '  background: #141417; border: 1px solid rgba(255,255,255,0.10);',
          '  box-shadow: 0 24px 64px -16px rgba(0,0,0,0.75);',
          '}',
          '#' + OVERLAY_ID + '[data-tone="light"] .wf404-card {',
          '  background: #ffffff; border: 1px solid rgba(15,23,42,0.10);',
          '  box-shadow: 0 24px 60px -16px rgba(15,23,42,0.20);',
          '}',
          '#' + OVERLAY_ID + ' .wf404-code {',
          '  display: inline-flex; align-items: center; justify-content: center;',
          '  padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 600;',
          '  letter-spacing: 0.04em; margin-bottom: 14px;',
          '}',
          '#' + OVERLAY_ID + '[data-tone="dark"] .wf404-code { background: rgba(255,255,255,0.08); color: #d4d4d8; }',
          '#' + OVERLAY_ID + '[data-tone="light"] .wf404-code { background: rgba(15,23,42,0.07); color: #334155; }',
          '#' + OVERLAY_ID + ' .wf404-title {',
          '  margin: 0 0 8px 0; font-size: 20px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.25;',
          '}',
          '#' + OVERLAY_ID + ' .wf404-desc {',
          '  margin: 0 0 14px 0; font-size: 13.5px; line-height: 1.55;',
          '}',
          '#' + OVERLAY_ID + '[data-tone="dark"] .wf404-desc { color: #a1a1aa; }',
          '#' + OVERLAY_ID + '[data-tone="light"] .wf404-desc { color: #475569; }',
          '#' + OVERLAY_ID + ' .wf404-path {',
          '  display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis;',
          '  white-space: nowrap; vertical-align: bottom; padding: 3px 9px; border-radius: 8px;',
          '  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px;',
          '  margin-bottom: 20px;',
          '}',
          '#' + OVERLAY_ID + '[data-tone="dark"] .wf404-path { background: rgba(255,255,255,0.06); color: #e4e4e7; }',
          '#' + OVERLAY_ID + '[data-tone="light"] .wf404-path { background: #f1f5f9; color: #0f172a; }',
          '#' + OVERLAY_ID + ' .wf404-actions {',
          '  display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px;',
          '}',
          '#' + OVERLAY_ID + ' .wf404-btn {',
          '  display: inline-flex; align-items: center; justify-content: center; gap: 6px;',
          '  height: 36px; padding: 0 16px; border-radius: 999px; font-size: 13px; font-weight: 600;',
          '  cursor: pointer; border: 0; text-decoration: none; transition: transform 120ms ease, opacity 120ms ease, background 120ms ease;',
          '}',
          '#' + OVERLAY_ID + ' .wf404-btn:active { transform: scale(0.97); }',
          '#' + OVERLAY_ID + '[data-tone="dark"] .wf404-btn-primary { background: #ffffff; color: #09090b; }',
          '#' + OVERLAY_ID + '[data-tone="dark"] .wf404-btn-primary:hover { background: #e4e4e7; }',
          '#' + OVERLAY_ID + '[data-tone="light"] .wf404-btn-primary { background: #0f172a; color: #ffffff; }',
          '#' + OVERLAY_ID + '[data-tone="light"] .wf404-btn-primary:hover { background: #1e293b; }',
          '#' + OVERLAY_ID + '[data-tone="dark"] .wf404-btn-secondary { background: rgba(255,255,255,0.08); color: #f4f4f5; }',
          '#' + OVERLAY_ID + '[data-tone="dark"] .wf404-btn-secondary:hover { background: rgba(255,255,255,0.14); }',
          '#' + OVERLAY_ID + '[data-tone="light"] .wf404-btn-secondary { background: #f1f5f9; color: #0f172a; }',
          '#' + OVERLAY_ID + '[data-tone="light"] .wf404-btn-secondary:hover { background: #e2e8f0; }',
          '@keyframes wfNavFadeIn { from { opacity: 0; } to { opacity: 1; } }',
          '@keyframes wfNavPopIn { from { opacity: 0; transform: translateY(6px) scale(0.97); } to { opacity: 1; transform: translateY(0) scale(1); } }'
        ].join('\\n');
        (document.head || document.documentElement).appendChild(style);
      }

      function dismissOverlay() {
        var existing = document.getElementById(OVERLAY_ID);
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      }

      function showNavOverlay(opts) {
        dismissOverlay();
        ensureStyles();

        var tone = isPreviewDark() ? 'dark' : 'light';
        var overlay = document.createElement('div');
        overlay.id = OVERLAY_ID;
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('data-tone', tone);
        overlay.setAttribute('data-wf-missing-path', String(opts.path || ''));

        var card = document.createElement('div');
        card.className = 'wf404-card';

        var badge = document.createElement('div');
        badge.className = 'wf404-code';
        badge.textContent = opts.badge || '404';
        card.appendChild(badge);

        var title = document.createElement('h2');
        title.className = 'wf404-title';
        title.textContent = opts.title || 'Nothing here yet';
        card.appendChild(title);

        var desc = document.createElement('p');
        desc.className = 'wf404-desc';
        desc.textContent = opts.description || 'This link points to a page that has not been built yet.';
        card.appendChild(desc);

        if (opts.path) {
          var pathPill = document.createElement('div');
          pathPill.className = 'wf404-path';
          pathPill.textContent = String(opts.path);
          pathPill.title = String(opts.path);
          card.appendChild(pathPill);
        }

        var actions = document.createElement('div');
        actions.className = 'wf404-actions';

        var backBtn = document.createElement('button');
        backBtn.type = 'button';
        backBtn.className = 'wf404-btn wf404-btn-primary';
        backBtn.textContent = '← Back to preview';
        backBtn.addEventListener('click', function() {
          dismissOverlay();
        });
        actions.appendChild(backBtn);

        if (opts.externalUrl) {
          var extLink = document.createElement('a');
          extLink.className = 'wf404-btn wf404-btn-secondary';
          extLink.href = opts.externalUrl;
          extLink.target = '_blank';
          extLink.rel = 'noopener noreferrer';
          extLink.textContent = 'Open in new tab ↗';
          actions.appendChild(extLink);
        } else if (WF_NAV_CFG.allowAskAi && window.parent && window.parent !== window) {
          var askBtn = document.createElement('button');
          askBtn.type = 'button';
          askBtn.className = 'wf404-btn wf404-btn-secondary';
          askBtn.textContent = opts.kind === 'form' ? 'Ask AI to wire this form' : 'Ask AI to build this';
          askBtn.addEventListener('click', function() {
            dismissOverlay();
            try {
              window.parent.postMessage({
                type: 'preview-build-missing-route',
                path: String(opts.path || ''),
                label: String(opts.label || ''),
                kind: String(opts.kind || 'route')
              }, '*');
            } catch (_e) {}
          });
          actions.appendChild(askBtn);
        }

        card.appendChild(actions);
        overlay.appendChild(card);
        overlay.addEventListener('click', function(ev) {
          if (ev.target === overlay) dismissOverlay();
        });

        (document.body || document.documentElement).appendChild(overlay);
        try { backBtn.focus(); } catch (_e) {}
      }

      document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape' && document.getElementById(OVERLAY_ID)) {
          e.preventDefault();
          dismissOverlay();
        }
      });

      document.addEventListener('click', function(e) {
        if (e.defaultPrevented) return;
        if (window.__wfInspectMode || e.shiftKey) return;
        if (!e.target || typeof e.target.closest !== 'function') return;
        if (e.target.closest('#' + OVERLAY_ID)) return;

        var anchor = e.target.closest('a[href], area[href]');
        if (!anchor) {
          // Catch unwired form submit buttons inside sandboxed iframes (where 'allow-forms' is intentionally omitted)
          var submitCtrl = e.target.closest('button, input[type="submit"], input[type="image"]');
          if (submitCtrl) {
            var ctrlType = String(submitCtrl.getAttribute('type') || '').toLowerCase();
            var isSubmitter =
              (submitCtrl.tagName.toLowerCase() === 'button' && (!ctrlType || ctrlType === 'submit')) ||
              ctrlType === 'submit' ||
              ctrlType === 'image';
            var ownerForm = submitCtrl.form || (submitCtrl.closest ? submitCtrl.closest('form') : null);
            if (isSubmitter && ownerForm && !hasFormSubmitHandler(ownerForm)) {
              e.preventDefault();
              var btnActionAttr = String(submitCtrl.getAttribute('formaction') || ownerForm.getAttribute('action') || '').trim();
              var btnDisplayAction = btnActionAttr && btnActionAttr !== '#'
                ? (HTTP_RE.test(btnActionAttr) || btnActionAttr.charAt(0) === '/' ? btnActionAttr : '/' + btnActionAttr.replace(/^\\.\\/+/, ''))
                : 'form submission';
              showNavOverlay({
                badge: '404 · Action not wired',
                title: 'Form action isn\\'t built yet',
                description: 'This form does not have a working handler yet, so submission was paused to keep your preview intact.',
                path: btnDisplayAction,
                label: String(ownerForm.getAttribute('aria-label') || submitCtrl.textContent || ownerForm.getAttribute('name') || ''),
                kind: 'form'
              });
            }
          }
          return;
        }
        if (anchor.hasAttribute('download')) return;

        var rawHref = String(anchor.getAttribute('href') || '').trim();
        var linkLabel = String(anchor.innerText || anchor.textContent || anchor.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim().slice(0, 60);

        if (!rawHref || rawHref === '#') {
          e.preventDefault();
          return;
        }
        if (JS_RE.test(rawHref) || PASSTHROUGH_RE.test(rawHref)) {
          return;
        }

        if (rawHref.charAt(0) === '#') {
          e.preventDefault();
          var rawId = rawHref.slice(1);
          var decodedId = rawId;
          try { decodedId = decodeURIComponent(rawId); } catch (_e) {}
          if (!decodedId) return;
          var targetEl = findHashTarget(decodedId) || (decodedId !== rawId ? findHashTarget(rawId) : null);
          if (targetEl && typeof targetEl.scrollIntoView === 'function') {
            targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return;
          }
          showNavOverlay({
            badge: '404 · Section not found',
            title: 'Nothing here yet',
            description: 'This link points to a section that has not been built on this page yet.',
            path: rawHref,
            label: linkLabel,
            kind: 'hash'
          });
          return;
        }

        if (HTTP_RE.test(rawHref) || rawHref.indexOf('//') === 0) {
          try {
            var normalized = rawHref.indexOf('//') === 0 ? 'https:' + rawHref : rawHref;
            var parsed = new URL(normalized);
            var appOrigin = getAppOrigin();
            var targetOrigin = String(parsed.origin || '').replace(/\\/+$/, '').toLowerCase();
            if (appOrigin && targetOrigin === appOrigin) {
              e.preventDefault();
              var sameOriginPath = (parsed.pathname || '/') + (parsed.search || '') + (parsed.hash || '');
              showNavOverlay({
                badge: '404 · Page not built',
                title: 'Nothing here yet',
                description: 'No page has been built for this route yet. Return to the preview or ask AI to create it.',
                path: sameOriginPath,
                label: linkLabel,
                kind: 'route'
              });
              return;
            }
            // Prevent external sites from hijacking/breaking the preview iframe
            e.preventDefault();
            showNavOverlay({
              badge: 'External link',
              title: 'Leaving preview sandbox',
              description: 'External websites cannot load inside the live preview frame. You can open this link in a new browser tab.',
              path: parsed.href,
              label: linkLabel,
              externalUrl: parsed.href,
              kind: 'external'
            });
            return;
          } catch (_e) {
            // Fall through to internal missing route
          }
        }

        // Relative or root-relative internal route (e.g. /workflows, workflows.html, ./about)
        e.preventDefault();
        var displayPath = (rawHref.charAt(0) === '/' || rawHref.charAt(0) === '?')
          ? rawHref
          : '/' + rawHref.replace(/^\\.\\/+/, '');
        showNavOverlay({
          badge: '404 · Page not built',
          title: 'Nothing here yet',
          description: 'No page has been built for this route yet. Return to the preview or ask AI to create it.',
          path: displayPath,
          label: linkLabel,
          kind: 'route'
        });
      }, false);

      document.addEventListener('submit', function(e) {
        if (e.defaultPrevented) return;
        var form = e.target;
        if (!form || !form.tagName || form.tagName.toLowerCase() !== 'form') return;
        e.preventDefault();
        var actionAttr = String(form.getAttribute('action') || '').trim();
        var displayAction = actionAttr && actionAttr !== '#'
          ? (HTTP_RE.test(actionAttr) || actionAttr.charAt(0) === '/' ? actionAttr : '/' + actionAttr.replace(/^\\.\\/+/, ''))
          : 'form submission';
        showNavOverlay({
          badge: '404 · Action not wired',
          title: 'Form action isn\\'t built yet',
          description: 'This form does not have a working handler yet, so submission was paused to keep your preview intact.',
          path: displayAction,
          label: String(form.getAttribute('aria-label') || form.getAttribute('name') || ''),
          kind: 'form'
        });
      }, false);
    })();
  `;
}
