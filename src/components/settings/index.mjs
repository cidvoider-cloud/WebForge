/**
 * WebForge Settings — Full-Page Cherry Studio–Structured Controller
 * Reuses shared primitives from ./primitives.mjs across all 11 settings pages.
 * Autosaves all edits; toasts only on errors. Zero modals for settings.
 */

import { escapeHtml, safeStorageGet, safeStorageSet, STORAGE_KEYS } from '../../../js/modules/storage.mjs';
import { estimateTokens } from '../../../js/modules/context-budget.mjs';
import { performWebSearch, SEARCH_PROVIDERS } from '../../../js/modules/web-search.mjs';
import {
  PROVIDER_GROUPS,
  PROVIDER_PROTOCOLS,
  SIMULATION_KEY,
  SIMULATION_SCENARIOS,
  isSimulationKey,
  resolveProviderEndpoint,
  isCloudPreviewOrigin,
  isLocalOrPrivateUrl,
} from '../../../js/modules/providers.mjs';
import { renderProviderMark } from '../../../js/modules/kubai-icons.mjs';
import {
  getSavedMotionSpeed,
  normalizeMotionSpeed,
  osPrefersReducedMotion,
  prefersReducedMotion,
  syncSlidingTabIndicator,
} from '../../../js/modules/motion.mjs';
import { THINKING_LEVELS, CONTEXT_BUDGET_MODES } from '../../../core/types.mjs';
import {
  THINKING_BUDGET_SPECS,
  CONTEXT_BUDGET_PRESETS,
  thinkingSliderIndexFromLevel,
  thinkingLevelFromSliderIndex,
  getReliabilityProfile,
} from '../../../core/model-profiles.mjs';
import {
  SETTINGS_NAV_GROUPS,
  SETTINGS_ROUTES,
  DEFAULT_SETTINGS_PAGE,
  resolveSettingsRoute,
  getSettingsPageMeta,
  filterNavGroups,
  groupModelsByFamily,
  KEYBOARD_SHORTCUTS_LIST,
  filterSkillsList,
  parseShortcutKeys,
} from './settings-data.mjs';
import {
  SettingsLayout,
  SettingsNav,
  SettingsPage,
  SettingsCard,
  SettingsRow,
  ListPane,
  ListItem,
  Switch,
  ModelSelect,
  LookSelect,
  SecretInput,
  EmptyState,
} from './primitives.mjs';

export {
  SETTINGS_NAV_GROUPS,
  SETTINGS_ROUTES,
  resolveSettingsRoute,
  SettingsLayout,
  SettingsNav,
  SettingsPage,
  SettingsCard,
  SettingsRow,
  ListPane,
  ListItem,
  Switch,
  ModelSelect,
  LookSelect,
  SecretInput,
  EmptyState,
};

export class SettingsController {
  constructor(studio) {
    this.studio = studio;
    this.container = null;
    this.isOpen = false;
    this.previousView = 'home';
    this.activePage = this._loadLastPage();
    this.navSearch = '';
    this.mobileNavOpen = false;

    // Model provider page state
    this.selectedProviderId = studio.provider?.type || 'strata';
    this.providerListSearch = '';
    this.providerListFilter = 'all'; // all | enabled | local | cloud
    this.showAddProviderForm = false;
    this.showProviderGearPanel = false;
    this.modelSearchOpen = false;
    this.modelSearch = '';
    this.modelFilter = 'all'; // all | free | vision | reasoning
    this.showAddModelForm = false;
    this.editingModelId = null;
    this.collapsedFamilies = new Set();
    this.checkingProviderId = null;
    this.syncingProviderId = null;

    // Animation & partial-render state
    this._closeTimer = null;
    this._shellMounted = false;
    this._lastPageId = null;
    this._lastHasListPane = false;

    // Skills page state
    this.selectedSkillId = null;
    this.skillListSearch = '';
    this.skillListFilter = 'all'; // all | active | available
    this.skillAddMode = null; // null | 'github' | 'custom'
    this.skillAddMenuOpen = false;
    this.skillGithubUrl = '';
    this.skillGithubDiscover = null;
    this.skillGithubScanning = false;

    // Agent & shared LookSelect popover state
    this.webSearchTesting = false;
    this.webSearchResult = null;
    this.openLookSelectId = null;
    this._outsideBound = false;
  }

  _loadLastPage() {
    const saved = this.studio.layoutPrefs?.lastSettingsPage;
    return resolveSettingsRoute(saved || DEFAULT_SETTINGS_PAGE);
  }

  _saveLastPage(pageId) {
    if (!this.studio.layoutPrefs) this.studio.layoutPrefs = {};
    this.studio.layoutPrefs.lastSettingsPage = pageId;
    safeStorageSet(STORAGE_KEYS.LAYOUT, JSON.stringify(this.studio.layoutPrefs));
  }

  init() {
    this.container = document.getElementById('settingsView');
    if (!this.container) return;

    // Handle direct /settings/* URL load
    if (typeof location !== 'undefined' && location.pathname.startsWith('/settings')) {
      const pageId = resolveSettingsRoute(location.pathname);
      this.open(pageId, { pushHistory: false });
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('popstate', () => {
        if (location.pathname.startsWith('/settings')) {
          const pageId = resolveSettingsRoute(location.pathname);
          this.open(pageId, { pushHistory: false });
        } else if (this.isOpen) {
          this.close({ pushHistory: false });
        }
      });

      if (!this._outsideBound) {
        this._outsideBound = true;
        document.addEventListener('click', (e) => {
          if (!this.isOpen) return;
          let changed = false;
          if (this.openLookSelectId && !e.target.closest('[data-st-look-select]')) {
            this.openLookSelectId = null;
            changed = true;
          }
          if (this.skillAddMenuOpen && !e.target.closest('#stAddSkillMenuWrap')) {
            this.skillAddMenuOpen = false;
            changed = true;
          }
          if (changed) this.render();
        });
        document.addEventListener('keydown', (e) => {
          if (!this.isOpen || e.key !== 'Escape') return;
          if (this.openLookSelectId || this.skillAddMenuOpen) {
            e.stopPropagation();
            this.openLookSelectId = null;
            this.skillAddMenuOpen = false;
            this.render();
          }
        }, true);
      }
    }
  }

  open(pageId = null, { pushHistory = true, providerId = null } = {}) {
    if (!this.container) this.container = document.getElementById('settingsView');
    if (!this.container) return;

    // Cancel any in-flight close animation (interruptible motion)
    if (this._closeTimer) {
      clearTimeout(this._closeTimer);
      this._closeTimer = null;
    }

    const wasOpen = this.isOpen;
    if (!wasOpen) {
      this.previousView = this.studio.isHomeViewActive() ? 'home' : 'workspace';
    }

    const nextPage = pageId ? resolveSettingsRoute(pageId) : this.activePage || DEFAULT_SETTINGS_PAGE;
    const pageChanged = this.activePage !== nextPage;
    this.activePage = nextPage;
    this._saveLastPage(nextPage);

    if (providerId && this.studio.provider.getProviderConfig(providerId)) {
      this.selectedProviderId = providerId;
    } else if (!wasOpen || !this.studio.provider.getProviderConfig(this.selectedProviderId)) {
      this.selectedProviderId = this.studio.provider.type || 'strata';
    }

    if (!this.selectedSkillId && this.studio.skillManager.skills.length) {
      const activeFirst = this.studio.skillManager.skills.find((s) => s.enabled) || this.studio.skillManager.skills[0];
      this.selectedSkillId = activeFirst?.id || null;
    }

    this.mobileNavOpen = false;
    this.isOpen = true;

    this.container.classList.remove('is-closing');
    this.container.hidden = false;

    if (pushHistory && typeof history !== 'undefined') {
      const route = SETTINGS_ROUTES[nextPage] || '/settings/model-provider';
      if (location.pathname !== route) {
        try { history.pushState({ settingsPage: nextPage }, '', route); } catch {}
      }
    }

    this.render({ animatePage: !wasOpen || pageChanged, forceFullShell: !this._shellMounted });

    if (!wasOpen) {
      if (prefersReducedMotion() || typeof requestAnimationFrame !== 'function') {
        this.container.classList.add('is-open');
      } else {
        this.container.classList.remove('is-open');
        requestAnimationFrame(() => {
          if (this.isOpen && this.container) {
            this.container.classList.add('is-open');
          }
        });
      }
    }
  }

  navigate(pageId, { pushHistory = true } = {}) {
    const resolved = resolveSettingsRoute(pageId);
    const changed = resolved !== this.activePage;
    this.activePage = resolved;
    this.mobileNavOpen = false;
    this.skillAddMenuOpen = false;
    this.openLookSelectId = null;
    this._saveLastPage(resolved);
    if (pushHistory && typeof history !== 'undefined') {
      const route = SETTINGS_ROUTES[resolved] || '/settings/model-provider';
      if (location.pathname !== route) {
        try { history.pushState({ settingsPage: resolved }, '', route); } catch {}
      }
    }
    this.render({ animatePage: changed });
  }

  close({ pushHistory = true } = {}) {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.skillAddMenuOpen = false;
    this.openLookSelectId = null;
    window.WebForgeEditorShell?.unmountDefaultModelsPage?.();
    window.WebForgeEditorShell?.unmountModelProviderPage?.();

    if (pushHistory && typeof history !== 'undefined' && location.pathname.startsWith('/settings')) {
      try { history.pushState({}, '', '/'); } catch {}
    }

    const revealUnderlying = () => {
      const home = document.getElementById('homeView');
      const ws = document.getElementById('workspaceView');
      if (this.previousView === 'workspace' && this.studio.activeProjectId) {
        if (home) home.style.display = 'none';
        if (ws) {
          ws.style.display = 'flex';
          this.studio._triggerViewEnter?.(ws);
        }
      } else {
        if (ws) ws.style.display = 'none';
        if (home) {
          home.style.display = 'flex';
          this.studio._triggerViewEnter?.(home);
        }
      }
      this.studio._updateHomeStatusStrip();
      this.studio._renderSkillsIndicator();
      this.studio._updateContextBudgetMeter();
      this.studio._safeCreateIcons();
    };

    revealUnderlying();

    if (!this.container) return;
    if (prefersReducedMotion() || typeof setTimeout !== 'function') {
      this.container.classList.remove('is-open', 'is-closing');
      this.container.hidden = true;
      return;
    }

    this.container.classList.remove('is-open');
    this.container.classList.add('is-closing');
    if (this._closeTimer) clearTimeout(this._closeTimer);
    this._closeTimer = setTimeout(() => {
      this._closeTimer = null;
      if (!this.isOpen && this.container) {
        this.container.classList.remove('is-closing');
        this.container.hidden = true;
      }
    }, 135);
  }

  _replayAnimationClass(el, className) {
    if (!el || prefersReducedMotion()) return;
    el.classList.remove('st-page-enter', 'st-detail-enter', 'st-list-enter');
    void el.offsetWidth;
    el.classList.add(className);
  }

  render({
    animatePage = false,
    animateDetail = false,
    updateNav = false,
    forceFullShell = false,
  } = {}) {
    if (!this.container || !this.isOpen) return;

    const focusId = document.activeElement?.id || '';
    const selStart = typeof document.activeElement?.selectionStart === 'number' ? document.activeElement.selectionStart : null;
    const selEnd = typeof document.activeElement?.selectionEnd === 'number' ? document.activeElement.selectionEnd : null;

    // Preserve scrollable list position across partial updates
    const prevListScroll = this.container.querySelector('.st-list-scroll')?.scrollTop || 0;

    const meta = getSettingsPageMeta(this.activePage);
    const { listPaneHtml, contentHtml } = this._renderPage(this.activePage);
    const hasListPane = Boolean(listPaneHtml);
    const listPaneChanged = hasListPane !== this._lastHasListPane || this.activePage !== this._lastPageId;

    const existingShell = !forceFullShell ? this.container.querySelector('[data-st-shell]') : null;

    if (!existingShell) {
      const filteredGroups = filterNavGroups(SETTINGS_NAV_GROUPS, this.navSearch);
      const navHtml = SettingsNav({
        groups: filteredGroups,
        activePageId: this.activePage,
        searchQuery: this.navSearch,
      });

      this.container.innerHTML = SettingsLayout({
        navHtml,
        listPaneHtml,
        contentHtml,
        hasListPane,
        activePageLabel: meta.label,
        mobileNavOpen: this.mobileNavOpen,
        animatePage,
        animateListPane: hasListPane && animatePage,
      });
      this._shellMounted = true;
      this._bindNavEvents();
      this._bindBodyEvents();
      this.studio._safeCreateIcons(this.container);
    } else {
      // Partial smooth update — keeps left nav & scroll calm without full-screen flicker
      existingShell.classList.toggle('has-list-pane', hasListPane);
      existingShell.classList.toggle('st-mobile-nav-open', Boolean(this.mobileNavOpen));

      if (updateNav) {
        const navPane = existingShell.querySelector('#stNavPane');
        if (navPane) {
          const filteredGroups = filterNavGroups(SETTINGS_NAV_GROUPS, this.navSearch);
          navPane.innerHTML = SettingsNav({
            groups: filteredGroups,
            activePageId: this.activePage,
            searchQuery: this.navSearch,
          });
          this._bindNavEvents();
          this.studio._safeCreateIcons(navPane);
        }
      } else {
        existingShell.querySelectorAll('[data-st-nav]').forEach((btn) => {
          const isAct = btn.dataset.stNav === this.activePage;
          btn.classList.toggle('active', isAct);
          btn.setAttribute('aria-current', isAct ? 'page' : 'false');
        });
      }

      const drillTitle = existingShell.querySelector('#stMobileDrillTitle');
      if (drillTitle) drillTitle.textContent = meta.label;

      const listHost = existingShell.querySelector('#stListPaneHost');
      if (listHost) {
        if (hasListPane) {
          listHost.hidden = false;
          listHost.innerHTML = listPaneHtml;
          if (listPaneChanged) {
            this._replayAnimationClass(listHost, 'st-list-enter');
          }
          this.studio._safeCreateIcons(listHost);
        } else {
          listHost.hidden = true;
          listHost.innerHTML = '';
        }
      }

      const contentInner = existingShell.querySelector('#stContentInner');
      if (contentInner) {
        contentInner.innerHTML = contentHtml;
        if (animatePage) {
          const scroller = existingShell.querySelector('#stContentScroll');
          if (scroller) scroller.scrollTop = 0;
          this._replayAnimationClass(contentInner, 'st-page-enter');
        } else if (animateDetail) {
          const scroller = existingShell.querySelector('#stContentScroll');
          if (scroller) scroller.scrollTop = 0;
          this._replayAnimationClass(contentInner, 'st-detail-enter');
        }
        this.studio._safeCreateIcons(contentInner);
      }

      this._bindBodyEvents();
    }

    const contentInnerEl = this.container.querySelector('#stContentInner');
    if (contentInnerEl) {
      contentInnerEl.classList.toggle(
        'st-content-wide',
        this.activePage === 'model-provider' || this.activePage === 'skills'
      );
      const isRefParityPage = new Set([
        'agent',
        'skills',
        'system-instructions',
        'general',
        'appearance',
        'keyboard-shortcuts',
        'data',
        'about',
      ]).has(this.activePage);
      contentInnerEl.classList.toggle('st-match-models', isRefParityPage);
    }

    const mountReactSettingsPage = (host, mountFn, pageLabel) => {
      if (!host) return;
      if (typeof mountFn === 'function') {
        mountFn();
        return;
      }
      host.innerHTML = `
        <div class="rounded-2xl bg-black/[0.03] dark:bg-white/[0.04] ring-1 ring-black/[0.08] dark:ring-white/[0.08] p-6 max-w-xl">
          <div class="text-sm font-medium text-zinc-900 dark:text-zinc-100">Loading ${escapeHtml(pageLabel)}…</div>
          <p class="mt-1.5 text-xs text-zinc-600 dark:text-zinc-400">
            The editor UI bundle is still starting up. If this takes more than a moment, click Retry or run <code class="font-mono">npm run build:editor</code>.
          </p>
          <div class="mt-4 flex items-center gap-2">
            <button type="button" class="st-btn st-btn-primary" data-st-retry-editor-bundle="1">Retry</button>
          </div>
        </div>
      `;
      const retryBtn = host.querySelector('[data-st-retry-editor-bundle]');
      if (retryBtn) {
        retryBtn.addEventListener('click', () => {
          retryBtn.setAttribute('disabled', 'disabled');
          retryBtn.textContent = 'Loading…';
          const cssLink = document.getElementById('wfEditorStylesheet');
          if (cssLink && cssLink.getAttribute('href')) {
            cssLink.setAttribute('href', `/dist/editor/editor-ui.css?r=${Date.now()}`);
          }
          import(`/dist/editor/editor.js?r=${Date.now()}`)
            .then(() => {
              this.render();
            })
            .catch(() => {
              retryBtn.removeAttribute('disabled');
              retryBtn.textContent = 'Retry';
              const msg = host.querySelector('p');
              if (msg) {
                msg.textContent = 'Could not load /dist/editor/editor.js. Verify the server is running and dist/editor is built (npm run build:editor).';
              }
            });
        });
      }
      if (!this._waitingForEditorShell) {
        this._waitingForEditorShell = true;
        window.addEventListener('wf-editor-shell-ready', () => {
          this._waitingForEditorShell = false;
          if (this.activePage === 'model-provider' || this.activePage === 'default-models') {
            this.render();
          }
        }, { once: true });
      }
    };

    if (this.activePage === 'model-provider') {
      const mpHost = this.container.querySelector('#stModelProviderRoot');
      const shell = window.WebForgeEditorShell;
      mountReactSettingsPage(
        mpHost,
        shell?.mountModelProviderPage
          ? () => shell.mountModelProviderPage(mpHost, this.studio, {
              selectedProviderId: this.selectedProviderId,
              onSelectProvider: (id) => {
                this.selectedProviderId = id;
              },
            })
          : null,
        'Model provider'
      );
    } else {
      window.WebForgeEditorShell?.unmountModelProviderPage?.();
    }

    if (this.activePage === 'default-models') {
      const dmHost = this.container.querySelector('#stDefaultModelsRoot');
      const shell = window.WebForgeEditorShell;
      mountReactSettingsPage(
        dmHost,
        shell?.mountDefaultModelsPage
          ? () => shell.mountDefaultModelsPage(dmHost, this.studio)
          : null,
        'Default models'
      );
    } else {
      window.WebForgeEditorShell?.unmountDefaultModelsPage?.();
    }

    this._lastPageId = this.activePage;
    this._lastHasListPane = hasListPane;

    // Restore list scroll position if staying on the same master-detail page
    if (!listPaneChanged && prevListScroll > 0) {
      const nextListScroll = this.container.querySelector('.st-list-scroll');
      if (nextListScroll) nextListScroll.scrollTop = prevListScroll;
    }

    if (focusId) {
      const target = document.getElementById(focusId);
      if (target && typeof target.focus === 'function') {
        target.focus({ preventScroll: true });
        if (selStart !== null && typeof target.setSelectionRange === 'function') {
          try { target.setSelectionRange(selStart, selEnd ?? selStart); } catch {}
        }
      }
    }
  }

  _renderPage(pageId) {
    switch (pageId) {
      case 'model-provider': return this._renderModelProviderPage();
      case 'default-models': return { listPaneHtml: '', contentHtml: this._renderDefaultModelsPage() };
      case 'local-models': return { listPaneHtml: '', contentHtml: this._renderLocalModelsPage() };
      case 'agent': return { listPaneHtml: '', contentHtml: this._renderAgentPage() };
      case 'skills': return this._renderSkillsPage();
      case 'system-instructions': return { listPaneHtml: '', contentHtml: this._renderSystemInstructionsPage() };
      case 'general': return { listPaneHtml: '', contentHtml: this._renderGeneralPage() };
      case 'appearance': return { listPaneHtml: '', contentHtml: this._renderAppearancePage() };
      case 'keyboard-shortcuts': return { listPaneHtml: '', contentHtml: this._renderKeyboardShortcutsPage() };
      case 'data': return { listPaneHtml: '', contentHtml: this._renderDataPage() };
      case 'about': return { listPaneHtml: '', contentHtml: this._renderAboutPage() };
      default: return this._renderModelProviderPage();
    }
  }

  // ── PAGE 1: MODEL PROVIDER (MASTER-DETAIL) ──

  _renderModelProviderPage() {
    return {
      listPaneHtml: '',
      contentHtml: '<div class="st-page"><div id="stModelProviderRoot" class="wf-kokonut-root"></div></div>',
    };
  }

  // ── PAGE 2: DEFAULT MODELS ──

  _renderDefaultModelsPage() {
    return '<div class="st-page"><div id="stDefaultModelsRoot" class="wf-kokonut-root"></div></div>';
  }

  // ── PAGE 3: LOCAL MODELS (STRATA, LM STUDIO, OLLAMA, UNSLOTH STUDIO & MORE) ──

  _renderProviderLogoHtml(p, size = 'md') {
    const code = escapeHtml(String(p.logoCode || p.name?.slice(0, 2) || 'AI').slice(0, 2).toUpperCase());
    if (!p.logoUrl) {
      return `<span class="st-provider-logo-tile st-provider-logo-fallback is-${size}" aria-hidden="true">${code}</span>`;
    }
    const padded = p.logoPadded ? ' is-padded' : '';
    const imgs = p.logoDarkUrl
      ? `<img src="${escapeHtml(p.logoUrl)}" alt="" class="st-prov-img-light" decoding="async" loading="lazy"><img src="${escapeHtml(p.logoDarkUrl)}" alt="" class="st-prov-img-dark" decoding="async" loading="lazy">`
      : `<img src="${escapeHtml(p.logoUrl)}" alt="" decoding="async" loading="lazy">`;
    return `<span class="st-provider-logo-tile is-${size}${padded}" aria-hidden="true">${imgs}</span>`;
  }

  _renderLocalModelsPage() {
    const all = this.studio.provider.getAllProviders();
    const localProviders = all.filter((p) => p.isLocal);

    const rowsHtml = localProviders
      .map((p) => {
        const protoLabel = PROVIDER_PROTOCOLS[p.protocol || 'openai-chat']?.shortLabel || 'OpenAI';
        const modelCount = p.models?.length || 0;
        const isSim = typeof this.studio.provider.isSimulationActive === 'function' && this.studio.provider.isSimulationActive(p.id);
        const isReady = Boolean(p.enabled && (isSim || p.lastCheck?.ok || modelCount > 0));
        const statusDot = p.enabled
          ? `<span class="st-runtime-dot ${isReady ? 'is-ready' : 'is-idle'}" title="${isReady ? 'Ready' : 'Enabled'}" aria-hidden="true"></span>`
          : '';
        return `
          <div class="st-row">
            <div class="st-row-left st-row-left-center">
              ${this._renderProviderLogoHtml(p, 'md')}
              <div class="st-row-copy">
                <div class="st-row-title-line">
                  <span class="st-row-label">${escapeHtml(p.name)}</span>
                  ${statusDot}
                </div>
                <p class="st-row-desc">${escapeHtml(`${p.effectiveBaseUrl} · ${protoLabel} · ${modelCount} synced model${modelCount === 1 ? '' : 's'}`)}</p>
              </div>
            </div>
            <div class="st-row-right">
              <button type="button" class="st-btn st-btn-secondary" data-st-open-provider="${escapeHtml(p.id)}">Configure</button>
            </div>
          </div>
        `;
      })
      .join('');

    const runtimesCard = SettingsCard({
      eyebrow: 'Local runtimes',
      rowsHtml,
    });

    const corsCard = SettingsCard({
      eyebrow: 'Endpoints & browser relay',
      rowsHtml: [
        SettingsRow({
          icon: 'layers',
          label: 'Strata MoE engine',
          description: 'Exposes OpenAI (/v1), Anthropic (/v1/messages), and Responses (/v1/responses) on port 9880.',
          controlHtml: `<span class="st-mono-chip">127.0.0.1:9880/v1</span>`,
        }),
        SettingsRow({
          icon: 'server',
          label: 'LM Studio server',
          description: 'Start the Local Server tab on port 1234.',
          controlHtml: `<span class="st-mono-chip">localhost:1234/v1</span>`,
        }),
        SettingsRow({
          icon: 'terminal',
          label: 'Ollama daemon',
          description: 'Auto-relays through WebForge local server if OLLAMA_ORIGINS is unset.',
          controlHtml: `<span class="st-mono-chip">localhost:11434</span>`,
        }),
        SettingsRow({
          icon: 'shield-check',
          label: 'Built-in CORS relay',
          description: 'When launched via start.bat, WebForge relays CORS-blocked local or cloud requests automatically.',
          controlHtml: `<span class="st-mono-chip">/api/provider-proxy</span>`,
        }),
      ].join(''),
    });

    return SettingsPage({
      title: 'Local models',
      subtitle: 'Run WebForge locally with Strata, LM Studio, Ollama, Unsloth Studio, LiteLLM, or MLX.',
      bodyHtml: `${runtimesCard}${corsCard}`,
    });
  }

  // ── PAGE 4: AGENT ──

  _renderAgentPage() {
    const prefs = this.studio.agentPrefs || {};
    const activeProviderId = prefs.searchProvider || 'free';
    const activeProvider = SEARCH_PROVIDERS.find((p) => p.id === activeProviderId) || SEARCH_PROVIDERS[0];

    const searchResultHtml = this.webSearchResult
      ? `<div class="st-search-result-box" id="stWebSearchResult">
          <div class="st-row-title-line">
            <span class="st-row-label">${escapeHtml(this.webSearchResult.summary)}</span>
          </div>
          ${(this.webSearchResult.items || [])
            .filter((r) => /^https?:\/\//i.test(String(r.url || '')))
            .map(
              (r) =>
                `<div><a class="st-text-link" href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(r.title)}</a></div>`
            )
            .join('')}
        </div>`
      : '';

    const providerSelectHtml = LookSelect({
      id: 'stSearchProvider',
      value: activeProviderId,
      open: this.openLookSelectId === 'stSearchProvider',
      ariaLabel: 'Web search provider',
      widthClass: 'st-look-select-wide',
      options: SEARCH_PROVIDERS.map((p) => ({
        value: p.id,
        label: p.label,
        description: p.requiresKey ? 'API key' : 'Zero key',
      })),
    });

    const searchRows = [
      SettingsRow({
        icon: 'globe',
        label: 'Smart Web Search',
        description: 'Off by default. When enabled, searches the live web only when your prompt needs current facts, docs, or brand info — or anytime you start with /search.',
        controlHtml: `
          <div class="st-inline-controls">
            <button type="button" class="st-btn st-btn-secondary" id="btnStTestWebSearch" ${this.webSearchTesting ? 'disabled' : ''}>
              ${this.webSearchTesting ? 'Testing…' : 'Test search'}
            </button>
            ${Switch({
              id: 'stToggleWebSearch',
              checked: Boolean(prefs.webSearch),
              ariaLabel: 'Smart Web Search',
            })}
          </div>
        `,
      }),
      SettingsRow({
        icon: 'search',
        label: 'Search provider',
        description: activeProvider.description,
        controlHtml: providerSelectHtml,
        labelFor: 'stSearchProvider',
      }),
    ];

    if (activeProvider.requiresKey) {
      searchRows.push(
        SettingsRow({
          icon: 'key-round',
          label: `${activeProvider.label} key`,
          description: 'Stored locally in your browser and sent only via the server search route (never in URLs).',
          controlHtml: SecretInput({
            id: 'stSearchApiKey',
            value: String(prefs.searchApiKey || ''),
            placeholder: activeProvider.placeholder || 'API key…',
            ariaLabel: `${activeProvider.label} API key`,
          }),
          labelFor: 'stSearchApiKey',
        })
      );
    }

    const searchCard = SettingsCard({
      eyebrow: 'Web search',
      rowsHtml: searchRows.join(''),
      bodyHtml: searchResultHtml,
    });

    const orchestrationCard = SettingsCard({
      eyebrow: 'Build pipeline & recovery',
      rowsHtml: [
        SettingsRow({
          icon: 'layers',
          label: 'Pipeline v2 (Offline Gate & Slot Assembly)',
          description: 'Enables stack-agnostic offline esbuild validation, 4-level bounded repair, deterministic QA gates, and atomic last-green checkpoints.',
          controlHtml: Switch({
            id: 'stTogglePipelineV2',
            checked: Boolean(prefs.pipelineV2),
            ariaLabel: 'Pipeline v2',
          }),
        }),
        SettingsRow({
          icon: 'git-fork',
          label: 'Parallel sub-agents (opt-in)',
          description: 'Off by default. Sequential execution is enforced on low and medium reliability profiles; parallel requires high tier + written file contract.',
          controlHtml: Switch({
            id: 'stToggleSubAgents',
            checked: Boolean(prefs.subAgents),
            ariaLabel: 'Parallel sub-agents',
          }),
        }),
        SettingsRow({
          icon: 'shield-check',
          label: 'Auto-fix circuit breaker',
          description: 'Automatic compile/runtime recovery caps at 2 retries per prompt, then pauses and surfaces a manual Fix button so builds never get stuck looping.',
          controlHtml: `<span class="st-mono-chip">Max 2 auto-tries</span>`,
        }),
      ].join(''),
    });

    return SettingsPage({
      title: 'Agent',
      subtitle: 'Control live web search, single-agent vs. sub-agent builds, and error recovery.',
      bodyHtml: `${searchCard}${orchestrationCard}`,
    });
  }

  // ── PAGE 5: SKILLS (MASTER-DETAIL + ACTIVE/AVAILABLE GROUPS) ──

  _renderSkillsPage() {
    const allSkills = this.studio.skillManager.skills || [];
    const activeCount = allSkills.filter((s) => s.enabled).length;
    const filtered = filterSkillsList(allSkills, {
      query: this.skillListSearch,
      filter: this.skillListFilter,
    });

    const activeSkills = filtered.filter((s) => s.enabled);
    const availableSkills = filtered.filter((s) => !s.enabled);

    let selected = allSkills.find((s) => s.id === this.selectedSkillId) || activeSkills[0] || availableSkills[0] || allSkills[0];
    if (selected) this.selectedSkillId = selected.id;

    const renderGroupList = (label, list) =>
      list.length
        ? `<div class="st-md-group">
            <div class="st-md-group-label"><span>${escapeHtml(label)}</span><span class="st-md-group-count">${list.length}</span></div>
            <div class="st-md-group-items">
              ${list
                .map((s) => {
                  const isActive = s.id === selected?.id;
                  const code = escapeHtml((s.icon || s.name.slice(0, 2)).slice(0, 2).toUpperCase());
                  return `
                    <button
                      type="button"
                      class="st-md-item ${isActive ? 'active' : ''}"
                      role="option"
                      aria-selected="${isActive ? 'true' : 'false'}"
                      data-st-skill-select="${escapeHtml(s.id)}"
                    >
                      <span class="st-md-item-logo" aria-hidden="true">${code}</span>
                      <span class="st-md-item-label truncate">${escapeHtml(s.name)}</span>
                      ${s.enabled ? '<span class="st-md-status-dot" title="Active" aria-label="Active"></span>' : ''}
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>`
        : '';

    const hasSkillQuery = Boolean(String(this.skillListSearch || '').trim());
    const listItemsHtml =
      renderGroupList('Active', activeSkills) + renderGroupList('Available', availableSkills) ||
      `<div class="st-md-empty">
        <p>No matching skills</p>
        ${hasSkillQuery || this.skillListFilter !== 'all' ? '<button type="button" class="st-md-reset-btn" id="btnStResetSkillsFilters">Reset filters</button>' : ''}
      </div>`;

    const skillFiltersHtml = `
      <div class="st-md-filter-bar" role="group" aria-label="Filter skills">
        ${[
          { id: 'all', label: 'All' },
          { id: 'active', label: 'Active' },
          { id: 'available', label: 'Available' },
        ]
          .map(
            (tab) => `
          <button
            type="button"
            class="st-md-filter-btn ${this.skillListFilter === tab.id ? 'is-active' : ''}"
            data-st-skill-filter="${tab.id}"
            aria-pressed="${this.skillListFilter === tab.id ? 'true' : 'false'}"
          >${tab.label}</button>
        `
          )
          .join('')}
      </div>
    `;

    const mobileDropdownHtml = LookSelect({
      id: 'stSkillMobileSelect',
      value: selected?.id || '',
      open: this.openLookSelectId === 'stSkillMobileSelect',
      ariaLabel: 'Select skill',
      align: 'right',
      widthClass: 'st-look-select-wide',
      options: allSkills.map((s) => ({
        value: s.id,
        label: s.enabled ? `${s.name} · Active` : s.name,
      })),
    });

    const skillsDirectoryHtml = `
      <div class="st-md-mobile-picker">
        <span class="st-md-mobile-label">Skill</span>
        ${mobileDropdownHtml}
      </div>
      <aside class="st-md-rail" id="stSkillsListPane" aria-label="Skills directory">
        <div class="st-md-rail-head">
          <div class="st-search-wrap">
            <i data-lucide="search" aria-hidden="true"></i>
            <input
              type="search"
              id="stSkillsSearch"
              class="st-input st-search-input"
              placeholder="Search skills..."
              value="${escapeHtml(this.skillListSearch)}"
              autocomplete="off"
              aria-label="Search skills"
            >
            <button
              type="button"
              class="st-search-clear ${hasSkillQuery ? '' : 'hidden'}"
              id="btnStSkillsSearchClear"
              aria-label="Clear skills search"
              title="Clear search"
            >
              <i data-lucide="x"></i>
            </button>
          </div>
          ${skillFiltersHtml}
        </div>
        <div class="st-md-rail-scroll st-list-scroll" role="listbox" aria-label="Skills">
          ${listItemsHtml}
        </div>
      </aside>
    `;

    // Header actions ("Disable all" when any skills are active + "Add skill" menu)
    const disableAllBtnHtml = activeCount > 0
      ? `<button type="button" class="st-btn st-btn-ghost" id="btnStDisableAllSkills">Disable all</button>`
      : '';
    const addSkillMenuHtml = `
      <div class="st-inline-controls">
        ${disableAllBtnHtml}
        <div class="st-menu-wrap" id="stAddSkillMenuWrap">
          <button type="button" class="st-btn st-btn-secondary" id="btnStAddSkillMenu" aria-haspopup="true" aria-expanded="${this.skillAddMenuOpen ? 'true' : 'false'}">
            <i data-lucide="plus"></i>
            <span>Add skill</span>
            <i data-lucide="chevron-down"></i>
          </button>
          <div class="st-dropdown-menu" id="stAddSkillDropdown" role="menu" ${this.skillAddMenuOpen ? '' : 'hidden'}>
            <button type="button" class="st-dropdown-item" data-st-add-skill-mode="github" role="menuitem">
              <i data-lucide="github"></i>
              <span>From GitHub</span>
            </button>
            <button type="button" class="st-dropdown-item" data-st-add-skill-mode="custom" role="menuitem">
              <i data-lucide="file-plus"></i>
              <span>Custom</span>
            </button>
          </div>
        </div>
      </div>
    `;

    // Conditional GitHub or Custom panel (GitHub URL only shown after choosing "From GitHub")
    let addPanelHtml = '';
    if (this.skillAddMode === 'github') {
      const discoverHtml = this.skillGithubDiscover?.skills?.length
        ? `<div class="st-card-rows">
            ${this.skillGithubDiscover.skills
              .map(
                (sk, idx) =>
                  SettingsRow({
                    label: sk.name,
                    description: `${sk.description || ''} (${sk.path})`,
                    controlHtml: `<button type="button" class="st-btn st-btn-secondary" data-st-gh-import-idx="${idx}">Add</button>`,
                  })
              )
              .join('')}
          </div>`
        : '';

      addPanelHtml = `
        <div class="st-inline-panel" id="stGithubSkillPanel">
          <div class="st-inline-panel-head">
            <span class="st-inline-panel-title">Import from GitHub</span>
            <button type="button" class="st-icon-btn" data-st-close-skill-add aria-label="Close GitHub import" title="Close">
              <i data-lucide="x"></i>
            </button>
          </div>
          <div class="st-inline-controls">
            <input
              type="text"
              id="stGithubSkillUrl"
              class="st-input st-list-search-wrap"
              placeholder="GitHub URL or owner/repo (e.g. dietrichgebert/ponytail)"
              value="${escapeHtml(this.skillGithubUrl)}"
              autocomplete="off"
              aria-label="GitHub repository URL"
            >
            <button type="button" class="st-btn st-btn-primary" id="btnStScanGithubSkill" ${this.skillGithubScanning ? 'disabled' : ''}>
              ${this.skillGithubScanning ? 'Scanning…' : 'Scan'}
            </button>
          </div>
          ${discoverHtml}
        </div>
      `;
    } else if (this.skillAddMode === 'custom') {
      addPanelHtml = `
        <div class="st-inline-panel" id="stCustomSkillPanel">
          <div class="st-inline-panel-head">
            <span class="st-inline-panel-title">New custom skill</span>
            <button type="button" class="st-icon-btn" data-st-close-skill-add aria-label="Close custom skill form" title="Close">
              <i data-lucide="x"></i>
            </button>
          </div>
          <div class="st-inline-form-grid">
            <div class="st-field">
              <label for="stCustomSkillName">Name</label>
              <input type="text" id="stCustomSkillName" class="st-input" placeholder="e.g. Strict TypeScript">
            </div>
            <div class="st-field">
              <label for="stCustomSkillDesc">Description</label>
              <input type="text" id="stCustomSkillDesc" class="st-input" placeholder="Short summary">
            </div>
            <div class="st-field st-field-full">
              <label for="stCustomSkillPrompt">Instructions</label>
              <textarea id="stCustomSkillPrompt" class="st-textarea" rows="4" placeholder="Prompt instructions appended when enabled…"></textarea>
            </div>
          </div>
          <div class="st-inline-panel-actions">
            <button type="button" class="st-btn st-btn-ghost" data-st-close-skill-add>Cancel</button>
            <button type="button" class="st-btn st-btn-primary" id="btnStCreateCustomSkill">Add skill</button>
          </div>
        </div>
      `;
    }

    const formatSource = (s) => {
      if (!s.source) return '';
      return String(s.source).replace(/^https?:\/\/(?:www\.)?github\.com\//i, '').replace(/\/blob\/.*$/, '');
    };

    // Selected skill detail / inline editor card (no duplicate full list — master list lives in the left pane)
    const selectedSource = selected ? formatSource(selected) : '';
    const selectedTypeBadge = selected && !selected.builtin
      ? `<span class="st-skill-badge">${selected.source ? 'GitHub' : 'Custom'}</span>`
      : '';
    const selectedCard = selected
      ? SettingsCard({
          title: selected.name,
          description: selected.description || selectedSource || (selected.builtin ? 'Built-in skill' : 'Custom skill'),
          headerRightHtml: `
            <div class="st-inline-controls">
              ${selectedTypeBadge}
              ${
                !selected.builtin
                  ? `<button type="button" class="st-btn st-btn-danger-soft" data-st-delete-skill="${escapeHtml(selected.id)}">Delete</button>`
                  : ''
              }
              ${Switch({
                checked: Boolean(selected.enabled),
                ariaLabel: `Toggle ${selected.name}`,
                dataAttrs: { 'data-st-skill-toggle': selected.id },
              })}
            </div>
          `,
          bodyHtml: `
            <div class="st-field">
              ${selectedSource ? `<div class="st-skill-meta-row"><span class="st-skill-meta-label">Source</span><span class="st-mono-chip">${escapeHtml(selectedSource)}</span></div>` : ''}
              <label for="stSkillPromptEditor">Skill instructions (autosaves)</label>
              <textarea id="stSkillPromptEditor" class="st-textarea" rows="12" data-st-skill-editor="${escapeHtml(selected.id)}">${escapeHtml(selected.prompt || '')}</textarea>
              <div class="st-editor-meta">
                <span id="stSkillPromptChars">${(selected.prompt || '').length.toLocaleString()} characters</span>
                <span id="stSkillPromptTok">~${estimateTokens(selected.prompt || '').toLocaleString()} tok</span>
              </div>
            </div>
          `,
        })
      : EmptyState({
          icon: 'sparkles',
          title: 'Select a skill',
          description: 'Pick a skill from the list on the left to inspect, toggle, or edit its prompt instructions.',
        });

    const activeSummaryCard = activeSkills.length
      ? SettingsCard({
          eyebrow: 'Enabled right now',
          bodyHtml: `
            <div class="st-skill-active-chips">
              ${activeSkills
                .map(
                  (s) => `
                <button type="button" class="st-skill-chip ${s.id === selected?.id ? 'is-selected' : ''}" data-st-skill-select="${escapeHtml(s.id)}">
                  <span class="st-runtime-dot is-ready" aria-hidden="true"></span>
                  <span>${escapeHtml(s.name)}</span>
                </button>
              `
                )
                .join('')}
            </div>
          `,
        })
      : '';

    const contentHtml = SettingsPage({
      title: 'Skills',
      subtitle: activeCount > 0
        ? `${activeCount} of ${allSkills.length} active · Appended to build prompts when enabled.`
        : `${allSkills.length} available · Select a skill to edit or enable it.`,
      headerActionHtml: addSkillMenuHtml,
      bodyHtml: `
        <div class="st-md-grid">
          ${skillsDirectoryHtml}
          <div class="st-md-detail">
            ${addPanelHtml}
            ${selectedCard}
            ${activeSummaryCard}
          </div>
        </div>
      `,
    });

    return { listPaneHtml: '', contentHtml };
  }

  // ── PAGE 6: SYSTEM INSTRUCTIONS ──

  _renderSystemInstructionsPage() {
    const baseText = this.studio.skillManager.baseInstructions || '';
    const activeProj = this.studio._getActiveProject();
    const projText = activeProj?.customInstructions || '';

    const baseCard = SettingsCard({
      title: 'Global base instructions',
      description: 'Sent on every build turn alongside active skills. Changes autosave.',
      headerRightHtml: `
        <button type="button" class="st-btn st-btn-ghost" id="btnStResetSystemBase">Reset to default</button>
      `,
      bodyHtml: `
        <textarea
          id="stSystemBaseTextarea"
          class="st-textarea"
          rows="14"
          aria-label="Global base system instructions"
        >${escapeHtml(baseText)}</textarea>
        <div class="st-editor-meta">
          <span id="stSystemBaseChars">${baseText.length.toLocaleString()} characters</span>
          <span id="stSystemBaseTok">~${estimateTokens(baseText).toLocaleString()} tok</span>
        </div>
      `,
    });

    const projectCard = activeProj
      ? SettingsCard({
          title: `Project instructions · ${activeProj.name}`,
          description: 'Applies only to the currently open project.',
          bodyHtml: `
            <textarea
              id="stProjectInstructionsTextarea"
              class="st-textarea"
              rows="5"
              placeholder="e.g. Use Playfair Display headings, dark slate surfaces, and Tailwind grids…"
              aria-label="Project custom instructions"
            >${escapeHtml(projText)}</textarea>
            <div class="st-editor-meta">
              <span id="stProjectChars">${projText.length.toLocaleString()} characters</span>
              <span id="stProjectTok">~${estimateTokens(projText).toLocaleString()} tok</span>
            </div>
          `,
        })
      : '';

    return SettingsPage({
      title: 'System instructions',
      subtitle: 'Base prompt guidelines sent to your configured model.',
      bodyHtml: `${baseCard}${projectCard}`,
    });
  }

  // ── PAGE 7: GENERAL ──

  _renderGeneralPage() {
    const card = SettingsCard({
      title: 'Studio behavior',
      rowsHtml: [
        SettingsRow({
          icon: 'clipboard-list',
          label: 'Plan mode by default',
          description: 'Generate an editable implementation plan before writing code.',
          controlHtml: Switch({
            id: 'stTogglePlanMode',
            checked: Boolean(this.studio.agentPrefs?.planMode),
            ariaLabel: 'Plan mode by default',
          }),
        }),
        SettingsRow({
          icon: 'panel-left',
          label: 'Collapsed dashboard sidebar',
          description: 'Keep the left navigation sidebar tucked away on wide screens.',
          controlHtml: Switch({
            id: 'stToggleSidebarCollapsed',
            checked: Boolean(this.studio.layoutPrefs?.homeSidebarCollapsed),
            ariaLabel: 'Collapsed dashboard sidebar',
          }),
        }),
      ].join(''),
    });

    return SettingsPage({
      title: 'General',
      subtitle: 'Default workspace preferences.',
      bodyHtml: card,
    });
  }

  // ── PAGE 8: APPEARANCE ──

  _renderAppearancePage() {
    const theme = document.documentElement.getAttribute('data-theme') || safeStorageGet(STORAGE_KEYS.THEME, 'light');
    const isDark = theme === 'dark';
    const card = SettingsCard({
      eyebrow: 'Theme',
      rowsHtml: [
        `
        <div class="st-theme-picker-wrap">
          <div class="st-theme-grid" role="radiogroup" aria-label="Theme preset">
            <button type="button" class="st-theme-card ${!isDark ? 'is-selected' : ''}" data-settings-theme-choice="light" role="radio" aria-checked="${!isDark ? 'true' : 'false'}">
              <span class="st-theme-preview st-theme-preview-light" aria-hidden="true">
                <span class="st-tp-bar">
                  <span class="st-tp-dot st-tp-dot-red"></span>
                  <span class="st-tp-dot st-tp-dot-blue"></span>
                </span>
                <span class="st-tp-body">
                  <span class="st-tp-line st-tp-line-navy"></span>
                  <span class="st-tp-pill st-tp-pill-red"></span>
                </span>
              </span>
              <span class="st-theme-meta-row">
                <span class="st-theme-meta">
                  <strong>Octopus Light</strong>
                  <small>Crisp white, navy &amp; coral-red</small>
                </span>
                <span class="st-theme-check" aria-hidden="true"><i data-lucide="check"></i></span>
              </span>
            </button>
            <button type="button" class="st-theme-card ${isDark ? 'is-selected' : ''}" data-settings-theme-choice="dark" role="radio" aria-checked="${isDark ? 'true' : 'false'}">
              <span class="st-theme-preview st-theme-preview-dark" aria-hidden="true">
                <span class="st-tp-bar">
                  <span class="st-tp-dot st-tp-dot-amber"></span>
                  <span class="st-tp-dot st-tp-dot-muted"></span>
                </span>
                <span class="st-tp-body">
                  <span class="st-tp-line st-tp-line-light"></span>
                  <span class="st-tp-pill st-tp-pill-cta"></span>
                </span>
              </span>
              <span class="st-theme-meta-row">
                <span class="st-theme-meta">
                  <strong>Classic Dark</strong>
                  <small>Obsidian zinc &amp; calm contrast</small>
                </span>
                <span class="st-theme-check" aria-hidden="true"><i data-lucide="check"></i></span>
              </span>
            </button>
          </div>
        </div>
        `,
        SettingsRow({
          icon: 'sun-moon',
          label: 'Color mode',
          description: 'Switch instantly between Octopus Light and Classic Dark across all studio views.',
          controlHtml: `
            <div class="st-pill-seg-group" id="stThemeSegment" role="group" aria-label="Color mode">
              <button
                type="button"
                class="st-pill-seg-btn ${!isDark ? 'is-active' : ''}"
                data-settings-theme-choice="light"
                aria-pressed="${!isDark ? 'true' : 'false'}"
              >Octopus Light</button>
              <button
                type="button"
                class="st-pill-seg-btn ${isDark ? 'is-active' : ''}"
                data-settings-theme-choice="dark"
                aria-pressed="${isDark ? 'true' : 'false'}"
              >Classic Dark</button>
            </div>
          `,
        }),
      ].join(''),
    });

    const activeSpeed = normalizeMotionSpeed(
      this.studio?.getMotionSpeed?.() || safeStorageGet(STORAGE_KEYS.MOTION_SPEED, getSavedMotionSpeed())
    );
    const osReduced = osPrefersReducedMotion();
    const speedOptions = [
      { id: 'snappy', label: 'Snappy' },
      { id: 'balanced', label: 'Balanced' },
      { id: 'expressive', label: 'Expressive' },
      { id: 'reduced', label: 'Reduced' },
    ];
    const speedDescriptions = {
      snappy: 'Crisp 0.7× springs tuned for rapid keyboard-first editing.',
      balanced: 'Default tactile springs and subtle morphs across every studio surface.',
      expressive: 'Livelier 1.35× spring settle and fluid layout morphs.',
      reduced: 'Disables spatial springs and falls back to instant or gentle fades.',
    };

    const motionCard = SettingsCard({
      eyebrow: 'Motion & feel',
      rowsHtml: [
        SettingsRow({
          icon: 'gauge',
          label: 'Motion speed',
          description: osReduced
            ? 'System Reduce Motion is enabled in your OS — spatial animations are automatically paused.'
            : (speedDescriptions[activeSpeed] || speedDescriptions.balanced),
          controlHtml: `
            <div class="st-pill-seg-group st-motion-seg" id="stMotionSpeedSegment" role="group" aria-label="Motion speed">
              ${speedOptions
                .map(
                  (opt) => `
                    <button
                      type="button"
                      class="st-pill-seg-btn ${activeSpeed === opt.id ? 'is-active' : ''}"
                      data-settings-motion-speed="${opt.id}"
                      aria-pressed="${activeSpeed === opt.id ? 'true' : 'false'}"
                    >${opt.label}</button>
                  `
                )
                .join('')}
            </div>
          `,
        }),
        SettingsRow({
          icon: 'sparkles',
          label: 'Interactive feel preview',
          description: 'Click to feel the current tactile spring compression and in-place button morph.',
          controlHtml: `
            <button
              type="button"
              class="st-motion-preview-btn"
              id="btnStMotionPreview"
              data-morph-state="idle"
            >
              <span class="st-motion-preview-face st-motion-face-idle">
                <i data-lucide="play"></i>
                <span>Try tactile morph</span>
              </span>
              <span class="st-motion-preview-face st-motion-face-busy" aria-hidden="true">
                <i data-lucide="loader-2" class="st-spin-icon"></i>
                <span>Settling…</span>
              </span>
              <span class="st-motion-preview-face st-motion-face-done" aria-hidden="true">
                <i data-lucide="check"></i>
                <span>Morph ready</span>
              </span>
            </button>
          `,
        }),
      ].join(''),
    });

    return SettingsPage({
      title: 'Appearance',
      subtitle: 'Customize WebForge interface theme and tactile motion speed.',
      bodyHtml: [card, motionCard].join(''),
    });
  }

  // ── PAGE 9: KEYBOARD SHORTCUTS ──

  _renderKeyboardShortcutsPage() {
    const renderKeycaps = (keysStr) => {
      const tokens = parseShortcutKeys(keysStr);
      return `<span class="st-kbd-group">${tokens.map((t) => `<kbd class="st-kbd">${escapeHtml(t)}</kbd>`).join('')}</span>`;
    };

    const rowsHtml = KEYBOARD_SHORTCUTS_LIST.map((sc) =>
      SettingsRow({
        icon: sc.id === 'command-palette' ? 'command' : 'keyboard',
        label: sc.label,
        description: sc.description,
        controlHtml:
          sc.id === 'command-palette'
            ? `<div class="st-inline-controls">
                <button type="button" class="st-btn st-btn-secondary" id="btnStLaunchCommandPalette">Open</button>
                ${renderKeycaps(sc.keys)}
              </div>`
            : renderKeycaps(sc.keys),
      })
    ).join('');

    const card = SettingsCard({
      eyebrow: 'Shortcuts',
      rowsHtml,
    });

    return SettingsPage({
      title: 'Keyboard shortcuts',
      subtitle: 'Navigate WebForge and launch actions without leaving the keyboard.',
      bodyHtml: card,
    });
  }

  // ── PAGE 10: DATA ──

  _renderDataPage() {
    let approxKb = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('wf_')) {
          approxKb += ((localStorage.getItem(k) || '').length * 2) / 1024;
        }
      }
    } catch {}

    const projectCount = this.studio.projectsList?.length || 0;

    const card = SettingsCard({
      eyebrow: 'Local storage',
      rowsHtml: [
        SettingsRow({
          icon: 'hard-drive',
          label: 'Browser storage used',
          description: `${projectCount} project${projectCount === 1 ? '' : 's'} stored locally in this browser.`,
          controlHtml: `<span class="st-mono-chip">${approxKb.toFixed(1)} KB</span>`,
        }),
        SettingsRow({
          icon: 'download',
          label: 'Export backup',
          description: 'Download all projects, skills, and non-secret settings as JSON.',
          controlHtml: `<button type="button" class="st-btn st-btn-secondary" id="btnStExportData">Export JSON</button>`,
        }),
        SettingsRow({
          icon: 'trash-2',
          label: 'Clear cached thumbnails',
          description: 'Reclaim local storage space without deleting projects.',
          controlHtml: `<button type="button" class="st-btn st-btn-secondary" id="btnStClearThumbs">Clear cache</button>`,
        }),
        SettingsRow({
          icon: 'rotate-ccw',
          label: 'Reset system instructions',
          description: 'Restore default global prompt instructions.',
          controlHtml: `<button type="button" class="st-btn st-btn-danger-soft" id="btnStDataResetBase">Reset</button>`,
        }),
      ].join(''),
    });

    return SettingsPage({
      title: 'Data',
      subtitle: 'Manage local browser data and backups.',
      bodyHtml: card,
    });
  }

  // ── PAGE 11: ABOUT & FEEDBACK ──

  _renderAboutPage() {
    const brandBannerRow = `
      <div class="st-row st-about-brand-row">
        <div class="st-about-brand-left">
          <img
            src="/assets/brand/webforge-logo.jpg"
            alt="WebForge"
            class="st-about-brand-img"
            width="36"
            height="36"
            referrerpolicy="no-referrer"
          >
          <div class="st-row-copy">
            <span class="st-row-label">WebForge Studio</span>
            <p class="st-row-desc">Local-first AI website builder and component studio.</p>
          </div>
        </div>
        <span class="st-mono-chip">v1.0.0</span>
      </div>
    `;

    const card = SettingsCard({
      eyebrow: 'Application',
      rowsHtml: [
        brandBannerRow,
        SettingsRow({
          icon: 'shield-check',
          label: 'Local-first privacy',
          description: 'API keys, projects, and skills remain in your browser storage.',
          controlHtml: `<span class="st-mono-chip">Client-side</span>`,
        }),
        SettingsRow({
          icon: 'cpu',
          label: 'Active provider',
          description: 'Current default build provider and model.',
          controlHtml: `<span class="st-mono-chip">${escapeHtml(this.studio.provider.preset.name)}</span>`,
        }),
      ].join(''),
    });

    return SettingsPage({
      title: 'About & feedback',
      subtitle: 'Application details and environment info.',
      bodyHtml: card,
    });
  }

  // ── EVENT BINDING (SPLIT INTO PERSISTENT NAV + PARTIAL BODY FOR ZERO FLICKER) ──

  _bindNavEvents() {
    const root = this.container;
    if (!root) return;

    root.querySelector('#btnSettingsBack')?.addEventListener('click', () => this.close());
    root.querySelector('[data-st-mobile-back]')?.addEventListener('click', () => {
      this.mobileNavOpen = true;
      this.render({ updateNav: false });
    });

    root.querySelector('#stNavSearch')?.addEventListener('input', (e) => {
      this.navSearch = e.target.value;
      this.render({ updateNav: true });
    });
    root.querySelector('#btnStNavSearchClear')?.addEventListener('click', () => {
      this.navSearch = '';
      this.render({ updateNav: true });
      root.querySelector('#stNavSearch')?.focus();
    });
    root.querySelectorAll('[data-st-nav]').forEach((btn) => {
      btn.addEventListener('click', () => this.navigate(btn.dataset.stNav));
    });
  }

  _bindBodyEvents() {
    const root = this.container;
    if (!root) return;

    // Shared corporate LookSelect popover triggers & options
    root.querySelectorAll('[data-st-look-select-trigger]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.dataset.stLookSelectTrigger;
        this.openLookSelectId = this.openLookSelectId === id ? null : id;
        this.skillAddMenuOpen = false;
        this.render();
      });
    });
    root.querySelectorAll('[data-st-look-select-option]').forEach((optBtn) => {
      optBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const selectId = optBtn.dataset.stLookSelectOption;
        const val = optBtn.dataset.value || '';
        this.openLookSelectId = null;
        if (selectId === 'stSearchProvider') {
          this.studio.agentPrefs.searchProvider = val || 'free';
          this.webSearchResult = null;
          this.studio._saveAgentPrefs();
          this.render();
        } else if (selectId === 'stSkillMobileSelect') {
          this.selectedSkillId = val;
          this.render({ animateDetail: true });
        }
      });
    });

    // SecretInput show/hide toggle
    root.querySelectorAll('[data-st-secret-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wrap = btn.closest('[data-st-secret-wrap]');
        const input = wrap?.querySelector('input');
        if (!input) return;
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.setAttribute('aria-label', show ? 'Hide API key' : 'Show API key');
        btn.setAttribute('title', show ? 'Hide API key' : 'Show API key');
        btn.innerHTML = `<i data-lucide="${show ? 'eye-off' : 'eye'}"></i>`;
        this.studio._safeCreateIcons(btn);
      });
    });

    // ── Model Provider page bindings ──
    root.querySelector('#stProviderSearch')?.addEventListener('input', (e) => {
      this.providerListSearch = e.target.value;
      this.render();
    });
    root.querySelector('#btnStProviderFilter')?.addEventListener('click', () => {
      const order = ['all', 'enabled', 'local', 'cloud'];
      this.providerListFilter = order[(order.indexOf(this.providerListFilter) + 1) % order.length];
      this.render();
    });
    root.querySelectorAll('[data-st-provider]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextId = btn.dataset.stProvider;
        const changed = nextId !== this.selectedProviderId;
        this.selectedProviderId = nextId;
        this.showProviderGearPanel = false;
        this.showAddModelForm = false;
        this.editingModelId = null;
        this.render({ animateDetail: changed });
      });
    });
    root.querySelector('#stProviderMobileSelect')?.addEventListener('change', (e) => {
      this.selectedProviderId = e.target.value;
      this.showProviderGearPanel = false;
      this.showAddModelForm = false;
      this.editingModelId = null;
      this.render({ animateDetail: true });
    });
    root.querySelectorAll('[data-st-toggle-add-provider]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.showAddProviderForm = !this.showAddProviderForm;
        this.render();
      });
    });
    root.querySelectorAll('[data-st-close-add-provider]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.showAddProviderForm = false;
        this.render();
      });
    });
    root.querySelector('#btnStCreateProvider')?.addEventListener('click', () => {
      const name = root.querySelector('#stNewProviderName')?.value?.trim();
      const baseUrl = root.querySelector('#stNewProviderUrl')?.value?.trim();
      const apiKey = root.querySelector('#stNewProviderKey')?.value?.trim() || '';
      const protocol = root.querySelector('#stNewProviderProtocol')?.value || 'openai-chat';
      if (!name || !baseUrl) {
        this.studio.showToast('Provider name and API host are required', true);
        return;
      }
      const created = this.studio.provider.addCustomProvider({ name, baseUrl, apiKey, protocol });
      this.selectedProviderId = created.id;
      this.showAddProviderForm = false;
      this.studio._updateHomeStatusStrip();
      this.render({ animateDetail: true });
    });

    root.querySelectorAll('[data-st-protocol]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const proto = btn.dataset.stProtocol;
        this.studio.provider.updateProvider(this.selectedProviderId, { protocol: proto });
        this.render();
      });
    });
    root.querySelectorAll('[data-st-endpoint-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const url = btn.dataset.stEndpointPreset || '';
        this.studio.provider.updateProvider(this.selectedProviderId, { baseUrl: url });
        this.render();
      });
    });
    root.querySelector('#stProviderProxyMode')?.addEventListener('change', (e) => {
      this.studio.provider.updateProvider(this.selectedProviderId, { useProxy: e.target.value });
    });

    root.querySelectorAll('[data-st-toggle-provider-gear]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.showProviderGearPanel = !this.showProviderGearPanel;
        this.render();
      });
    });
    root.querySelector('#stEditProviderName')?.addEventListener('input', (e) => {
      this.studio.provider.updateProvider(this.selectedProviderId, { name: e.target.value });
      this.studio._updateHomeStatusStrip();
    });
    root.querySelector('#btnStDeleteProvider')?.addEventListener('click', async () => {
      const cfg = this.studio.provider.getProviderConfig(this.selectedProviderId);
      if (!cfg?.custom) return;
      const ok = await this.studio.openAppPromptModal({
        title: 'Delete provider',
        message: `Remove "${cfg.name}" and its synced models?`,
        confirmText: 'Delete',
        danger: true,
      });
      if (ok && this.studio.provider.deleteCustomProvider(cfg.id)) {
        this.selectedProviderId = this.studio.provider.type || 'strata';
        this.showProviderGearPanel = false;
        this.studio._updateHomeStatusStrip();
        this.render({ animateDetail: true });
      }
    });

    root.querySelector('#stProviderEnableSwitch')?.addEventListener('change', (e) => {
      this.studio.provider.updateProvider(this.selectedProviderId, { enabled: e.target.checked });
      if (e.target.checked) {
        this.studio.provider.activateProvider(this.selectedProviderId);
      }
      this.studio._updateHomeStatusStrip();
      this.render();
    });
    root.querySelector('#stProviderApiKey')?.addEventListener('input', (e) => {
      const nextVal = e.target.value.trim();
      const wasSim = this.studio.provider.isSimulationActive(this.selectedProviderId);
      this.studio.provider.updateProvider(this.selectedProviderId, { apiKey: nextVal });
      if (isSimulationKey(nextVal) && !wasSim) {
        this.studio.provider.enableSimulationMode(this.selectedProviderId).then(() => {
          this.studio._populateModelSelect?.();
          this.studio._updateConnectionStatus();
          this.studio._updateHomeStatusStrip();
          this.studio._syncComposerConnectCard?.();
          this.render();
        });
      }
    });
    root.querySelector('#btnStUseSimKey')?.addEventListener('click', async () => {
      await this.studio.provider.enableSimulationMode(this.selectedProviderId);
      this.studio._populateModelSelect?.();
      this.studio._updateConnectionStatus();
      this.studio._updateHomeStatusStrip();
      this.studio._syncComposerConnectCard?.();
      this.studio.showPromiseToast?.({ message: 'Local LLM Simulation Key active', tone: 'success' });
      this.render();
    });
    root.querySelector('#btnStClearSimKey')?.addEventListener('click', () => {
      this.studio.provider.updateProvider(this.selectedProviderId, { apiKey: '' });
      this.studio._updateConnectionStatus();
      this.studio._updateHomeStatusStrip();
      this.studio._syncComposerConnectCard?.();
      this.render();
    });
    root.querySelectorAll('[data-st-sim-scenario]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scenario = btn.getAttribute('data-st-sim-scenario') || 'clean';
        this.studio.provider.setSimulationScenario(scenario);
        this.render();
      });
    });
    root.querySelector('#stProviderBaseUrl')?.addEventListener('input', (e) => {
      this.studio.provider.updateProvider(this.selectedProviderId, { baseUrl: e.target.value.trim() });
    });
    root.querySelector('#stProviderBaseUrl')?.addEventListener('change', (e) => {
      this.studio.provider.updateProvider(this.selectedProviderId, { baseUrl: e.target.value.trim() });
      this.render();
    });
    root.querySelector('#btnStResetHost')?.addEventListener('click', () => {
      this.studio.provider.updateProvider(this.selectedProviderId, { baseUrl: '' });
      this.render();
    });

    root.querySelector('#btnStCheckProvider')?.addEventListener('click', async () => {
      const id = this.selectedProviderId;
      this.checkingProviderId = id;
      this.render();
      const res = await this.studio.provider.testConnectionForProvider(id);
      this.checkingProviderId = null;
      if (!res.ok) {
        this.studio.showToast(res.error || 'Connection check failed', true);
      } else {
        this.studio._populateModelSelect?.();
        this.studio._updateConnectionStatus();
        this.studio._updateHomeStatusStrip();
        this.studio._syncComposerConnectCard?.();
      }
      this.render();
    });

    root.querySelectorAll('[data-st-sync-models]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = this.selectedProviderId;
        this.syncingProviderId = id;
        this.render();
        try {
          await this.studio.provider.fetchModelsForProvider(id);
          this.studio._updateConnectionStatus();
          this.studio._updateHomeStatusStrip();
        } catch (err) {
          this.studio.showToast(err?.message || 'Failed to sync models', true);
        } finally {
          this.syncingProviderId = null;
          this.render();
        }
      });
    });

    root.querySelector('#btnStModelSearchToggle')?.addEventListener('click', () => {
      this.modelSearchOpen = !this.modelSearchOpen;
      this.render();
      if (this.modelSearchOpen) root.querySelector('#stModelSearchInput')?.focus();
    });
    root.querySelector('#btnStModelFilterCycle')?.addEventListener('click', () => {
      const order = ['all', 'free', 'vision', 'reasoning'];
      const next = order[(order.indexOf(this.modelFilter) + 1) % order.length];
      this.modelFilter = next;
      this.render();
    });
    root.querySelector('#stModelSearchInput')?.addEventListener('input', (e) => {
      this.modelSearch = e.target.value;
      this.render();
    });
    root.querySelector('#stModelFilterSelect')?.addEventListener('change', (e) => {
      this.modelFilter = e.target.value;
      this.render();
    });
    root.querySelector('#btnStToggleAddModel')?.addEventListener('click', () => {
      this.showAddModelForm = !this.showAddModelForm;
      this.render();
    });
    root.querySelectorAll('[data-st-close-add-model]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.showAddModelForm = false;
        this.render();
      });
    });
    root.querySelector('#btnStSaveManualModel')?.addEventListener('click', () => {
      const id = root.querySelector('#stManualModelId')?.value?.trim();
      const name = root.querySelector('#stManualModelName')?.value?.trim();
      const ctx = parseInt(root.querySelector('#stManualModelCtx')?.value || '32768', 10);
      if (!id) {
        this.studio.showToast('Model ID is required', true);
        return;
      }
      this.studio.provider.addManualModel(this.selectedProviderId, { id, name: name || id, contextLength: ctx });
      this.showAddModelForm = false;
      this.studio._updateHomeStatusStrip();
      this.render();
    });
    root.querySelectorAll('[data-st-toggle-family]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.stToggleFamily;
        if (this.collapsedFamilies.has(key)) this.collapsedFamilies.delete(key);
        else this.collapsedFamilies.add(key);
        this.render();
      });
    });
    root.querySelectorAll('[data-st-edit-model]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.stEditModel;
        this.editingModelId = this.editingModelId === id ? null : id;
        this.render();
      });
    });
    root.querySelector('#stEditModelName')?.addEventListener('input', (e) => {
      if (this.editingModelId) {
        this.studio.provider.updateModelSettings(this.selectedProviderId, this.editingModelId, { name: e.target.value });
      }
    });
    root.querySelector('#stEditModelCtx')?.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      if (this.editingModelId && Number.isFinite(val) && val >= 2048) {
        this.studio.provider.updateModelSettings(this.selectedProviderId, this.editingModelId, { contextLength: val });
        this.studio._updateContextBudgetMeter();
      }
    });
    root.querySelectorAll('[data-st-remove-model]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.stRemoveModel;
        if (this.studio.provider.removeModel(this.selectedProviderId, id)) {
          if (this.editingModelId === id) this.editingModelId = null;
          this.studio._updateHomeStatusStrip();
          this.render();
        }
      });
    });

    // ── Default Models & Generation bindings ──
    root.querySelectorAll('[data-st-role-model]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const role = sel.dataset.stRoleModel;
        const opt = sel.selectedOptions[0];
        const providerId = opt?.dataset?.providerId || null;
        this.studio.provider.setRoleModel(role, e.target.value, providerId);
        this.studio._updateHomeStatusStrip();
        this.studio._updateContextBudgetMeter();
      });
    });
    root.querySelector('#stGenTemp')?.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      if (Number.isFinite(val)) this.studio.provider.configure({ temperature: val });
    });
    root.querySelector('#stGenTopP')?.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      if (Number.isFinite(val)) this.studio.provider.configure({ topP: val });
    });
    root.querySelector('#stGenMaxTokens')?.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      if (Number.isFinite(val) && val > 0) this.studio.provider.configure({ maxTokens: val });
    });
    root.querySelector('#stGenReliabilityTier')?.addEventListener('change', (e) => {
      this.studio.provider.configure({ reliabilityTier: e.target.value || 'auto' });
      this.render({ animatePage: false });
    });
    root.querySelector('#stGenThinkingSlider')?.addEventListener('input', (e) => {
      const level = thinkingLevelFromSliderIndex(e.target.value);
      this.studio.provider.configure({ thinkingBudget: level, disableThinking: level === 'off' });
      this.render({ animatePage: false });
    });
    root.querySelectorAll('[data-st-thinking-level]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const level = btn.dataset.stThinkingLevel || 'auto';
        this.studio.provider.configure({ thinkingBudget: level, disableThinking: level === 'off' });
        this.render({ animatePage: false });
      });
    });
    root.querySelector('#stGenDisableThinking')?.addEventListener('change', (e) => {
      const off = Boolean(e.target.checked);
      this.studio.provider.configure({
        disableThinking: off,
        thinkingBudget: off ? 'off' : (this.studio.provider.thinkingBudget === 'off' ? 'auto' : this.studio.provider.thinkingBudget),
      });
      this.render({ animatePage: false });
    });
    root.querySelectorAll('[data-st-context-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const presetId = btn.dataset.stContextPreset;
        if (presetId === 'auto') {
          this.studio.provider.configure({ contextBudgetMode: CONTEXT_BUDGET_MODES.AUTO, customContextWindow: null });
        } else if (presetId === 'custom') {
          const seed = this.studio.provider.customContextWindow || this.studio.provider.contextWindow || 65536;
          this.studio.provider.configure({ contextBudgetMode: CONTEXT_BUDGET_MODES.CUSTOM, customContextWindow: seed });
        } else {
          const tokens = parseInt(btn.dataset.stContextTokens, 10);
          if (Number.isFinite(tokens) && tokens >= 2048) {
            this.studio.provider.configure({
              contextBudgetMode: CONTEXT_BUDGET_MODES.PRESET,
              customContextWindow: tokens,
              contextWindow: tokens,
            });
          }
        }
        this.studio._updateContextBudgetMeter();
        this.studio._updateHomeStatusStrip();
        this.render({ animatePage: false });
      });
    });
    root.querySelector('#stGenContextWindow')?.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      if (Number.isFinite(val) && val >= 2048) {
        this.studio.provider.configure({
          contextBudgetMode: CONTEXT_BUDGET_MODES.CUSTOM,
          customContextWindow: val,
          contextWindow: val,
        });
        const descEl = root.querySelector('#stGenContextRow .st-row-desc');
        if (descEl && typeof this.studio.provider.getEffectiveContextBudget === 'function') {
          const eff = this.studio.provider.getEffectiveContextBudget();
          descEl.textContent = `Active limit: ${eff.label}. Defaults to provider-reported window or Auto.`;
        }
        this.studio._updateContextBudgetMeter();
        this.studio._updateHomeStatusStrip();
      }
    });

    // ── Local Models bindings ──
    root.querySelectorAll('[data-st-open-provider]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedProviderId = btn.dataset.stOpenProvider;
        this.navigate('model-provider');
      });
    });

    // ── Agent bindings ──
    root.querySelector('#stTogglePipelineV2')?.addEventListener('change', (e) => {
      this.studio.agentPrefs.pipelineV2 = Boolean(e.target.checked);
      this.studio._saveAgentPrefs();
      this.studio.showToast(
        this.studio.agentPrefs.pipelineV2
          ? 'Pipeline v2 enabled (offline gate & atomic checkpoints)'
          : 'Pipeline v2 disabled (classic v1 pipeline)'
      );
    });
    root.querySelector('#stToggleSubAgents')?.addEventListener('change', (e) => {
      this.studio.agentPrefs.subAgents = e.target.checked;
      this.studio._saveAgentPrefs();
      this.studio._syncAgentPrefsUI();
    });
    root.querySelector('#stToggleWebSearch')?.addEventListener('change', (e) => {
      this.studio.agentPrefs.webSearch = e.target.checked;
      this.studio._saveAgentPrefs();
      this.studio._syncAgentPrefsUI();
    });
    root.querySelector('#stSearchProvider')?.addEventListener('change', (e) => {
      this.studio.agentPrefs.searchProvider = e.target.value || 'free';
      this.webSearchResult = null;
      this.studio._saveAgentPrefs();
      this.render();
    });
    root.querySelector('#stSearchApiKey')?.addEventListener('input', (e) => {
      this.studio.agentPrefs.searchApiKey = e.target.value.trim();
      this.studio._saveAgentPrefs();
    });
    root.querySelector('#btnStTestWebSearch')?.addEventListener('click', async () => {
      this.webSearchTesting = true;
      this.render();
      try {
        const res = await performWebSearch('React 19 Tailwind CSS release notes', {
          limit: 4,
          provider: this.studio.agentPrefs.searchProvider || 'free',
          apiKey: this.studio.agentPrefs.searchApiKey || '',
        });
        this.webSearchResult = {
          summary: res.results?.length
            ? `Connected via ${res.engine} (${res.elapsedMs}ms · ${res.results.length} results)`
            : (res.error || 'No results returned.'),
          items: (res.results || []).slice(0, 4),
        };
      } catch (err) {
        this.webSearchResult = {
          summary: err?.message || 'Web search test failed',
          items: [],
        };
        this.studio.showToast(err?.message || 'Web search test failed', true);
      } finally {
        this.webSearchTesting = false;
        this.render();
      }
    });

    // ── Skills bindings ──
    root.querySelector('#stSkillsSearch')?.addEventListener('input', (e) => {
      this.skillListSearch = e.target.value;
      this.render();
    });
    root.querySelector('#btnStSkillsSearchClear')?.addEventListener('click', () => {
      this.skillListSearch = '';
      this.render();
      root.querySelector('#stSkillsSearch')?.focus();
    });
    root.querySelector('#btnStResetSkillsFilters')?.addEventListener('click', () => {
      this.skillListSearch = '';
      this.skillListFilter = 'all';
      this.render();
    });
    root.querySelectorAll('[data-st-skill-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextFilter = btn.dataset.stSkillFilter || 'all';
        if (this.skillListFilter !== nextFilter) {
          this.skillListFilter = nextFilter;
          this.render();
        }
      });
    });
    root.querySelectorAll('[data-st-skill-select]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextId = btn.dataset.stSkillSelect;
        const changed = nextId !== this.selectedSkillId;
        this.selectedSkillId = nextId;
        this.render({ animateDetail: changed });
      });
    });
    root.querySelectorAll('[data-st-skill-row]').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('.st-switch')) return;
        const nextId = row.dataset.stSkillRow;
        const changed = nextId !== this.selectedSkillId;
        this.selectedSkillId = nextId;
        this.render({ animateDetail: changed });
      });
    });
    root.querySelectorAll('[data-st-skill-toggle]').forEach((cb) => {
      cb.addEventListener('change', () => {
        this.studio.skillManager.toggle(cb.dataset.stSkillToggle);
        this.studio._renderSkillsIndicator();
        this.studio._updateContextBudgetMeter();
        this.render();
      });
    });
    root.querySelector('[data-st-skill-editor]')?.addEventListener('input', (e) => {
      const id = e.target.dataset.stSkillEditor;
      const val = e.target.value;
      this.studio.skillManager.updateSkill(id, { prompt: val });
      const chars = root.querySelector('#stSkillPromptChars');
      const toks = root.querySelector('#stSkillPromptTok');
      if (chars) chars.textContent = `${val.length.toLocaleString()} characters`;
      if (toks) toks.textContent = `~${estimateTokens(val).toLocaleString()} tok`;
      this.studio._updateContextBudgetMeter();
    });
    root.querySelector('[data-st-delete-skill]')?.addEventListener('click', async (e) => {
      const id = e.currentTarget.dataset.stDeleteSkill;
      const sk = this.studio.skillManager.skills.find((x) => x.id === id);
      if (!sk) return;
      const ok = await this.studio.openAppPromptModal({
        title: 'Delete skill',
        message: `Remove custom skill "${sk.name}"?`,
        confirmText: 'Delete',
        danger: true,
      });
      if (ok && this.studio.skillManager.delete(id)) {
        this.selectedSkillId = this.studio.skillManager.skills[0]?.id || null;
        this.studio._renderSkillsIndicator();
        this.render();
      }
    });
    root.querySelector('#btnStDisableAllSkills')?.addEventListener('click', () => {
      this.studio.skillManager.disableAll();
      this.studio._renderSkillsIndicator();
      this.studio._updateContextBudgetMeter();
      this.studio.showToast('All skills disabled');
      this.render();
    });
    root.querySelector('#btnStAddSkillMenu')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.skillAddMenuOpen = !this.skillAddMenuOpen;
      this.render();
    });
    root.querySelectorAll('[data-st-add-skill-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.skillAddMode = btn.dataset.stAddSkillMode;
        this.skillAddMenuOpen = false;
        this.skillGithubDiscover = null;
        this.render();
      });
    });
    root.querySelectorAll('[data-st-close-skill-add]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.skillAddMode = null;
        this.skillGithubDiscover = null;
        this.render();
      });
    });
    root.querySelector('#stGithubSkillUrl')?.addEventListener('input', (e) => {
      this.skillGithubUrl = e.target.value;
    });
    root.querySelector('#btnStScanGithubSkill')?.addEventListener('click', async () => {
      const url = (this.skillGithubUrl || '').trim();
      if (!url) {
        this.studio.showToast('Paste a GitHub repo URL or owner/repo', true);
        return;
      }
      this.skillGithubScanning = true;
      this.render();
      try {
        const { imported, discovered } = await this.studio.skillManager.importFromGitHub(url);
        if (imported.length === 1) {
          this.selectedSkillId = imported[0].id;
          this.skillAddMode = null;
          this.skillGithubUrl = '';
          this.skillGithubDiscover = null;
          this.studio._renderSkillsIndicator();
        } else if (discovered?.skills?.length) {
          this.skillGithubDiscover = discovered;
        }
      } catch (err) {
        this.studio.showToast(err?.message || 'GitHub skill scan failed', true);
      } finally {
        this.skillGithubScanning = false;
        this.render();
      }
    });
    root.querySelectorAll('[data-st-gh-import-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = this.skillGithubDiscover?.skills?.[Number(btn.dataset.stGhImportIdx)];
        if (!item) return;
        const { skill } = this.studio.skillManager.importDiscoveredSkill(item);
        this.selectedSkillId = skill.id;
        this.studio._renderSkillsIndicator();
        this.render();
      });
    });
    root.querySelector('#btnStCreateCustomSkill')?.addEventListener('click', () => {
      const name = root.querySelector('#stCustomSkillName')?.value?.trim();
      const desc = root.querySelector('#stCustomSkillDesc')?.value?.trim();
      const prompt = root.querySelector('#stCustomSkillPrompt')?.value?.trim();
      if (!name || !prompt) {
        this.studio.showToast('Name and instructions are required', true);
        return;
      }
      const created = this.studio.skillManager.importFromText(name, desc || 'Custom skill', prompt);
      this.selectedSkillId = created.id;
      this.skillAddMode = null;
      this.studio._renderSkillsIndicator();
      this.render();
    });

    // ── System Instructions bindings ──
    root.querySelector('#stSystemBaseTextarea')?.addEventListener('input', (e) => {
      const val = e.target.value;
      this.studio.skillManager.setBaseInstructions(val);
      const chars = root.querySelector('#stSystemBaseChars');
      const toks = root.querySelector('#stSystemBaseTok');
      if (chars) chars.textContent = `${val.length.toLocaleString()} characters`;
      if (toks) toks.textContent = `~${estimateTokens(val).toLocaleString()} tok`;
      this.studio._updateContextBudgetMeter();
    });
    root.querySelector('#btnStResetSystemBase')?.addEventListener('click', () => {
      this.studio.skillManager.resetBaseInstructions();
      this.studio._updateContextBudgetMeter();
      this.render();
    });
    root.querySelector('#stProjectInstructionsTextarea')?.addEventListener('input', (e) => {
      const proj = this.studio._getActiveProject();
      if (!proj) return;
      const val = e.target.value;
      proj.customInstructions = val;
      this.studio._saveProjects();
      const chars = root.querySelector('#stProjectChars');
      const toks = root.querySelector('#stProjectTok');
      if (chars) chars.textContent = `${val.length.toLocaleString()} characters`;
      if (toks) toks.textContent = `~${estimateTokens(val).toLocaleString()} tok`;
      this.studio._updateContextBudgetMeter();
    });

    // ── General bindings ──
    root.querySelector('#stTogglePlanMode')?.addEventListener('change', (e) => {
      this.studio.togglePlanMode(e.target.checked);
    });
    root.querySelector('#stToggleSidebarCollapsed')?.addEventListener('change', (e) => {
      this.studio.toggleHomeSidebar(e.target.checked);
    });

    // ── Appearance bindings ──
    const syncAppearanceChoiceUI = (nextTheme) => {
      const normalized = nextTheme === 'dark' ? 'dark' : 'light';
      root.querySelectorAll('[data-settings-theme-choice]').forEach((el) => {
        const selected = el.getAttribute('data-settings-theme-choice') === normalized;
        if (el.classList.contains('st-theme-card')) {
          el.classList.toggle('is-selected', selected);
          el.setAttribute('aria-checked', String(selected));
        } else if (el.classList.contains('st-pill-seg-btn')) {
          el.classList.toggle('is-active', selected);
          el.setAttribute('aria-pressed', String(selected));
        }
      });
    };
    root.querySelectorAll('[data-settings-theme-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTheme = btn.getAttribute('data-settings-theme-choice') || 'light';
        this.studio.setTheme(nextTheme);
        syncAppearanceChoiceUI(nextTheme);
        const seg = root.querySelector('#stThemeSegment');
        if (seg) requestAnimationFrame(() => syncSlidingTabIndicator(seg, '.is-active'));
      });
    });

    const themeSeg = root.querySelector('#stThemeSegment');
    if (themeSeg) requestAnimationFrame(() => syncSlidingTabIndicator(themeSeg, '.is-active'));

    // ── Motion Speed bindings ──
    const motionSeg = root.querySelector('#stMotionSpeedSegment');
    const motionDescMap = {
      snappy: 'Crisp 0.7× springs tuned for rapid keyboard-first editing.',
      balanced: 'Default tactile springs and subtle morphs across every studio surface.',
      expressive: 'Livelier 1.35× spring settle and fluid layout morphs.',
      reduced: 'Disables spatial springs and falls back to instant or gentle fades.',
    };
    const syncMotionSpeedUI = (nextSpeed) => {
      const normalized = normalizeMotionSpeed(nextSpeed);
      root.querySelectorAll('[data-settings-motion-speed]').forEach((el) => {
        const selected = el.getAttribute('data-settings-motion-speed') === normalized;
        el.classList.toggle('is-active', selected);
        el.setAttribute('aria-pressed', String(selected));
      });
      if (motionSeg) {
        requestAnimationFrame(() => syncSlidingTabIndicator(motionSeg, '.is-active'));
      }
      const rowDesc = motionSeg?.closest('.st-row')?.querySelector('.st-row-desc');
      if (rowDesc && !osPrefersReducedMotion()) {
        rowDesc.textContent = motionDescMap[normalized] || motionDescMap.balanced;
      }
    };
    if (motionSeg) requestAnimationFrame(() => syncSlidingTabIndicator(motionSeg, '.is-active'));

    root.querySelectorAll('[data-settings-motion-speed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextSpeed = btn.getAttribute('data-settings-motion-speed') || 'balanced';
        this.studio.setMotionSpeed?.(nextSpeed);
        syncMotionSpeedUI(nextSpeed);
      });
    });

    const previewMorphBtn = root.querySelector('#btnStMotionPreview');
    if (previewMorphBtn) {
      let morphTimerA = null;
      let morphTimerB = null;
      previewMorphBtn.addEventListener('click', () => {
        if (morphTimerA) clearTimeout(morphTimerA);
        if (morphTimerB) clearTimeout(morphTimerB);
        const speed = this.studio?.getMotionSpeed?.() || 'balanced';
        const scale = speed === 'reduced' ? 0 : speed === 'snappy' ? 0.7 : speed === 'expressive' ? 1.35 : 1;
        previewMorphBtn.dataset.morphState = 'busy';
        morphTimerA = setTimeout(() => {
          previewMorphBtn.dataset.morphState = 'done';
          morphTimerB = setTimeout(() => {
            previewMorphBtn.dataset.morphState = 'idle';
          }, Math.max(900, Math.round(1350 * Math.max(0.7, scale))));
        }, Math.max(120, Math.round(380 * Math.max(0.35, scale))));
      });
    }

    // ── Keyboard Shortcuts bindings ──
    root.querySelector('#btnStLaunchCommandPalette')?.addEventListener('click', () => {
      this.studio.openCommandPalette('');
    });

    // ── Data bindings ──
    root.querySelector('#btnStExportData')?.addEventListener('click', () => {
      try {
        const snapshot = {
          exportedAt: new Date().toISOString(),
          theme: safeStorageGet(STORAGE_KEYS.THEME, 'light'),
          agentPrefs: this.studio.agentPrefs,
          systemBase: this.studio.skillManager.baseInstructions,
          skills: this.studio.skillManager.skills.map(({ id, name, enabled, builtin, source, description, prompt }) => ({
            id,
            name,
            enabled,
            builtin,
            source,
            description,
            prompt: builtin ? undefined : prompt,
          })),
          projects: this.studio.projectsList,
        };
        const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `webforge-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (err) {
        this.studio.showToast(err?.message || 'Backup export failed', true);
      }
    });
    root.querySelector('#btnStClearThumbs')?.addEventListener('click', () => {
      try {
        const toRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('wf_thumb_')) toRemove.push(k);
        }
        toRemove.forEach((k) => localStorage.removeItem(k));
        this.render();
      } catch (err) {
        this.studio.showToast(err?.message || 'Failed to clear cache', true);
      }
    });
    root.querySelector('#btnStDataResetBase')?.addEventListener('click', async () => {
      const ok = await this.studio.openAppPromptModal({
        title: 'Reset system instructions',
        message: 'Restore WebForge global system instructions to default?',
        confirmText: 'Reset',
        danger: true,
      });
      if (ok) {
        this.studio.skillManager.resetBaseInstructions();
        this.render();
      }
    });
  }
}
