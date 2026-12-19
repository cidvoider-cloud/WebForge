/**
 * WebForge Studio — Live Sandbox Preview Manager
 * Compiles React/JSX/TS/TSX + Tailwind + Lucide React in-browser and captures
 * runtime errors, console logs, fetch network requests, and DOM element inspection.
 */

import { isHtmlVfs } from './context-budget.mjs';
import { SHADCN_TAILWIND_CONFIG_SCRIPT, SHADCN_THEME_VARS_CSS } from './ui-preview-builder.mjs';
import { PREVIEW_KIT_MANIFEST } from './ui-library-schema.mjs';
import { buildSharedPreviewShimCode } from './ui-tsx-sandbox.mjs';
import { buildPreviewNavGuardScript } from './preview-nav-guard.mjs';

export class PreviewManager {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.iframe = document.getElementById('previewFrame');
    this.frameWrap = document.getElementById('previewFrameWrap');
    this.loader = document.getElementById('previewLoader');
    this.loaderTitle = document.getElementById('loaderTitle');
    this.loaderMsg = document.getElementById('loaderMessage');
    this.tooltip = document.getElementById('elementTooltip');

    this.currentDevice = 'desktop';
    this.currentFiles = {};
    this.consoleMessages = [];
    this.activeErrors = [];
    this.networkRequests = [];
    this.inspectMode = false;
    this.selectedElement = null;
    this._streamTimer = null;
    this._pendingFiles = null;

    if (this.iframe) {
      this.iframe.addEventListener('load', () => {
        this.hideLoader();
        this._syncInspectModeToFrame();
      });
    }

    this._setupDeviceButtons();
    this._setupMessageListener();
  }

  toggleInspectMode(force) {
    this.inspectMode = typeof force === 'boolean' ? force : !this.inspectMode;
    const btn = document.getElementById('btnInspectPreview');
    if (btn) {
      btn.classList.toggle('active', this.inspectMode);
      btn.setAttribute('aria-pressed', this.inspectMode ? 'true' : 'false');
    }
    if (!this.inspectMode && this.tooltip) {
      this.tooltip.classList.remove('visible');
    }
    this._syncInspectModeToFrame();
    window.WebForgeEditorShell?.sync?.();
    return this.inspectMode;
  }

  _syncInspectModeToFrame() {
    try {
      this.iframe?.contentWindow?.postMessage({
        type: 'set-inspect-mode',
        enabled: !!this.inspectMode,
      }, '*');
    } catch {
      // Cross-origin or unloaded iframe
    }
  }

  buildPreviewHtml(files) {
    const safeFiles = files || {};
    return isHtmlVfs(safeFiles)
      ? this._getHtmlWebsiteTemplate(safeFiles)
      : this._getRunnerTemplate(safeFiles);
  }

  update(files) {
    this.currentFiles = files || {};
    this.activeErrors = [];
    this.renderErrorIndicator();

    if (!this.iframe) return;
    this.iframe.srcdoc = this.buildPreviewHtml(this.currentFiles);
  }

  streamUpdate(files) {
    this._pendingFiles = { ...files };
    if (this._streamTimer) return;
    this._streamTimer = setTimeout(() => {
      this._streamTimer = null;
      if (this._pendingFiles) {
        this.update(this._pendingFiles);
        this._pendingFiles = null;
      }
    }, 550);
  }

  flushStream() {
    clearTimeout(this._streamTimer);
    this._streamTimer = null;
    if (this._pendingFiles) {
      this.update(this._pendingFiles);
      this._pendingFiles = null;
    }
  }

  showLoader(title, message) {
    if (!this.loader) return;
    if (this.loaderTitle) this.loaderTitle.textContent = title || 'Compiling app…';
    if (this.loaderMsg) this.loaderMsg.textContent = message || 'Resolving modules…';
    this.loader.classList.remove('hidden');
  }

  hideLoader() {
    this.loader?.classList.add('hidden');
  }

  setDevice(device) {
    const nextDevice = ['desktop', 'tablet', 'mobile'].includes(device) ? device : 'desktop';
    this.currentDevice = nextDevice;
    if (this.frameWrap) {
      this.frameWrap.classList.remove('tablet', 'mobile');
      if (nextDevice !== 'desktop') this.frameWrap.classList.add(nextDevice);
    }
    document.querySelectorAll('.device-btn').forEach((btn) => {
      const isActive = btn.dataset.device === nextDevice;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
    window.WebForgeEditorShell?.sync?.();
  }

  refresh() {
    this.update(this.currentFiles);
  }

  openInNewTab() {
    const blob = new Blob([this.getStandaloneTemplate(this.currentFiles)], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  _setupMessageListener() {
    window.addEventListener('message', (e) => {
      const data = e.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'element-selected') {
        this._showTooltip(data);
        this.callbacks.onSelectElement?.(this.selectedElement);
      } else if (data.type === 'preview-console') {
        this.addConsoleMessage(data);
      } else if (data.type === 'preview-network') {
        this.addNetworkRequest(data);
      } else if (data.type === 'preview-error') {
        this.hideLoader();
        this.addError(data.error || {
          title: data.title || 'Preview Error',
          message: data.message || 'Unknown preview error',
          stack: data.stack || '',
        });
      } else if (data.type === 'preview-success') {
        this.hideLoader();
        this.clearErrors();
        this.callbacks.onSuccess?.();
      } else if (data.type === 'preview-build-missing-route') {
        this.callbacks.onBuildMissingRoute?.({
          path: String(data.path || ''),
          label: String(data.label || ''),
          kind: String(data.kind || 'route'),
        });
      }
    });

    document.addEventListener('click', (e) => {
      if (this.tooltip && !this.tooltip.contains(e.target) && e.target !== this.iframe) {
        this.tooltip.classList.remove('visible');
      }
    });
  }

  addConsoleMessage(entry) {
    const item = {
      id: Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      level: entry.level || 'log',
      message: String(entry.message || ''),
      source: entry.source || 'preview',
      ts: Date.now(),
    };
    this.consoleMessages.push(item);
    if (this.consoleMessages.length > 100) this.consoleMessages.shift();
    this.callbacks.onConsole?.(this.consoleMessages);
  }

  clearConsole() {
    this.consoleMessages = [];
    this.callbacks.onConsole?.(this.consoleMessages);
  }

  addNetworkRequest(entry) {
    const item = {
      id: entry.id || Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      method: entry.method || 'GET',
      url: String(entry.url || ''),
      status: entry.status ?? 0,
      ok: !!entry.ok,
      durationMs: Number(entry.durationMs) || 0,
      error: entry.error || '',
      ts: Date.now(),
    };
    this.networkRequests.unshift(item);
    if (this.networkRequests.length > 60) this.networkRequests.pop();
    this.callbacks.onNetwork?.(this.networkRequests);
  }

  clearNetwork() {
    this.networkRequests = [];
    this.callbacks.onNetwork?.(this.networkRequests);
  }

  getDebugContext() {
    const errors = (this.activeErrors || [])
      .map((err) => `[${err.title || 'Error'}]\n${err.message || ''}\n${err.stack || ''}`)
      .join('\n\n');
    const logs = (this.consoleMessages || [])
      .slice(-14)
      .map((log) => `[${log.level}] ${log.message}`)
      .join('\n');
    return [
      errors ? `Preview errors:\n${errors}` : '',
      logs ? `Recent console logs:\n${logs}` : '',
    ].filter(Boolean).join('\n\n');
  }

  addError(error) {
    if (!error) return;
    if (!this.activeErrors.some((e) => e.message === error.message && e.title === error.title)) {
      this.activeErrors.push({
        title: error.title || 'Preview Error',
        message: error.message || 'Unknown error',
        stack: error.stack || '',
        ts: Date.now(),
      });
    }
    this.renderErrorIndicator();
    this.callbacks.onError?.(this.activeErrors);
  }

  clearErrors() {
    this.activeErrors = [];
    this.renderErrorIndicator();
    this.callbacks.onError?.(this.activeErrors);
  }

  /**
   * Compiles optional `files` in the live preview iframe, waits for mount, inspects
   * DOM health (errors, images, broken images, horizontal overflow, interactive controls),
   * and optionally captures a PNG data-URL screenshot for Vision self-verification.
   */
  async capturePreviewAudit({
    files = null,
    checkInteractions = true,
    includeScreenshot = false,
    timeoutMs = 4000,
  } = {}) {
    if (!this.iframe) {
      return {
        ok: false,
        errors: ['Preview iframe is not mounted.'],
        consoleErrors: [],
        textLength: 0,
        headings: [],
        imgCount: 0,
        brokenImgs: 0,
        richSvgCount: 0,
        canvasCount: 0,
        horizontalOverflow: false,
        interactionChecks: [],
        screenshotDataUrl: null,
      };
    }

    const waitRender = () =>
      new Promise((resolve) => {
        let settled = false;
        const finish = (outcome) => {
          if (settled) return;
          settled = true;
          window.removeEventListener('message', onMsg);
          clearTimeout(timer);
          resolve(outcome);
        };
        const onMsg = (e) => {
          const t = e?.data?.type;
          if (t === 'preview-success' || t === 'preview-error') {
            finish(t);
          }
        };
        window.addEventListener('message', onMsg);
        const timer = setTimeout(() => finish('timeout'), Math.max(800, Number(timeoutMs) || 4000));
        if (files) {
          this.update(files);
        }
      });

    if (files) {
      await waitRender();
      await new Promise((r) => setTimeout(r, 320));
    } else {
      await new Promise((r) => setTimeout(r, 120));
    }

    const errors = (this.activeErrors || []).map((e) =>
      `${e.title || 'Error'}: ${String(e.message || '').slice(0, 240)}`
    );
    const consoleErrors = (this.consoleMessages || [])
      .filter((m) => m.level === 'error')
      .slice(-8)
      .map((m) => String(m.message || '').slice(0, 220));

    let textLength = 0;
    let headings = [];
    let imgCount = 0;
    let brokenImgs = 0;
    let richSvgCount = 0;
    let canvasCount = 0;
    let imageSrcs = [];
    let horizontalOverflow = false;
    let backgroundColor = '';
    let viewportWidth = 0;
    let scrollWidth = 0;
    const interactionChecks = [];
    let screenshotDataUrl = null;

    try {
      const doc = this.iframe.contentDocument;
      const win = this.iframe.contentWindow;
      if (doc && win) {
        const root = doc.getElementById('root') || doc.body;
        const bodyText = String(root?.innerText || doc.body?.innerText || '').trim();
        textLength = bodyText.length;

        headings = Array.from(doc.querySelectorAll('h1, h2, h3'))
          .map((el) => String(el.textContent || '').trim().replace(/\s+/g, ' '))
          .filter(Boolean)
          .slice(0, 8);

        const imgs = Array.from(doc.querySelectorAll('img'));
        imgCount = imgs.length;
        imageSrcs = imgs.slice(0, 8).map((img) => String(img.getAttribute('src') || '').slice(0, 140));
        for (const img of imgs) {
          const isFallback = img.dataset?.wfImgFallback === '1';
          const isEmpty = !img.getAttribute('src');
          const failed = img.complete && img.naturalWidth === 0;
          if (isFallback || isEmpty || failed) brokenImgs += 1;
        }

        const svgs = Array.from(doc.querySelectorAll('svg'));
        for (const svg of svgs) {
          const r = svg.getBoundingClientRect();
          if (r.width >= 80 && r.height >= 48) richSvgCount += 1;
        }
        canvasCount = Array.from(doc.querySelectorAll('canvas')).filter((c) => {
          const r = c.getBoundingClientRect();
          return r.width >= 60 && r.height >= 40;
        }).length;

        viewportWidth = win.innerWidth || doc.documentElement?.clientWidth || 0;
        scrollWidth = doc.documentElement?.scrollWidth || doc.body?.scrollWidth || 0;
        horizontalOverflow = viewportWidth > 0 && scrollWidth > viewportWidth + 6;

        const targetBgEl = doc.querySelector('#root > *') || doc.body;
        if (targetBgEl && win.getComputedStyle) {
          backgroundColor = win.getComputedStyle(targetBgEl).backgroundColor || '';
        }

        if (checkInteractions) {
          const buttons = Array.from(doc.querySelectorAll('button, [role="button"]')).filter((btn) => {
            const rect = btn.getBoundingClientRect();
            const label = String(btn.innerText || btn.getAttribute('aria-label') || '').trim();
            return rect.width > 0 && rect.height > 0 && !btn.disabled && label.length > 0 && label.length < 48;
          });

          // Prioritize high-signal interactive triggers (cart, bag, drawer, filter, tab, menu, modal)
          const priorityRe = /\b(cart|bag|basket|menu|filter|tab|reserve|book|checkout|order|add to|roast|all|light|medium|dark)\b/i;
          const ordered = [
            ...buttons.filter((b) => priorityRe.test(String(b.innerText || b.getAttribute('aria-label') || ''))),
            ...buttons.filter((b) => !priorityRe.test(String(b.innerText || b.getAttribute('aria-label') || ''))),
          ];

          const testedLabels = new Set();
          for (const btn of ordered) {
            if (interactionChecks.length >= 3) break;
            const label = String(btn.innerText || btn.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ');
            if (!label || testedLabels.has(label.toLowerCase())) continue;
            testedLabels.add(label.toLowerCase());

            const errCountBefore = this.activeErrors.length;
            const domCountBefore = doc.querySelectorAll('*').length;
            const textBefore = String(doc.body?.innerText || '');
            const dialogsBefore = doc.querySelectorAll('[role="dialog"], aside, [data-drawer], [aria-modal="true"]').length;
            const ariaExpandedBefore = btn.getAttribute('aria-expanded');
            const ariaPressedBefore = btn.getAttribute('aria-pressed');
            const classBefore = btn.className;

            try {
              btn.click();
            } catch {
              // ignore synthetic click exceptions
            }
            await new Promise((r) => setTimeout(r, 110));

            const domCountAfter = doc.querySelectorAll('*').length;
            const textAfter = String(doc.body?.innerText || '');
            const dialogsAfter = doc.querySelectorAll('[role="dialog"], aside, [data-drawer], [aria-modal="true"]').length;
            const ariaExpandedAfter = btn.getAttribute('aria-expanded');
            const ariaPressedAfter = btn.getAttribute('aria-pressed');
            const classAfter = btn.className;
            const newErrors = this.activeErrors.length - errCountBefore;

            const domChanged =
              domCountAfter !== domCountBefore ||
              textAfter !== textBefore ||
              dialogsAfter !== dialogsBefore ||
              ariaExpandedAfter !== ariaExpandedBefore ||
              ariaPressedAfter !== ariaPressedBefore ||
              classAfter !== classBefore;

            interactionChecks.push({
              label,
              domChanged,
              newErrors,
            });

            // Close opened drawer/modal cleanly if a close button appeared
            if (dialogsAfter > dialogsBefore || /\b(cart|bag|basket|menu)\b/i.test(label)) {
              const closeBtn = Array.from(doc.querySelectorAll('button, [aria-label]')).find((el) =>
                /^(close|×|x)$/i.test(String(el.innerText || el.getAttribute('aria-label') || '').trim())
              );
              if (closeBtn && closeBtn !== btn) {
                try { closeBtn.click(); } catch {}
                await new Promise((r) => setTimeout(r, 60));
              }
            }
          }
        }

        if (includeScreenshot) {
          screenshotDataUrl = await this._captureFrameScreenshotDataUrl(doc, win);
        }
      }
    } catch (err) {
      errors.push(`DOM audit warning: ${err?.message || String(err)}`);
    }

    return {
      ok: errors.length === 0 && textLength > 0,
      errors,
      consoleErrors,
      textLength,
      headings,
      imgCount,
      brokenImgs,
      richSvgCount,
      canvasCount,
      imageSrcs,
      horizontalOverflow,
      viewportWidth,
      scrollWidth,
      backgroundColor,
      interactionChecks,
      screenshotDataUrl,
    };
  }

  async _captureFrameScreenshotDataUrl(doc, win) {
    try {
      const width = Math.min(1200, Math.max(640, win.innerWidth || 960));
      const height = Math.min(800, Math.max(480, win.innerHeight || 640));

      // Clone document DOM and inline styles for clean SVG foreignObject rasterization
      const clone = doc.documentElement.cloneNode(true);
      clone.querySelectorAll('script').forEach((s) => s.remove());

      // Collect computed/inline style rules from active stylesheets
      let cssText = '';
      for (const sheet of Array.from(doc.styleSheets || [])) {
        try {
          for (const rule of Array.from(sheet.cssRules || [])) {
            cssText += rule.cssText + '\n';
          }
        } catch {
          // Skip cross-origin sheets cleanly
        }
      }
      if (cssText) {
        const styleEl = doc.createElement('style');
        styleEl.textContent = cssText;
        const head = clone.querySelector('head');
        if (head) head.appendChild(styleEl);
      }

      // Replace external <img> srcs with neutral tinted SVG placeholders ONLY inside the SVG clone
      // so the canvas isn't tainted by CORS-restricted image hosts, while keeping aspect & alt visible!
      clone.querySelectorAll('img').forEach((img) => {
        const src = String(img.getAttribute('src') || '');
        if (src && !src.startsWith('data:')) {
          const alt = String(img.getAttribute('alt') || 'Photo').slice(0, 28).replace(/[<>&"']/g, '');
          img.setAttribute(
            'src',
            `data:image/svg+xml,${encodeURIComponent(
              `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 260"><rect width="400" height="260" fill="#d6d3d1"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#44403c">${alt || 'Image'}</text></svg>`
            )}`
          );
        }
      });

      const serializer = new XMLSerializer();
      const xhtml = serializer.serializeToString(clone);
      const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${xhtml}</foreignObject></svg>`;
      const svgDataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgMarkup);

      const img = new Image();
      const loaded = await new Promise((resolve) => {
        img.onload = () => resolve(true);
        img.onerror = () => resolve(false);
        img.src = svgDataUrl;
      });
      if (!loaded) return null;

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      return canvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }

  renderErrorIndicator(opts = {}) {
    const btn = document.getElementById('btnAutoFix');
    const count = this.activeErrors.length;
    if (btn) {
      btn.classList.toggle('has-errors', count > 0);
      let text = count > 0 ? `Fix (${count})` : 'Verify & Fix';
      if (opts.autoFixing && opts.attemptNumber && opts.maxAttempts) {
        text = `Auto-fixing ${opts.attemptNumber}/${opts.maxAttempts}…`;
      } else if (opts.paused && count > 0) {
        text = `Fix (${count})`;
      }
      const label = btn.querySelector('.btn-label');
      if (label) {
        label.textContent = text;
      } else {
        btn.innerHTML = `<i data-lucide="wrench"></i><span class="btn-label">${text}</span>`;
        if (typeof window.lucide !== 'undefined') {
          try { window.lucide.createIcons({ root: btn }); } catch {}
        }
      }
    }
  }

  _showTooltip(data) {
    if (!this.tooltip || !this.iframe) return;
    const classes = String(data.classes || '').trim();
    const firstClass = classes ? '.' + classes.split(/\s+/)[0] : '';
    const label = (data.tag || 'div') + (data.id ? `#${data.id}` : '') + firstClass;
    this.selectedElement = {
      tag: data.tag || 'div',
      classes,
      id: data.id || '',
      text: String(data.text || '').trim().slice(0, 240),
      label,
    };

    const labelEl = this.tooltip.querySelector('.tooltip-label');
    if (labelEl) labelEl.textContent = label;
    this.tooltip.dataset.tag = this.selectedElement.tag;
    this.tooltip.dataset.classes = this.selectedElement.classes;
    this.tooltip.dataset.id = this.selectedElement.id;

    // Reset any previously open inline edit panel when selecting a new element
    const inlinePanel = document.getElementById('wfInlineEditPanel');
    const quickBar = document.getElementById('wfTooltipQuickBar');
    if (inlinePanel) {
      inlinePanel.classList.add('hidden');
      inlinePanel.innerHTML = '';
    }
    if (quickBar) quickBar.classList.remove('hidden');
    this.tooltip.classList.remove('is-inline-editing');

    const iframeRect = this.iframe.getBoundingClientRect();
    const elemTop = iframeRect.top + (data.rect?.top || 0);
    const elemBottom = iframeRect.top + (data.rect?.bottom ?? ((data.rect?.top || 0) + (data.rect?.height || 0)));
    const minTop = iframeRect.top + 8;
    const maxTop = Math.max(minTop, window.innerHeight - 64);
    const aboveTop = elemTop - 52;
    const targetTop = aboveTop >= minTop ? aboveTop : elemBottom + 8;

    this.tooltip.style.top = Math.min(Math.max(minTop, targetTop), maxTop) + 'px';
    this.tooltip.style.left = Math.max(iframeRect.left + 8, Math.min(iframeRect.left + (data.rect?.left || 0), window.innerWidth - 380)) + 'px';
    this.tooltip.classList.add('visible');
  }

  clearSelectedElement() {
    this.selectedElement = null;
    this.tooltip?.classList.remove('visible', 'is-inline-editing');
    const inlinePanel = document.getElementById('wfInlineEditPanel');
    const quickBar = document.getElementById('wfTooltipQuickBar');
    if (inlinePanel) {
      inlinePanel.classList.add('hidden');
      inlinePanel.innerHTML = '';
    }
    if (quickBar) quickBar.classList.remove('hidden');
    document.getElementById('selectedElementChip')?.classList.add('hidden');
    window.WebForgeEditorShell?.sync?.();
  }

  getSelectedElementContext() {
    const sel = this.selectedElement;
    if (!sel) return '';
    let description = `<${sel.tag}`;
    if (sel.id) description += ` id="${sel.id}"`;
    if (sel.classes) description += ` class="${sel.classes}"`;
    description += `>`;
    if (sel.text) description += ` (text: "${sel.text}")`;
    return `[Context: The user selected the element \`${description}\` in the preview. Target changes specifically to this component/element.]`;
  }

  _setupDeviceButtons() {
    document.querySelectorAll('.device-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.setDevice(btn.dataset.device));
    });
  }

  getStandaloneTemplate(files) {
    return isHtmlVfs(files)
      ? this._getHtmlWebsiteTemplate(files, { inspector: false, standalone: true })
      : this._getRunnerTemplate(files, { inspector: false, standalone: true });
  }

  _buildSharedRuntimeBridge(inspectorEnabled, initialInspect, opts = {}) {
    const isStandalone = Boolean(opts.standalone);
    const appOrigin =
      typeof opts.appOrigin === 'string'
        ? opts.appOrigin
        : typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
          ? window.location.origin
          : '';
    const navGuardScript = buildPreviewNavGuardScript({
      allowAskAi: !isStandalone,
      appOrigin,
    });
    return `
      window.__wfInspectMode = ${initialInspect ? 'true' : 'false'};
      ${navGuardScript}
      const originalConsole = { log: console.log, warn: console.warn, error: console.error };
      ['log', 'warn', 'error'].forEach(function(level) {
        console[level] = function() {
          try {
            const message = Array.from(arguments).map(function(arg) {
              if (typeof arg === 'string') return arg;
              if (arg instanceof Error) return arg.message;
              try { return JSON.stringify(arg); } catch (e) { return String(arg); }
            }).join(' ');
            window.parent.postMessage({ type: 'preview-console', level: level, message: message, source: 'sandbox' }, '*');
          } catch (e) {}
          return originalConsole[level].apply(console, arguments);
        };
      });

      if (typeof window.fetch === 'function') {
        const origFetch = window.fetch.bind(window);
        window.fetch = async function(input, init) {
          const started = performance.now();
          const url = typeof input === 'string' ? input : (input && input.url) || '';
          const method = (init && init.method) || (input && input.method) || 'GET';
          try {
            const res = await origFetch(input, init);
            window.parent.postMessage({
              type: 'preview-network',
              method: String(method).toUpperCase(),
              url: String(url),
              status: res.status,
              ok: res.ok,
              durationMs: Math.round(performance.now() - started)
            }, '*');
            return res;
          } catch (err) {
            window.parent.postMessage({
              type: 'preview-network',
              method: String(method).toUpperCase(),
              url: String(url),
              status: 0,
              ok: false,
              error: err && err.message ? err.message : 'Network failure',
              durationMs: Math.round(performance.now() - started)
            }, '*');
            throw err;
          }
        };
      }

      if (${inspectorEnabled}) {
        window.addEventListener('message', function(ev) {
          if (ev.data && ev.data.type === 'set-inspect-mode') {
            window.__wfInspectMode = !!ev.data.enabled;
            document.body.style.cursor = window.__wfInspectMode ? 'crosshair' : '';
          }
        });
        document.addEventListener('mouseover', function(e) {
          if (!window.__wfInspectMode && !e.shiftKey) return;
          if (e.target === document.body || e.target === document.documentElement || e.target.id === 'root') return;
          if (e.target.dataset.wfPrevOutline === undefined) {
            e.target.dataset.wfPrevOutline = e.target.style.outline || '';
          }
          e.target.style.outline = '2px solid #2563EB';
        });
        document.addEventListener('mouseout', function(e) {
          if (e.target.dataset && e.target.dataset.wfPrevOutline !== undefined) {
            e.target.style.outline = e.target.dataset.wfPrevOutline;
            delete e.target.dataset.wfPrevOutline;
          }
        });
        document.addEventListener('click', function(e) {
          if (!window.__wfInspectMode && !e.shiftKey) return;
          e.preventDefault();
          e.stopPropagation();
          const r = e.target.getBoundingClientRect();
          window.parent.postMessage({
            type: 'element-selected',
            tag: e.target.tagName.toLowerCase(),
            classes: (typeof e.target.className === 'string' ? e.target.className : '').trim(),
            id: e.target.id || '',
            text: (e.target.innerText || e.target.textContent || '').trim().slice(0, 240),
            rect: { top: r.top, bottom: r.bottom, left: r.left, width: r.width, height: r.height }
          }, '*');
        }, true);
      }
    `;
  }

  _getRunnerTemplate(files, opts = {}) {
    const inspectorEnabled = opts.inspector !== false;
    const isStandalone = Boolean(opts.standalone);
    const jsonString = JSON.stringify(files);
    const base64Files = btoa(unescape(encodeURIComponent(jsonString)));
    const appOrigin =
      typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
        ? window.location.origin
        : '';
    const bridge = this._buildSharedRuntimeBridge(inspectorEnabled, this.inspectMode, {
      standalone: isStandalone,
      appOrigin,
    });

    const reactScript = !isStandalone && appOrigin
      ? `${appOrigin}${PREVIEW_KIT_MANIFEST.runtimeAssets.react}`
      : 'https://unpkg.com/react@18.3.1/umd/react.production.min.js';
    const reactDomScript = !isStandalone && appOrigin
      ? `${appOrigin}${PREVIEW_KIT_MANIFEST.runtimeAssets.reactDom}`
      : 'https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js';
    const babelScript = !isStandalone && appOrigin
      ? `${appOrigin}${PREVIEW_KIT_MANIFEST.runtimeAssets.babel}`
      : 'https://cdnjs.cloudflare.com/ajax/libs/babel-standalone/7.26.10/babel.min.js';
    const tailwindHead = isStandalone
      ? SHADCN_TAILWIND_CONFIG_SCRIPT.replace(
          PREVIEW_KIT_MANIFEST.runtimeAssets.tailwind,
          'https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4'
        )
      : appOrigin
        ? SHADCN_TAILWIND_CONFIG_SCRIPT.replace(
            PREVIEW_KIT_MANIFEST.runtimeAssets.tailwind,
            `${appOrigin}${PREVIEW_KIT_MANIFEST.runtimeAssets.tailwind}`
          )
        : SHADCN_TAILWIND_CONFIG_SCRIPT;

    const sharedShimsCode = buildSharedPreviewShimCode();

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${tailwindHead}
  <script src="${reactScript}" crossorigin></script>
  <script src="${reactDomScript}" crossorigin></script>
  <script>window.react = window.React; window.__WF_ORIGIN__ = ${JSON.stringify(appOrigin)};</script>
  <script src="${babelScript}" crossorigin></script>
  <style>
    ${SHADCN_THEME_VARS_CSS}
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #fff; min-height: 100vh; }
    #root { min-height: 100vh; }
  </style>
</head>
<body>
  <div id="root"></div>
  <script>
    window.projectFiles = JSON.parse(decodeURIComponent(escape(atob("${base64Files}"))));
  </script>
  <script>
    (function() {
      const files = window.projectFiles || {};
      const modules = {};
      const cache = {};
      let hadError = false;

      ${bridge}

      function escapeHtmlLocal(s) {
        return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      }

      function renderError(title, message, stack) {
        hadError = true;
        try {
          window.parent.postMessage({
            type: 'preview-error',
            error: { title: title, message: message, stack: stack || '' }
          }, '*');
        } catch (e) {}

        var rootEl = document.getElementById('root');
        if (!rootEl) return;
        rootEl.innerHTML = \`
          <div style="padding: 20px; color: #991b1b; background: #fef2f2; border: 1px solid #fecaca; border-radius: 12px; margin: 16px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; white-space: pre-wrap; font-size: 13px; line-height: 1.6;">
            <h3 style="margin: 0 0 8px 0; font-size: 15px; font-weight: 700; color: #dc2626;">\${escapeHtmlLocal(title)}</h3>
            <p style="margin: 0;">\${escapeHtmlLocal(message)}</p>
          </div>
        \`;
      }

      if (!window.React || !window.ReactDOM || !window.Babel) {
        renderError('Preview Runtime Missing', 'Could not load React or Babel in the preview sandbox.');
        return;
      }

      ${sharedShimsCode}

      var shims = window.__wfCreatePreviewShims(window.React, window.ReactDOM, {
        showToast: function(msg) {
          console.log('[Toast]', msg);
        }
      });
      var SafeReact = shims.SafeReact;
      var FALLBACK_IMG_SVG = shims.FALLBACK_IMG_SVG;

      window.addEventListener('error', function(e) {
        if (!e || !e.message) return;
        renderError('Runtime Error', e.message + (e.filename ? ' (at ' + e.filename + ':' + e.lineno + ':' + e.colno + ')' : ''), e.error?.stack);
      });
      window.addEventListener('unhandledrejection', function(e) {
        renderError('Promise Rejection', e.reason?.message || String(e.reason), e.reason?.stack);
      });

      // Non-fatal media/asset fallback: NEVER wipe #root or trigger auto-fix loops on broken external images/fonts
      document.addEventListener('error', function(e) {
        var target = e && e.target;
        if (!target || target === window || !target.tagName) return;
        var tag = String(target.tagName).toLowerCase();
        var src = target.src || target.href || '';
        if (tag === 'img') {
          if (target.dataset && target.dataset.wfImgFallback) return;
          if (target.dataset) target.dataset.wfImgFallback = '1';
          target.src = FALLBACK_IMG_SVG;
          console.warn('[WebForge] Image failed to load (replaced with fallback):', src);
          return;
        }
        if (tag === 'video' || tag === 'audio' || tag === 'source' || tag === 'link') {
          console.warn('[WebForge] Non-fatal ' + tag + ' load warning:', src);
          return;
        }
      }, true);

      class PreviewErrorBoundary extends SafeReact.Component {
        constructor(props) {
          super(props);
          this.state = { error: null };
        }
        static getDerivedStateFromError(error) {
          return { error: error };
        }
        componentDidCatch(error, info) {
          renderError(
            'React Render Error',
            error?.message || String(error),
            (error?.stack || '') + (info?.componentStack || '')
          );
        }
        render() {
          if (this.state.error) return null;
          return this.props.children;
        }
      }

      for (const path in files) {
        if (/\\.(jsx?|tsx?)$/i.test(path)) {
          try {
            const cleaned = String(files[path] || '')
              .replace(/^\\s*['"]use client['"];?\\s*$/gm, '')
              .replace(/^\\s*['"]use server['"];?\\s*$/gm, '');
            const compiled = window.Babel.transform(cleaned, {
              filename: path,
              presets: [
                ['env', { modules: 'commonjs' }],
                ['react', { runtime: 'classic' }],
                ['typescript', { isTSX: true, allExtensions: true }]
              ]
            }).code;
            modules[path] = { code: compiled };
          } catch (err) {
            renderError('Babel Compilation Error in ' + path, err.message, err.stack);
            return;
          }
        }
      }

      function resolvePath(currentPath, importPath) {
        if (importPath.startsWith('@/')) {
          const rest = importPath.slice(2);
          const candidates = [
            'src/' + rest, 'src/' + rest + '.tsx', 'src/' + rest + '.ts',
            'src/' + rest + '.jsx', 'src/' + rest + '.js', 'src/' + rest + '.json',
            'src/' + rest + '.css', 'src/' + rest + '/index.tsx', 'src/' + rest + '/index.ts',
            'src/' + rest + '/index.jsx', 'src/' + rest + '/index.js',
            rest, rest + '.tsx', rest + '.ts', rest + '.jsx', rest + '.js'
          ];
          for (const c of candidates) {
            if (files[c] !== undefined) return c;
          }
          return null;
        }
        if (!importPath.startsWith('.')) return null;
        const parts = currentPath.split('/');
        parts.pop();
        const importParts = importPath.split('/');
        for (const part of importParts) {
          if (part === '.') continue;
          if (part === '..') parts.pop();
          else parts.push(part);
        }
        const resolved = parts.join('/');

        const exts = ['', '.tsx', '.ts', '.jsx', '.js', '.json', '.css', '/index.tsx', '/index.ts', '/index.jsx', '/index.js'];
        for (const ext of exts) {
          if (files[resolved + ext] !== undefined) return resolved + ext;
        }

        const sub = resolved.startsWith('src/') ? resolved.substring(4) : resolved;
        for (const ext of exts) {
          if (files[sub + ext] !== undefined) return sub + ext;
        }

        return resolved;
      }

      function isShimmedAliasPath(importPath) {
        return (
          importPath === '@/lib/utils' ||
          importPath === '@/lib/cn' ||
          importPath.startsWith('@/components/ui/') ||
          importPath.startsWith('@/components/base-ui/') ||
          importPath.startsWith('@/components/watermelon/') ||
          importPath.startsWith('@/assets/') ||
          importPath.startsWith('@/hooks/')
        );
      }

      let didMountRoot = false;

      function resolveComponentExport(mod) {
        if (!mod) return null;
        if (typeof mod === 'function') return mod;
        if (typeof mod.default === 'function') return mod.default;
        if (mod.default && typeof mod.default === 'object' && mod.default.$$typeof) return mod.default;
        if (typeof mod.App === 'function') return mod.App;
        const keys = Object.keys(mod);
        for (let k = 0; k < keys.length; k++) {
          const name = keys[k];
          if (/^[A-Z]/.test(name) && typeof mod[name] === 'function') {
            return mod[name];
          }
        }
        return null;
      }

      function hasVisibleRootContent() {
        const rootEl = document.getElementById('root');
        if (!rootEl) return false;
        if (rootEl.children && rootEl.children.length > 0) return true;
        if ((rootEl.textContent || '').trim().length > 0) return true;
        if (rootEl.querySelector('svg, canvas, img, iframe, video')) return true;
        return false;
      }

      function customRequire(currentPath) {
        return function(importPath) {
          if (importPath === 'react') {
            return Object.assign({ __esModule: true, default: SafeReact }, SafeReact);
          }
          if (importPath === 'react-dom' || importPath === 'react-dom/client') {
            const wrapped = {
              createRoot: function(el) {
                return {
                  render: function(component) {
                    didMountRoot = true;
                    const root = window.ReactDOM.createRoot(el || document.getElementById('root'));
                    root.render(SafeReact.createElement(PreviewErrorBoundary, null, component));
                  }
                };
              },
              render: function(component, el) {
                didMountRoot = true;
                const root = window.ReactDOM.createRoot(el || document.getElementById('root'));
                root.render(SafeReact.createElement(PreviewErrorBoundary, null, component));
              }
            };
            return Object.assign({ __esModule: true, default: wrapped }, window.ReactDOM, wrapped);
          }

          const isRelative = importPath.startsWith('./') || importPath.startsWith('../');
          const isAlias = importPath.startsWith('@/');
          const resolved = (isRelative || isAlias) ? resolvePath(currentPath, importPath) : null;

          if (resolved && cache[resolved]) return cache[resolved].exports;

          if (resolved && resolved.endsWith('.json') && files[resolved] !== undefined) {
            const parsed = JSON.parse(files[resolved]);
            cache[resolved] = { exports: parsed };
            return parsed;
          }

          if (resolved && resolved.endsWith('.css') && files[resolved] !== undefined) {
            const inlineLocalCss = function(cssPath, seen) {
              seen = seen || new Set();
              if (seen.has(cssPath)) return '';
              seen.add(cssPath);
              const raw = String(files[cssPath] || '')
                .replace(/^\\s*@import\\s+(?:url\\()?['"]tailwindcss(?:\\/[^'"]*)?['"]\\)?\\s*;?\\s*$/gim, '')
                .replace(/^\\s*@tailwind\\s+[a-z-]+\\s*;?\\s*$/gim, '');
              return raw.replace(/@import\\s+(?:url\\()?['"](\\.\\.?\\/[^'"]+)['"]\\)?\\s*;?/g, function(_m, rel) {
                const target = resolvePath(cssPath, rel);
                return target && files[target] !== undefined ? inlineLocalCss(target, seen) : '';
              });
            };
            const cssContent = inlineLocalCss(resolved);
            const styleId = 'style-' + resolved.replace(/[^a-z0-9]/gi, '-');
            let styleEl = document.getElementById(styleId);
            if (!styleEl) {
              styleEl = document.createElement('style');
              styleEl.id = styleId;
              document.head.appendChild(styleEl);
            }
            styleEl.textContent = cssContent;
            return {};
          }

          if (resolved && modules[resolved]) {
            const module = { exports: {} };
            cache[resolved] = module;
            try {
              const runFn = new Function('require', 'module', 'exports', 'React', 'cn', modules[resolved].code);
              runFn(customRequire(resolved), module, module.exports, SafeReact, shims.cn);
            } catch (err) {
              renderError('Runtime Execution Error in ' + resolved, err.stack || err.message);
              throw err;
            }
            if (module.exports && typeof module.exports === 'object' && module.exports.default === undefined) {
              const stem = resolved.split('/').pop().replace(/\.[^.]+$/, '');
              if (stem && typeof module.exports[stem] === 'function') {
                module.exports.default = module.exports[stem];
              } else if (resolved === 'src/App.jsx' || resolved === 'src/App.tsx') {
                const fallbackComp = resolveComponentExport(module.exports);
                if (fallbackComp) module.exports.default = fallbackComp;
              }
            }
            return module.exports;
          }

          // Bare npm packages (framer-motion, motion/react, lucide-react, clsx, tailwind-merge, cva, @radix-ui/*, recharts, next/*, sonner, etc.)
          // and standard shimmed aliases (@/lib/utils, @/components/ui/*, @/hooks/*)
          if (!isRelative && (!isAlias || isShimmedAliasPath(importPath))) {
            return shims.resolveShimModule(importPath);
          }

          // Missing relative CSS import is harmless if skipped; missing JS/JSX/TSX relative file is a real error
          if (/\\.(css|scss|sass|less)$/i.test(importPath)) {
            return {};
          }

          throw new Error('Module not found: "' + importPath + '"' + (resolved ? ' (resolved to "' + resolved + '")' : ''));
        };
      }

      let triedAppFallback = false;
      function tryMountAppFallback() {
        if (triedAppFallback) return false;
        triedAppFallback = true;
        const appEntry = ['src/App.tsx', 'src/App.jsx'].find(function(p) { return !!files[p]; });
        if (!appEntry) return false;
        const appMod = customRequire(appEntry)('./' + appEntry.split('/').pop());
        const Comp = resolveComponentExport(appMod);
        if (!Comp) return false;
        didMountRoot = true;
        const root = window.ReactDOM.createRoot(document.getElementById('root'));
        root.render(SafeReact.createElement(PreviewErrorBoundary, null, SafeReact.createElement(Comp)));
        return true;
      }

      try {
        const entryCandidates = ['src/main.tsx', 'src/main.jsx', 'src/index.tsx', 'src/index.jsx', 'src/App.tsx', 'src/App.jsx'];
        const entry = entryCandidates.find(function(p) { return !!files[p]; }) || null;

        if (!entry) {
          renderError('Entry Point Missing', 'Could not locate App entry mounting file (e.g. src/main.jsx or src/App.jsx)');
          return;
        }

        const req = customRequire(entry);
        const mod = req('./' + entry.split('/').pop());

        if (entry === 'src/App.jsx' || entry === 'src/App.tsx') {
          triedAppFallback = true;
          const Comp = resolveComponentExport(mod);
          if (Comp) {
            didMountRoot = true;
            const root = window.ReactDOM.createRoot(document.getElementById('root'));
            root.render(SafeReact.createElement(PreviewErrorBoundary, null, SafeReact.createElement(Comp)));
          }
        } else if (!hadError && !didMountRoot) {
          tryMountAppFallback();
        }

        // Post-Mount Blank-Screen Guard: verify #root actually rendered visible content before reporting preview-success
        window.setTimeout(function() {
          if (hadError) return;
          if (hasVisibleRootContent()) {
            try { window.parent.postMessage({ type: 'preview-success' }, '*'); } catch (e) {}
            return;
          }
          if (!triedAppFallback && tryMountAppFallback()) {
            window.setTimeout(function() {
              if (hadError) return;
              if (hasVisibleRootContent()) {
                try { window.parent.postMessage({ type: 'preview-success' }, '*'); } catch (e) {}
              } else {
                renderError(
                  'Empty Render Output',
                  'The generated app compiled without throwing, but rendered no visible content into #root. Ensure src/App.jsx exports a valid React component returning visible JSX.'
                );
              }
            }, 140);
            return;
          }
          renderError(
            'Empty Render Output',
            'The generated app compiled without throwing, but rendered no visible content into #root. Ensure src/App.jsx exports a valid React component returning visible JSX.'
          );
        }, 180);
      } catch (err) {
        console.error(err);
        renderError('Bootstrap Error', err.stack || err.message);
      }
    })();
  </script>
</body>
</html>`;
  }

  _getHtmlWebsiteTemplate(files, opts = {}) {
    let html = files['index.html'] || '';
    const inspectorEnabled = opts.inspector !== false;
    const isStandalone = Boolean(opts.standalone);
    const appOrigin =
      typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
        ? window.location.origin
        : '';
    const bridge = this._buildSharedRuntimeBridge(inspectorEnabled, this.inspectMode, {
      standalone: isStandalone,
      appOrigin,
    });

    const inspectorScript = `
<script>
  (function() {
    let hadError = false;
    var FALLBACK_IMG_SVG = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 200'%3E%3Crect width='320' height='200' fill='%23111827'/%3E%3Ccircle cx='240' cy='64' r='48' fill='%2310B981' fill-opacity='0.22'/%3E%3Crect x='24' y='132' width='136' height='10' rx='5' fill='%23fff' fill-opacity='0.18'/%3E%3Crect x='24' y='152' width='84' height='8' rx='4' fill='%23fff' fill-opacity='0.1'/%3E%3C/svg%3E";
    ${bridge}
    window.addEventListener('error', function(err) {
      if (!err || !err.message) return;
      hadError = true;
      window.parent.postMessage({
        type: 'preview-error',
        error: { title: 'Runtime Error', message: err.message, stack: err.error ? err.error.stack : '' }
      }, '*');
    });
    window.addEventListener('unhandledrejection', function(err) {
      hadError = true;
      window.parent.postMessage({
        type: 'preview-error',
        error: {
          title: 'Unhandled Promise Rejection',
          message: err.reason ? err.reason.message || String(err.reason) : 'Unknown Promise Rejection',
          stack: err.reason?.stack || ''
        }
      }, '*');
    });
    document.addEventListener('error', function(err) {
      var target = err && err.target;
      if (!target || target === window || !target.tagName) return;
      var tag = String(target.tagName).toLowerCase();
      var src = target.src || target.href || '';
      if (tag === 'img') {
        if (target.dataset && target.dataset.wfImgFallback) return;
        if (target.dataset) target.dataset.wfImgFallback = '1';
        target.src = FALLBACK_IMG_SVG;
        console.warn('[WebForge] Image failed to load (replaced with fallback):', src);
        return;
      }
      if (src) {
        console.warn('[WebForge] Non-fatal ' + tag + ' load warning:', src);
      }
    }, true);
    window.addEventListener('load', function() {
      if (!hadError) {
        try { window.parent.postMessage({ type: 'preview-success' }, '*'); } catch (e) {}
      }
    });
  })();
</script>`;

    html = html.replace(/<link[^>]+rel=["']stylesheet["'][^>]*>/gi, (match) => {
      const hrefMatch = match.match(/href=["']([^"']+)["']/i);
      if (hrefMatch) {
        const cleanPath = hrefMatch[1].replace(/^\.\//, '');
        if (files[cleanPath]) return `<style data-vfs-path="${cleanPath}">${files[cleanPath]}</style>`;
      }
      return match;
    });

    html = html.replace(/<script[^>]+src=["']([^"']+)["'][^>]*>\s*<\/script>/gi, (match, src) => {
      const cleanPath = src.replace(/^\.\//, '');
      if (files[cleanPath]) return `<script data-vfs-path="${cleanPath}">${files[cleanPath]}</script>`;
      return match;
    });

    if (inspectorEnabled) {
      if (html.includes('</body>')) html = html.replace('</body>', inspectorScript + '</body>');
      else html += inspectorScript;
    }

    return html;
  }
}
