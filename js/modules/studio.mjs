/**
 * WebForge Studio — Main Application Controller
 * M3 Cobalt Blue Agentic IDE orchestrating Projects, VFS, Multi-Tab Code Editor,
 * Interactive Line Diffs, Checkpoints, DevTools Drawer, System Instructions, and Command Palette.
 */

import {
  STORAGE_KEYS,
  safeStorageGet,
  safeStorageJsonGet,
  safeStorageSet,
  escapeHtml,
  generateId,
  timeAgo,
  formatTimeShort,
} from './storage.mjs';
import { computeLineDiff, computeFileSetDiff } from './diff.mjs';
import {
  splitReasoningContent,
  sanitizeVfsPath,
  parseStreamedVFS,
  applyStructuredFileOps,
  getParsedFilePaths,
  detectActiveWritingFile,
  getTruncatedFilePaths,
  reconcileUpdatedVfs,
} from './stream-parser.mjs';
import {
  estimateTokens,
  estimateContextBudget,
  isHtmlVfs,
  isStarterBoilerplateVfs,
  classifyRequestMode,
  buildModeInstructions,
  buildFileContext,
  buildChatMessageContent,
  collectStaticProjectIssues,
} from './context-budget.mjs';
import { PROVIDER_PRESETS, AIProvider, isSafeExternalUrl } from './providers.mjs';
import { parseBlindPayloadAudit } from './local-llm-simulator.mjs';
import { SkillManager, DEFAULT_BASE_SYSTEM_PROMPT } from './skills.mjs';
import { listCheckpoints, createCheckpoint, getCheckpoint, deleteCheckpoint } from './checkpoints.mjs';
import { seedDemoProjects } from './demos.mjs';
import { PreviewManager } from './preview.mjs';
import { formatBuildMissingRoutePrompt } from './preview-nav-guard.mjs';
import { PromptBuilder } from './prompt-builder.mjs';
import { SectionSwapModalController, hydrateCandidateDetail } from './section-swap-modal.mjs';
import { formatAttachedComponentsForPrompt, buildSectionSwapPrompt } from './section-swap.mjs';
import {
  MAX_AUTO_FIX_ATTEMPTS,
  injectLibraryComponentsIntoVfs,
  buildInjectedComponentPrompt,
  evaluateAutoFixCircuit,
} from './component-injector.mjs';
import {
  buildWatermelonStarterVfs,
  buildWatermelonPromptBlueprint,
  buildPageAssemblerBlueprint,
} from './watermelon-ecosystem.mjs';
import { createZipBlob, buildProjectExportFiles, downloadBlob } from './zip-export.mjs';
import { executeV2Turn } from '../../core/v2-pipeline.mjs';
import { buildTurnObservabilityReport, formatCopyDiagnosticsText } from '../../core/observability.mjs';
import { createStorageAdapter } from '../../storage/adapter.mjs';
import { createReactSandboxProfile } from '../../stacks/react-sandbox/profile.mjs';
import { DEFAULT_REACT_SLOT_CATALOG } from '../../stacks/react-sandbox/library-adapter.mjs';
import {
  applyMotionSpeed,
  applyPopoverOrigin,
  attachInteractiveCardTilt,
  attachRubberBandScroll,
  closeDialogFast,
  computeStaggerDelayMs,
  getSavedMotionSpeed,
  normalizeMotionSpeed,
  openDialogWithOrigin,
  prefersReducedMotion,
  syncSlidingTabIndicator,
  triggerPeakEndBurst,
} from './motion.mjs';
import { hydrateKubaiIcons } from './kubai-icons.mjs';
import {
  filterAndSortHomeProjects,
  filterHomeModels,
  deriveHomeProviderChrome,
} from './home-projects-filter.mjs';
import { renderStreamingMarkdown } from '../../src/components/chat/markdown.mjs';
import {
  clampChatPaneWidth,
  renderWorkspaceEmptyState,
  buildUserMessageHtml,
  buildAssistantTurnHeaderHtml,
  attachStickyScrollController,
  bindWorkspaceChatInteractions,
  attachHoldToConfirm,
} from '../../src/components/chat/workspace-chat.mjs';
import {
  ChatTurnStore,
  TURN_STATUSES,
  CHAT_EVENT_TYPES,
  ERROR_CODES,
} from '../../src/components/chat/event-model.mjs';
import { V1StreamEventAdapter } from '../../src/components/chat/v1-adapter.mjs';
import {
  renderTurnHeaderFromModel,
  renderLiveTurnInlineBody,
  renderTopbarStatusIslandHtml,
  renderDockedInspector,
  INLINE_REASONING_PAGE_SIZE,
  INSPECTOR_REASONING_PAGE_SIZE,
} from '../../src/components/chat/inspector.mjs';
import { createPromiseToastController } from '../../src/components/chat/promise-toast.mjs';
import {
  resolveProviderMeta,
  inspectProviderReadiness,
  renderComposerConnectBanner,
} from '../../src/components/chat/error-recovery.mjs';
import {
  applyFileEditDecision,
  applyBatchFileDecision,
} from '../../src/components/chat/diff-review.mjs';
import {
  MessageQueueStore,
  formatCompactModelLabel,
  matchSlashCommands,
  getUnifiedSkillsSummary,
  renderSlashCommandMenu,
  renderMessageQueueInteractive,
  renderModelEffortPopover,
  renderSkillsPopover,
  renderContextBreakdownPopover,
  renderComposerAddMenu,
  renderAttachmentChips,
} from '../../src/components/chat/composer.mjs';
import {
  deriveSaveStatus,
  computeWordDiff,
  findTextMatchesInVfs,
  applyInlineTextEditToVfs,
  buildCommandPaletteCatalog,
  filterCommandPalette,
  groupPaletteItems,
} from '../../src/components/chat/workspace-shell.mjs';
import {
  renderSaveStatus,
  renderInlineEditCard,
  renderCommandPaletteResults,
  renderBranchBar,
  renderToolApprovalCard,
} from '../../src/components/chat/wrappers.mjs';
import {
  MEMORY_CATEGORIES,
  createInitialBranchState,
  normalizeBranchState,
  saveActiveBranchSnapshot,
  forkConversationBranch,
  switchConversationBranch,
  deleteConversationBranch,
  listConversationBranches,
  normalizeMemoryItems,
  addMemoryItem,
  updateMemoryItem,
  toggleMemoryItem,
  removeMemoryItem,
  extractMemoryFromBrief,
  formatMemoryForSystemPrompt,
  createToolApprovalSpec,
} from '../../src/components/chat/advanced-agent.mjs';
import {
  extractSearchQuery,
  shouldAutoRunWebSearch,
  performWebSearch,
  formatSearchResultsForPrompt,
} from './web-search.mjs';
import { shouldUseSubAgents, runSubAgents, runDelegatedSubAgent } from './sub-agents.mjs';
import { runAgentHarness } from '../../core/agent-harness.mjs';
import { UILibraryManager } from './ui-library.mjs';
import { UILibraryModalController } from './ui-library-modal.mjs';
import { normalizeComponentRecord } from './ui-normalizer.mjs';
import {
  DEMO_THUMBNAIL_MAP,
  getProjectThumbnail,
  setProjectThumbnail,
  removeProjectThumbnail,
  capturePreviewThumbnail,
} from './thumbnails.mjs';
import {
  buildPlanModeSystemDirective,
  buildOfflineDraftPlan,
  buildApprovedPlanExecutionPrompt,
  formatPlanMarkdownToHtml,
} from './plan-mode.mjs';
import {
  computeTokenRingMetrics,
  createActivityTurnState,
  addOrUpdateActivityStep,
  finalizeActivityTurn,
  buildActivitySummary,
  serializeTurnActivity,
  hydrateTurnActivity,
} from './agent-activity.mjs';
import { SettingsController } from '../../src/components/settings/index.mjs';

const GEN_JOB_MAX_AGE_MS = 45 * 60 * 1000;

export const DEFAULT_VFS = {
  'src/main.jsx': `import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

const container = document.getElementById('root');
const root = createRoot(container);
root.render(<App />);`,

  'src/App.jsx': `import React, { useState } from 'react';
import { Layers, ArrowRight, CheckCircle2 } from 'lucide-react';

export default function App() {
  const [count, setCount] = useState(0);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-6">
      <div className="max-w-md w-full bg-slate-900 border border-slate-800 p-8 rounded-2xl text-center space-y-6">
        <div className="inline-flex p-3.5 bg-blue-600/15 border border-blue-500/30 rounded-xl text-blue-400">
          <Layers className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h1 className="text-3xl font-bold tracking-tight text-white">
            WebForge App
          </h1>
          <p className="text-slate-400 text-sm">
            React workspace compiling live in your browser sandbox.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCount((c) => c + 1)}
          className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
        >
          <span>Clicked {count} times</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
      <footer className="mt-8 flex items-center gap-2 text-xs text-slate-500">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
        <span>WebForge · Client-Side Sandbox</span>
      </footer>
    </div>
  );
}`,

  'src/index.css': `body {
  margin: 0;
  background-color: #020617;
}`,
};

export class WebForgeStudio {
  constructor() {
    this.provider = new AIProvider();
    this.skillManager = new SkillManager();
    this.uiLibraryManager = new UILibraryManager();
    this.uiLibraryModal = new UILibraryModalController(this);
    this.sectionSwapModal = new SectionSwapModalController(this);
    this.settingsView = new SettingsController(this);
    this.preview = null;
    this.promptBuilder = null;

    this.projectsList = [];
    this.activeProjectId = null;
    this.VFS = {};
    this.draftFiles = {}; // path -> unsaved edited buffer (never auto-overwrites VFS)
    this.sessionBaseline = {};
    this.turnBaselines = {}; // turnId -> deep copy of VFS before generation
    this.conversationHistory = [];
    this.activeFilePath = '';
    this.openTabs = [];
    this.dirtyFiles = new Set();
    this.fileSearchQuery = '';
    this.homeSearchQuery = '';
    this.homeProjectSort = 'all';
    this.homeModelSearchQuery = '';
    this._thumbObserver = null;
    this._thumbCaptureTimer = null;

    this.stageView = 'preview'; // preview | files | diff
    this.diffBaselineId = 'latest';
    this.diffSelectedFile = '';
    this.diffMode = 'unified'; // unified | split

    this.devtoolsOpen = false;
    this.devtoolsTab = 'console'; // console | problems | network
    this.consoleFilter = 'all'; // all | log | warn | error

    this.mobilePane = 'chat'; // chat | stage
    this.homeAttachments = [];
    this.wsAttachments = [];
    this.homeComponentAttachments = [];
    this.wsComponentAttachments = [];

    this.isGenerating = false;
    this.skillsDockOpen = false;
    this.messageQueue = new MessageQueueStore();
    this._queueEditingId = '';
    this._activeComposerPopover = '';
    this._slashMatches = [];
    this._slashIndex = 0;
    this._pendingSendNowItem = null;
    this._activeGenJob = null;
    this._genCheckpointTimer = null;
    this._userStoppedGeneration = false;
    this._lastFailedJob = null;
    this._postGenVerifyTimer = null;
    this._autoFixInFlight = false;
    this._autoFixAttempts = 0;
    this._autoFixPausedNoticeShown = false;
    this._appPromptResolver = null;
    this._modelFilter = 'all';
    this._paletteItems = [];
    this._paletteIndex = 0;
    this._paletteScope = 'all';
    this._saveStatusTimer = null;
    this._lastSavedAt = Date.now();
    this._inlineEditState = null;

    this.layoutPrefs = safeStorageJsonGet(STORAGE_KEYS.LAYOUT, {
      chatWidth: 420,
      chatCollapsed: false,
      devtoolsHeight: 220,
      homeSidebarCollapsed: false,
    }) || { chatWidth: 420, chatCollapsed: false, devtoolsHeight: 220, homeSidebarCollapsed: false };
    this._workspaceStarters = [];
    this._chatScrollCtrl = null;

    const savedAgentPrefs = safeStorageJsonGet(STORAGE_KEYS.AGENT_PREFS, null);
    const prefsVersion = Number(savedAgentPrefs?.prefsVersion || 0);
    this.agentPrefs = {
      prefsVersion: 2,
      webSearch: prefsVersion >= 2 && savedAgentPrefs?.webSearch !== undefined ? !!savedAgentPrefs.webSearch : false,
      subAgents: prefsVersion >= 2 && savedAgentPrefs?.subAgents !== undefined ? !!savedAgentPrefs.subAgents : false,
      planMode: savedAgentPrefs?.planMode !== undefined ? !!savedAgentPrefs.planMode : false,
      searchProvider: typeof savedAgentPrefs?.searchProvider === 'string' ? savedAgentPrefs.searchProvider : 'free',
      searchApiKey: typeof savedAgentPrefs?.searchApiKey === 'string' ? savedAgentPrefs.searchApiKey : '',
      pipelineV2: savedAgentPrefs?.pipelineV2 !== undefined ? !!savedAgentPrefs.pipelineV2 : false,
    };
    if (savedAgentPrefs && prefsVersion < 2) {
      safeStorageSet(STORAGE_KEYS.AGENT_PREFS, JSON.stringify(this.agentPrefs));
    }
    this._subAgentAbort = null;
    this._pendingPlans = new Map();
    this._activityTurns = new Map();
    this._openActivityTurnId = null;

    // Phase 3: Normalized Turn Store, Legacy Stream Adapter, Inspector UI State & Promise Toast
    this.chatTurnStore = new ChatTurnStore();
    this.v1StreamAdapter = new V1StreamEventAdapter(this.chatTurnStore);
    this._turnBubbleMap = new Map();
    this._activeNormalizedTurnId = null;
    this._chatUiState = {
      expandedReasoning: new Set(),
      inspectorReasoningOpen: new Set(),
      expandedSteps: new Set(),
      expandedTools: new Set(),
      expandedDiffs: new Set(),
      expandedAllFiles: new Set(),
      collapsedLanes: new Set(),
      activeCitations: new Map(),
      reasoningSearch: new Map(),
      reasoningPage: new Map(),
    };
    this._promiseToast = null;
    this._turnJobMap = new Map();
    this._pendingConnectResumeTurnId = null;

    // Phase 8: Editable Project Memory (AI-26), Conversation Branches (AI-21), Tool Approval (AI-06/BT-05)
    this._projectMemory = [];
    this._memoryEditingId = '';
    this._memorySelectedCategory = 'locked';
    this._branchState = null;
    this._activeHoldDestroy = null;
  }

  isPipelineV2Enabled() {
    try {
      const params = new URLSearchParams(window.location.search || '');
      if (params.get('pipeline') === 'v2') return true;
      if (params.get('pipeline') === 'v1') return false;
      if (localStorage.getItem('wf_pipeline_v2') === '1') return true;
    } catch {
      // ignore non-browser or restricted storage environments
    }
    return Boolean(this.agentPrefs?.pipelineV2);
  }

  init() {
    this._initTheme();
    this._initMotionSpeed();

    this.preview = new PreviewManager({
      onConsole: () => this._renderDevtoolsContent(),
      onError: () => {
        this._updateDevtoolsBadges();
        this._renderDevtoolsContent();
      },
      onSuccess: () => {
        this._updateDevtoolsBadges();
        this._renderDevtoolsContent();
        this._scheduleThumbnailCapture(false);
      },
      onNetwork: () => {
        this._updateDevtoolsBadges();
        this._renderDevtoolsContent();
      },
      onBuildMissingRoute: (routeInfo) => {
        const prompt = formatBuildMissingRoutePrompt(routeInfo);
        if (this.chatCollapsed) {
          this.toggleChatPane(false);
        }
        if (typeof this.setMobilePane === 'function') {
          this.setMobilePane('chat');
        }
        const input = document.getElementById('chatInput');
        if (input) {
          input.value = prompt;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          this.autoGrow?.(input);
          input.focus();
          try {
            input.setSelectionRange(input.value.length, input.value.length);
          } catch {}
        }
        this._updateContextBudgetMeter?.();
        this._syncComposerSendState?.();
        this.showToast('Prompt ready — press Enter to build this route');
      },
    });

    this.promptBuilder = new PromptBuilder({
      onContinueToChat: (promptText, meta) => this._handlePromptBuilderContinue(promptText, meta),
      onToast: (msg, isErr) => this.showToast(msg, isErr),
      getSkills: () => this.skillManager.skills,
      toggleSkill: (id) => {
        this.skillManager.toggle(id);
        this._renderSkillsIndicator();
        this._renderSkillsSettingsList();
      },
      getLibraries: () => this.uiLibraryManager.getVisibleLibraries(),
      getUiLibraryManager: () => this.uiLibraryManager,
      getActiveLibraryId: () => this.uiLibraryManager.activeLibraryId,
      setActiveLibrary: (id) => {
        this.uiLibraryManager.setActiveLibrary(id);
        this.syncUiLibraryIndicators();
      },
      openUiLibraryForSlot: (slotMeta, onPick) => {
        const preferredLib = this.uiLibraryManager.getLibrary('watermelon-ui')
          ? 'watermelon-ui'
          : (this.uiLibraryManager.getLibrary('kokonut-ui') ? 'kokonut-ui' : null);
        this.uiLibraryModal.open(preferredLib, null, {
          mode: 'pick-slot',
          slotId: slotMeta?.id || '',
          slotLabel: slotMeta?.label || 'Section',
          blocksFirst: true,
          onPickSlot: onPick,
        });
      },
      onLaunchWatermelonStarter: (item) => this.loadWatermelonStarterProject(item),
    });
    window.promptBuilder = this.promptBuilder;

    this._loadProjects();
    this._setupEventBindings();
    this._setupSettingsModal();
    this._setupEditor();
    this._setupResizers();
    this._setupAttachments();
    this._setupCommandPalette();
    this._renderSkillsIndicator();
    this._renderSkillsSettingsList();
    this._updateConnectionStatus();
    this._populateModelSelect();
    this._populateCardIcons();
    this._applyLayoutPrefs();
    this._syncAgentPrefsUI();
    this.syncUiLibraryIndicators();
    const fallbackNotice = this.uiLibraryManager?.consumeActiveLibraryFallbackNotice?.();
    if (fallbackNotice?.message) {
      setTimeout(() => this.showToast(fallbackNotice.message), 250);
    }
    this.uiLibraryManager?.fetchPreviewKitStatus?.().then(() => {
      this.syncUiLibraryIndicators();
    });
    this._promiseToast = createPromiseToastController(document.getElementById('wfPromiseToastRoot'));
    attachRubberBandScroll(document.querySelector('.home-sidebar-nav'));

    window.addEventListener('pagehide', () => this._flushGenCheckpoint());
    window.addEventListener('beforeunload', (e) => this._onBeforeUnloadDuringGen(e));

    this._editorShellState = {
      saveState: { dirtyCount: 0, isSaving: false, saveError: '', lastSavedAt: this._lastSavedAt || 0 },
      checkpointsCount: 0,
      diffChangedCount: 0,
      devtoolsProblemCount: 0,
      activeTurn: null,
      diffBaselineOptions: [{ value: 'latest', label: 'Starter Boilerplate' }],
      providerPresets: PROVIDER_PRESETS,
    };
    if (window.WebForgeEditorShell?.mount) {
      window.WebForgeEditorShell.mount(this);
    } else if (!this._editorShellReadyListenerBound) {
      this._editorShellReadyListenerBound = true;
      window.addEventListener('wf-editor-shell-ready', () => {
        window.WebForgeEditorShell?.mount?.(this);
        const proj = this._getActiveProject?.();
        const chatMsgs = document.getElementById('chatMessages');
        if (proj && chatMsgs && (!proj.messages || proj.messages.length === 0)) {
          this._mountWorkspaceEmptyState(chatMsgs, proj);
        }
        if (
          this.settingsView &&
          (this.settingsView.activePage === 'model-provider' ||
            this.settingsView.activePage === 'default-models')
        ) {
          this.settingsView.render();
        }
        this._syncEditorShell();
      });
    }

    this.showHomeView();
    this.settingsView.init();
    requestAnimationFrame(() => this._ensureHomeOnLaunch());
  }

  _syncEditorShell() {
    window.WebForgeEditorShell?.sync?.();
  }

  _mountWorkspaceEmptyState(container, proj) {
    if (!container) return;
    const empty = renderWorkspaceEmptyState(proj, this.VFS);
    this._workspaceStarters = empty.starters;
    if (window.WebForgeEditorShell?.mountChatEmptyState) {
      container.innerHTML = '<div class="wf-workspace-empty" data-wf-empty-state="1"></div>';
      const host = container.querySelector('[data-wf-empty-state]');
      const projectName = String(proj?.name || 'Untitled Project').trim() || 'Untitled Project';
      const summary = 'Describe what you want to build, paste a spec, attach a mockup, or pick a starting direction below.';
      window.WebForgeEditorShell.mountChatEmptyState(host, {
        projectName,
        summary,
        starters: empty.starters,
        onPickStarter: (starter) => {
          const input = document.getElementById('chatInput');
          if (starter.mode === 'plan' && !this.agentPrefs?.planMode) {
            this.togglePlanMode?.(true);
          } else if (starter.mode === 'build' && this.agentPrefs?.planMode) {
            this.togglePlanMode?.(false);
          }
          if (input) {
            input.value = starter.prompt || starter.label;
            this.autoGrow(input);
            input.focus();
            this._updateContextBudgetMeter();
            this._syncComposerSendState?.();
          }
        },
      });
    } else {
      container.innerHTML = empty.html;
    }
  }

  // ── Theme (Octopus Light Default / Classic Dark Mode) ──

  _initTheme() {
    const saved = safeStorageGet(STORAGE_KEYS.THEME, 'light');
    this.setTheme(saved === 'dark' ? 'dark' : 'light', false);
  }

  setTheme(theme, persist = true) {
    const next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    if (persist) safeStorageSet(STORAGE_KEYS.THEME, next);

    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      const iconName = next === 'dark' ? 'sun' : 'moon';
      const label = next === 'dark' ? 'Switch to Octopus Light theme' : 'Switch to Classic Dark theme';
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
      const iconHost = btn.querySelector('.theme-icon');
      if (iconHost) {
        iconHost.innerHTML = `<i data-lucide="${iconName}"></i>`;
        this._safeCreateIcons(btn);
      }
      const textHost = btn.querySelector('.theme-label');
      if (textHost) textHost.textContent = next === 'dark' ? 'Octopus light' : 'Dark mode';
    });

    const homeThemeBtn = document.getElementById('btnHomeThemeSwitch');
    if (homeThemeBtn) {
      const isDark = next === 'dark';
      const label = isDark ? 'Switch to Octopus Light Mode' : 'Switch to Classic Dark Mode';
      homeThemeBtn.setAttribute('aria-pressed', String(isDark));
      homeThemeBtn.setAttribute('aria-label', label);
      homeThemeBtn.setAttribute('title', label);
      const iconHost = homeThemeBtn.querySelector('.home-theme-icon');
      if (iconHost) {
        iconHost.innerHTML = `<i data-lucide="${isDark ? 'sun' : 'moon'}"></i>`;
        this._safeCreateIcons(homeThemeBtn);
      }
      const textHost = document.getElementById('homeThemeSwitchLabel');
      if (textHost) textHost.textContent = isDark ? 'Octopus light' : 'Dark mode';
    }

    this._syncEditorShell();
  }

  toggleTheme() {
    const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    this.setTheme(current === 'dark' ? 'light' : 'dark');
  }

  // ── Motion Speed Preference (Snappy / Balanced [default] / Expressive / Reduced) ──

  _initMotionSpeed() {
    const saved = safeStorageGet(STORAGE_KEYS.MOTION_SPEED, getSavedMotionSpeed());
    this.setMotionSpeed(saved || 'balanced', false);
  }

  getMotionSpeed() {
    return normalizeMotionSpeed(document.documentElement.dataset.motionSpeed || safeStorageGet(STORAGE_KEYS.MOTION_SPEED, 'balanced'));
  }

  setMotionSpeed(speed, persist = true) {
    const normalized = applyMotionSpeed(speed, { persist: false });
    if (persist) safeStorageSet(STORAGE_KEYS.MOTION_SPEED, normalized);
    return normalized;
  }

  _saveAgentPrefs() {
    safeStorageSet(STORAGE_KEYS.AGENT_PREFS, JSON.stringify(this.agentPrefs));
  }

  _syncAgentPrefsUI() {
    const anyActive = Boolean(this.agentPrefs.webSearch || this.agentPrefs.subAgents || this.uiLibraryManager.getActiveLibrary());
    ['btnHomeToolsMenu', 'btnWsAddMenu'].forEach((id) => {
      document.getElementById(id)?.classList.toggle('has-active-tools', anyActive);
    });
    ['toggleHomeWebSearch', 'toggleWsWebSearch', 'toggleSettingsWebSearch'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.checked = this.agentPrefs.webSearch;
    });
    ['toggleHomeSubAgents', 'toggleWsSubAgents', 'toggleSettingsSubAgents'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.checked = this.agentPrefs.subAgents;
    });
    this._syncPlanModeUI();
    this._syncPopoverSkillCounts();
    this.syncUiLibraryIndicators();
  }

  togglePlanMode(force) {
    this.agentPrefs.planMode = typeof force === 'boolean' ? force : !this.agentPrefs.planMode;
    this._saveAgentPrefs();
    this._syncPlanModeUI();
    this.showPromiseToast({
      message: this.agentPrefs.planMode
        ? 'Plan mode active — WebForge will draft an editable plan before building'
        : 'Build mode active — edits apply directly to workspace files',
      tone: 'info',
    });
  }

  _syncPlanModeUI() {
    const enabled = Boolean(this.agentPrefs.planMode);
    const homeBuildBtn = document.getElementById('btnHomeBuildMode');
    const homePlanBtn = document.getElementById('btnHomePlanToggle');
    if (homeBuildBtn) {
      homeBuildBtn.setAttribute('aria-pressed', !enabled ? 'true' : 'false');
      homeBuildBtn.classList.toggle('is-active', !enabled);
    }
    if (homePlanBtn) {
      homePlanBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
      homePlanBtn.classList.toggle('is-active', enabled);
      homePlanBtn.classList.toggle('active', enabled);
    }
    const homeModeSwitch = document.getElementById('homeModeSwitch');
    if (homeModeSwitch) {
      requestAnimationFrame(() => syncSlidingTabIndicator(homeModeSwitch, '.is-active'));
    }
    const buildBtn = document.getElementById('btnWsModeBuild');
    const planBtn = document.getElementById('btnWsModePlan');
    if (buildBtn && planBtn) {
      buildBtn.classList.toggle('is-active', !enabled);
      buildBtn.setAttribute('aria-pressed', !enabled ? 'true' : 'false');
      planBtn.classList.toggle('is-active', enabled);
      planBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    }
    const homeSendBtn = document.getElementById('homeSendBtn');
    if (homeSendBtn) {
      homeSendBtn.setAttribute('aria-label', 'Send prompt');
      homeSendBtn.setAttribute('title', 'Send prompt');
    }
    const homeInput = document.getElementById('homePromptInput');
    if (homeInput) {
      homeInput.placeholder = enabled
        ? 'Describe what you want to plan first… (Review & edit before building)'
        : 'Ask WebForge to build a site, dashboard, or app…';
    }
    window.WebForgeEditorShell?.sync?.();
  }

  syncUiLibraryIndicators() {
    const activeLib = this.uiLibraryManager?.getActiveLibrary();
    const label = activeLib ? activeLib.name : 'Off';
    ['homePopoverUiLibraryName', 'wsPopoverUiLibraryName'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = label;
    });
    const topBtn = document.getElementById('btnOpenUiLibraryTopbar');
    if (topBtn) {
      topBtn.title = activeLib ? `UI Component Library · Active: ${activeLib.name}` : 'UI Component Library (Inactive)';
    }
    this._updateContextBudgetMeter();
    this._updateHomeStatusStrip();
  }

  _syncPopoverSkillCounts() {
    const summary = getUnifiedSkillsSummary(this.skillManager);
    ['homePopoverSkillsCount', 'wsPopoverSkillsCount'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(summary.enabled);
    });
    const chipCount = document.getElementById('wsSkillsCountLabel');
    if (chipCount) chipCount.textContent = summary.label;
    const chipBtn = document.getElementById('btnWsSkillsChip');
    if (chipBtn) chipBtn.title = summary.title;
  }

  toggleComposerToolsMenu(which, force) {
    if (which === 'ws') {
      this._toggleComposerPopover('add', force);
      return;
    }
    const pop = document.getElementById('homeToolsPopover');
    const btn = document.getElementById('btnHomeToolsMenu');
    if (!pop || !btn) return;
    const shouldOpen = typeof force === 'boolean' ? force : pop.classList.contains('hidden');
    applyPopoverOrigin(pop, btn);
    pop.classList.toggle('hidden', !shouldOpen);
    btn.setAttribute('aria-expanded', shouldOpen ? 'true' : 'false');
    if (shouldOpen) {
      this._syncAgentPrefsUI();
      this._safeCreateIcons(pop);
    }
  }

  toggleToolbarMoreMenu(which, force) {
    const isTopbar = which === 'topbar';
    const menu = document.getElementById(isTopbar ? 'topbarMoreMenu' : 'wsToolbarMoreMenu');
    const btn = document.getElementById(isTopbar ? 'btnTopbarMore' : 'btnWsToolbarMore');
    if (!menu || !btn) return;
    const shouldOpen = typeof force === 'boolean' ? force : menu.classList.contains('hidden');
    applyPopoverOrigin(menu, btn);
    menu.classList.toggle('hidden', !shouldOpen);
    btn.setAttribute('aria-expanded', shouldOpen ? 'true' : 'false');
    if (shouldOpen) {
      this._safeCreateIcons(menu);
    }
  }

  toggleWebSearchPref(force) {
    this.agentPrefs.webSearch = typeof force === 'boolean' ? force : !this.agentPrefs.webSearch;
    this._saveAgentPrefs();
    this._syncAgentPrefsUI();
    this.showToast(this.agentPrefs.webSearch ? 'Smart Web Search enabled' : 'Web Search off');
  }

  toggleSubAgentsPref(force) {
    this.agentPrefs.subAgents = typeof force === 'boolean' ? force : !this.agentPrefs.subAgents;
    this._saveAgentPrefs();
    this._syncAgentPrefsUI();
    this.showToast(this.agentPrefs.subAgents ? 'Parallel Sub-Agents enabled (opt-in)' : 'Single-agent mode (recommended)');
  }

  // ── Icons & Toast ──

  _safeCreateIcons(root) {
    hydrateKubaiIcons(root);
    if (typeof window.lucide === 'undefined') return;
    try {
      if (root) window.lucide.createIcons({ root });
      else window.lucide.createIcons();
    } catch {
      try { window.lucide.createIcons(); } catch {}
    }
  }

  _triggerViewEnter(el) {
    if (!el || prefersReducedMotion()) return;
    el.classList.remove('wf-view-enter');
    void el.offsetWidth;
    el.classList.add('wf-view-enter');
  }

  showPromiseToast(opts = {}) {
    if (!this._promiseToast) {
      this._promiseToast = createPromiseToastController(document.getElementById('wfPromiseToastRoot'));
    }
    return this._promiseToast.show(opts);
  }

  showToast(msg, isError = false, options = {}) {
    const el = document.getElementById('toast');
    if (!el) return;
    const text = String(msg || '');
    const isSuccessMilestone =
      !isError &&
      (options.celebrate === true ||
        /\b(imported|saved|applied|activated|downloaded|restored|created|ready|added|connected|copied|enabled|reverted)\b/i.test(text));

    if (isSuccessMilestone) {
      el.innerHTML = `<span class="toast-check-wrap" aria-hidden="true"><svg class="toast-check-svg" viewBox="0 0 18 18" fill="none"><circle class="toast-check-ring" cx="9" cy="9" r="7.5"/><path class="toast-check-path" d="M5.5 9.3 7.9 11.7 12.7 6.7"/></svg></span><span class="toast-text">${escapeHtml(text)}</span>`;
    } else {
      el.textContent = text;
    }

    el.classList.toggle('is-error', !!isError);
    el.classList.toggle('is-success', isSuccessMilestone);
    el.classList.remove('show');
    // Force reflow only when re-triggering draw-in check or error shake
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove('show'), isError ? 3400 : 2700);
  }

  // ── Projects & Views ──

  _getActiveProject() {
    return this.projectsList.find((p) => p.id === this.activeProjectId) || null;
  }

  _loadProjects() {
    seedDemoProjects();
    this.projectsList = safeStorageJsonGet(STORAGE_KEYS.PROJECTS, []) || [];
    this._renderProjectsList();
  }

  _saveProjects() {
    safeStorageSet(STORAGE_KEYS.PROJECTS, JSON.stringify(this.projectsList), this.activeProjectId);
  }

  showHomeView() {
    this.activeProjectId = null;
    this.conversationHistory = [];
    this.VFS = {};
    this.draftFiles = {};
    this.activeFilePath = '';
    this.openTabs = [];
    this.dirtyFiles.clear();
    this._updateUnsavedBar();
    this.setHomeDrawerOpen(false);
    this.closeActivityDrawer();

    if (this.settingsView?.isOpen) {
      this.settingsView.isOpen = false;
      const sv = document.getElementById('settingsView');
      if (sv) sv.hidden = true;
      if (typeof history !== 'undefined' && location.pathname.startsWith('/settings')) {
        try { history.pushState({}, '', '/'); } catch {}
      }
    }

    this._renderHomeProjects();
    this._updateHomeStatusStrip();
    const home = document.getElementById('homeView');
    const ws = document.getElementById('workspaceView');
    const wasHidden = home && home.style.display === 'none';
    if (home) home.style.display = 'flex';
    if (ws) ws.style.display = 'none';
    if (wasHidden) this._triggerViewEnter(home);
    this._safeCreateIcons();
  }

  isHomeViewActive() {
    const home = document.getElementById('homeView');
    if (!home) return true;
    return home.style.display !== 'none' && getComputedStyle(home).display !== 'none';
  }

  showWorkspaceView() {
    if (this.settingsView?.isOpen) {
      this.settingsView.isOpen = false;
      const sv = document.getElementById('settingsView');
      if (sv) {
        sv.classList.remove('is-open', 'is-closing');
        sv.hidden = true;
      }
      if (typeof history !== 'undefined' && location.pathname.startsWith('/settings')) {
        try { history.pushState({}, '', '/'); } catch {}
      }
    }
    if (this._thumbObserver) {
      this._thumbObserver.disconnect();
      this._thumbObserver = null;
    }
    const home = document.getElementById('homeView');
    const ws = document.getElementById('workspaceView');
    const wasHidden = ws && (ws.style.display === 'none' || !ws.style.display);
    if (home) home.style.display = 'none';
    if (ws) ws.style.display = 'flex';
    if (wasHidden) this._triggerViewEnter(ws);
    this._updateMobilePaneUI();
  }

  toggleHomeModelPopover(force) {
    const pop = document.getElementById('homeModelPopover');
    const btn = document.getElementById('homeModelBtn');
    if (!pop || !btn) return;
    const nextOpen = typeof force === 'boolean' ? force : pop.hidden;
    if (nextOpen) {
      this.homeModelSearchQuery = '';
      const searchEl = document.getElementById('homeModelSearchInput');
      if (searchEl) searchEl.value = '';
      this._renderHomeModelPopover();
    }
    pop.hidden = !nextOpen;
    btn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
    if (nextOpen) {
      this._safeCreateIcons(pop);
      requestAnimationFrame(() => document.getElementById('homeModelSearchInput')?.focus());
    }
  }

  _renderHomeModelPopover() {
    const list = document.getElementById('homeModelPopoverList');
    if (!list) return;
    const allModels = this.provider.getAllAvailableModels();
    const filtered = filterHomeModels(allModels, this.homeModelSearchQuery);
    const activeProviderId = this.provider.type;
    const activeModelId = this.provider.model;

    const countBadge = document.getElementById('homeModelPopoverCount');
    if (countBadge) countBadge.textContent = String(allModels.length);

    const readiness = inspectProviderReadiness(this.provider, PROVIDER_PRESETS);
    const simWrap = document.getElementById('homeModelPopSimWrap');
    if (simWrap) simWrap.classList.toggle('hidden', Boolean(readiness?.ready));

    if (!allModels.length) {
      list.innerHTML = `<div class="home-model-pop-empty">No models loaded yet. Open provider settings or enable the Simulation Key below.</div>`;
      return;
    }

    if (!filtered.length) {
      list.innerHTML = `<div class="home-model-pop-empty">No models match “${escapeHtml(this.homeModelSearchQuery.trim())}”.</div>`;
      return;
    }

    list.innerHTML = filtered.map((item) => {
      const isSelected = item.providerId === activeProviderId && item.id === activeModelId;
      const shortName = item.name || item.id;
      return `
        <button type="button" class="home-model-pop-item ${isSelected ? 'active' : ''}" role="menuitemradio" aria-checked="${isSelected ? 'true' : 'false'}" data-pop-provider="${escapeHtml(item.providerId)}" data-pop-model="${escapeHtml(item.id)}">
          <span class="home-model-pop-item-copy">
            <span class="home-model-pop-item-name truncate">${escapeHtml(shortName)}</span>
            <span class="home-model-pop-item-provider truncate">${escapeHtml(item.providerName)}</span>
          </span>
          ${isSelected ? '<i data-lucide="check" class="home-model-pop-check"></i>' : ''}
        </button>`;
    }).join('');

    list.querySelectorAll('[data-pop-model]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const providerId = btn.dataset.popProvider;
        const modelId = btn.dataset.popModel;
        this.provider.setRoleModel('build', modelId, providerId);
        this._updateConnectionStatus();
        this._updateHomeStatusStrip();
        this._updateContextBudgetMeter();
        this.toggleHomeModelPopover(false);
      });
    });
    this._safeCreateIcons(list);
  }

  setHomeDrawerOpen(open) {
    const sidebar = document.getElementById('homeSidebar');
    const backdrop = document.getElementById('homeSidebarBackdrop');
    if (sidebar) sidebar.classList.toggle('open', !!open);
    if (backdrop) backdrop.classList.toggle('open', !!open);
  }

  toggleHomeSidebar(force) {
    const nextCollapsed = typeof force === 'boolean' ? force : !Boolean(this.layoutPrefs.homeSidebarCollapsed);
    this.layoutPrefs.homeSidebarCollapsed = nextCollapsed;
    safeStorageSet(STORAGE_KEYS.LAYOUT, JSON.stringify(this.layoutPrefs));
    this._applyHomeSidebarState();
  }

  _applyHomeSidebarState() {
    const homeView = document.getElementById('homeView');
    const collapsed = Boolean(this.layoutPrefs.homeSidebarCollapsed);
    if (homeView) homeView.classList.toggle('sidebar-collapsed', collapsed);
    const collapseBtn = document.getElementById('btnCollapseHomeSidebar');
    const expandBtn = document.getElementById('btnExpandHomeSidebar');
    if (collapseBtn) collapseBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    if (expandBtn) expandBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  }

  _updateHomeStatusStrip() {
    const modelLabel = document.getElementById('homeModelLabel');
    const shortModelText = this.provider.model
      ? this.provider.model.split('/').pop()
      : 'Setup';
    const fullModelText = this.provider.model
      ? `${this.provider.preset.name} · ${shortModelText}`
      : `${this.provider.preset.name} · Setup`;
    if (modelLabel) {
      modelLabel.textContent = fullModelText;
    }
    ['homePopoverModelName', 'wsPopoverModelName'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = fullModelText;
    });

    const readiness = inspectProviderReadiness(this.provider, PROVIDER_PRESETS);
    const isSim = typeof this.provider?.isSimulationActive === 'function'
      ? Boolean(this.provider.isSimulationActive())
      : false;
    const chrome = deriveHomeProviderChrome(readiness, isSim);

    const statusDot = document.getElementById('homeModelStatusDot');
    if (statusDot) statusDot.dataset.tone = chrome.tone;
    const modelBtn = document.getElementById('homeModelBtn');
    if (modelBtn) modelBtn.title = `${fullModelText} (${chrome.dotLabel})`;

    const composerShell = document.getElementById('homeComposerShell');
    const connectBar = document.getElementById('homeConnectBar');
    const connectDot = document.getElementById('homeConnectDot');
    const connectMsg = document.getElementById('homeConnectMsg');
    const connectPrimary = document.getElementById('btnHomeConnectPrimary');
    const connectGetKey = document.getElementById('btnHomeGetApiKey');
    if (composerShell && connectBar) {
      composerShell.classList.toggle('has-connect-bar', chrome.showConnectBar);
      connectBar.classList.toggle('hidden', !chrome.showConnectBar);
      if (connectDot) connectDot.dataset.tone = chrome.tone;
      if (connectMsg && chrome.connectMessage) connectMsg.textContent = chrome.connectMessage;
      if (connectPrimary && chrome.connectPrimaryLabel) connectPrimary.textContent = chrome.connectPrimaryLabel;
      if (connectGetKey) {
        const showGetKey = Boolean(
          chrome.showConnectBar &&
          !isSim &&
          readiness.needsKey &&
          isSafeExternalUrl(readiness.apiKeyUrl)
        );
        connectGetKey.classList.toggle('hidden', !showGetKey);
        if (showGetKey) {
          connectGetKey.setAttribute('href', readiness.apiKeyUrl);
          connectGetKey.setAttribute('title', `Open ${readiness.providerName} API key page`);
        } else {
          connectGetKey.removeAttribute('href');
        }
      }
    }

    this._syncComposerConnectCard();

    const promptVal = document.getElementById('homePromptInput')?.value || '';
    const uiGuide = this.uiLibraryManager?.buildPromptGuide() || '';
    const sysPrompt = uiGuide ? `${this.skillManager.getSystemPrompt()}\n\n${uiGuide}` : this.skillManager.getSystemPrompt();
    const budget = estimateContextBudget({
      systemPrompt: sysPrompt,
      userPrompt: promptVal,
      attachments: this.homeAttachments,
      contextWindow: this.provider.contextWindow,
    });
    const ring = computeTokenRingMetrics(budget.total, budget.limit);
    const ringBtn = document.getElementById('homeTokenRingBtn');
    const ringCircle = document.getElementById('homeTokenRingCircle');
    const ringPct = document.getElementById('homeTokenPctLabel');
    const tooltip = document.getElementById('homeTokenTooltip');
    if (ringBtn) {
      ringBtn.dataset.level = ring.level;
      ringBtn.setAttribute('aria-label', `Context token usage: ${ring.percent}% (${ring.detailLabel})`);
    }
    if (ringPct) {
      ringPct.textContent = `${ring.percent}%`;
    }
    if (ringCircle) {
      ringCircle.setAttribute('stroke-dasharray', String(ring.circumference));
      ringCircle.setAttribute('stroke-dashoffset', String(ring.strokeDashoffset));
    }
    if (tooltip) {
      tooltip.innerHTML = `
        <div class="ctx-pop-head">
          <span>Context Usage</span>
          <strong class="tabular-nums">${ring.percent}%</strong>
        </div>
        <div class="ctx-pop-total tabular-nums">${ring.detailLabel}</div>
        <div class="ctx-pop-divider"></div>
        <div class="ctx-pop-row"><span>System &amp; Skills</span><span class="tabular-nums">${budget.breakdown.system.toLocaleString()}</span></div>
        <div class="ctx-pop-row"><span>Current Prompt</span><span class="tabular-nums">${budget.breakdown.prompt.toLocaleString()}</span></div>
        ${budget.breakdown.images ? `<div class="ctx-pop-row"><span>Images (${this.homeAttachments.length})</span><span class="tabular-nums">${budget.breakdown.images.toLocaleString()}</span></div>` : ''}
      `;
    }
  }

  _scheduleThumbnailCapture(force = false) {
    if (!this.activeProjectId || !this.preview?.iframe) return;
    // Preserve crisp curated demo covers until user modifies/saves the demo project
    if (!force && DEMO_THUMBNAIL_MAP[this.activeProjectId] && !safeStorageGet(`wf_thumb_${this.activeProjectId}`, null)) {
      return;
    }
    const targetProjectId = this.activeProjectId;
    clearTimeout(this._thumbCaptureTimer);
    this._thumbCaptureTimer = setTimeout(async () => {
      if (this.activeProjectId !== targetProjectId || !this.preview?.iframe) return;
      const activeProj = this._getActiveProject();
      const dataUrl = await capturePreviewThumbnail(this.preview.iframe, activeProj || {});
      if (dataUrl) {
        setProjectThumbnail(targetProjectId, dataUrl);
      }
    }, force ? 650 : 1200);
  }

  _hydrateLiveCardThumbnails(grid) {
    if (this._thumbObserver) {
      this._thumbObserver.disconnect();
      this._thumbObserver = null;
    }
    const hosts = Array.from(grid.querySelectorAll('[data-live-thumb-project]'));
    if (!hosts.length || !this.preview) return;

    const mountFrame = (host) => {
      if (host.dataset.hydrated === '1') return;
      host.dataset.hydrated = '1';
      const pid = host.dataset.liveThumbProject;
      const vfs = safeStorageJsonGet(`wf_vfs_${pid}`, null);
      if (!vfs || !Object.keys(vfs).length) return;

      const html = this.preview.buildPreviewHtml(vfs);
      const iframe = document.createElement('iframe');
      iframe.className = 'home-card-live-frame';
      iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin');
      iframe.setAttribute('tabindex', '-1');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.srcdoc = html;

      const applyScale = () => {
        const w = host.clientWidth || 320;
        const scale = Math.max(0.18, w / 1280);
        iframe.style.transform = `scale(${scale})`;
      };
      applyScale();
      iframe.addEventListener('load', () => {
        host.querySelector('.home-card-thumb-placeholder')?.remove();
        setTimeout(async () => {
          const proj = this.projectsList.find((item) => item.id === pid);
          const snap = await capturePreviewThumbnail(iframe, proj || {});
          if (snap) setProjectThumbnail(pid, snap);
        }, 900);
      });
      host.appendChild(iframe);
    };

    if (typeof IntersectionObserver !== 'undefined') {
      this._thumbObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              mountFrame(entry.target);
              this._thumbObserver?.unobserve(entry.target);
            }
          });
        },
        { rootMargin: '120px' }
      );
      hosts.forEach((h) => this._thumbObserver.observe(h));
    } else {
      hosts.forEach(mountFrame);
    }
  }

  _renderHomeProjects() {
    const sidebar = document.getElementById('homeSidebarProjects');
    if (sidebar) {
      sidebar.innerHTML = this.projectsList.map((p) => `
        <button type="button" class="home-nav-item" data-project-id="${escapeHtml(p.id)}">
          <i data-lucide="${escapeHtml(p.icon || 'folder')}"></i>
          <span class="truncate">${escapeHtml(p.name)}</span>
        </button>
      `).join('');
      sidebar.querySelectorAll('[data-project-id]').forEach((btn) => {
        btn.addEventListener('click', () => this.openProject(btn.dataset.projectId));
      });
    }

    const q = this.homeSearchQuery.trim();
    const filtered = filterAndSortHomeProjects(this.projectsList, {
      query: q,
      sort: this.homeProjectSort,
    });

    const clearBtn = document.getElementById('btnClearHomeSearch');
    if (clearBtn) clearBtn.classList.toggle('hidden', !q);

    const sortGroup = document.getElementById('homeProjectsSort');
    if (sortGroup) {
      sortGroup.querySelectorAll('[data-home-sort]').forEach((btn) => {
        const active = btn.dataset.homeSort === this.homeProjectSort;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      requestAnimationFrame(() => syncSlidingTabIndicator(sortGroup, '.is-active'));
    }

    const countEl = document.getElementById('homeProjectsCount');
    if (countEl) {
      countEl.textContent = q
        ? `${filtered.length} / ${this.projectsList.length}`
        : String(this.projectsList.length);
    }

    const grid = document.getElementById('homeProjectsGrid');
    if (!grid) return;

    if (!filtered.length) {
      const hasProjects = this.projectsList.length > 0;
      grid.innerHTML = `
        <div class="home-empty-state">
          <div class="home-empty-icon" aria-hidden="true">
            <i data-lucide="${hasProjects ? 'search-x' : 'folder-plus'}"></i>
          </div>
          <h3>${hasProjects ? 'No matching projects' : 'No projects yet'}</h3>
          <p>${hasProjects ? 'Try another search query or clear your filter to see all saved projects.' : 'Describe an app above or start a blank workspace to create your first project.'}</p>
          ${hasProjects
            ? '<button type="button" class="btn btn-outline home-empty-action" data-action="clear-home-search">Clear search</button>'
            : '<button type="button" class="btn btn-primary home-empty-action" data-action="new-project-empty">New project</button>'
          }
        </div>`;
      grid.querySelector('[data-action="clear-home-search"]')?.addEventListener('click', () => {
        this.homeSearchQuery = '';
        const input = document.getElementById('homeProjectSearch');
        if (input) {
          input.value = '';
          input.focus();
        }
        this._renderHomeProjects();
      });
      grid.querySelector('[data-action="new-project-empty"]')?.addEventListener('click', () => {
        this.createNewProject();
      });
      this._safeCreateIcons(grid);
      return;
    }

    grid.innerHTML = filtered.map((p, idx) => {
      const ago = timeAgo(p.updatedAt);
      let fileCount = 0;
      const vfs = safeStorageJsonGet(`wf_vfs_${p.id}`, null);
      if (vfs && typeof vfs === 'object') fileCount = Object.keys(vfs).length;
      const safeName = escapeHtml(p.name);
      const safeId = escapeHtml(p.id);
      const icon = escapeHtml(p.icon || 'code-2');
      const thumbSrc = getProjectThumbnail(p.id);
      const staggerMs = computeStaggerDelayMs(idx, { stepMs: 40, maxTotalMs: 280 });

      const thumbMarkup = thumbSrc
        ? `<img src="${escapeHtml(thumbSrc)}" alt="${safeName} preview" loading="lazy" referrerpolicy="no-referrer" />`
        : `<div class="home-card-thumb-fallback" data-live-thumb-project="${safeId}">
             <div class="home-card-thumb-placeholder">
               <i data-lucide="${icon}"></i>
               <span>Live preview</span>
             </div>
           </div>`;

      return `
        <article class="home-project-card wf-stagger-in" data-project-id="${safeId}" style="--wf-stagger:${staggerMs}ms">
          <button type="button" class="home-card-open" data-action="open-project" aria-label="Open ${safeName}">
            <div class="home-card-thumb">
              ${thumbMarkup}
            </div>
          </button>
          <div class="home-card-footer">
            <button type="button" class="home-card-open home-card-copy" data-action="open-project-title" aria-label="Open ${safeName} workspace">
              <h3 class="home-card-title">${safeName}</h3>
              <p class="home-card-meta">
                <span class="tabular-nums">${fileCount} file${fileCount === 1 ? '' : 's'}</span>
                ${ago ? `<span aria-hidden="true">·</span><span class="tabular-nums">${escapeHtml(ago)}</span>` : ''}
              </p>
            </button>
            <div class="home-card-actions">
              <button type="button" class="icon-action-btn" data-action="rename-project" title="Rename ${safeName}" aria-label="Rename ${safeName}">
                <i data-lucide="pencil"></i>
              </button>
              <button type="button" class="icon-action-btn" data-action="duplicate-project" title="Duplicate ${safeName}" aria-label="Duplicate ${safeName}">
                <i data-lucide="copy"></i>
              </button>
              <button type="button" class="icon-action-btn danger" data-action="delete-project" title="Delete ${safeName}" aria-label="Delete ${safeName}">
                <i data-lucide="trash-2"></i>
              </button>
            </div>
          </div>
        </article>`;
    }).join('');

    grid.querySelectorAll('.home-project-card').forEach((card) => {
      const id = card.dataset.projectId;
      card.querySelector('[data-action="open-project"]')?.addEventListener('click', () => this.openProject(id));
      card.querySelector('[data-action="open-project-title"]')?.addEventListener('click', () => this.openProject(id));
      card.querySelector('[data-action="rename-project"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.renameProject(id);
      });
      card.querySelector('[data-action="duplicate-project"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.duplicateProject(id);
      });
      card.querySelector('[data-action="delete-project"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.deleteProject(id);
      });
    });

    this._safeCreateIcons(grid);
    this._hydrateLiveCardThumbnails(grid);
  }

  _renderProjectsList() {
    const list = document.getElementById('sidebarProjectsList');
    if (list) {
      list.innerHTML = this.projectsList.map((p) => {
        const safeId = escapeHtml(p.id);
        const safeName = escapeHtml(p.name);
        return `
          <div class="project-dropdown-row" data-project-id="${safeId}">
            <button type="button" class="project-dropdown-item ${this.activeProjectId === p.id ? 'active' : ''}" data-action="switch">
              <i data-lucide="${escapeHtml(p.icon || 'folder')}"></i>
              <span class="truncate">${safeName}</span>
            </button>
            <button type="button" class="icon-action-btn" data-action="rename" title="Rename ${safeName}" aria-label="Rename ${safeName}">
              <i data-lucide="pencil"></i>
            </button>
            <button type="button" class="icon-action-btn danger" data-action="delete" title="Delete ${safeName}" aria-label="Delete ${safeName}">
              <i data-lucide="trash-2"></i>
            </button>
          </div>`;
      }).join('');

      list.querySelectorAll('.project-dropdown-row').forEach((row) => {
        const id = row.dataset.projectId;
        row.querySelector('[data-action="switch"]')?.addEventListener('click', () => {
          this.openProject(id);
          this.toggleProjectDropdown(false);
        });
        row.querySelector('[data-action="rename"]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.renameProject(id);
        });
        row.querySelector('[data-action="delete"]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.deleteProject(id);
        });
      });

      this._safeCreateIcons(list);
    }

    const activeProj = this._getActiveProject();
    const nameEl = document.getElementById('activeProjectName');
    if (nameEl) nameEl.textContent = activeProj ? activeProj.name : 'No Project';
    const titleEl = document.getElementById('workspaceProjectTitle');
    if (titleEl) titleEl.textContent = activeProj ? activeProj.name : 'project';
    this._syncEditorShell();
  }

  toggleProjectDropdown(force) {
    const dd = document.getElementById('projectDropdown');
    if (!dd) return;
    const next = typeof force === 'boolean' ? force : !dd.classList.contains('open');
    dd.classList.toggle('open', next);
    document.getElementById('projectNameBtn')?.setAttribute('aria-expanded', next ? 'true' : 'false');
  }

  openProject(projectId) {
    const proj = this.projectsList.find((p) => p.id === projectId);
    if (!proj) return;

    this.activeProjectId = projectId;
    if (!Array.isArray(proj.pinnedFiles)) proj.pinnedFiles = [];
    if (typeof proj.customInstructions !== 'string') proj.customInstructions = '';
    proj.updatedAt = Date.now();
    this._saveProjects();
    safeStorageSet(STORAGE_KEYS.LAST_PROJECT, projectId);

    // Apply per-project model override if set; otherwise restore global Build default
    if (proj.modelOverride?.modelId && typeof this.provider?.applySessionModelOverride === 'function') {
      this.provider.applySessionModelOverride(proj.modelOverride);
    } else if (
      this.provider?.roleModels?.build &&
      typeof this.provider?.applySessionModelOverride === 'function'
    ) {
      const defProviderId = this.provider.defaultBuildProviderId || this.provider.type;
      if (this.provider.model !== this.provider.roleModels.build || this.provider.type !== defProviderId) {
        this.provider.applySessionModelOverride({
          providerId: defProviderId,
          modelId: this.provider.roleModels.build,
        });
      }
    }

    this.turnBaselines = {};
    this.closeActivityDrawer();
    this.openTabs = [];
    this.draftFiles = {};
    this.dirtyFiles.clear();
    this.fileSearchQuery = '';
    const fsInput = document.getElementById('fileSearchInput');
    if (fsInput) fsInput.value = '';

    this._loadVFS(projectId);
    this.sessionBaseline = JSON.parse(JSON.stringify(this.VFS));
    this.diffBaselineId = 'session';
    if (this.activeFilePath) this.openTabs = [this.activeFilePath];
    this._renderFileTree();
    this._renderEditorTabs();
    this.openFile(this.activeFilePath, false);
    this._updateUnsavedBar();

    this.preview.clearSelectedElement();
    this.preview.clearConsole();
    this.preview.clearNetwork();
    this.preview.update(this.VFS);
    this._renderProjectsList();
    this._renderCheckpointsBadge();
    this._renderPinnedStrip();

    this.conversationHistory = safeStorageJsonGet(`wf_chat_llm_${projectId}`, []) || [];
    const chatMsgs = document.getElementById('chatMessages');
    if (chatMsgs) {
      window.WebForgeEditorShell?.unmountAllTurnActivities?.();
      this._ensureWorkspaceChatBindings();
      const savedUI = safeStorageGet(`wf_chat_ui_${projectId}`, '');
      if (savedUI) {
        chatMsgs.innerHTML = savedUI;
        this._normalizeSavedChatUI(chatMsgs);
        this._bindChatMessageActions(chatMsgs);
        this._workspaceStarters = [];
      } else {
        this._mountWorkspaceEmptyState(chatMsgs, proj);
      }
      this._safeCreateIcons(chatMsgs);
      this._chatScrollCtrl?.scrollToBottom({ force: true, smooth: false });
    }

    this.switchWorkspaceView('preview');
    this._updateRevertButtonState();
    this._updateContextBudgetMeter();
    this._syncComposerModelEffort();
    this._syncComposerSendState();
    this._renderSkillsIndicator();
    this._renderMessageQueue();
    this._closeSlashMenu();
    this._toggleComposerPopover('', false);
    this._updateDiffBadges();
    this._updateDevtoolsBadges();
    this._renderDevtoolsContent();
    this._lastSavedAt = proj.updatedAt || Date.now();
    this._updateSaveStatus();
    this._loadProjectMemory(projectId);
    this._loadBranchState(projectId);
    this._renderBranchBar();
    this.showWorkspaceView();

    const pendingJob = this._loadGenJob();
    const canRetry = pendingJob && pendingJob.projectId === projectId && pendingJob.userMessage && pendingJob.status === 'running';
    this._lastFailedJob = canRetry ? pendingJob : null;
    this._setRetryAvailable(!!canRetry);
  }

  createNewProject(customName = '') {
    const cleanName = typeof customName === 'string' ? customName.trim() : '';
    const newProj = {
      id: generateId(),
      name: cleanName || `Project ${this.projectsList.length + 1}`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      pinnedFiles: ['src/App.jsx'],
      customInstructions: '',
    };
    this.projectsList.unshift(newProj);
    this._saveProjects();
    safeStorageSet(`wf_vfs_${newProj.id}`, JSON.stringify(DEFAULT_VFS), newProj.id);
    this.openProject(newProj.id);
    return newProj;
  }

  async renameProject(projectId) {
    const proj = this.projectsList.find((p) => p.id === projectId);
    if (!proj) return;
    const nextName = await this.openAppPromptModal({
      title: 'Rename Project',
      message: 'Enter a new name for this project:',
      showInput: true,
      inputValue: proj.name,
      placeholder: 'My WebForge App',
      confirmText: 'Rename',
    });
    if (!nextName || nextName === proj.name) return;
    proj.name = nextName;
    proj.updatedAt = Date.now();
    this._saveProjects();
    this._renderProjectsList();
    this._renderHomeProjects();
    this.showToast(`Renamed to "${nextName}"`);
  }

  duplicateProject(projectId) {
    const orig = this.projectsList.find((p) => p.id === projectId);
    if (!orig) return;
    const vfs = safeStorageJsonGet(`wf_vfs_${projectId}`, DEFAULT_VFS) || DEFAULT_VFS;
    const copy = {
      id: generateId(),
      name: `${orig.name} Copy`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      icon: orig.icon || 'code-2',
      tagline: orig.tagline || 'Duplicated project',
      pinnedFiles: [...(orig.pinnedFiles || [])],
      customInstructions: orig.customInstructions || '',
    };
    this.projectsList.unshift(copy);
    this._saveProjects();
    safeStorageSet(`wf_vfs_${copy.id}`, JSON.stringify(vfs), copy.id);
    this._renderProjectsList();
    this._renderHomeProjects();
    this.showToast(`Duplicated "${orig.name}"`);
  }

  async deleteProject(projectId) {
    const proj = this.projectsList.find((p) => p.id === projectId);
    if (!proj) return;
    const ok = await this.openAppPromptModal({
      title: 'Delete Project',
      message: `Delete "${proj.name}"? All files, checkpoints, and chat history for this project will be removed.`,
      confirmText: 'Delete Project',
      danger: true,
    });
    if (!ok) return;

    this.projectsList = this.projectsList.filter((p) => p.id !== projectId);
    this._saveProjects();
    ['wf_vfs_', 'wf_chat_llm_', 'wf_chat_ui_', 'wf_vfs_history_', 'wf_project_summary_', 'wf_checkpoints_', 'wf_project_memory_', 'wf_branches_'].forEach((prefix) => {
      try { localStorage.removeItem(prefix + projectId); } catch {}
    });
    removeProjectThumbnail(projectId);
    if (this._activeGenJob?.projectId === projectId || this._loadGenJob()?.projectId === projectId) {
      this._clearGenJob();
    }

    this._renderProjectsList();
    this._renderHomeProjects();
    if (this.activeProjectId === projectId) {
      this.toggleProjectDropdown(false);
      this.showHomeView();
    }
    this.showToast(`Deleted "${proj.name}"`);
  }

  sendHomePrompt() {
    const input = document.getElementById('homePromptInput');
    const msg = (input?.value || '').trim();
    if (!msg && !this.homeAttachments.length && !this.homeComponentAttachments.length) return;
    triggerPeakEndBurst(document.getElementById('homeSendBtn'));
    if (input) {
      input.value = '';
      input.style.height = 'auto';
    }

    const attachments = this.homeAttachments.slice();
    const compAttachments = this.homeComponentAttachments.slice();
    this.homeAttachments = [];
    this.homeComponentAttachments = [];
    this._renderAttachments('home');

    this.createNewProject();
    this.wsAttachments = attachments;
    this.wsComponentAttachments = compAttachments;
    this._renderAttachments('ws');

    const chatInput = document.getElementById('chatInput');
    if (chatInput) {
      chatInput.value = msg || (compAttachments.length
        ? `Build a polished web app incorporating the attached ${compAttachments.map((c) => `"${c.name}"`).join(', ')} UI component${compAttachments.length === 1 ? '' : 's'}.`
        : 'Build a web app matching the attached screenshot design.');
    }
    requestAnimationFrame(() => this.sendChatMessage());
  }

  _handlePromptBuilderContinue(promptText, meta = {}) {
    const fromHome = this.isHomeViewActive();
    const isFreshStarter =
      Boolean(this.activeProjectId) &&
      isStarterBoilerplateVfs(this.VFS) &&
      !this.conversationHistory.some((m) => m.role === 'user');

    const siteName = String(meta?.siteName || '').trim();

    // Never overwrite an existing user/demo project (e.g. Sola Ceramic Studio) when launching a Prompt Studio blueprint!
    if (fromHome || !this.activeProjectId || !isFreshStarter) {
      this.createNewProject(siteName);
    } else {
      this.showWorkspaceView();
      if (siteName && this.activeProjectId) {
        const proj = this.projectsList.find((p) => p.id === this.activeProjectId);
        if (proj) {
          proj.name = siteName;
          this._saveProjects();
          const titleEl = document.getElementById('wsProjectName');
          if (titleEl) titleEl.textContent = siteName;
          this._renderProjectsList?.();
          this._syncEditorShell?.();
        }
      }
    }

    const orderedSlots = Array.isArray(meta?.orderedSlots) ? meta.orderedSlots : [];
    const rawFreedom = Number(meta?.freedomLevel || 2);
    const blueprintAdherence = rawFreedom <= 1 ? 'strict' : rawFreedom >= 3 ? 'creative' : 'guided';

    const input = document.getElementById('chatInput');
    if (input) {
      input.value = '';
      this.autoGrow(input);
    }
    requestAnimationFrame(() =>
      this.sendChatMessage({
        customUserMessage: promptText,
        forceMode: 'BUILD',
        blueprintComponents: orderedSlots,
        blueprintAdherence,
      })
    );
  }

  // ── VFS, Multi-Tab Editor, File Pinning ──

  _loadVFS(projectId) {
    const saved = safeStorageJsonGet(`wf_vfs_${projectId}`, null);
    this.VFS = saved && Object.keys(saved).length ? saved : { ...DEFAULT_VFS };
    this.activeFilePath = this._pickDefaultActiveFile(this.VFS);
  }

  _pickDefaultActiveFile(vfs = this.VFS) {
    if (vfs['src/App.jsx'] !== undefined) return 'src/App.jsx';
    if (vfs['src/App.tsx'] !== undefined) return 'src/App.tsx';
    if (vfs['index.html'] !== undefined) return 'index.html';
    return Object.keys(vfs).sort()[0] || '';
  }

  _saveVFS() {
    if (this.activeProjectId) {
      this._updateSaveStatus({ isSaving: true });
      const ok = safeStorageSet(`wf_vfs_${this.activeProjectId}`, JSON.stringify(this.VFS), this.activeProjectId);
      this._lastSavedAt = Date.now();
      clearTimeout(this._saveStatusTimer);
      this._saveStatusTimer = setTimeout(() => {
        this._updateSaveStatus({ saveError: ok === false ? 'Local storage quota reached' : '' });
      }, 220);
    }
    this._updateDiffBadges();
    this._updateContextBudgetMeter();
    this._updateDevtoolsBadges();
  }

  _updateSaveStatus({ isSaving = false, saveError = '' } = {}) {
    const dirtyCount = this._getDirtyFilePaths().length;
    if (this._editorShellState) {
      this._editorShellState.saveState = {
        dirtyCount,
        isSaving,
        saveError,
        lastSavedAt: this._lastSavedAt,
      };
      this._syncEditorShell();
      return;
    }
    const slot = document.getElementById('wsSaveStatus');
    if (!slot) return;
    const status = deriveSaveStatus({
      dirtyCount,
      isSaving,
      saveError,
      lastSavedAt: this._lastSavedAt,
    });
    slot.innerHTML = renderSaveStatus(status);
  }

  saveManualCheckpointNow(customLabel = '') {
    if (!this.activeProjectId) return null;
    const label =
      String(customLabel || '').trim() ||
      `Manual checkpoint (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`;
    const cp = createCheckpoint({
      projectId: this.activeProjectId,
      label,
      files: this.VFS,
      type: 'manual',
    });
    this._renderCheckpointsBadge();
    this._updateSaveStatus();
    return cp;
  }

  _ensureValidActiveFile(preferredPath) {
    if (preferredPath && this.VFS[preferredPath] !== undefined) {
      this.activeFilePath = preferredPath;
    } else if (!this.activeFilePath || this.VFS[this.activeFilePath] === undefined) {
      this.activeFilePath = this._pickDefaultActiveFile(this.VFS);
    }
    this.openTabs = this.openTabs.filter((t) => this.VFS[t] !== undefined);
    if (this.activeFilePath && !this.openTabs.includes(this.activeFilePath)) {
      this.openTabs.push(this.activeFilePath);
    }
    this._syncEditorContent();
    this._renderEditorTabs();
  }

  _getEditorFileContent(path) {
    if (!path) return '';
    if (Object.prototype.hasOwnProperty.call(this.draftFiles, path)) {
      return this.draftFiles[path];
    }
    return this.VFS[path] ?? '';
  }

  _isFileDirty(path) {
    if (!path) return false;
    return Object.prototype.hasOwnProperty.call(this.draftFiles, path) && this.draftFiles[path] !== this.VFS[path];
  }

  _getDirtyFilePaths() {
    return Object.keys(this.draftFiles).filter((p) => this.VFS[p] !== undefined && this.draftFiles[p] !== this.VFS[p]);
  }

  _updateUnsavedBar() {
    const bar = document.getElementById('editorUnsavedBar');
    const label = document.getElementById('editorUnsavedLabel');
    if (!bar) return;

    const dirtyPaths = this._getDirtyFilePaths();
    this._updateSaveStatus();
    if (!dirtyPaths.length) {
      bar.classList.add('hidden');
      return;
    }

    bar.classList.remove('hidden');
    if (label) {
      if (dirtyPaths.length === 1) {
        label.textContent = `Unsaved changes in ${dirtyPaths[0]}`;
      } else {
        label.textContent = `Unsaved changes in ${dirtyPaths.length} files (${dirtyPaths.map((p) => p.split('/').pop()).join(', ')})`;
      }
    }
  }

  _syncEditorContent() {
    const textarea = document.getElementById('codeEditor');
    const fileNameHeader = document.getElementById('activeFileName');
    const metaEl = document.getElementById('activeFileMeta');

    if (this.activeFilePath && this.VFS[this.activeFilePath] !== undefined) {
      const content = this._getEditorFileContent(this.activeFilePath);
      if (textarea) textarea.value = content;
      if (fileNameHeader) fileNameHeader.textContent = this.activeFilePath;
      if (metaEl) {
        const lineCount = content ? content.split('\n').length : 1;
        metaEl.textContent = `${lineCount} lines · ${content.length.toLocaleString()} chars`;
      }
    } else {
      if (textarea) textarea.value = '';
      if (fileNameHeader) fileNameHeader.textContent = 'No file selected';
      if (metaEl) metaEl.textContent = '';
    }
    this.updateCodeHighlight();
    this._updateUnsavedBar();
  }

  _getPinnedSet() {
    const proj = this._getActiveProject();
    return new Set(proj?.pinnedFiles || []);
  }

  togglePinFile(path) {
    const proj = this._getActiveProject();
    if (!proj || !path) return;
    if (!Array.isArray(proj.pinnedFiles)) proj.pinnedFiles = [];
    const idx = proj.pinnedFiles.indexOf(path);
    if (idx >= 0) {
      proj.pinnedFiles.splice(idx, 1);
      this.showToast(`Unpinned ${path}`);
    } else {
      proj.pinnedFiles.push(path);
      this.showToast(`Pinned ${path} to priority context`);
    }
    this._saveProjects();
    this._renderFileTree();
    this._renderPinnedStrip();
    this._updateContextBudgetMeter();
  }

  _renderPinnedStrip() {
    window.WebForgeEditorShell?.sync?.();
    const strip = document.getElementById('pinnedFilesStrip');
    if (!strip) return;
    const pinned = (this._getActiveProject()?.pinnedFiles || []).filter((p) => this.VFS[p] !== undefined);
    if (!pinned.length) {
      window.WebForgeEditorShell?.unmountPinnedFiles?.();
      strip.classList.add('hidden');
      strip.innerHTML = '';
      return;
    }
    strip.classList.remove('hidden');
    if (window.WebForgeEditorShell?.mountPinnedFiles) {
      window.WebForgeEditorShell.mountPinnedFiles(strip, {
        files: pinned,
        onOpenFile: (path) => this.openFile(path, true),
        onUnpinFile: (path) => this.togglePinFile(path),
      });
      return;
    }
    strip.innerHTML = `<span class="pinned-label"><i data-lucide="pin"></i> Pinned</span>` + pinned.map((p) => `
      <span class="pinned-item">
        <button type="button" class="pinned-open" data-pin-open="${escapeHtml(p)}">${escapeHtml(p.split('/').pop())}</button>
        <button type="button" class="pinned-remove" data-pin-remove="${escapeHtml(p)}" aria-label="Unpin ${escapeHtml(p)}"><i data-lucide="x"></i></button>
      </span>
    `).join('');

    strip.querySelectorAll('[data-pin-open]').forEach((btn) => {
      btn.addEventListener('click', () => this.openFile(btn.dataset.pinOpen, true));
    });
    strip.querySelectorAll('[data-pin-remove]').forEach((btn) => {
      btn.addEventListener('click', () => this.togglePinFile(btn.dataset.pinRemove));
    });
    this._safeCreateIcons(strip);
  }

  _renderFileTree() {
    const tree = document.getElementById('fileTree');
    if (!tree) return;
    const pinnedSet = this._getPinnedSet();
    const q = this.fileSearchQuery.trim().toLowerCase();

    const files = Object.keys(this.VFS)
      .filter((p) => !q || p.toLowerCase().includes(q))
      .sort((a, b) => {
        const pa = pinnedSet.has(a) ? 0 : 1;
        const pb = pinnedSet.has(b) ? 0 : 1;
        if (pa !== pb) return pa - pb;
        return a.localeCompare(b);
      });

    if (!files.length) {
      tree.innerHTML = `<div class="file-tree-empty">No matching files</div>`;
      return;
    }

    tree.innerHTML = files.map((path) => {
      const isActive = path === this.activeFilePath;
      const isPinned = pinnedSet.has(path);
      const parts = path.split('/');
      const name = parts[parts.length - 1];
      const folder = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
      const safePath = escapeHtml(path);

      let icon = 'file-text';
      if (/\.css$/i.test(path)) icon = 'palette';
      else if (/\.(jsx|tsx)$/i.test(path)) icon = 'atom';
      else if (/\.html$/i.test(path)) icon = 'file-code';
      else if (/\.(ts|js|json)$/i.test(path)) icon = 'braces';

      return `
        <div class="file-item ${isActive ? 'active' : ''}" data-path="${safePath}">
          <button type="button" class="file-item-open" data-action="open" title="${safePath}">
            <i data-lucide="${icon}"></i>
            <span class="file-item-name truncate">${escapeHtml(name)}</span>
            ${folder ? `<span class="file-item-dir truncate">${escapeHtml(folder)}</span>` : ''}
          </button>
          <div class="file-item-actions ${isPinned ? 'has-pin' : ''}">
            <button type="button" class="row-action-btn ${isPinned ? 'pinned' : ''}" data-action="pin" title="${isPinned ? 'Unpin from LLM context' : 'Pin to LLM context'}" aria-label="${isPinned ? 'Unpin' : 'Pin'} ${safePath}">
              <i data-lucide="pin"></i>
            </button>
            <button type="button" class="row-action-btn" data-action="rename" title="Rename ${safePath}" aria-label="Rename ${safePath}">
              <i data-lucide="pencil"></i>
            </button>
            <button type="button" class="row-action-btn danger" data-action="delete" title="Delete ${safePath}" aria-label="Delete ${safePath}">
              <i data-lucide="trash-2"></i>
            </button>
          </div>
        </div>`;
    }).join('');

    tree.querySelectorAll('.file-item').forEach((item) => {
      const path = item.dataset.path;
      item.querySelector('[data-action="open"]')?.addEventListener('click', () => this.openFile(path, false));
      item.querySelector('[data-action="pin"]')?.addEventListener('click', () => this.togglePinFile(path));
      item.querySelector('[data-action="rename"]')?.addEventListener('click', () => this.renameVFSFile(path));
      item.querySelector('[data-action="delete"]')?.addEventListener('click', () => this.deleteVFSFile(path));
    });

    this._safeCreateIcons(tree);
  }

  _renderEditorTabs() {
    const bar = document.getElementById('editorTabBar');
    if (!bar) return;
    this.openTabs = this.openTabs.filter((p) => this.VFS[p] !== undefined);
    if (this.activeFilePath && this.VFS[this.activeFilePath] !== undefined && !this.openTabs.includes(this.activeFilePath)) {
      this.openTabs.push(this.activeFilePath);
    }

    bar.innerHTML = this.openTabs.map((path) => {
      const isActive = path === this.activeFilePath;
      const isDirty = this._isFileDirty(path);
      const name = path.split('/').pop();
      const safePath = escapeHtml(path);
      return `
        <div class="editor-tab ${isActive ? 'active' : ''}" data-tab-path="${safePath}">
          <button type="button" class="editor-tab-select" data-action="switch-tab" title="${safePath}">
            <span>${escapeHtml(name)}</span>
            ${isDirty ? '<span class="tab-dirty-dot" aria-label="Unsaved edit"></span>' : ''}
          </button>
          ${this.openTabs.length > 1 ? `
            <button type="button" class="editor-tab-close" data-action="close-tab" aria-label="Close ${safePath}">
              <i data-lucide="x"></i>
            </button>` : ''}
        </div>`;
    }).join('');

    bar.querySelectorAll('[data-tab-path]').forEach((el) => {
      const p = el.dataset.tabPath;
      el.querySelector('[data-action="switch-tab"]')?.addEventListener('click', () => this.openFile(p, false));
      el.querySelector('[data-action="close-tab"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.closeTab(p);
      });
    });

    this._safeCreateIcons(bar);
  }

  async closeTab(path) {
    if (this._isFileDirty(path)) {
      const ok = await this.openAppPromptModal({
        title: 'Discard Unsaved Changes?',
        message: `"${path}" has unsaved edits. Close this tab and discard those edits?`,
        confirmText: 'Discard & Close',
        danger: true,
      });
      if (!ok) return;
      delete this.draftFiles[path];
    }
    this.openTabs = this.openTabs.filter((p) => p !== path);
    if (this.activeFilePath === path) {
      this.activeFilePath = this.openTabs[this.openTabs.length - 1] || this._pickDefaultActiveFile(this.VFS);
    }
    this._syncEditorContent();
    this._renderEditorTabs();
    this._renderFileTree();
  }

  openFile(path, switchTab = true) {
    if (this.VFS[path] === undefined) return;
    this.activeFilePath = path;
    if (!this.openTabs.includes(path)) this.openTabs.push(path);
    this._syncEditorContent();
    this._renderEditorTabs();
    this._renderFileTree();
    if (switchTab) this.switchWorkspaceView('files');
  }

  _escapeCode(value) {
    return String(value).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
  }

  _highlightCode(code, path = '') {
    const html = this._escapeCode(code || '');
    if (/\.css$/i.test(path)) {
      const cssToken = /(\/\*[\s\S]*?\*\/)|([.#]?[a-zA-Z_-][\w-]*)(\s*\{)|([\w-]+)(\s*:)|(:\s*)([^;{}]+)/g;
      return html.replace(cssToken, (match, comment, selector, brace, prop, colon, valuePrefix, value) => {
        if (comment) return `<span class="tok-comment">${comment}</span>`;
        if (selector) return `<span class="tok-selector">${selector}</span>${brace}`;
        if (prop) return `<span class="tok-attr">${prop}</span>${colon}`;
        return `${valuePrefix}<span class="tok-string">${value}</span>`;
      });
    }

    const jsToken = /(&lt;\/?)([A-Za-z][\w.]*)|\b(className|htmlFor|onClick|onChange|value|type|id|href|src|alt|placeholder|role|aria-[\w-]+)(=)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|\b(import|from|export|default|function|const|let|var|return|if|else|for|while|try|catch|async|await|new|class|extends|useState|useEffect|useMemo|useRef)\b|\b(true|false|null|undefined|\d+(?:\.\d+)?)\b/g;
    return html.replace(jsToken, (match, tagPrefix, tag, attr, attrEq, string, comment, keyword, number) => {
      if (tag) return `${tagPrefix}<span class="tok-tag">${tag}</span>`;
      if (attr) return `<span class="tok-attr">${attr}</span>${attrEq}`;
      if (string) return `<span class="tok-string">${string}</span>`;
      if (comment) return `<span class="tok-comment">${comment}</span>`;
      if (keyword) return `<span class="tok-keyword">${keyword}</span>`;
      if (number) return `<span class="tok-number">${number}</span>`;
      return match;
    });
  }

  updateCodeHighlight() {
    const textarea = document.getElementById('codeEditor');
    const highlight = document.getElementById('codeHighlight');
    const gutter = document.getElementById('codeGutter');
    if (!textarea || !highlight) return;

    const val = textarea.value || '';
    highlight.innerHTML = this._highlightCode(val, this.activeFilePath) + '\n';
    highlight.scrollTop = textarea.scrollTop;
    highlight.scrollLeft = textarea.scrollLeft;

    if (gutter) {
      const count = val.split('\n').length;
      const lines = [];
      for (let i = 1; i <= count; i++) lines.push(i);
      gutter.textContent = lines.join('\n');
      gutter.scrollTop = textarea.scrollTop;
    }
  }

  _setupEditor() {
    const textarea = document.getElementById('codeEditor');
    if (!textarea) return;

    const recordDraft = () => {
      this.updateCodeHighlight();
      if (!this.activeFilePath) return;
      const val = textarea.value;
      if (val === this.VFS[this.activeFilePath]) {
        delete this.draftFiles[this.activeFilePath];
      } else {
        this.draftFiles[this.activeFilePath] = val;
      }

      const metaEl = document.getElementById('activeFileMeta');
      if (metaEl) {
        const lineCount = val ? val.split('\n').length : 1;
        metaEl.textContent = `${lineCount} lines · ${val.length.toLocaleString()} chars`;
      }
      this._renderEditorTabs();
      this._updateUnsavedBar();
    };

    textarea.addEventListener('input', recordDraft);
    textarea.addEventListener('scroll', () => this.updateCodeHighlight());
    textarea.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        this.saveActiveFileEdits();
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        const start = textarea.selectionStart;
        textarea.value = textarea.value.substring(0, start) + '  ' + textarea.value.substring(textarea.selectionEnd);
        textarea.selectionStart = textarea.selectionEnd = start + 2;
        recordDraft();
      }
    });
  }

  discardActiveFileEdits() {
    const dirtyPaths = this._getDirtyFilePaths();
    if (!dirtyPaths.length) return;

    // Discard all current unsaved drafts cleanly
    this.draftFiles = {};
    this._syncEditorContent();
    this._renderEditorTabs();
    this._updateUnsavedBar();
    this.showToast(`Discarded unsaved edit${dirtyPaths.length === 1 ? '' : 's'}`);
  }

  saveActiveFileEdits() {
    const dirtyPaths = this._getDirtyFilePaths();
    if (!dirtyPaths.length || !this.activeProjectId) return;

    const vfsBefore = JSON.parse(JSON.stringify(this.VFS));
    this.saveVFSHistory();

    for (const path of dirtyPaths) {
      this.VFS[path] = this.draftFiles[path];
    }
    this.draftFiles = {};

    const proj = this._getActiveProject();
    if (proj) {
      proj.updatedAt = Date.now();
      this._saveProjects();
    }

    this._saveVFS();
    this._renderEditorTabs();
    this._updateUnsavedBar();
    this.preview.update(this.VFS);
    this._scheduleThumbnailCapture(true);
    if (this.stageView === 'diff') this._renderDiffView();

    const changedNames = dirtyPaths.map((p) => p.split('/').pop()).join(', ');
    const cp = createCheckpoint({
      projectId: this.activeProjectId,
      label: `Manual edit: ${changedNames}`,
      files: this.VFS,
      prevFiles: vfsBefore,
      type: 'manual',
    });
    this._renderCheckpointsBadge();

    const fileDiffs = computeFileSetDiff(vfsBefore, this.VFS);
    this._appendVersionCardInChat({
      title: 'Manual code edit saved',
      meta: `${dirtyPaths.length} file${dirtyPaths.length === 1 ? '' : 's'}`,
      fileDiffs,
      checkpoint: cp,
      revertLabel: 'Revert to Before Edit',
    });

    this.showToast(`Saved ${changedNames}`);
  }

  _appendVersionCardInChat({ title, meta, fileDiffs = [], checkpoint = null, revertLabel = 'Revert to Before Edit' }) {
    const turnId = `turn-action-${generateId()}`;
    const turn = createActivityTurnState({ turnId, mode: 'KIT', prompt: title });
    turn.steps = [
      { key: 'apply', label: title, codeLabel: '', status: 'done' },
      ...fileDiffs.slice(0, 6).map((d, idx) => ({
        key: `file-${idx}`,
        label: 'Updated',
        codeLabel: d.path,
        status: 'done',
      })),
    ];
    finalizeActivityTurn(turn, {
      status: 'done',
      headline: title,
      elapsedSec: '0.1',
      files: fileDiffs,
      checkpointId: checkpoint?.id || '',
      hasBeforeFiles: Boolean(checkpoint?.beforeFiles),
    });
    turn.revertLabel = revertLabel || 'Revert to Before Turn';
    this._activityTurns.set(turnId, turn);

    const bubbleId = this._addMessageBubble('ai', this._renderLovableCardHtml(turn));
    if (bubbleId) this._turnBubbleMap.set(turnId, bubbleId);
    this._saveChatHistory();
  }

  _syncVfsSurfaceAfterMutation() {
    this._ensureValidActiveFile(this.activeFilePath);
    this._saveVFS();
    this._renderFileTree();
    this._syncEditorContent?.();
    this._updateUnsavedBar();
    this._updateDiffBadges();
    this.preview.update(this.VFS);
    this._scheduleThumbnailCapture(true);
    if (this.stageView === 'diff') this._renderDiffView();
  }

  async revertToBeforeCheckpoint(checkpointId) {
    if (!this.activeProjectId || !checkpointId) return;
    const cp = getCheckpoint(this.activeProjectId, checkpointId);
    const targetFiles = cp?.beforeFiles || null;
    if (!cp || !targetFiles) {
      return this.showPromiseToast({
        message: 'Previous version snapshot unavailable for this checkpoint',
        tone: 'error',
      });
    }

    const prevVfs = JSON.parse(JSON.stringify(this.VFS || {}));
    this.saveVFSHistory();
    this.draftFiles = {};
    this.VFS = JSON.parse(JSON.stringify(targetFiles));
    this._syncVfsSurfaceAfterMutation();

    this.showPromiseToast({
      message: `Restored workspace to before "${cp.label}"`,
      tone: 'success',
      actionLabel: 'Undo',
      onAction: () => {
        this.draftFiles = {};
        this.VFS = JSON.parse(JSON.stringify(prevVfs));
        this._syncVfsSurfaceAfterMutation();
        this.showPromiseToast({ message: `Undid restore of "${cp.label}"`, tone: 'info' });
      },
    });
  }

  applyActiveUiLibraryToProject(libraryId) {
    if (!this.activeProjectId) {
      return this.showToast('Open a project first to apply a UI kit', true);
    }
    const lib = this.uiLibraryManager.getLibrary(libraryId);
    if (!lib) return;

    const vfsBefore = JSON.parse(JSON.stringify(this.VFS));
    this.saveVFSHistory();
    const { nextVfs, addedPaths } = this.uiLibraryManager.applyLibraryToVfs(this.VFS, lib.id);
    this.VFS = nextVfs;
    this.uiLibraryManager.setActiveLibrary(lib.id);
    this.syncUiLibraryIndicators();

    this._saveVFS();
    this._renderFileTree();
    this._ensureValidActiveFile(this.activeFilePath);
    this.preview.update(this.VFS);
    this._scheduleThumbnailCapture(true);

    const cp = createCheckpoint({
      projectId: this.activeProjectId,
      label: `Applied UI Library: ${lib.name}`,
      files: this.VFS,
      prevFiles: vfsBefore,
      type: 'manual',
    });
    this._renderCheckpointsBadge();

    const fileDiffs = computeFileSetDiff(vfsBefore, this.VFS);
    this._appendVersionCardInChat({
      title: `Bundled ${lib.name} UI Kit`,
      meta: `${addedPaths.length} files`,
      fileDiffs,
      checkpoint: cp,
      revertLabel: 'Revert to Before UI Kit',
    });

    document.getElementById('uiLibraryModal')?.close();
    this.showToast(`Applied "${lib.name}" UI kit (${addedPaths.join(', ')})`);
  }

  insertUiElementIntoProject(lib, element) {
    if (!this.activeProjectId) {
      return this.showToast('Open a project first to insert components', true);
    }
    if (!lib || !element) return;

    const vfsBefore = JSON.parse(JSON.stringify(this.VFS));
    this.saveVFSHistory();

    if (!this.VFS['src/styles/ui-tokens.css'] || !this.VFS['src/components/ui.jsx']) {
      const { nextVfs } = this.uiLibraryManager.applyLibraryToVfs(this.VFS, lib.id);
      this.VFS = nextVfs;
    }

    const pascal = String(element.name || 'CustomElement')
      .replace(/[^a-zA-Z0-9]+/g, ' ')
      .trim()
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join('') || 'CustomElement';
    const targetPath = element.targetPath || `src/components/${pascal}.jsx`;

    if (element.companionFiles && typeof element.companionFiles === 'object') {
      for (const [compPath, compCode] of Object.entries(element.companionFiles)) {
        if (compPath && typeof compCode === 'string' && !this.VFS[compPath]) {
          this.VFS[compPath] = compCode;
        }
      }
    }

    const code = (element.code || '').trim();
    const wrapped = /export\s+/.test(code)
      ? code
      : `import React from 'react';\nimport * as UI from './ui';\n\nexport function ${pascal}() {\n  return (\n    <div className="wf-ui-scope">\n      ${code}\n    </div>\n  );\n}\nexport default ${pascal};\n`;

    this.VFS[targetPath] = wrapped;
    this._saveVFS();
    this._renderFileTree();
    this.openFile(targetPath, true);
    this.preview.update(this.VFS);

    const cp = createCheckpoint({
      projectId: this.activeProjectId,
      label: `Inserted ${element.name}`,
      files: this.VFS,
      prevFiles: vfsBefore,
      type: 'manual',
    });
    this._renderCheckpointsBadge();

    this._appendVersionCardInChat({
      title: `Inserted ${element.name} (${lib.name})`,
      meta: targetPath,
      fileDiffs: computeFileSetDiff(vfsBefore, this.VFS),
      checkpoint: cp,
      revertLabel: 'Revert Insert',
    });

    document.getElementById('uiLibraryModal')?.close();
    this.showToast(`Inserted ${targetPath}`);
  }

  async createVFSFile() {
    if (!this.activeProjectId) return this.showToast('Open a project first', true);
    const raw = await this.openAppPromptModal({
      title: 'New File',
      message: 'Enter a relative file path inside the project (e.g. src/components/Card.jsx):',
      showInput: true,
      inputValue: 'src/components/',
      placeholder: 'src/components/Card.jsx',
      confirmText: 'Create File',
    });
    if (!raw) return;
    const clean = sanitizeVfsPath(raw);
    if (!clean || clean.endsWith('/')) return this.showToast('Enter a valid file path', true);
    if (this.VFS[clean] !== undefined) {
      this.openFile(clean, true);
      return this.showToast(`"${clean}" already exists`);
    }

    this.saveVFSHistory();
    const baseName = clean.split('/').pop().replace(/\.[^.]+$/, '') || 'Component';
    const compName = baseName.replace(/[^a-zA-Z0-9]/g, '') || 'Component';
    if (/\.(jsx|tsx)$/i.test(clean)) {
      this.VFS[clean] = `import React from 'react';\n\nexport default function ${compName}() {\n  return (\n    <div className="p-4">\n      <h2>${compName}</h2>\n    </div>\n  );\n}\n`;
    } else if (/\.css$/i.test(clean)) {
      this.VFS[clean] = `/* ${clean} */\n`;
    } else if (/\.json$/i.test(clean)) {
      this.VFS[clean] = '{\n  \n}\n';
    } else if (/\.html$/i.test(clean)) {
      this.VFS[clean] = `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>WebForge App</title>\n</head>\n<body>\n  <main></main>\n</body>\n</html>\n`;
    } else {
      this.VFS[clean] = `// ${clean}\n`;
    }

    this._saveVFS();
    this.openFile(clean, true);
    this.preview.update(this.VFS);
    this.showToast(`Created ${clean}`);
  }

  async renameVFSFile(oldPath) {
    if (!oldPath || this.VFS[oldPath] === undefined) return;
    const raw = await this.openAppPromptModal({
      title: 'Rename File',
      message: `Rename "${oldPath}" to:`,
      showInput: true,
      inputValue: oldPath,
      placeholder: oldPath,
      confirmText: 'Rename',
    });
    if (!raw) return;
    const nextPath = sanitizeVfsPath(raw);
    if (!nextPath || nextPath.endsWith('/')) return this.showToast('Invalid file path', true);
    if (nextPath === oldPath) return;
    if (this.VFS[nextPath] !== undefined) return this.showToast(`"${nextPath}" already exists`, true);

    this.saveVFSHistory();
    this.VFS[nextPath] = this.VFS[oldPath];
    delete this.VFS[oldPath];
    const proj = this._getActiveProject();
    if (proj?.pinnedFiles) {
      proj.pinnedFiles = proj.pinnedFiles.map((p) => (p === oldPath ? nextPath : p));
      this._saveProjects();
    }
    this.openTabs = this.openTabs.map((p) => (p === oldPath ? nextPath : p));
    if (this.activeFilePath === oldPath) this.activeFilePath = nextPath;

    this._saveVFS();
    this._renderPinnedStrip();
    this.openFile(this.activeFilePath, false);
    this.preview.update(this.VFS);
    this.showToast(`Renamed to ${nextPath}`);
  }

  async deleteVFSFile(path) {
    if (!path || this.VFS[path] === undefined) return;
    if (Object.keys(this.VFS).length <= 1) return this.showToast('Cannot delete the last remaining file', true);
    const ok = await this.openAppPromptModal({
      title: 'Delete File',
      message: `Delete "${path}" from this project? You can undo with History Revert or Checkpoints.`,
      confirmText: 'Delete',
      danger: true,
    });
    if (!ok) return;

    this.saveVFSHistory();
    delete this.VFS[path];
    const proj = this._getActiveProject();
    if (proj?.pinnedFiles) {
      proj.pinnedFiles = proj.pinnedFiles.filter((p) => p !== path);
      this._saveProjects();
    }
    this._ensureValidActiveFile();
    this._saveVFS();
    this._renderPinnedStrip();
    this._renderFileTree();
    this.preview.update(this.VFS);
    this.showToast(`Deleted ${path}`);
  }

  async resetProjectVFS() {
    const fileCount = Object.keys(this.VFS || {}).length;
    const ok = await this.requestToolApproval({
      title: 'Reset Workspace Files',
      toolName: 'VFS Reset',
      riskLevel: 'destructive',
      summary: 'Replace all workspace files with the starter React boilerplate.',
      input: {
        scope: `${fileCount} workspace file${fileCount === 1 ? '' : 's'}`,
        backup: 'Auto-checkpoint saved before reset',
      },
      impactItems: [
        `Replaces ${fileCount} workspace file${fileCount === 1 ? '' : 's'} with default starter files`,
        'Saves an automatic restore checkpoint first so you can undo anytime',
      ],
      confirmLabel: 'Hold to reset',
      cancelLabel: 'Cancel',
    });
    if (!ok) return;

    const prevVfs = JSON.parse(JSON.stringify(this.VFS || {}));
    this.saveManualCheckpointNow('Before workspace reset');
    this.saveVFSHistory();
    this.VFS = { ...DEFAULT_VFS };
    this._saveVFS();
    this._ensureValidActiveFile('src/App.jsx');
    this._renderFileTree();
    this.preview.update(this.VFS);
    this.showPromiseToast({
      message: 'Workspace reset to starter boilerplate',
      tone: 'info',
      actionLabel: 'Undo',
      onAction: () => {
        this.VFS = prevVfs;
        this._saveVFS();
        this._ensureValidActiveFile('src/App.jsx');
        this._renderFileTree();
        this.preview.update(this.VFS);
        this.showPromiseToast({ message: 'Restored workspace files', tone: 'success' });
      },
    });
  }

  // ── History & Checkpoints ──

  saveVFSHistory() {
    if (!this.activeProjectId) return;
    const key = `wf_vfs_history_${this.activeProjectId}`;
    const hist = safeStorageJsonGet(key, []) || [];
    const lastEntry = hist[hist.length - 1];
    if (lastEntry && JSON.stringify(lastEntry) === JSON.stringify(this.VFS)) return;
    hist.push(JSON.parse(JSON.stringify(this.VFS)));
    if (hist.length > 20) hist.shift();
    safeStorageSet(key, JSON.stringify(hist), this.activeProjectId);
    this._updateRevertButtonState();
  }

  revertVFS() {
    if (!this.activeProjectId) return;
    const key = `wf_vfs_history_${this.activeProjectId}`;
    const hist = safeStorageJsonGet(key, []) || [];
    if (!hist.length) return this.showToast('No previous version to revert to', true);

    const prev = hist.pop();
    safeStorageSet(key, JSON.stringify(hist), this.activeProjectId);
    this.draftFiles = {};
    this.VFS = prev;
    this._ensureValidActiveFile(this.activeFilePath);
    this._saveVFS();
    this._renderFileTree();
    this._updateUnsavedBar();
    this.preview.update(this.VFS);
    this._scheduleThumbnailCapture(true);
    this._updateRevertButtonState();
    if (this.stageView === 'diff') this._renderDiffView();
    this.showToast('Reverted to previous snapshot');
  }

  _updateRevertButtonState() {
    const btn = document.getElementById('btnRevertVFS');
    if (!btn) return;
    const hist = this.activeProjectId ? safeStorageJsonGet(`wf_vfs_history_${this.activeProjectId}`, []) : [];
    btn.disabled = !hist?.length;
  }

  _renderCheckpointsBadge() {
    const list = this.activeProjectId ? listCheckpoints(this.activeProjectId) : [];
    if (this._editorShellState) {
      this._editorShellState.checkpointsCount = list.length;
      this._syncEditorShell();
      return;
    }
    const btn = document.getElementById('btnCheckpointsModal');
    if (!btn) return;
    const countEl = btn.querySelector('.cp-count');
    if (countEl) {
      countEl.textContent = list.length ? `(${list.length})` : '';
    }
  }

  openCheckpointsModal() {
    if (!this.activeProjectId) return this.showToast('Open a project first', true);
    this._renderCheckpointsList();
    document.getElementById('checkpointsModal')?.showModal();
  }

  _renderCheckpointsList() {
    const listEl = document.getElementById('checkpointsList');
    if (!listEl || !this.activeProjectId) return;
    const cps = listCheckpoints(this.activeProjectId);
    if (!cps.length) {
      listEl.innerHTML = `<div class="cp-empty">No checkpoints saved yet. Create a manual checkpoint above or run an AI generation to create an automatic turn snapshot.</div>`;
      return;
    }

    listEl.innerHTML = cps.map((cp) => {
      const safeId = escapeHtml(cp.id);
      const changedCount = (cp.changedPaths || []).length;
      return `
        <div class="cp-row" data-cp-id="${safeId}">
          <div class="cp-row-main">
            <div class="cp-row-title">${escapeHtml(cp.label)}</div>
            <div class="cp-row-meta tabular-nums">
              <span>${cp.type === 'auto' ? 'Auto turn' : 'Manual'}</span>
              <span aria-hidden="true">·</span>
              <span>${cp.fileCount} file${cp.fileCount === 1 ? '' : 's'}</span>
              ${changedCount ? `<span aria-hidden="true">·</span><span>${changedCount} changed</span>` : ''}
              <span aria-hidden="true">·</span>
              <span>${escapeHtml(timeAgo(cp.timestamp))}</span>
            </div>
          </div>
          <div class="cp-row-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-action="diff-cp">Compare Diff</button>
            <button type="button" class="btn btn-outline btn-sm" data-action="restore-cp">Restore</button>
            <button type="button" class="icon-action-btn danger" data-action="delete-cp" aria-label="Delete checkpoint"><i data-lucide="trash-2"></i></button>
          </div>
        </div>`;
    }).join('');

    listEl.querySelectorAll('.cp-row').forEach((row) => {
      const id = row.dataset.cpId;
      row.querySelector('[data-action="diff-cp"]')?.addEventListener('click', () => {
        this.diffBaselineId = id;
        document.getElementById('checkpointsModal')?.close();
        this.switchWorkspaceView('diff');
      });
      row.querySelector('[data-action="restore-cp"]')?.addEventListener('click', () => this.restoreCheckpoint(id));
      row.querySelector('[data-action="delete-cp"]')?.addEventListener('click', () => {
        deleteCheckpoint(this.activeProjectId, id);
        this._renderCheckpointsList();
        this._renderCheckpointsBadge();
        if (this.stageView === 'diff') this._renderDiffView();
      });
    });
    this._safeCreateIcons(listEl);
  }

  createManualCheckpoint() {
    if (!this.activeProjectId) return;
    const input = document.getElementById('checkpointNameInput');
    const label = (input?.value || '').trim() || `Manual save ${formatTimeShort(Date.now())}`;
    const prevCp = listCheckpoints(this.activeProjectId)[0];
    createCheckpoint({
      projectId: this.activeProjectId,
      label,
      files: this.VFS,
      prevFiles: prevCp?.files || null,
      type: 'manual',
    });
    if (input) input.value = '';
    this._renderCheckpointsList();
    this._renderCheckpointsBadge();
    this.showToast(`Saved checkpoint "${label}"`);
  }

  async restoreCheckpoint(checkpointId, { preferBeforeIfCurrent = false } = {}) {
    const cp = getCheckpoint(this.activeProjectId, checkpointId);
    if (!cp) return;

    const alreadyMatchesCheckpoint =
      preferBeforeIfCurrent &&
      cp.beforeFiles &&
      computeFileSetDiff(cp.files || {}, this.VFS || {}).length === 0;

    const targetSnapshot = alreadyMatchesCheckpoint ? cp.beforeFiles : cp.files || {};
    const prevVfs = JSON.parse(JSON.stringify(this.VFS || {}));

    this.saveVFSHistory();
    this.draftFiles = {};
    this.VFS = JSON.parse(JSON.stringify(targetSnapshot));
    this._syncVfsSurfaceAfterMutation();
    document.getElementById('checkpointsModal')?.close();

    const msg = alreadyMatchesCheckpoint
      ? `Restored workspace to before "${cp.label}"`
      : `Restored checkpoint "${cp.label}"`;

    this.showPromiseToast({
      message: msg,
      tone: 'success',
      actionLabel: 'Undo',
      onAction: () => {
        this.draftFiles = {};
        this.VFS = JSON.parse(JSON.stringify(prevVfs));
        this._syncVfsSurfaceAfterMutation();
        this.showPromiseToast({ message: `Undid restore of "${cp.label}"`, tone: 'info' });
      },
    });
  }

  handleInlineFileDecision(turnId, filePath, action) {
    if (!turnId || !filePath) return;
    const turn = this.chatTurnStore.getTurn(turnId);
    const latest = turn ? this.chatTurnStore.getLatestAttempt(turn) : null;
    const edit = latest?.events.find(
      (ev) => ev.type === CHAT_EVENT_TYPES.FILE_EDIT && ev.path === filePath
    );
    if (!edit) return;

    const prevVfs = JSON.parse(JSON.stringify(this.VFS || {}));
    const res = applyFileEditDecision(this.VFS, edit, action);

    if (res.vfsChanged) {
      this.saveVFSHistory();
      if (this.draftFiles && Object.prototype.hasOwnProperty.call(this.draftFiles, filePath)) {
        delete this.draftFiles[filePath];
      }
      this.VFS = res.nextVfs;
      this._syncVfsSurfaceAfterMutation();
    }

    this.chatTurnStore.setFileEditStatus(turnId, filePath, res.nextStatus);
    this._rerenderInlineTurn(turnId);
    if (this.stageView === 'inspector') this._renderActivityDrawer();

    if (action === 'undo') {
      this.showPromiseToast({
        message: res.toastMessage || `Restored ${filePath}`,
        tone: 'info',
      });
      return;
    }

    this.showPromiseToast({
      message: res.toastMessage || `${action === 'accept' ? 'Accepted' : 'Reverted'} ${filePath}`,
      tone: 'success',
      actionLabel: 'Undo',
      onAction: () => {
        if (res.vfsChanged) {
          this.VFS = JSON.parse(JSON.stringify(prevVfs));
          this._syncVfsSurfaceAfterMutation();
        }
        this.chatTurnStore.setFileEditStatus(turnId, filePath, res.prevStatus);
        this._rerenderInlineTurn(turnId);
        if (this.stageView === 'inspector') this._renderActivityDrawer();
        this.showPromiseToast({ message: `Undid change to ${filePath}`, tone: 'info' });
      },
    });
  }

  handleBatchFileDecision(turnId, action = 'accept_all') {
    if (!turnId) return;
    const turn = this.chatTurnStore.getTurn(turnId);
    const latest = turn ? this.chatTurnStore.getLatestAttempt(turn) : null;
    const fileEdits = (latest?.events || []).filter(
      (ev) => ev.type === CHAT_EVENT_TYPES.FILE_EDIT
    );
    if (!fileEdits.length) return;

    const prevVfs = JSON.parse(JSON.stringify(this.VFS || {}));
    const res = applyBatchFileDecision(this.VFS, fileEdits, action);
    if (!res.count) return;

    if (res.vfsChanged) {
      this.saveVFSHistory();
      this.draftFiles = {};
      this.VFS = res.nextVfs;
      this._syncVfsSurfaceAfterMutation();
    }

    for (const u of res.updates) {
      this.chatTurnStore.setFileEditStatus(turnId, u.path, u.nextStatus);
    }
    this._rerenderInlineTurn(turnId);
    if (this.stageView === 'inspector') this._renderActivityDrawer();

    this.showPromiseToast({
      message: res.toastMessage,
      tone: 'success',
      actionLabel: 'Undo',
      onAction: () => {
        if (res.vfsChanged) {
          this.VFS = JSON.parse(JSON.stringify(prevVfs));
          this._syncVfsSurfaceAfterMutation();
        }
        for (const u of res.updates) {
          this.chatTurnStore.setFileEditStatus(turnId, u.path, u.prevStatus);
        }
        this._rerenderInlineTurn(turnId);
        if (this.stageView === 'inspector') this._renderActivityDrawer();
        this.showPromiseToast({ message: 'Undid batch file review', tone: 'info' });
      },
    });
  }

  // ── Interactive Diff Viewer ──

  _getBaselineVfs(baselineId = this.diffBaselineId) {
    if (!this.activeProjectId) return { label: 'Empty', files: {} };
    if (baselineId && this.turnBaselines[baselineId]) {
      return { label: 'Before Turn', files: this.turnBaselines[baselineId] };
    }
    if (baselineId === 'session' && this.sessionBaseline && Object.keys(this.sessionBaseline).length) {
      return { label: 'Session Start', files: this.sessionBaseline };
    }
    const cps = listCheckpoints(this.activeProjectId);
    if (baselineId && baselineId.startsWith('before:')) {
      const cpId = baselineId.slice('before:'.length);
      const found = cps.find((c) => c.id === cpId);
      if (found?.beforeFiles) return { label: `Before: ${found.label}`, files: found.beforeFiles };
    }
    if (baselineId && baselineId !== 'latest' && baselineId !== 'session') {
      const found = cps.find((c) => c.id === baselineId);
      if (found) return { label: found.label, files: found.files || {} };
    }
    if (cps.length) {
      return { label: cps[0].label, files: cps[0].files || {} };
    }
    const hist = safeStorageJsonGet(`wf_vfs_history_${this.activeProjectId}`, []) || [];
    if (hist.length) {
      return { label: 'Previous History Snapshot', files: hist[hist.length - 1] };
    }
    if (this.sessionBaseline && Object.keys(this.sessionBaseline).length) {
      return { label: 'Session Start', files: this.sessionBaseline };
    }
    return { label: 'Starter Boilerplate', files: DEFAULT_VFS };
  }

  _updateDiffBadges() {
    const { files: baseFiles } = this._getBaselineVfs();
    const diffs = computeFileSetDiff(baseFiles, this.VFS);
    if (this._editorShellState) {
      this._editorShellState.diffChangedCount = diffs.length;
      this._syncEditorShell();
      return;
    }
    const badge = document.getElementById('diffChangedBadge');
    if (badge) {
      badge.textContent = diffs.length ? String(diffs.length) : '';
      badge.classList.toggle('hidden', !diffs.length);
    }
  }

  openFileInDiff(path, baselineId = 'latest') {
    let resolvedBaseline = baselineId || 'latest';
    if (resolvedBaseline && resolvedBaseline !== 'latest' && resolvedBaseline !== 'session' && !resolvedBaseline.startsWith('before:')) {
      const cp = getCheckpoint(this.activeProjectId, resolvedBaseline);
      if (cp?.beforeFiles && computeFileSetDiff(cp.files || {}, this.VFS || {}).length === 0) {
        resolvedBaseline = `before:${cp.id}`;
      }
    }
    this.diffBaselineId = resolvedBaseline;
    this.diffSelectedFile = path;
    this.switchWorkspaceView('diff');
  }

  _renderDiffView() {
    const select = document.getElementById('diffBaselineSelect');
    const summaryEl = document.getElementById('diffSummaryMeta');
    const listEl = document.getElementById('diffFilesList');
    const bodyEl = document.getElementById('diffViewerBody');
    if (!listEl || !bodyEl) return;

    // Populate baseline selector options (native fallback or Kokonut LookSelectPopover)
    if (this.activeProjectId) {
      const options = [];
      if (this.sessionBaseline && Object.keys(this.sessionBaseline).length) {
        options.push({ value: 'session', label: 'Session Start' });
      }
      const cps = listCheckpoints(this.activeProjectId);
      cps.forEach((c) => {
        if (c.beforeFiles) {
          options.push({ value: `before:${c.id}`, label: `Before: ${c.label}` });
        }
        options.push({ value: c.id, label: `Checkpoint: ${c.label}` });
      });
      const hist = safeStorageJsonGet(`wf_vfs_history_${this.activeProjectId}`, []) || [];
      if (hist.length) {
        options.push({ value: 'latest', label: 'Previous History Snapshot' });
      }
      if (!options.length) {
        options.push({ value: 'latest', label: 'Starter Boilerplate' });
      }
      if (!options.some((o) => o.value === this.diffBaselineId)) {
        this.diffBaselineId = options[0].value;
      }
      if (this._editorShellState) {
        this._editorShellState.diffBaselineOptions = options;
        this._syncEditorShell();
      } else if (select && select.tagName === 'SELECT') {
        select.innerHTML = options.map((o) => `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`).join('');
        select.value = this.diffBaselineId;
      }
    }

    const { files: baseFiles } = this._getBaselineVfs(this.diffBaselineId);
    const diffs = computeFileSetDiff(baseFiles, this.VFS);
    const totalAdd = diffs.reduce((s, d) => s + d.added, 0);
    const totalDel = diffs.reduce((s, d) => s + d.removed, 0);

    if (summaryEl) {
      summaryEl.innerHTML = diffs.length
        ? `<span>${diffs.length} file${diffs.length === 1 ? '' : 's'} changed</span> <span class="diff-stat-add">+${totalAdd}</span> <span class="diff-stat-del">-${totalDel}</span>`
        : '<span>Working tree matches baseline</span>';
    }

    if (!diffs.length) {
      listEl.innerHTML = '<div class="file-tree-empty">No modified files</div>';
      bodyEl.innerHTML = `
        <div class="diff-empty-state">
          <i data-lucide="git-compare"></i>
          <h3>No differences against baseline</h3>
          <p>Edit a file in Code or run an AI change to inspect line-by-line additions and removals.</p>
        </div>`;
      this._safeCreateIcons(bodyEl);
      return;
    }

    if (!this.diffSelectedFile || !diffs.some((d) => d.path === this.diffSelectedFile)) {
      this.diffSelectedFile = diffs[0].path;
    }

    listEl.innerHTML = diffs.map((d) => `
      <button type="button" class="diff-file-row ${d.path === this.diffSelectedFile ? 'active' : ''}" data-diff-path="${escapeHtml(d.path)}">
        <span class="diff-status-tag status-${d.status}">${d.status[0].toUpperCase()}</span>
        <span class="diff-file-name truncate">${escapeHtml(d.path)}</span>
        <span class="diff-file-counts tabular-nums">
          ${d.added ? `<span class="diff-stat-add">+${d.added}</span>` : ''}
          ${d.removed ? `<span class="diff-stat-del">-${d.removed}</span>` : ''}
        </span>
      </button>
    `).join('');

    listEl.querySelectorAll('[data-diff-path]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.diffSelectedFile = btn.dataset.diffPath;
        this._renderDiffView();
      });
    });

    const activeDiff = diffs.find((d) => d.path === this.diffSelectedFile) || diffs[0];
    const lineDiff = computeLineDiff(activeDiff.oldContent, activeDiff.newContent);

    const headerHtml = `
      <div class="diff-file-header">
        <div class="diff-file-header-title">
          <code>${escapeHtml(activeDiff.path)}</code>
          <span class="diff-file-counts tabular-nums">
            <span class="diff-stat-add">+${lineDiff.stats.added}</span>
            <span class="diff-stat-del">-${lineDiff.stats.removed}</span>
          </span>
        </div>
        <div class="diff-file-header-actions">
          ${this.VFS[activeDiff.path] !== undefined ? `<button type="button" class="btn btn-ghost btn-sm" id="btnDiffOpenFile">Open in Code</button>` : ''}
          <button type="button" class="btn btn-outline btn-sm" id="btnDiffRevertFile">Revert File</button>
        </div>
      </div>`;

    let tableHtml = '';
    if (this.diffMode === 'split') {
      const leftRows = [];
      const rightRows = [];
      let idx = 0;
      while (idx < lineDiff.ops.length) {
        const op = lineDiff.ops[idx];
        if (op.type === 'equal') {
          leftRows.push({ num: op.oldLine, text: op.text, type: 'equal' });
          rightRows.push({ num: op.newLine, text: op.text, type: 'equal' });
          idx++;
        } else {
          const removes = [];
          const adds = [];
          while (idx < lineDiff.ops.length && lineDiff.ops[idx].type !== 'equal') {
            if (lineDiff.ops[idx].type === 'remove') removes.push(lineDiff.ops[idx]);
            else adds.push(lineDiff.ops[idx]);
            idx++;
          }
          const span = Math.max(removes.length, adds.length);
          for (let k = 0; k < span; k++) {
            leftRows.push(removes[k] ? { num: removes[k].oldLine, text: removes[k].text, type: 'remove' } : { num: '', text: '', type: 'empty' });
            rightRows.push(adds[k] ? { num: adds[k].newLine, text: adds[k].text, type: 'add' } : { num: '', text: '', type: 'empty' });
          }
        }
      }
      tableHtml = `
        <div class="diff-table-wrap">
          <table class="diff-table diff-table-split">
            <tbody>
              ${leftRows.map((l, rIdx) => {
                const r = rightRows[rIdx];
                return `
                  <tr>
                    <td class="diff-ln tabular-nums diff-${l.type}">${l.num ?? ''}</td>
                    <td class="diff-code diff-${l.type}"><pre>${escapeHtml(l.text)}</pre></td>
                    <td class="diff-ln tabular-nums diff-${r.type}">${r.num ?? ''}</td>
                    <td class="diff-code diff-${r.type}"><pre>${escapeHtml(r.text)}</pre></td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>`;
    } else {
      tableHtml = `
        <div class="diff-table-wrap">
          <table class="diff-table diff-table-unified">
            <tbody>
              ${lineDiff.ops.map((op) => {
                const mark = op.type === 'add' ? '+' : op.type === 'remove' ? '-' : ' ';
                return `
                  <tr class="diff-row-${op.type}">
                    <td class="diff-ln tabular-nums">${op.oldLine ?? ''}</td>
                    <td class="diff-ln tabular-nums">${op.newLine ?? ''}</td>
                    <td class="diff-sign">${mark}</td>
                    <td class="diff-code"><pre>${escapeHtml(op.text)}</pre></td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>`;
    }

    bodyEl.innerHTML = headerHtml + tableHtml;
    document.getElementById('btnDiffOpenFile')?.addEventListener('click', () => this.openFile(activeDiff.path, true));
    document.getElementById('btnDiffRevertFile')?.addEventListener('click', () => this.revertSingleFile(activeDiff.path, baseFiles));
  }

  async revertSingleFile(path, baseFiles) {
    const baseline = baseFiles || this._getBaselineVfs().files;
    const hasOld = Object.prototype.hasOwnProperty.call(baseline, path);
    const ok = await this.openAppPromptModal({
      title: 'Revert File',
      message: hasOld ? `Restore "${path}" to its baseline content?` : `Remove newly created "${path}"?`,
      confirmText: 'Revert File',
      danger: true,
    });
    if (!ok) return;

    this.saveVFSHistory();
    if (hasOld) this.VFS[path] = baseline[path];
    else delete this.VFS[path];

    this._ensureValidActiveFile();
    this._saveVFS();
    this._renderFileTree();
    this.preview.update(this.VFS);
    this._renderDiffView();
    this.showToast(`Reverted ${path}`);
  }

  // ── DevTools Drawer (Console / Problems / Network) ──

  toggleDevtools(force, tab = null) {
    const drawer = document.getElementById('devtoolsDrawer');
    const resizer = document.getElementById('devtoolsResizer');
    if (!drawer) return;
    if (tab) this.devtoolsTab = tab;
    this.devtoolsOpen = typeof force === 'boolean' ? force : !this.devtoolsOpen;
    drawer.classList.toggle('hidden', !this.devtoolsOpen);
    resizer?.classList.toggle('hidden', !this.devtoolsOpen);
    document.getElementById('btnToggleDevtools')?.classList.toggle('active', this.devtoolsOpen);
    if (this.devtoolsOpen) this._renderDevtoolsContent();
    this._syncEditorShell();
  }

  setDevtoolsTab(tab) {
    this.devtoolsTab = tab;
    document.querySelectorAll('.devtools-tab').forEach((btn) => {
      const active = btn.dataset.devtoolsTab === tab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    if (!this.devtoolsOpen) this.toggleDevtools(true, tab);
    else this._renderDevtoolsContent();
  }

  _updateDevtoolsBadges() {
    const previewErrors = this.preview?.activeErrors || [];
    const staticIssues = this.activeProjectId ? collectStaticProjectIssues(this.VFS) : [];
    const problemCount = previewErrors.length + staticIssues.length;

    if (this._editorShellState) {
      this._editorShellState.devtoolsProblemCount = problemCount;
      this._syncEditorShell();
    } else {
      const btn = document.getElementById('btnToggleDevtools');
      if (btn) {
        const badge = btn.querySelector('.devtools-err-badge');
        if (badge) {
          badge.textContent = problemCount ? String(problemCount) : '';
          badge.classList.toggle('hidden', !problemCount);
        }
        btn.classList.toggle('has-errors', problemCount > 0);
      }
    }

    const probTabBadge = document.getElementById('tabProblemsBadge');
    if (probTabBadge) {
      probTabBadge.textContent = problemCount ? String(problemCount) : '';
      probTabBadge.classList.toggle('hidden', !problemCount);
    }
    const netTabBadge = document.getElementById('tabNetworkBadge');
    if (netTabBadge) {
      const netCount = this.preview?.networkRequests?.length || 0;
      netTabBadge.textContent = netCount ? String(netCount) : '';
      netTabBadge.classList.toggle('hidden', !netCount);
    }
  }

  _renderDevtoolsContent() {
    const body = document.getElementById('devtoolsBody');
    const filterWrap = document.getElementById('devtoolsConsoleFilters');
    const fixBtn = document.getElementById('btnDevtoolsAutoFix');
    if (!body) return;

    if (filterWrap) filterWrap.classList.toggle('hidden', this.devtoolsTab !== 'console');

    const previewErrors = this.preview?.activeErrors || [];
    const staticIssues = this.activeProjectId ? collectStaticProjectIssues(this.VFS) : [];
    const totalProblems = previewErrors.length + staticIssues.length;
    if (fixBtn) fixBtn.classList.toggle('hidden', !(this.devtoolsTab === 'problems' && totalProblems > 0));

    if (this.devtoolsTab === 'console') {
      const msgs = (this.preview?.consoleMessages || []).filter((m) => this.consoleFilter === 'all' || m.level === this.consoleFilter);
      if (!msgs.length) {
        body.innerHTML = `<div class="devtools-empty">No console output${this.consoleFilter !== 'all' ? ` for level "${this.consoleFilter}"` : ''}.</div>`;
        return;
      }
      body.innerHTML = msgs.map((m) => `
        <div class="devtools-log-row level-${escapeHtml(m.level)}">
          <span class="devtools-time tabular-nums">${escapeHtml(formatTimeShort(m.ts))}</span>
          <span class="devtools-level">${escapeHtml(m.level.toUpperCase())}</span>
          <span class="devtools-msg">${escapeHtml(m.message)}</span>
        </div>`).join('');
      body.scrollTop = body.scrollHeight;
      return;
    }

    if (this.devtoolsTab === 'problems') {
      if (!totalProblems) {
        body.innerHTML = `<div class="devtools-empty ok">No compile, runtime, or static import problems detected.</div>`;
        return;
      }
      const errHtml = previewErrors.map((e) => `
        <div class="devtools-problem-row">
          <div class="devtools-problem-head">
            <span class="devtools-problem-type">Runtime / Babel</span>
            <strong>${escapeHtml(e.title)}</strong>
          </div>
          <div class="devtools-problem-msg">${escapeHtml(e.message)}</div>
          ${e.stack ? `<pre class="devtools-problem-stack">${escapeHtml(e.stack)}</pre>` : ''}
        </div>`).join('');
      const staticHtml = staticIssues.map((issue) => `
        <div class="devtools-problem-row">
          <div class="devtools-problem-head">
            <span class="devtools-problem-type">Static Check</span>
            <strong>Import / Entry Diagnostic</strong>
          </div>
          <div class="devtools-problem-msg">${escapeHtml(issue)}</div>
        </div>`).join('');
      body.innerHTML = errHtml + staticHtml;
      return;
    }

    if (this.devtoolsTab === 'network') {
      const reqs = this.preview?.networkRequests || [];
      if (!reqs.length) {
        body.innerHTML = `<div class="devtools-empty">No fetch requests captured from sandbox yet.</div>`;
        return;
      }
      body.innerHTML = `
        <table class="devtools-net-table">
          <thead><tr><th>Method</th><th>Status</th><th>URL</th><th>Time</th></tr></thead>
          <tbody>
            ${reqs.map((r) => `
              <tr>
                <td class="tabular-nums">${escapeHtml(r.method)}</td>
                <td class="tabular-nums ${r.ok ? 'net-ok' : 'net-fail'}">${r.status || 'ERR'}</td>
                <td class="truncate">${escapeHtml(r.url)}</td>
                <td class="tabular-nums">${r.durationMs}ms</td>
              </tr>`).join('')}
          </tbody>
        </table>`;
    }
  }

  // ── System Instructions & Skills Drawer ──

  openSystemDrawer() {
    this.settingsView?.open('system-instructions');
  }

  _renderSystemDrawerSkills() {
    const container = document.getElementById('sysDrawerSkills');
    if (!container) return;
    container.innerHTML = this.skillManager.skills.map((s) => `
      <label class="sys-skill-row">
        <span class="sys-skill-copy">
          <strong>${escapeHtml(s.name)}</strong>
          <small>${escapeHtml(s.description)}</small>
        </span>
        <input type="checkbox" class="m3-switch" data-sys-skill-id="${escapeHtml(s.id)}" ${s.enabled ? 'checked' : ''} aria-label="Toggle ${escapeHtml(s.name)}">
      </label>
    `).join('');

    container.querySelectorAll('[data-sys-skill-id]').forEach((cb) => {
      cb.addEventListener('change', () => {
        this.skillManager.toggle(cb.dataset.sysSkillId);
        this._renderSkillsIndicator();
        this._renderSkillsSettingsList();
        this._updateSystemDrawerPreview();
        this._updateContextBudgetMeter();
      });
    });
  }

  _updateSystemDrawerPreview() {
    const baseText = document.getElementById('sysBaseInstructions')?.value ?? this.skillManager.baseInstructions;
    const projText = document.getElementById('sysProjectInstructions')?.value ?? (this._getActiveProject()?.customInstructions || '');
    const previewEl = document.getElementById('sysCompiledPreview');
    const statsEl = document.getElementById('sysCompiledStats');

    const prevBase = this.skillManager.baseInstructions;
    this.skillManager.baseInstructions = baseText || DEFAULT_BASE_SYSTEM_PROMPT;
    const full = this.skillManager.getSystemPrompt(projText);
    const stats = this.skillManager.getCompiledStats(projText);
    this.skillManager.baseInstructions = prevBase;

    if (previewEl) previewEl.textContent = full;
    if (statsEl) {
      statsEl.textContent = `${stats.totalTokens.toLocaleString()} tok total · Base ${stats.baseTokens} · Project ${stats.projectTokens} · ${stats.activeCount} skill${stats.activeCount === 1 ? '' : 's'}`;
    }
  }

  saveSystemDrawer() {
    const baseText = document.getElementById('sysBaseInstructions')?.value || '';
    this.skillManager.setBaseInstructions(baseText);

    const activeProj = this._getActiveProject();
    const projText = document.getElementById('sysProjectInstructions')?.value || '';
    if (activeProj) {
      activeProj.customInstructions = projText;
      this._saveProjects();
    }
    this._updateContextBudgetMeter();
    this._updateHomeStatusStrip();
    document.getElementById('systemDrawerModal')?.close();
    this.showToast('System instructions saved');
  }

  resetSystemBase() {
    const def = this.skillManager.resetBaseInstructions();
    const baseEl = document.getElementById('sysBaseInstructions');
    if (baseEl) baseEl.value = def;
    this._updateSystemDrawerPreview();
    this._updateContextBudgetMeter();
    this.showToast('Restored default base instructions');
  }

  // ── Multimodal Image Attachments ──

  _setupAttachments() {
    const bindTarget = (target, inputId, boxSelector) => {
      const fileInput = document.getElementById(inputId);
      const box = document.querySelector(boxSelector);
      fileInput?.addEventListener('change', async (e) => {
        await this._ingestFiles(e.target.files, target);
        e.target.value = '';
      });
      if (box) {
        box.addEventListener('dragover', (e) => {
          e.preventDefault();
          box.classList.add('drag-over');
        });
        box.addEventListener('dragleave', () => box.classList.remove('drag-over'));
        box.addEventListener('drop', async (e) => {
          e.preventDefault();
          box.classList.remove('drag-over');
          if (e.dataTransfer?.files?.length) await this._ingestFiles(e.dataTransfer.files, target);
        });
        box.addEventListener('paste', async (e) => {
          const items = Array.from(e.clipboardData?.items || []);
          const imageFiles = items.filter((it) => it.type.startsWith('image/')).map((it) => it.getAsFile()).filter(Boolean);
          if (imageFiles.length) await this._ingestFiles(imageFiles, target);
        });
      }
    };

    bindTarget('home', 'homeAttachInput', '.home-prompt-box');
    // Workspace composer (#wsComposerDock) handles #wsAttachInput, drag-drop, and paste natively in React.
  }

  async _ingestFiles(fileList, target) {
    const arr = target === 'home' ? this.homeAttachments : this.wsAttachments;
    const files = Array.from(fileList || []).filter((f) => /^image\/(png|jpeg|webp|gif)$/i.test(f.type));
    if (!files.length) return;

    for (const file of files) {
      if (arr.length >= 4) {
        this.showToast('Maximum 4 image attachments per message', true);
        break;
      }
      if (file.size > 4 * 1024 * 1024) {
        this.showToast(`${file.name} exceeds 4MB limit`, true);
        continue;
      }
      const entry = {
        id: generateId(),
        name: file.name || 'screenshot.png',
        dataUrl: '',
        status: 'reading',
      };
      arr.push(entry);
      this._renderAttachments(target);
      try {
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read image'));
          reader.readAsDataURL(file);
        });
        entry.dataUrl = dataUrl;
        entry.status = 'ready';
      } catch (err) {
        const idx = arr.findIndex((x) => x.id === entry.id);
        if (idx >= 0) arr.splice(idx, 1);
        this.showToast(err?.message || `Could not read ${entry.name}`, true);
      }
    }
    this._renderAttachments(target);
    this._updateContextBudgetMeter();
    this._updateHomeStatusStrip();
  }

  attachUiComponentToChat(target = 'ws', lib = null, element = null) {
    if (!lib || !element) return;
    const resolvedTarget = target === 'home' ? 'home' : 'ws';
    const list = resolvedTarget === 'home' ? this.homeComponentAttachments : this.wsComponentAttachments;
    const key = `${lib.id}::${element.id || element.name}`;

    // Step 6: Never attach a failed component
    const rawStatus = element.verificationStatus || element.status || '';
    if (rawStatus === 'failed') {
      const code = element.reasonCode ? ` (${element.reasonCode})` : '';
      this.showToast(`Cannot attach "${element.name || 'component'}": failed verification${code}`, true);
      return;
    }

    if (list.some((item) => item.key === key)) {
      this.showToast(`"${element.name}" is already attached`);
      return;
    }
    if (list.length >= 4) {
      this.showToast('Maximum 4 UI component attachments per message', true);
      return;
    }

    const normalized = element.manifest
      ? element
      : normalizeComponentRecord(element, { libraryId: lib.id });

    if (normalized.status === 'failed') {
      const code = normalized.reasonCode ? ` (${normalized.reasonCode})` : '';
      this.showToast(`Cannot attach "${element.name || 'component'}": ${normalized.reasonMessage || 'failed verification'}${code}`, true);
      return;
    }

    const swatch = lib.swatches?.[2] || lib.swatches?.[0] || '#1A3668';
    const attachment = {
      id: generateId(),
      key,
      componentId: String(element.id || element.name || ''),
      libraryId: String(lib.id || ''),
      libraryName: String(lib.name || lib.id || 'UI Library'),
      librarySwatch: swatch,
      name: String(element.name || normalized.title || 'Component'),
      category: String(element.category || normalized.category || 'component'),
      description: String(element.description || normalized.description || '').trim(),
      status: rawStatus || normalized.status || 'verified',
      hash: String(element.hash || normalized.hash || ''),
      code: String(
        normalized.code ||
        element.code ||
        element.jsxCode ||
        element.htmlCode ||
        element.renderedHtml ||
        element.previewHtml ||
        ''
      ).trim(),
      renderedHtml: String(element.renderedHtml || normalized.renderedHtml || '').trim(),
      manifest: normalized.manifest || { dependencies: {}, tailwindVersion: 4, css: '', keyframes: [] },
      usageNotes: String(element.usageNotes || normalized.usageNotes || '').trim(),
    };
    list.push(attachment);

    // Track attached manifest on active project so ZIP export merges pinned deps cleanly
    const activeProj = this._getActiveProject?.();
    if (activeProj && attachment.manifest) {
      if (!Array.isArray(activeProj.attachedManifests)) activeProj.attachedManifests = [];
      activeProj.attachedManifests.push(attachment.manifest);
      this._saveProjects?.();
    }

    this._renderAttachments(resolvedTarget);
    this._updateContextBudgetMeter();
    this._updateHomeStatusStrip();
    this.showToast(`Attached "${attachment.name}" (${lib.name}) to chat`);

    const inputEl = document.getElementById(resolvedTarget === 'home' ? 'homePromptInput' : 'chatInput');
    if (inputEl) {
      inputEl.focus();
    }
  }

  toggleWatermelonResourceSkill(skillDef) {
    if (!skillDef?.id || !this.skillManager?.toggleExternalSkill) return;
    const { enabled } = this.skillManager.toggleExternalSkill(skillDef);
    this._renderSkillsIndicator();
    this._renderSkillsSettingsList();
    this.promptBuilder?.syncStudioState?.();
    this.showToast(
      enabled
        ? `Enabled "${skillDef.name}" as an active AI Skill`
        : `Disabled "${skillDef.name}" AI Skill`
    );
  }

  loadWatermelonStarterProject(item) {
    if (!item) return;
    const vfs = buildWatermelonStarterVfs(item);
    const kindLabel = item.wfCollection === 'templates' ? 'Template' : 'Dashboard';
    const cleanName = String(item.name || 'Watermelon Starter').trim();
    const newProj = {
      id: generateId(),
      name: cleanName,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      pinnedFiles: ['index.html', 'src/App.jsx'],
      customInstructions: `Built from Watermelon UI ${kindLabel} starter: ${cleanName}. Preserve its clean dark architectural layout, 1px borders, tabular numbers, and responsive grid while customizing copy, data, and interactive views as requested.`,
    };
    this.projectsList.unshift(newProj);
    this._saveProjects();
    safeStorageSet(`wf_vfs_${newProj.id}`, JSON.stringify(vfs), newProj.id);

    const uiModal = document.getElementById('uiLibraryModal');
    if (uiModal?.open) uiModal.close();
    const pbModal = document.getElementById('promptBuilderModal');
    if (pbModal?.open) pbModal.close();

    this.openProject(newProj.id);
    this.showToast(`Loaded Watermelon ${kindLabel} starter "${cleanName}" — ready to edit or customize with AI`);

    const chatInput = document.getElementById('chatInput');
    if (chatInput && !chatInput.value.trim()) {
      chatInput.placeholder = `Customize "${cleanName}" (e.g., rename brand, swap KPI metrics, add a new tab)…`;
    }
    return newProj;
  }

  openPromptStudioWithWatermelonStarter(item) {
    if (!item) return;
    const uiModal = document.getElementById('uiLibraryModal');
    if (uiModal?.open) uiModal.close();
    const bp = buildWatermelonPromptBlueprint(item);
    this.openPromptBuilderModal();
    this.promptBuilder?.applyCustomBlueprint?.(bp);
    this.promptBuilder?.goToStep?.(1);
  }

  loadAssembledBlocksIntoPromptStudio(blocks = []) {
    if (!Array.isArray(blocks) || !blocks.length) return;
    const uiModal = document.getElementById('uiLibraryModal');
    if (uiModal?.open) uiModal.close();
    this.openPromptBuilderModal();
    this.promptBuilder?.loadBlocksIntoSlots?.(blocks);
  }

  attachPageAssemblerToChat(blocks = []) {
    if (!Array.isArray(blocks) || !blocks.length) return;
    const blueprint = buildPageAssemblerBlueprint(blocks);
    const wmLib = this.uiLibraryManager.getLibrary('watermelon-ui') || {
      id: 'watermelon-ui',
      name: 'Watermelon UI',
      swatches: ['#09090B', '#18181B', '#10B981', '#FAFAFA'],
    };
    const isWorkspace = Boolean(
      this.activeProjectId && document.getElementById('workspaceView')?.classList.contains('active')
    );
    const target = isWorkspace ? 'ws' : 'home';
    const namesSummary = blocks.map((b) => b.name).slice(0, 3).join(' → ');
    const suffix = blocks.length > 3 ? ` +${blocks.length - 3}` : '';
    this.attachUiComponentToChat(target, wmLib, {
      id: `wm-assembler-${Date.now()}`,
      name: `Page Blueprint (${blocks.length} Blocks)`,
      category: 'blocks',
      description: `Ordered Watermelon UI page assembly: ${namesSummary}${suffix}`,
      code: blueprint,
    });
  }

  _renderAttachments(target) {
    if (target !== 'home') {
      window.WebForgeEditorShell?.sync?.();
    }
    const row = document.getElementById(target === 'home' ? 'homeAttachmentsRow' : 'wsAttachmentsRow');
    const imgArr = target === 'home' ? this.homeAttachments : this.wsAttachments;
    const compArr = target === 'home' ? this.homeComponentAttachments : this.wsComponentAttachments;
    if (!row) return;
    if (!imgArr.length && !compArr.length) {
      row.classList.add('hidden');
      row.innerHTML = '';
      if (target !== 'home') this._syncComposerSendState();
      return;
    }
    row.classList.remove('hidden');
    row.innerHTML = renderAttachmentChips(imgArr, compArr);

    row.querySelectorAll('.attachment-chip').forEach((chip) => {
      chip.querySelector('.attachment-remove')?.addEventListener('click', () => {
        const kind = chip.dataset.attKind;
        const list = kind === 'component'
          ? (target === 'home' ? this.homeComponentAttachments : this.wsComponentAttachments)
          : (target === 'home' ? this.homeAttachments : this.wsAttachments);
        const idx = list.findIndex((x) => x.id === chip.dataset.attId);
        if (idx >= 0) list.splice(idx, 1);
        this._renderAttachments(target);
        this._updateContextBudgetMeter();
        this._updateHomeStatusStrip();
      });
    });
    this._safeCreateIcons(row);
    if (target !== 'home') this._syncComposerSendState();
  }

  // ── Context Budget Meter (AI-16) ──

  _updateContextBudgetMeter() {
    if (!this.activeProjectId) return;

    const proj = this._getActiveProject();
    const msg = document.getElementById('chatInput')?.value || '';
    const mode = classifyRequestMode(msg, this.conversationHistory.some((m) => m.role === 'user'), this.preview?.activeErrors || []);
    const { contextText } = buildFileContext({
      vfs: this.VFS,
      message: msg,
      mode,
      activeFilePath: this.activeFilePath,
      pinnedFiles: proj?.pinnedFiles || [],
    });

    const uiGuide = this.uiLibraryManager?.buildPromptGuide() || '';
    const baseSys = this.skillManager.getSystemPrompt(this._getEffectiveCustomInstructions(proj));
    const budget = estimateContextBudget({
      systemPrompt: uiGuide ? `${baseSys}\n\n${uiGuide}` : baseSys,
      history: this.conversationHistory.slice(-10),
      vfsContext: contextText,
      userPrompt: msg,
      attachments: this.wsAttachments,
      contextWindow: this.provider.contextWindow,
    });

    this._editorComposerState = {
      ...(this._editorComposerState || {}),
      contextBudget: budget,
    };
    window.WebForgeEditorShell?.sync?.();

    const meter = document.getElementById('contextBudgetMeter');
    if (!meter) return;

    const ring = computeTokenRingMetrics(budget.total, budget.limit);
    const ringCircle = document.getElementById('wsTokenRingCircle');
    const pctLabel = document.getElementById('wsContextPctLabel');
    const popover = document.getElementById('contextBudgetPopover');

    meter.dataset.level = ring.level;
    meter.setAttribute('aria-label', `Context window usage: ${ring.percent}% (${ring.detailLabel})`);
    meter.title = `Context window: ${ring.percent}% (${ring.detailLabel}) — click for breakdown & Compact`;
    if (pctLabel) pctLabel.textContent = `${ring.percent}%`;
    if (ringCircle) {
      ringCircle.setAttribute('stroke-dasharray', String(ring.circumference));
      ringCircle.setAttribute('stroke-dashoffset', String(ring.strokeDashoffset));
    }
    if (popover) {
      popover.innerHTML = renderContextBreakdownPopover({
        budget,
        ring,
        pinnedCount: (proj?.pinnedFiles || []).length,
        attachmentCount: this.wsAttachments.length,
        historyCount: this.conversationHistory.length,
      });
      popover.querySelector('[data-composer-action="compact-history"]')?.addEventListener('click', () => {
        this.compactChatHistory();
      });
    }
  }

  compactChatHistory() {
    if (!Array.isArray(this.conversationHistory) || this.conversationHistory.length <= 4) {
      this.showPromiseToast({ message: 'Chat history is already compact', tone: 'info' });
      return false;
    }
    const previousHistory = this.conversationHistory.map((m) => ({ ...m }));
    const trimmedCount = previousHistory.length - 4;
    this.conversationHistory = this.conversationHistory.slice(-4);
    this._saveChatHistory();
    this._updateContextBudgetMeter();
    this._toggleComposerPopover('', false);
    this.showPromiseToast({
      message: `Compacted ${trimmedCount} older message${trimmedCount === 1 ? '' : 's'} from context`,
      tone: 'success',
      actionLabel: 'Undo',
      onAction: () => {
        this.conversationHistory = previousHistory;
        this._saveChatHistory();
        this._updateContextBudgetMeter();
        this.showPromiseToast({ message: 'Restored full chat history', tone: 'info' });
      },
    });
    return true;
  }

  // ── Generation, Agentic Reasoning Trace & File Rollback ──

  _saveGenJob(patch = {}) {
    if (!this._activeGenJob && !patch.projectId && !patch.userMessage) return;
    this._activeGenJob = { ...this._activeGenJob, ...patch, updatedAt: Date.now() };
    safeStorageSet(STORAGE_KEYS.ACTIVE_GEN, JSON.stringify(this._activeGenJob), this.activeProjectId);
  }

  _clearGenJob() {
    this._activeGenJob = null;
    clearTimeout(this._genCheckpointTimer);
    this._genCheckpointTimer = null;
    try { localStorage.removeItem(STORAGE_KEYS.ACTIVE_GEN); } catch {}
  }

  _loadGenJob() {
    return safeStorageJsonGet(STORAGE_KEYS.ACTIVE_GEN, null);
  }

  _scheduleGenCheckpoint(streamedCode) {
    if (this._genCheckpointTimer) return;
    this._genCheckpointTimer = setTimeout(() => {
      this._genCheckpointTimer = null;
      if (!this.isGenerating || !this._activeGenJob) return;
      this._saveGenJob({ streamedCode, status: 'running' });
      this._saveVFS();
      this._saveChatHistory();
    }, 450);
  }

  _flushGenCheckpoint() {
    if (!this.isGenerating || !this._activeGenJob) return;
    clearTimeout(this._genCheckpointTimer);
    this._genCheckpointTimer = null;
    this._saveGenJob({ status: 'running', interruptedAt: Date.now() });
    this._saveVFS();
    this._saveChatHistory();
  }

  _onBeforeUnloadDuringGen(e) {
    if (!this.isGenerating) return;
    this._flushGenCheckpoint();
    e.preventDefault();
    e.returnValue = '';
  }

  _ensureHomeOnLaunch() {
    if (this.settingsView?.isOpen || (typeof location !== 'undefined' && location.pathname.startsWith('/settings'))) {
      return;
    }
    this._setRetryAvailable(false);
    const job = this._loadGenJob();
    const fresh = job && job.status === 'running' && job.projectId && job.userMessage
      && (Date.now() - (job.updatedAt || job.startedAt || 0)) < GEN_JOB_MAX_AGE_MS
      && this.projectsList.some((p) => p.id === job.projectId);
    if (fresh) {
      this.showHomeView();
      if ((job.resumeCount || 0) >= 3) {
        this._clearGenJob();
        return;
      }
      this._lastFailedJob = job;
      const proj = this.projectsList.find((p) => p.id === job.projectId);
      this.showToast(proj ? `Unfinished build in "${proj.name}" — open to Retry` : 'Unfinished build saved — tap Retry');
      return;
    } else if (job?.status === 'running') {
      this._clearGenJob();
    }

    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const requestedProject = params?.get('project');
    if (requestedProject && this.projectsList.some((p) => p.id === requestedProject)) {
      this.openProject(requestedProject);
      return;
    }

    const solaId = 'demo-sola-ceramic';
    const hasAutoOpenedSola = safeStorageGet('wf_sola_showcase_opened', '') === '1';
    if (!hasAutoOpenedSola && this.projectsList.some((p) => p.id === solaId)) {
      safeStorageSet('wf_sola_showcase_opened', '1');
      this.openProject(solaId);
      return;
    }

    this.showHomeView();
  }

  // ── True Plan Mode (Draft → Edit → Approve & Build) ──

  async _runPlanModeTurn(finalMsg) {
    const input = document.getElementById('chatInput');
    const attachments = this.wsAttachments.slice();
    const componentAttachments = this.wsComponentAttachments.slice();
    const attHtml = attachments.length
      ? `<div class="msg-attachments">${attachments.map((a) => `<img src="${escapeHtml(a.dataUrl)}" alt="${escapeHtml(a.name)}">`).join('')}</div>`
      : '';
    const compHtml = componentAttachments.length
      ? `<div class="msg-component-chips">${componentAttachments.map((c) => `<span class="msg-comp-chip"><span class="att-ui-dot" style="background:${escapeHtml(c.librarySwatch || '#1A3668')}"></span><strong>${escapeHtml(c.name)}</strong><span>${escapeHtml(c.libraryName)}</span></span>`).join('')}</div>`
      : '';
    this._addMessageBubble('user', `${attHtml}${compHtml}<div>${escapeHtml(finalMsg)}</div>`, {
      rawText: finalMsg,
      attachmentsHtml: attHtml,
      componentsHtml: compHtml,
    });
    if (input) {
      input.value = '';
      input.style.height = 'auto';
    }
    this.wsAttachments = [];
    this.wsComponentAttachments = [];
    this._renderAttachments('ws');
    this._saveChatHistory();

    const planId = 'plan-' + generateId();
    const activeProj = this._getActiveProject();
    const activeUiLib = this.uiLibraryManager.getActiveLibrary();
    const planRecord = {
      id: planId,
      originalPrompt: finalMsg,
      attachments,
      componentAttachments,
      planText: '',
      status: 'streaming', // streaming | ready | approved | discarded
      editing: false,
      note: '',
    };
    this._pendingPlans.set(planId, planRecord);

    const aiBubbleId = this._addMessageBubble('ai', `<div class="plan-card" data-plan-id="${planId}"></div>`, {
      mode: 'PLAN',
      model: this.provider?.model || 'unconfigured',
    });
    const bubbleEl = aiBubbleId ? document.getElementById(aiBubbleId) : null;
    this._renderPlanCard(bubbleEl, planRecord);

    const hasModel = Boolean(this.provider?.model);
    const preset = PROVIDER_PRESETS[this.provider?.type] || {};
    const hasKeyOrLocal = !preset.needsKey || Boolean(this.provider?.apiKey);

    if (!hasModel || !hasKeyOrLocal) {
      planRecord.planText = buildOfflineDraftPlan(finalMsg, activeUiLib?.name || '');
      planRecord.status = 'ready';
      planRecord.note = 'Draft plan generated locally (configure a model in Model & Provider to draft with AI). Edit any section below, then click Approve & Build.';
      this._renderPlanCard(bubbleEl, planRecord);
      this._saveChatHistory();
      return;
    }

    try {
      this.isGenerating = true;
      this._userStoppedGeneration = false;
      this._updateGeneratingUI(true);

      const uiLibraryGuide = activeUiLib ? this.uiLibraryManager.buildPromptGuide(activeUiLib.id) : '';
      const baseSystemPrompt = this.skillManager.getSystemPrompt(this._getEffectiveCustomInstructions(activeProj));
      const fullBase = uiLibraryGuide ? `${baseSystemPrompt}\n\n${uiLibraryGuide}` : baseSystemPrompt;
      const planSystemPrompt = buildPlanModeSystemDirective(fullBase);
      const userPayload = buildChatMessageContent(
        `Create a concise, editable implementation plan for:\n\n${finalMsg}`,
        attachments
      );

      let lastRenderAt = 0;
      const streamedPlan = await this.provider.generate(
        planSystemPrompt,
        userPayload,
        (_chunk, full) => {
          const split = splitReasoningContent(full);
          planRecord.planText = (split.content || full || '').trim();
          const now = Date.now();
          if (now - lastRenderAt > 90) {
            lastRenderAt = now;
            this._renderPlanCard(bubbleEl, planRecord);
          }
        },
        this.conversationHistory.slice(-6)
      );

      const finalSplit = splitReasoningContent(streamedPlan || '');
      const cleanPlan = (finalSplit.content || streamedPlan || '').trim();
      planRecord.planText = cleanPlan || buildOfflineDraftPlan(finalMsg, activeUiLib?.name || '');
      planRecord.status = 'ready';
      this._renderPlanCard(bubbleEl, planRecord);
      this._saveChatHistory();
    } catch (err) {
      if (err?.name === 'AbortError' || this._userStoppedGeneration) {
        if (!planRecord.planText) {
          planRecord.planText = buildOfflineDraftPlan(finalMsg, activeUiLib?.name || '');
        }
        planRecord.status = 'ready';
        planRecord.note = 'Plan generation stopped early — you can still edit this draft and click Approve & Build.';
      } else {
        planRecord.planText = buildOfflineDraftPlan(finalMsg, activeUiLib?.name || '');
        planRecord.status = 'ready';
        planRecord.note = `Draft plan generated locally (${err?.message?.slice(0, 72) || 'model unavailable'}). You can edit this plan below and click Approve & Build.`;
      }
      this._renderPlanCard(bubbleEl, planRecord);
      this._saveChatHistory();
    } finally {
      this.isGenerating = false;
      this._updateGeneratingUI(false);
    }
  }

  _renderPlanCard(bubbleEl, planRecord) {
    if (!bubbleEl || !planRecord) return;
    const card = bubbleEl.querySelector('.plan-card') || bubbleEl.querySelector('.msg-body');
    if (!card) return;

    const statusLabel = {
      streaming: 'Drafting plan…',
      ready: 'Ready for review',
      approved: 'Approved — Building',
      completed: 'Approved — Built',
      discarded: 'Discarded',
    }[planRecord.status] || 'Ready for review';

    const isApprovedTone = planRecord.status === 'approved' || planRecord.status === 'completed';
    card.className = `plan-card${isApprovedTone ? ' approved' : ''}${planRecord.status === 'discarded' ? ' discarded' : ''}`;
    card.dataset.planId = planRecord.id;

    const bodyHtml = planRecord.editing
      ? `<textarea class="plan-editor-textarea" aria-label="Edit implementation plan">${escapeHtml(planRecord.planText)}</textarea>`
      : `<div class="plan-card-body">${formatPlanMarkdownToHtml(planRecord.planText, escapeHtml)}</div>`;

    const noteHtml = planRecord.note && planRecord.status === 'ready'
      ? `<div class="plan-card-note">${escapeHtml(planRecord.note)}</div>`
      : '';

    const showActions = planRecord.status === 'ready';
    const actionsHtml = showActions
      ? `
        <div class="plan-card-actions">
          <button type="button" class="btn-outline sm" data-plan-action="toggle-edit">
            <i data-lucide="${planRecord.editing ? 'check' : 'pencil'}"></i>
            <span>${planRecord.editing ? 'Save Edits' : 'Edit Plan'}</span>
          </button>
          <button type="button" class="btn-outline sm" data-plan-action="discard">
            <i data-lucide="x"></i>
            <span>Discard</span>
          </button>
          <button type="button" class="plan-btn-approve" data-plan-action="approve">
            <i data-lucide="play"></i>
            <span>Approve &amp; Build</span>
          </button>
        </div>`
      : '';

    card.innerHTML = `
      <div class="plan-card-head">
        <span class="plan-card-title-wrap">
          <i data-lucide="clipboard-list"></i>
          <span>Implementation Plan</span>
        </span>
        <span class="plan-card-status">${escapeHtml(statusLabel)}</span>
      </div>
      ${noteHtml}
      ${bodyHtml}
      ${actionsHtml}
    `;

    this._safeCreateIcons(card);

    const textarea = card.querySelector('.plan-editor-textarea');
    if (textarea) {
      textarea.focus();
      textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    }

    card.querySelector('[data-plan-action="toggle-edit"]')?.addEventListener('click', () => {
      if (planRecord.editing) {
        const ta = card.querySelector('.plan-editor-textarea');
        if (ta) planRecord.planText = ta.value.trim() || planRecord.planText;
        planRecord.editing = false;
        this._renderPlanCard(bubbleEl, planRecord);
        this._saveChatHistory();
        this.showToast('Plan edits saved');
      } else {
        planRecord.editing = true;
        this._renderPlanCard(bubbleEl, planRecord);
      }
    });

    card.querySelector('[data-plan-action="discard"]')?.addEventListener('click', () => {
      planRecord.editing = false;
      planRecord.note = '';
      planRecord.status = 'discarded';
      this._renderPlanCard(bubbleEl, planRecord);
      this._saveChatHistory();
      this.showToast('Plan discarded');
    });

    card.querySelector('[data-plan-action="approve"]')?.addEventListener('click', () => {
      if (planRecord.editing) {
        const ta = card.querySelector('.plan-editor-textarea');
        if (ta) planRecord.planText = ta.value.trim() || planRecord.planText;
        planRecord.editing = false;
      }
      planRecord.note = '';
      planRecord.status = 'approved';
      planRecord.bubbleEl = bubbleEl;
      this._renderPlanCard(bubbleEl, planRecord);
      this._saveChatHistory();
      const executionPrompt = buildApprovedPlanExecutionPrompt(planRecord.originalPrompt, planRecord.planText);
      this.sendChatMessage({
        approvedPlan: {
          planId: planRecord.id,
          originalPrompt: planRecord.originalPrompt,
          planText: planRecord.planText,
          executionPrompt,
          attachments: planRecord.attachments || [],
        },
      });
    });

    const msgContainer = document.getElementById('chatMessages');
    if (msgContainer) msgContainer.scrollTop = msgContainer.scrollHeight;
  }

  async sendChatMessage(options = {}) {
    const resumeJob = options.resumeJob || null;
    const retryTurnId = typeof options.retryTurnId === 'string' ? options.retryTurnId : '';
    const isInPlaceRetry = Boolean(retryTurnId && this.chatTurnStore.getTurn(retryTurnId));
    const approvedPlan = options.approvedPlan || null;
    const isAutoFix = Boolean(options.isAutoFix);
    const autoFixAttempt = Number(options.autoFixAttempt || 0);
    const swapCandidate = options.swapCandidate || null;
    const swapOptions = options.swapOptions || null;
    const forceMode = typeof options.forceMode === 'string' ? options.forceMode : '';
    const blueprintComponents = Array.isArray(options.blueprintComponents) ? options.blueprintComponents : [];
    const blueprintAdherence = options.blueprintAdherence || '';
    const customUserMessage = typeof options.customUserMessage === 'string' ? options.customUserMessage.trim() : '';

    const input = document.getElementById('chatInput');
    const msg = resumeJob
      ? String(resumeJob.userMessage || '').trim()
      : approvedPlan
        ? String(approvedPlan.executionPrompt || '').trim()
        : customUserMessage || (input?.value || '').trim();

    // Phase 5 (AI-24): If a run is active, queue typed follow-ups instead of dropping them
    if (this.isGenerating) {
      if (msg && !resumeJob && !approvedPlan && !isAutoFix && !swapCandidate) {
        this._enqueueComposerInput(msg);
      }
      return;
    }
    if (!msg && !this.wsAttachments.length && !this.wsComponentAttachments.length && !swapCandidate) return;

    if (!isAutoFix && !resumeJob) {
      this._autoFixAttempts = 0;
      this._autoFixPausedNoticeShown = false;
    }

    const finalMsg = msg || (swapCandidate
      ? `Replace the ${swapOptions?.targetLabel || swapOptions?.targetSlot || 'selected'} section with "${swapCandidate.name}" from ${swapCandidate.libraryName || 'UI Library'}.`
      : this.wsComponentAttachments.length
        ? `Apply the attached ${this.wsComponentAttachments.map((c) => `"${c.name}"`).join(', ')} UI component${this.wsComponentAttachments.length === 1 ? '' : 's'} into the current project.`
        : 'Implement the design shown in the attached screenshot.');
    if (!this.activeProjectId) {
      if (resumeJob?.projectId && this.projectsList.some((p) => p.id === resumeJob.projectId)) {
        this.openProject(resumeJob.projectId);
      } else {
        this.createNewProject();
      }
    }

    // Intercept when Plan Mode is toggled ON (unless resuming, auto-fixing, swapping a section, or executing an already-approved plan)
    if (this.agentPrefs.planMode && !resumeJob && !approvedPlan && !isAutoFix && !swapCandidate) {
      await this._runPlanModeTurn(finalMsg);
      return;
    }

    const isResume = !!resumeJob;
    const attachments = isResume || isAutoFix
      ? []
      : approvedPlan
        ? (approvedPlan.attachments || [])
        : this.wsAttachments.slice();
    const componentAttachments = isResume || isAutoFix
      ? []
      : approvedPlan
        ? (approvedPlan.componentAttachments || [])
        : this.wsComponentAttachments.slice();

    const displayComponents = swapCandidate
      ? [swapCandidate, ...componentAttachments]
      : blueprintComponents.length
        ? [...blueprintComponents, ...componentAttachments]
        : componentAttachments;

    if (!isResume && !isInPlaceRetry) {
      this._settlePriorFailedAlerts();
      this.saveVFSHistory();
      const attHtml = attachments.length
        ? `<div class="msg-attachments">${attachments.map((a) => `<img src="${escapeHtml(a.dataUrl)}" alt="${escapeHtml(a.name)}">`).join('')}</div>`
        : '';
      const compHtml = displayComponents.length
        ? `<div class="msg-component-chips">${displayComponents.map((c) => `<span class="msg-comp-chip"><span class="att-ui-dot" style="background:${escapeHtml(c.librarySwatch || '#1A3668')}"></span><strong>${escapeHtml(c.name)}</strong><span>${escapeHtml(c.libraryName || 'UI Library')}</span></span>`).join('')}</div>`
        : '';
      const displayBubbleText = approvedPlan
        ? `Approved plan — building "${approvedPlan.originalPrompt.slice(0, 120)}"`
        : isAutoFix && autoFixAttempt > 0
          ? `Auto-fix attempt ${autoFixAttempt}/${MAX_AUTO_FIX_ATTEMPTS} — resolving preview/import errors…`
          : finalMsg;
      this._addMessageBubble('user', `${attHtml}${compHtml}<div>${escapeHtml(displayBubbleText)}</div>`, {
        rawText: displayBubbleText,
        attachmentsHtml: attHtml,
        componentsHtml: compHtml,
      });
      this._saveChatHistory();
      if (!approvedPlan && !isAutoFix && !customUserMessage) {
        if (input) {
          input.value = '';
          input.style.height = 'auto';
        }
        this.wsAttachments = [];
        this.wsComponentAttachments = [];
        this._renderAttachments('ws');
      } else if (swapCandidate) {
        this.wsComponentAttachments = [];
        this._renderAttachments('ws');
      }
      this._setRetryAvailable(false);
    } else if (resumeJob?.historyBefore) {
      this.conversationHistory = Array.isArray(resumeJob.historyBefore) ? resumeJob.historyBefore.slice() : this.conversationHistory;
    }

    const turnId = isInPlaceRetry ? retryTurnId : ('turn-' + generateId());
    let vfsBeforeTurn = JSON.parse(JSON.stringify(this.VFS));
    this.turnBaselines[turnId] = vfsBeforeTurn;
    this._turnJobMap.set(turnId, {
      turnId,
      userMessage: finalMsg,
      projectId: this.activeProjectId,
      historyBefore: this.conversationHistory.slice(),
    });

    if (this.isPipelineV2Enabled() && !resumeJob && !isInPlaceRetry && !isAutoFix && !swapCandidate) {
      await this._runPipelineV2Turn(finalMsg, { turnId, vfsBeforeTurn });
      return;
    }

    let aiBubbleId = isInPlaceRetry ? (this._turnBubbleMap.get(turnId) || null) : null;
    if (aiBubbleId && !document.getElementById(aiBubbleId)) aiBubbleId = null;

    try {
      this.isGenerating = true;
      this._userStoppedGeneration = false;
      this._updateGeneratingUI(true);
      this.preview.showLoader(
        isResume
          ? 'Resuming generation…'
          : isAutoFix && autoFixAttempt > 0
            ? `Auto-fixing (${autoFixAttempt}/${MAX_AUTO_FIX_ATTEMPTS})…`
            : 'AI is building…',
        'Analyzing context and streaming code…'
      );

      const activeProj = this._getActiveProject();
      const elementCtx = swapOptions?.domContext || this.preview.getSelectedElementContext();
      if (!isResume) this.preview.clearSelectedElement();

      const activeUiLib = this.uiLibraryManager.getActiveLibrary();
      let uiLibraryGuide = activeUiLib ? this.uiLibraryManager.buildPromptGuide(activeUiLib.id) : '';
      if (!isResume && !isAutoFix && !swapCandidate && activeUiLib?.isRemoteCatalog && finalMsg) {
        const matchedRef = await this.uiLibraryManager.fetchRemoteAiMatches(activeUiLib.id, finalMsg, 2);
        if (matchedRef) uiLibraryGuide = `${uiLibraryGuide}\n\n${matchedRef}`;
      }
      const baseSystemPrompt = this.skillManager.getSystemPrompt(this._getEffectiveCustomInstructions(activeProj));
      const systemPrompt = uiLibraryGuide ? `${baseSystemPrompt}\n\n${uiLibraryGuide}` : baseSystemPrompt;
      const hasUserAskedBefore = this.conversationHistory.some((m) => m.role === 'user') || isResume;
      const isStarterVfs = isStarterBoilerplateVfs(this.VFS);
      const requestMode = isAutoFix
        ? 'DEBUG'
        : swapCandidate
          ? 'EDIT'
          : classifyRequestMode(finalMsg, hasUserAskedBefore, this.preview.activeErrors || [], {
              isStarterVfs,
              forceMode,
            });

      // Auto-bundle selected UI library kit into project before generating in BUILD or EDIT mode
      if (!isResume && activeUiLib && (requestMode === 'BUILD' || requestMode === 'EDIT') && !isHtmlVfs(this.VFS) && !this.VFS['src/components/ui.jsx']) {
        const { nextVfs } = this.uiLibraryManager.applyLibraryToVfs(this.VFS, activeUiLib.id);
        this.VFS = nextVfs;
        this._saveVFS();
        this._renderFileTree();
        // Refresh turn diff baseline so pre-injected UI library files aren't misattributed to AI edits
        vfsBeforeTurn = JSON.parse(JSON.stringify(this.VFS));
        this.turnBaselines[turnId] = vfsBeforeTurn;
      }

      // ── Step 0: Verbatim UI Library Component Injection into VFS ──
      let hydratedComponents = [];
      if (!isResume && !isAutoFix && displayComponents.length) {
        hydratedComponents = await Promise.all(
          displayComponents.map(async (c) => {
            if (!c) return c;
            const needsHydration =
              (!c.code && !c.renderedHtml) ||
              (c.isRemote && (!Array.isArray(c.auxiliaryFiles) || !c.auxiliaryFiles.length) && !c.demoCode && c.libraryId && c.id);
            if (needsHydration && this.uiLibraryManager?.fetchRemoteComponentDetail && c.libraryId && c.id) {
              try {
                const detail = await this.uiLibraryManager.fetchRemoteComponentDetail(c.libraryId, c.id);
                if (detail) {
                  return {
                    ...c,
                    code: detail.normalizedCode || detail.code || detail.jsxCode || c.code || '',
                    auxiliaryFiles: Array.isArray(detail.auxiliaryFiles) ? detail.auxiliaryFiles : (c.auxiliaryFiles || []),
                    demoCode: detail.demoCode || c.demoCode || '',
                  };
                }
              } catch {
                // fall back to existing slot code
              }
            }
            if (!c.code && !c.renderedHtml && c.isRemote) {
              return (await hydrateCandidateDetail(this.uiLibraryManager, c)) || c;
            }
            return c;
          })
        );
      }

      let injectedEntries = [];
      let attachedComponentsPrompt = '';
      if (hydratedComponents.length && !isHtmlVfs(this.VFS)) {
        const injection = injectLibraryComponentsIntoVfs(this.VFS, hydratedComponents);
        injectedEntries = injection.injectedEntries || [];
        if (injectedEntries.length) {
          this.VFS = injection.nextVfs;
          this._saveVFS();
          this._renderFileTree();
          attachedComponentsPrompt = buildInjectedComponentPrompt(injectedEntries, {
            targetSlot: swapOptions?.targetSlot || '',
            targetLabel: swapOptions?.targetLabel || '',
            domContext: swapOptions?.domContext || '',
            adherence: blueprintAdherence || swapOptions?.adherence || (swapCandidate ? 'strict' : 'guided'),
            customNotes: swapOptions?.customNotes || '',
            vfs: this.VFS,
          });
        }
      }
      if (!attachedComponentsPrompt && swapCandidate) {
        attachedComponentsPrompt = buildSectionSwapPrompt({
          targetSlot: swapOptions?.targetSlot || 'hero',
          targetLabel: swapOptions?.targetLabel || '',
          domContext: swapOptions?.domContext || '',
          candidate: hydratedComponents[0] || swapCandidate,
          adherence: swapOptions?.adherence || 'strict',
          customNotes: swapOptions?.customNotes || '',
        });
      } else if (!attachedComponentsPrompt && hydratedComponents.length) {
        attachedComponentsPrompt = formatAttachedComponentsForPrompt(hydratedComponents);
      }

      const debugErrorCtx =
        requestMode === 'DEBUG' || isAutoFix
          ? [this.preview?.getDebugContext?.() || '', (collectStaticProjectIssues(this.VFS) || []).join('\n')].filter(Boolean).join('\n')
          : '';
      const injectedOmitPaths = injectedEntries.length > 0
        ? [...new Set(injectedEntries.flatMap((e) => [e.path, ...(e.auxPaths || [])]).filter(Boolean))]
        : [];
      const { contextText: fileContext, includedPaths: includedCtxPaths, omittedPaths: omittedCtxPaths } = buildFileContext({
        vfs: this.VFS,
        message: finalMsg,
        mode: requestMode,
        activeFilePath: this.activeFilePath,
        pinnedFiles: activeProj?.pinnedFiles || [],
        errorContext: debugErrorCtx,
        omitPaths: injectedOmitPaths,
      });
      const projectSummary = safeStorageGet(`wf_project_summary_${this.activeProjectId}`, '');
      const modeInstructions = buildModeInstructions(requestMode);

      let userTextPrompt = [
        elementCtx,
        projectSummary ? `Current project summary:\n${projectSummary}` : '',
        (hasUserAskedBefore && !isStarterVfs) ? `Current codebase:\n\n${fileContext}` : `Initial starter codebase:\n\n${fileContext}`,
        `User instruction:\n${finalMsg}`,
        attachedComponentsPrompt,
        modeInstructions,
        'Output valid complete file blocks only when code changes are needed. Escape quotes/newlines inside JS strings cleanly.',
      ].filter(Boolean).join('\n\n');

      if (isResume && resumeJob.streamedCode) {
        userTextPrompt = [
          resumeJob.userContent || userTextPrompt,
          '',
          'IMPORTANT: Resume from partial output below and finish remaining complete ### FILE: blocks.',
          resumeJob.streamedCode.slice(-50000),
        ].join('\n');
      }

      const turnStartTs = Date.now();
      const ctxBudgetSnap = estimateContextBudget({
        systemPrompt,
        vfsContext: fileContext,
        history: this.conversationHistory.slice(-10),
        userPrompt: finalMsg,
        attachments,
        contextWindow: this.provider?.getEffectiveContextBudget?.()?.maxTokens || 32768,
      });
      const activityTurn = createActivityTurnState({
        turnId,
        mode: requestMode,
        prompt: finalMsg,
        isResume,
        startedAt: turnStartTs,
      });
      activityTurn.blindAudit = {
        ...parseBlindPayloadAudit({
          systemPrompt,
          userPrompt: userTextPrompt,
          history: this.conversationHistory.slice(-10),
          model: this.provider?.model || 'unconfigured',
          providerId: this.provider?.type || '',
          includedPaths: includedCtxPaths,
          omittedPaths: omittedCtxPaths,
        }),
        isSimulated: Boolean(this.provider?.isSimulationActive?.()),
        scenario: this.provider?.simulationScenario || 'clean',
        recoverySteps: [],
      };
      const providerMeta = resolveProviderMeta(this.provider, PROVIDER_PRESETS);
      const activeModelDisplayName = this.provider?.getModelDisplayName?.(providerMeta.modelId, this.provider?.type) || '';
      if (isInPlaceRetry) {
        this.v1StreamAdapter.beginRetry(turnId, {
          startedAt: turnStartTs,
          model: {
            id: providerMeta.modelId || 'unconfigured',
            name: activeModelDisplayName,
            provider: providerMeta.providerName || this.provider?.type || '',
            effort: this.provider?.thinkingBudget || 'auto',
          },
          ctxUsed: ctxBudgetSnap?.total || 0,
          ctxMax: ctxBudgetSnap?.limit || 32768,
        });
        this.v1StreamAdapter.recordStep(turnId, {
          id: 'step-context',
          label: 'Prepared workspace context',
          kind: 'plan',
          status: 'done',
          durationMs: 0,
          ts: turnStartTs,
        });
      } else {
        this.v1StreamAdapter.beginTurn({
          turnId,
          projectId: this.activeProjectId || 'default',
          legacyMode: requestMode,
          model: {
            id: providerMeta.modelId || 'unconfigured',
            name: activeModelDisplayName,
            provider: providerMeta.providerName || this.provider?.type || '',
            effort: this.provider?.thinkingBudget || 'auto',
          },
          prompt: finalMsg,
          attachments,
          pinnedPaths: activeProj?.pinnedFiles || [],
          ctxUsed: ctxBudgetSnap?.total || 0,
          ctxMax: ctxBudgetSnap?.limit || 32768,
          startedAt: turnStartTs,
        });
      }
      this._activeNormalizedTurnId = turnId;
      if (injectedEntries.length) {
        const injectLabel = `Injected ${injectedEntries.map((e) => e.componentName).join(', ')} into ${injectedEntries.map((e) => e.path).join(', ')}`;
        addOrUpdateActivityStep(activityTurn, {
          key: 'component-inject',
          label: injectLabel,
          status: 'done',
        });
        this.v1StreamAdapter.recordStep(turnId, {
          id: 'step-component-inject',
          label: injectLabel,
          kind: 'assemble',
          status: 'done',
          ts: Date.now(),
        });
      }
      this._activityTurns.set(turnId, activityTurn);

      if (!aiBubbleId) {
        aiBubbleId = this._addMessageBubble('ai', this._renderLovableCardHtml(activityTurn), {
          mode: requestMode,
          model: this.provider?.model || 'unconfigured',
        });
      }
      if (aiBubbleId) {
        this._turnBubbleMap.set(turnId, aiBubbleId);
        this._syncLovableTurnBubble(aiBubbleId, activityTurn);
      }
      const processedFiles = new Set();
      this._saveChatHistory();

      const startTime = turnStartTs;
      let webSearchContext = '';

      // ── Step 1: Smart Opt-In Web Search Grounding (OFF by default; only runs when enabled + factual intent or /search) ──
      const hasComponents = hydratedComponents.length > 0 || Boolean(swapCandidate);
      if (
        !isResume &&
        !isAutoFix &&
        shouldAutoRunWebSearch({
          enabled: this.agentPrefs.webSearch,
          userMessage: finalMsg,
          hasComponentAttachments: hasComponents,
          isSectionSwap: Boolean(swapCandidate),
        })
      ) {
        const searchQuery = extractSearchQuery(finalMsg);
        if (searchQuery) {
          const searchStart = Date.now();
          activityTurn.headline = `Searching web…`;
          activityTurn.activeDetail = searchQuery.slice(0, 44);
          addOrUpdateActivityStep(activityTurn, {
            key: 'web-search',
            label: `Searching web for "${searchQuery.slice(0, 42)}"`,
            status: 'active',
          });
          this.v1StreamAdapter.recordToolCall(turnId, {
            id: 'tool-web-search',
            name: 'Web Search',
            summary: searchQuery.slice(0, 48),
            status: 'running',
            durationMs: 0,
            ts: searchStart,
          });
          this._syncLovableTurnBubble(aiBubbleId, activityTurn);
          try {
            const searchRes = await performWebSearch(searchQuery, {
              limit: 5,
              provider: this.agentPrefs.searchProvider || 'free',
              apiKey: this.agentPrefs.searchApiKey || '',
            });
            const searchDurationMs = Math.max(1, Date.now() - searchStart);
            if (searchRes?.results?.length) {
              webSearchContext = formatSearchResultsForPrompt(searchRes);
              userTextPrompt = `${webSearchContext}\n\n${userTextPrompt}`;
              activityTurn.webQuery = searchRes.query;
              activityTurn.webEngine = searchRes.engine || 'Web';
              activityTurn.webSources = searchRes.results;
              addOrUpdateActivityStep(activityTurn, {
                key: 'web-search',
                label: `Grounded with ${searchRes.results.length} web results (${searchRes.engine || 'Web'})`,
                status: 'done',
              });
              this.v1StreamAdapter.recordToolCall(turnId, {
                id: 'tool-web-search',
                name: 'Web Search',
                summary: `${searchRes.results.length} results (${searchRes.engine || 'Web'})`,
                status: 'done',
                durationMs: searchDurationMs,
                ts: Date.now(),
              });
              this.v1StreamAdapter.recordWebSources(turnId, searchRes.results, searchRes.engine || 'Web', Date.now());
              activityTurn.headline = 'Building from live context…';
              activityTurn.activeDetail = `${searchRes.results.length} web sources ready`;
              this._syncLovableTurnBubble(aiBubbleId, activityTurn);
            } else {
              addOrUpdateActivityStep(activityTurn, {
                key: 'web-search',
                label: searchRes?.error ? `Web search skipped (${searchRes.error.slice(0, 60)})` : 'Web search completed (no extra hits)',
                status: 'done',
              });
              this.v1StreamAdapter.recordToolCall(turnId, {
                id: 'tool-web-search',
                name: 'Web Search',
                summary: searchRes?.error ? 'Skipped' : 'No extra hits',
                status: 'done',
                durationMs: searchDurationMs,
                ts: Date.now(),
              });
              this._syncLovableTurnBubble(aiBubbleId, activityTurn);
            }
          } catch (searchErr) {
            if (searchErr?.name === 'AbortError') throw searchErr;
          }
        }
      }

      this._activeGenJob = {
        id: resumeJob?.id || generateId(),
        projectId: this.activeProjectId,
        userMessage: finalMsg,
        userContent: userTextPrompt,
        streamedCode: resumeJob?.streamedCode || '',
        status: 'running',
        startedAt: resumeJob?.startedAt || Date.now(),
        historyBefore: resumeJob?.historyBefore || this.conversationHistory.slice(),
        resumeCount: (resumeJob?.resumeCount || 0) + (isResume ? 1 : 0),
        aiBubbleId,
      };
      this._saveGenJob(this._activeGenJob);

      let latestReasoning = '';
      let streamedCode = '';
      let finalPaths = [];
      let parsedSplit = { content: '', reasoning: '' };
      let usedSubAgentsSuccess = false;
      let usedAgentHarnessSuccess = false;
      let agentFinalSummary = '';

      const isSimulation = Boolean(this.provider?.isSimulationActive?.());
      const activeModelCaps = this.provider?.getModelCapabilities?.() || { vision: false, reasoning: false, tools: true };

      const runPreviewAuditForTurn = async ({ checkInteractions = true, includeScreenshot = false } = {}) => {
        return this.preview.capturePreviewAudit({
          files: this.VFS,
          checkInteractions,
          includeScreenshot,
          timeoutMs: 4200,
        });
      };

      const runDelegateForTurn = async ({ role, prompt: subPrompt, targetPaths = [] } = {}) => {
        return runDelegatedSubAgent({
          role,
          prompt: subPrompt,
          targetPaths,
          provider: this.provider,
          vfs: this.VFS,
          systemPrompt,
          userPrompt: finalMsg,
          inspectPreview: runPreviewAuditForTurn,
          webSearch: this.agentPrefs.webSearch
            ? async (q) => performWebSearch(q, { signal: this._subAgentAbort?.signal })
            : null,
          runHarness: runAgentHarness,
          signal: this._subAgentAbort?.signal,
          onUpdate: (upd) => {
            this.v1StreamAdapter.recordSubAgent(turnId, {
              id: upd.id,
              role: upd.role,
              status: upd.status,
              targetPaths: upd.targetPaths || [],
              durationMs: upd.durationMs || 0,
              detail: upd.detail || '',
              mode: 'On-Demand',
              ts: Date.now(),
            });
            const existingSa = (activityTurn.subAgents || []).find((a) => a.id === upd.id);
            if (existingSa) {
              existingSa.status = upd.status;
              existingSa.meta = upd.detail || existingSa.meta;
              if (upd.targetPaths?.length) existingSa.targetFiles = upd.targetPaths.join(', ');
            } else {
              activityTurn.subAgents = [
                ...(activityTurn.subAgents || []),
                {
                  id: upd.id,
                  role: upd.role,
                  targetFiles: (upd.targetPaths || []).join(', '),
                  status: upd.status,
                  meta: upd.detail || 'running…',
                },
              ];
            }
            this._syncLovableTurnBubble(aiBubbleId, activityTurn);
          },
        });
      };

      // ── Step 2: Native Tool-Calling Agent Harness (OpenCode / Qwen Code pattern) ──
      const canUseNativeHarness =
        !isResume &&
        !isSimulation &&
        requestMode !== 'DISCUSS' &&
        !swapCandidate &&
        activeModelCaps.tools !== false &&
        typeof this.provider?.generateWithTools === 'function';

      if (canUseNativeHarness) {
        const userPayload = buildChatMessageContent(userTextPrompt, attachments);
        let lastUiSync = 0;
        let harnessFallbackReason = '';

        this.v1StreamAdapter.recordStep(turnId, {
          id: 'step-agent-loop',
          label: 'Running workspace agent tools',
          kind: 'plan',
          status: 'running',
          ts: Date.now(),
        });
        this._syncLovableTurnBubble(aiBubbleId, activityTurn);

        const activeCatalogLib =
          (activeUiLib?.isRemoteCatalog ? activeUiLib : null) ||
          this.uiLibraryManager.getLibrary('watermelon-ui');
        const enableUiLibraryTools = Boolean(
          activeCatalogLib &&
          (activeUiLib || blueprintComponents.length > 0 || /\b(watermelon|ui library|component library|mix\s*&\s*match)\b/i.test(finalMsg))
        );

        const searchUiLibraryForTurn = enableUiLibraryTools
          ? async ({ query = '', collection = 'blocks', blockCategory = 'all', limit = 6 } = {}) => {
              const res = await this.uiLibraryManager.queryRemoteCatalog(activeCatalogLib.id, {
                q: query,
                collection: collection || 'all',
                blockCategory: collection === 'blocks' ? (blockCategory || 'all') : 'all',
                page: 1,
                limit,
              });
              const items = (Array.isArray(res?.items) ? res.items : []).map((it) => ({
                id: String(it.id || ''),
                name: String(it.name || ''),
                collection: String(it.collection || it.wfCollection || ''),
                category: String(it.blockCategory || it.category || ''),
                description: String(it.description || '').slice(0, 120),
              }));
              return {
                libraryName: activeCatalogLib.name || 'Watermelon UI',
                total: Number(res?.total || items.length),
                items,
              };
            }
          : null;

        const installUiComponentForTurn = enableUiLibraryTools
          ? async ({ id, slot = '', vfs } = {}) => {
              const detail = await this.uiLibraryManager.fetchRemoteComponentDetail(activeCatalogLib.id, id);
              if (!detail) return { ok: false, error: `Component "${id}" not found in ${activeCatalogLib.name}.` };
              const rawCode = detail.normalizedCode || detail.code || detail.jsxCode || detail.htmlCode || '';
              if (!rawCode) return { ok: false, error: `Component "${id}" has no runnable source code.` };
              const compObj = {
                id: detail.id || id,
                name: detail.name || id,
                libraryId: activeCatalogLib.id,
                libraryName: activeCatalogLib.name || 'Watermelon UI',
                category: detail.blockCategory || detail.category || slot || 'section',
                slotId: slot,
                slotLabel: slot ? slot.charAt(0).toUpperCase() + slot.slice(1) : '',
                code: rawCode,
                auxiliaryFiles: Array.isArray(detail.auxiliaryFiles) ? detail.auxiliaryFiles : [],
                demoCode: detail.demoCode || '',
              };
              const targetVfs = vfs || this.VFS;
              const { nextVfs, injectedEntries: installedEntries, writtenPaths } = injectLibraryComponentsIntoVfs(targetVfs, [compObj]);
              if (!installedEntries.length) {
                return { ok: false, error: `Could not install "${compObj.name}".` };
              }
              // Mutate shared VFS in-place so harness + Studio stay in sync
              Object.assign(targetVfs, nextVfs);
              const entry = installedEntries[0];
              return {
                ok: true,
                componentName: entry.componentName,
                path: entry.path,
                importStatement: entry.importStatement,
                exportName: entry.exportName,
                auxPaths: entry.auxPaths || [],
                writtenPaths,
              };
            }
          : null;

        try {
          const harnessRes = await runAgentHarness({
            provider: this.provider,
            systemPrompt,
            userContent: userPayload,
            history: this.conversationHistory.slice(-8),
            vfs: this.VFS,
            maxSteps: requestMode === 'BUILD' ? 12 : 8,
            depth: 0,
            allowWrite: true,
            allowPreview: true,
            allowWebSearch: Boolean(this.agentPrefs.webSearch),
            allowDelegate: true,
            allowUiLibrary: enableUiLibraryTools,
            allowAskUser: true,
            protectedPaths: ['index.html', 'src/main.jsx'],
            inspectPreview: runPreviewAuditForTurn,
            webSearch: this.agentPrefs.webSearch
              ? async (q) => performWebSearch(q)
              : null,
            delegateTask: runDelegateForTurn,
            searchUiLibrary: searchUiLibraryForTurn,
            installUiComponent: installUiComponentForTurn,
            askUser: (spec) => this.requestUserClarification(spec),
            onChunk: (_delta, full, fullReasoning) => {
              const now = Date.now();
              latestReasoning = fullReasoning || latestReasoning;
              const ingested = this.v1StreamAdapter.ingestChunk(turnId, {
                fullText: full,
                explicitReasoning: fullReasoning || '',
                now,
                ctxUsed: ctxBudgetSnap?.total || 0,
                ctxMax: ctxBudgetSnap?.limit || 32768,
              });
              if (fullReasoning) {
                activityTurn.reasoning = fullReasoning;
              }
              activityTurn.elapsedSec = ((now - startTime) / 1000).toFixed(1);
              activityTurn.tps = ingested?.tps || activityTurn.tps || 0;
              if (now - lastUiSync > 160) {
                lastUiSync = now;
                this._syncLovableTurnBubble(aiBubbleId, activityTurn);
              }
            },
            onToolStart: (evt) => {
              const now = Date.now();
              activityTurn.headline = `${evt.name.replace(/_/g, ' ')}…`;
              activityTurn.activeDetail = evt.summary || '';
              this.preview.showLoader('Agent executing tool…', `${evt.name}: ${evt.summary || ''}`);
              this.v1StreamAdapter.recordToolCall(turnId, {
                id: evt.id,
                name: evt.name,
                summary: evt.summary,
                status: 'running',
                durationMs: 0,
                ts: now,
              });
              this._syncLovableTurnBubble(aiBubbleId, activityTurn);
            },
            onToolEnd: (evt) => {
              const now = Date.now();
              this.v1StreamAdapter.recordToolCall(turnId, {
                id: evt.id,
                name: evt.name,
                summary: evt.summary,
                status: evt.status === 'failed' ? 'failed' : 'done',
                durationMs: evt.durationMs || 0,
                ts: now,
              });
              addOrUpdateActivityStep(activityTurn, {
                key: `tool:${evt.id}`,
                label: `${evt.name.replace(/_/g, ' ')}`,
                codeLabel: evt.summary || '',
                status: evt.status === 'failed' ? 'error' : 'done',
              });
              activityTurn.elapsedSec = ((now - startTime) / 1000).toFixed(1);
              this._syncLovableTurnBubble(aiBubbleId, activityTurn);
            },
            onFileChanged: (filePath, _code, op) => {
              processedFiles.add(filePath);
              this._saveVFS();
              this._renderFileTree();
              if (this.activeFilePath === filePath) {
                const editor = document.getElementById('codeEditor');
                if (editor && document.activeElement !== editor) {
                  this._syncEditorContent();
                }
              }
              this.v1StreamAdapter.recordStep(turnId, {
                id: `step-write-${filePath}`,
                label: `${op === 'patch' ? 'Patched' : op === 'delete' ? 'Deleted' : 'Wrote'} ${filePath}`,
                kind: 'write',
                status: 'done',
                ts: Date.now(),
              });
            },
          });

          const starterStillUntouched = requestMode === 'BUILD' && isStarterVfs && isStarterBoilerplateVfs(this.VFS);
          if (harnessRes.touchedFiles.length > 0 && !starterStillUntouched) {
            usedAgentHarnessSuccess = true;
            finalPaths = harnessRes.touchedFiles.slice();
            latestReasoning = harnessRes.reasoning || latestReasoning;
            agentFinalSummary = harnessRes.finalText || '';
            streamedCode = finalPaths
              .filter((p) => this.VFS[p] !== undefined)
              .map((p) => `### FILE: ${p}\n\`\`\`\n${this.VFS[p]}\n\`\`\``)
              .join('\n\n');
            parsedSplit = { content: streamedCode, reasoning: latestReasoning };
            this.v1StreamAdapter.recordStep(turnId, {
              id: 'step-agent-loop',
              label: `Agent completed (${harnessRes.toolHistory.length} tool call${harnessRes.toolHistory.length === 1 ? '' : 's'})`,
              kind: 'plan',
              status: 'done',
              ts: Date.now(),
            });
            this._syncLovableTurnBubble(aiBubbleId, activityTurn);
          } else {
            harnessFallbackReason = starterStillUntouched
              ? 'Agent did not wire src/App.jsx yet; completing App entry via direct generation.'
              : 'Model completed without calling file tools; falling back to direct file-block generation.';
            this.v1StreamAdapter.recordStep(turnId, {
              id: 'step-agent-loop',
              label: 'Switched to direct file streaming',
              kind: 'plan',
              status: 'done',
              ts: Date.now(),
            });
          }
        } catch (harnessErr) {
          if (harnessErr?.name === 'AbortError' || this._userStoppedGeneration) throw harnessErr;
          if (harnessErr?.toolsUnsupported) {
            harnessFallbackReason = 'Endpoint does not support native tools; falling back to file-block streaming.';
          } else {
            harnessFallbackReason = `Agent tool loop interrupted (${harnessErr?.message?.slice(0, 70) || 'error'}); falling back.`;
          }
          this.v1StreamAdapter.recordStep(turnId, {
            id: 'step-agent-loop',
            label: harnessFallbackReason,
            kind: 'repair',
            status: 'done',
            ts: Date.now(),
          });
          this._syncLovableTurnBubble(aiBubbleId, activityTurn);
        }
      }

      // ── Step 2b: Legacy Parallel Sub-Agents Attempt (only when native harness skipped and user opted in) ──
      const trySubAgents = !usedAgentHarnessSuccess && shouldUseSubAgents({
        mode: requestMode,
        userMessage: finalMsg,
        existingFiles: this.VFS,
        enabled: this.agentPrefs.subAgents,
        isResume,
        hasComponentAttachments: hasComponents,
        isSectionSwap: Boolean(swapCandidate),
      });

      if (trySubAgents) {
        this._subAgentAbort = new AbortController();
        activityTurn.headline = 'Building with parallel sub-agents…';
        activityTurn.activeDetail = 'Design · Sections · App Shell';
        activityTurn.subAgentMode = 'Running simultaneously';
        addOrUpdateActivityStep(activityTurn, {
          key: 'subagents',
          label: 'Coordinating parallel sub-agents',
          status: 'active',
        });
        this._syncLovableTurnBubble(aiBubbleId, activityTurn);
        this.preview.showLoader('Parallel Sub-Agents building…', 'Design · Sections · App Shell running simultaneously');

        let lastSaSync = 0;
        try {
          const saResult = await runSubAgents({
            provider: this.provider,
            systemPrompt,
            userMessage: finalMsg,
            attachments,
            webContext: webSearchContext,
            isHtml: isHtmlVfs(this.VFS),
            signal: this._subAgentAbort.signal,
            onPlan: (plan) => {
              activityTurn.subAgents = plan.map((t) => ({
                id: t.id,
                role: t.role,
                targetFiles: t.targetFiles.join(', '),
                status: 'running',
                meta: 'running…',
              }));
              this.v1StreamAdapter.recordSubAgentPlan(turnId, plan, {
                mode: `Parallel · ${plan.length} lane${plan.length === 1 ? '' : 's'}`,
                ts: Date.now(),
              });
              this._syncLovableTurnBubble(aiBubbleId, activityTurn);
            },
            onAgentUpdate: (upd) => {
              const target = activityTurn.subAgents.find((a) => a.id === upd.id);
              if (target) {
                target.status = upd.status || 'running';
                if (upd.status === 'done') target.meta = `done · ${upd.elapsedSec}s`;
                else if (upd.status === 'retrying') target.meta = 'sequential retry…';
                else if (upd.status === 'failed') target.meta = 'failed';
                else target.meta = upd.chars ? `${Math.ceil(upd.chars / 4)}t · ${upd.elapsedSec || 0}s` : 'running…';
                if (upd.activeFile) target.targetFiles = upd.activeFile;
              }
              this.v1StreamAdapter.recordSubAgent(turnId, {
                id: upd.id,
                role: upd.role || target?.role || 'Sub-Agent',
                status: upd.status || 'running',
                targetPaths: upd.activeFile
                  ? [upd.activeFile]
                  : target?.targetFiles
                    ? String(target.targetFiles).split(',').map((p) => p.trim()).filter(Boolean)
                    : [],
                durationMs: upd.elapsedSec ? Math.round(Number(upd.elapsedSec) * 1000) : 0,
                detail: target?.meta || '',
                ts: Date.now(),
              });
              if (upd.activeFile) {
                activityTurn.headline = `Writing ${upd.activeFile}…`;
                activityTurn.activeDetail = `${upd.role || 'Sub-agent'} active`;
              }
              activityTurn.elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);
              const now = Date.now();
              if (now - lastSaSync > 120 || upd.status === 'done' || upd.status === 'failed') {
                lastSaSync = now;
                this._syncLovableTurnBubble(aiBubbleId, activityTurn);
              }
            },
            onFallback: ({ reason }) => {
              activityTurn.subAgentMode = 'Sequential fallback';
              activityTurn.subAgentFallback = reason;
              activityTurn.headline = 'Building sequentially…';
              activityTurn.activeDetail = 'Auto-switched from parallel';
              this._syncLovableTurnBubble(aiBubbleId, activityTurn);
              this.preview.showLoader('Sequential fallback active…', 'Running remaining sub-agents one by one');
            },
          });

          if (saResult.ok && Object.keys(saResult.files).length > 0) {
            usedSubAgentsSuccess = true;
            Object.assign(this.VFS, saResult.files);
            finalPaths = Object.keys(saResult.files);
            latestReasoning = saResult.reasoning || '';
            streamedCode = Object.entries(saResult.files)
              .map(([p, c]) => `### FILE: ${p}\n\`\`\`\n${c}\n\`\`\``)
              .join('\n\n');
            parsedSplit = { content: streamedCode, reasoning: latestReasoning };
            activityTurn.reasoning = latestReasoning;
            activityTurn.subAgentMode = saResult.mode === 'parallel'
              ? `${finalPaths.length} files · parallel`
              : `${finalPaths.length} files · sequential`;
            addOrUpdateActivityStep(activityTurn, {
              key: 'subagents',
              label: `Sub-agents generated ${finalPaths.length} files`,
              status: 'done',
            });
            this._syncLovableTurnBubble(aiBubbleId, activityTurn);
          } else {
            activityTurn.subAgentMode = 'Single-agent fallback';
            activityTurn.subAgentFallback = saResult.fallbackReason || 'Parallel sub-agents unavailable — building with single agent.';
            addOrUpdateActivityStep(activityTurn, {
              key: 'subagents',
              label: 'Switched to single-agent build',
              status: 'done',
            });
            this._syncLovableTurnBubble(aiBubbleId, activityTurn);
          }
        } catch (saErr) {
          if (saErr?.name === 'AbortError' || this._userStoppedGeneration) throw saErr;
          activityTurn.subAgentMode = 'Single-agent fallback';
          activityTurn.subAgentFallback = `Parallel sub-agents unavailable (${saErr.message?.slice(0, 80) || 'error'}) — falling back to single-agent build.`;
          this._syncLovableTurnBubble(aiBubbleId, activityTurn);
        } finally {
          this._subAgentAbort = null;
        }
      }

      // ── Step 3: Standard Single-Agent Streaming Build (or fallback when native tools / sub-agents skipped/failed) ──
      if (!usedAgentHarnessSuccess && !usedSubAgentsSuccess) {
        const userPayload = buildChatMessageContent(userTextPrompt, attachments);
        let lastUiSync = 0;

        streamedCode = await this.provider.generate(
          systemPrompt,
          userPayload,
          (chunk, full, sseReasoning) => {
            const now = Date.now();
            if (this._activeGenJob) this._activeGenJob.streamedCode = full;
            const split = splitReasoningContent(full);
            const combinedReasoning = [sseReasoning, split.reasoning].filter(Boolean).join('\n\n').trim();
            latestReasoning = combinedReasoning;

            // Phase 3: Feed normalized event adapter (complete-only file steps + honest sliding-window tok/s)
            const prevEmittedCount = processedFiles.size;
            const ingested = this.v1StreamAdapter.ingestChunk(turnId, {
              fullText: full,
              explicitReasoning: sseReasoning || '',
              now,
              ctxUsed: ctxBudgetSnap?.total || 0,
              ctxMax: ctxBudgetSnap?.limit || 32768,
            });

            if (combinedReasoning) {
              activityTurn.reasoning = combinedReasoning;
              activityTurn.isThinking = Boolean(split.isThinking);
              if (split.isThinking && processedFiles.size === 0) {
                activityTurn.headline = 'Thinking…';
                activityTurn.activeDetail = `${combinedReasoning.length.toLocaleString()} chars`;
              }
            }

            const updatedVFS = parseStreamedVFS(full, this.VFS, { includePartial: false });
            Object.assign(this.VFS, updatedVFS);
            this._saveVFS();
            this._renderFileTree();
            this._scheduleGenCheckpoint(full);

            // Emit activity steps ONLY for complete header paths (zero "Writing src" / "Writing src/App" fragments)
            const completePaths = ingested?.completePaths || [];
            let fileChanged = false;
            if (completePaths.length) {
              const latestComplete = completePaths[completePaths.length - 1];
              this.preview.showLoader('AI is writing code…', latestComplete);
              activityTurn.headline = `Writing ${latestComplete}`;
              for (const fp of completePaths) {
                if (!processedFiles.has(fp)) {
                  processedFiles.add(fp);
                  fileChanged = true;
                  addOrUpdateActivityStep(activityTurn, {
                    key: `file:${fp}`,
                    label: 'Writing',
                    codeLabel: fp,
                    status: 'active',
                  });
                }
              }
              activityTurn.activeDetail = `${processedFiles.size} file${processedFiles.size === 1 ? '' : 's'} touched`;
            }

            if (this.activeFilePath && updatedVFS[this.activeFilePath]) {
              const editor = document.getElementById('codeEditor');
              if (editor && document.activeElement !== editor) {
                this._syncEditorContent();
              }
            }

            const elapsed = ((now - startTime) / 1000).toFixed(1);
            const tokCount = ingested?.outTok || Math.ceil(full.length / 4);
            activityTurn.elapsedSec = elapsed;
            activityTurn.tokens = tokCount;
            activityTurn.tps = ingested?.tps || 0;
            this._updateStatusBar({ tokens: tokCount, time: elapsed });

            if (fileChanged || processedFiles.size !== prevEmittedCount || now - lastUiSync > 140) {
              lastUiSync = now;
              this._syncLovableTurnBubble(aiBubbleId, activityTurn);
            }
          },
          this.conversationHistory.slice(-10)
        );

        this.preview.flushStream();
        parsedSplit = splitReasoningContent(streamedCode);
        finalPaths = getParsedFilePaths(parsedSplit.content, { includePartial: false });

        if (this.provider?.lastBlindPayloadAudit && activityTurn?.blindAudit) {
          activityTurn.blindAudit.injectedFault = this.provider.lastBlindPayloadAudit.injectedFault || null;
          activityTurn.blindAudit.attemptNumber = this.provider.lastBlindPayloadAudit.attemptNumber || 1;
        }

        if (!finalPaths.length && requestMode !== 'DISCUSS') {
          activityTurn.blindAudit?.recoverySteps?.push('Format repair triggered (missing file blocks)');
          activityTurn.headline = 'Formatting generated files…';
          activityTurn.activeDetail = 'Normalizing file blocks';
          this.v1StreamAdapter.recordStep(turnId, {
            id: 'step-format-blocks',
            label: 'Normalizing file blocks',
            kind: 'repair',
            status: 'running',
            ts: Date.now(),
          });
          this._syncLovableTurnBubble(aiBubbleId, activityTurn);
          this.preview.showLoader('Formatting output…', 'Requesting structured file blocks…');
          const repaired = await this.provider.generate(
            systemPrompt,
            `Convert the following response strictly into WebForge ### FILE: path/to/file.ext fenced blocks without extra prose.\n\nWorkspace files:\n${Object.keys(this.VFS).sort().join(', ')}\n\nOriginal request: ${finalMsg}\n\nPrevious output:\n${parsedSplit.content}`,
            () => {},
            []
          );
          streamedCode = repaired;
          parsedSplit = splitReasoningContent(repaired);
          finalPaths = getParsedFilePaths(parsedSplit.content, { includePartial: false });
          if (finalPaths.length) {
            activityTurn.blindAudit?.recoverySteps?.push(`Format repair succeeded (${finalPaths.join(', ')})`);
          }
          this.v1StreamAdapter.recordStep(turnId, {
            id: 'step-format-blocks',
            label: finalPaths.length ? 'Normalized file blocks' : 'No file blocks returned',
            kind: 'repair',
            status: finalPaths.length ? 'done' : 'failed',
            ts: Date.now(),
          });
        }

        if (!finalPaths.length) {
          if (requestMode === 'DISCUSS') {
            const bubbleEl = aiBubbleId ? document.getElementById(aiBubbleId) : null;
            const cleanAnswer = parsedSplit.content || 'No code changes needed.';
            finalizeActivityTurn(activityTurn, {
              status: 'done',
              headline: 'Answered question',
              elapsedSec: ((Date.now() - startTime) / 1000).toFixed(1),
              tokens: estimateTokens(streamedCode),
            });
            this.v1StreamAdapter.completeTurn(turnId, { now: Date.now() });
            if (bubbleEl) {
              const normTurn = this.chatTurnStore.getTurn(turnId);
              const proseHtml = renderStreamingMarkdown(cleanAnswer);
              if (normTurn) {
                this._mountTurnActivityInBubble(bubbleEl, normTurn, { proseHtml });
              } else {
                const contentEl = bubbleEl.querySelector('.message-content');
                if (contentEl) contentEl.innerHTML = `<div class="ai-prose">${proseHtml}</div>`;
                this._bindChatMessageActions(bubbleEl);
                this._safeCreateIcons(bubbleEl);
              }
              this._chatScrollCtrl?.scrollToBottom({ force: false, smooth: true });
            }
            this._updateTopbarStatusIsland(turnId);
            if (this.stageView === 'inspector' && this._openActivityTurnId === turnId) this._renderActivityDrawer(activityTurn);
            this.conversationHistory.push(
              { role: 'user', content: finalMsg },
              { role: 'assistant', content: cleanAnswer.slice(0, 1200) }
            );
            if (this.conversationHistory.length > 12) this.conversationHistory = this.conversationHistory.slice(-12);
            this._saveChatHistory();
            this._clearGenJob();
            this.preview.hideLoader();
            this._updateStatusBar({ tokens: estimateTokens(streamedCode), time: ((Date.now() - startTime) / 1000).toFixed(1), done: true });
            return;
          }
          throw new Error('Model response did not contain complete ### FILE: or <wf-write> blocks.');
        }

        const finalVFS = parseStreamedVFS(parsedSplit.content, this.VFS, { includePartial: false });
        Object.assign(this.VFS, finalVFS);
        applyStructuredFileOps(this.VFS, parsedSplit.content);

        // If the model truncated its final file block (common on slower local models when hitting max_tokens),
        // request a single focused completion for the truncated file(s) so src/App.jsx isn't silently dropped.
        const truncatedPaths = getTruncatedFilePaths(parsedSplit.content).filter((p) => !finalPaths.includes(p));
        if (truncatedPaths.length && requestMode !== 'DISCUSS' && !this._userStoppedGeneration) {
          const missingTarget = truncatedPaths[0];
          activityTurn.blindAudit?.recoverySteps?.push(`Truncated continuation triggered (${truncatedPaths.join(', ')})`);
          activityTurn.headline = `Completing ${missingTarget}…`;
          activityTurn.activeDetail = 'Finishing truncated file block';
          this._syncLovableTurnBubble(aiBubbleId, activityTurn);
          this.preview.showLoader('Completing output…', `Finishing ${missingTarget}…`);
          try {
            const partialTail = parsedSplit.content.slice(-1800);
            const vfsSummaryList = Object.keys(this.VFS).sort().join(', ');
            const continued = await this.provider.generate(
              systemPrompt,
              `Your previous output was truncated before closing the code block for ${missingTarget}. Output ONLY the complete, valid file block(s) for: ${truncatedPaths.join(', ')} using exact ### FILE: <path> fenced syntax so the app renders cleanly.\n\nCurrent workspace files: ${vfsSummaryList}\n\nOriginal request: ${finalMsg}\n\nTruncated tail for continuity:\n${partialTail}`,
              () => {},
              []
            );
            const contSplit = splitReasoningContent(continued);
            const contPaths = getParsedFilePaths(contSplit.content, { includePartial: false });
            if (contPaths.length) {
              const contVfs = parseStreamedVFS(contSplit.content, this.VFS, { includePartial: false });
              Object.assign(this.VFS, contVfs);
              applyStructuredFileOps(this.VFS, contSplit.content);
              finalPaths = [...new Set([...finalPaths, ...contPaths])];
              activityTurn.blindAudit?.recoverySteps?.push(`Continuation completed (${contPaths.join(', ')})`);
            }
          } catch (contErr) {
            if (contErr?.name === 'AbortError') throw contErr;
          }
        }
      }
      reconcileUpdatedVfs(vfsBeforeTurn, finalPaths, this.VFS);
      this._ensureValidActiveFile(this.activeFilePath);
      this._saveVFS();
      this._renderFileTree();

      // ── Step 4: Automatic Post-Build Visual & Interactive Self-Verification Loop (up to 2 self-fix rounds) ──
      const shouldSelfVerify =
        !isSimulation &&
        !isResume &&
        !this._userStoppedGeneration &&
        (requestMode === 'BUILD' || requestMode === 'EDIT') &&
        finalPaths.length > 0;

      if (shouldSelfVerify) {
        const MAX_VISUAL_QA_ROUNDS = 2;
        for (let qaRound = 1; qaRound <= MAX_VISUAL_QA_ROUNDS; qaRound += 1) {
          if (this._userStoppedGeneration) break;
          const qaToolId = `tool-visual-qa-${qaRound}`;
          const qaStartTs = Date.now();
          activityTurn.headline = qaRound === 1 ? 'Self-checking rendered preview…' : `Re-checking preview (pass ${qaRound})…`;
          activityTurn.activeDetail = activeModelCaps.vision ? 'Vision + DOM audit' : 'DOM & interactivity audit';
          this.preview.showLoader('Visual QA self-check…', 'Inspecting rendered layout, images, and buttons…');
          this.v1StreamAdapter.recordToolCall(turnId, {
            id: qaToolId,
            name: 'visual_qa',
            summary: activeModelCaps.vision ? 'Inspecting rendered screenshot & DOM' : 'Inspecting rendered DOM & buttons',
            status: 'running',
            durationMs: 0,
            ts: qaStartTs,
          });
          this._syncLovableTurnBubble(aiBubbleId, activityTurn);

          const qaRes = await runDelegateForTurn({
            role: 'visual-qa',
            prompt: `Review the freshly rendered website for: ${finalMsg}`,
            targetPaths: ['preview'],
          });

          const qaDurationMs = Math.max(1, Date.now() - qaStartTs);
          const highDefects = (qaRes?.defects || []).filter((d) => d.severity === 'high');
          this.v1StreamAdapter.recordToolCall(turnId, {
            id: qaToolId,
            name: 'visual_qa',
            summary: qaRes?.verdict === 'PASS'
              ? `PASS${qaRes.usedVision ? ' (Vision)' : ''} · ${qaRes.audit?.imgCount ?? 0} imgs · 0 errors`
              : `${highDefects.length} issue${highDefects.length === 1 ? '' : 's'} found${qaRes.usedVision ? ' (Vision)' : ''}`,
            status: 'done',
            durationMs: qaDurationMs,
            ts: Date.now(),
          });
          this._syncLovableTurnBubble(aiBubbleId, activityTurn);

          if (!qaRes?.ok || qaRes.verdict === 'PASS' || highDefects.length === 0) {
            break;
          }

          // Self-fix the reported defects cleanly!
          const fixPrompt = [
            'Self-verification found concrete defects in your rendered website. Fix ALL high-priority issues below cleanly without breaking existing working features:',
            ...highDefects.map((d, i) => `${i + 1}. [${d.code || 'QA'}] ${d.issue}\n   Required fix: ${d.fix}`),
            attachedComponentsPrompt ? `\n${attachedComponentsPrompt}` : '',
            '',
            `Original user request: ${finalMsg}`,
          ].filter(Boolean).join('\n');

          activityTurn.headline = `Fixing ${highDefects.length} QA defect${highDefects.length === 1 ? '' : 's'}…`;
          activityTurn.activeDetail = highDefects[0]?.issue?.slice(0, 64) || 'Self-repairing preview';
          this.preview.showLoader('Self-fixing preview defects…', highDefects[0]?.issue?.slice(0, 80) || 'Applying targeted fixes…');
          this._syncLovableTurnBubble(aiBubbleId, activityTurn);

          try {
            if (usedAgentHarnessSuccess && typeof this.provider?.generateWithTools === 'function') {
              const fixRes = await runAgentHarness({
                provider: this.provider,
                systemPrompt,
                userContent: fixPrompt,
                vfs: this.VFS,
                maxSteps: 6,
                depth: 0,
                allowWrite: true,
                allowPreview: true,
                allowWebSearch: false,
                allowDelegate: false,
                protectedPaths: ['index.html', 'src/main.jsx'],
                inspectPreview: runPreviewAuditForTurn,
                onToolStart: (evt) => {
                  this.v1StreamAdapter.recordToolCall(turnId, {
                    id: `qa${qaRound}-${evt.id}`,
                    name: evt.name,
                    summary: evt.summary,
                    status: 'running',
                    durationMs: 0,
                    ts: Date.now(),
                  });
                  this._syncLovableTurnBubble(aiBubbleId, activityTurn);
                },
                onToolEnd: (evt) => {
                  this.v1StreamAdapter.recordToolCall(turnId, {
                    id: `qa${qaRound}-${evt.id}`,
                    name: evt.name,
                    summary: evt.summary,
                    status: evt.status === 'failed' ? 'failed' : 'done',
                    durationMs: evt.durationMs || 0,
                    ts: Date.now(),
                  });
                  this._syncLovableTurnBubble(aiBubbleId, activityTurn);
                },
                onFileChanged: (fp) => {
                  processedFiles.add(fp);
                  if (!finalPaths.includes(fp)) finalPaths.push(fp);
                  this._saveVFS();
                  this._renderFileTree();
                },
              });
              if (fixRes.touchedFiles.length === 0) break;
            } else {
              const { contextText: fixCtx } = buildFileContext({
                vfs: this.VFS,
                message: fixPrompt,
                mode: 'EDIT',
                activeFilePath: this.activeFilePath,
                pinnedFiles: activeProj?.pinnedFiles || [],
              });
              const fixRaw = await this.provider.generate(
                systemPrompt,
                `Current codebase:\n\n${fixCtx}\n\n${fixPrompt}\n\nOutput complete updated ### FILE: blocks only.`,
                () => {},
                []
              );
              const fixSplit = splitReasoningContent(fixRaw);
              const fixPaths = getParsedFilePaths(fixSplit.content, { includePartial: false });
              if (!fixPaths.length) break;
              const fixVfs = parseStreamedVFS(fixSplit.content, this.VFS, { includePartial: false });
              Object.assign(this.VFS, fixVfs);
              finalPaths = [...new Set([...finalPaths, ...fixPaths])];
              this._saveVFS();
              this._renderFileTree();
            }
          } catch (qaFixErr) {
            if (qaFixErr?.name === 'AbortError' || this._userStoppedGeneration) throw qaFixErr;
            break;
          }
        }
      }

      // Create automatic turn checkpoint
      const cp = createCheckpoint({
        projectId: this.activeProjectId,
        label: finalMsg.slice(0, 48),
        prompt: finalMsg,
        files: this.VFS,
        prevFiles: vfsBeforeTurn,
        type: 'auto',
      });
      this._renderCheckpointsBadge();

      const fileDiffs = computeFileSetDiff(vfsBeforeTurn, this.VFS);
      const historyUserText = elementCtx ? `${elementCtx}\n${finalMsg}` : finalMsg;
      this.conversationHistory.push(
        { role: 'user', content: historyUserText },
        { role: 'assistant', content: `Updated files:\n${finalPaths.map((p) => `- ${p}`).join('\n')}` }
      );
      if (this.conversationHistory.length > 12) this.conversationHistory = this.conversationHistory.slice(-12);
      safeStorageSet(
        `wf_project_summary_${this.activeProjectId}`,
        `Last request: ${finalMsg.slice(0, 220)}\nFiles: ${Object.keys(this.VFS).sort().join(', ')}\nLast changed: ${finalPaths.join(', ')}`.slice(0, 1200),
        this.activeProjectId
      );

      // Finalize turn in normalized store & sync timeline + top-bar Status Island + docked Inspector
      const doneNow = Date.now();
      const elapsedFinal = ((doneNow - startTime) / 1000).toFixed(1);
      const finalTokenCount = estimateTokens(streamedCode);
      addOrUpdateActivityStep(activityTurn, {
        key: 'checkpoint',
        label: 'Compiled preview & saved checkpoint',
        status: 'done',
      });
      this.v1StreamAdapter.recordStep(turnId, {
        id: 'step-checkpoint',
        label: 'Compiled preview & saved checkpoint',
        kind: 'commit',
        status: 'done',
        ts: doneNow,
      });
      this.v1StreamAdapter.completeTurn(turnId, {
        fileDiffs,
        checkpoint: cp?.id ? { id: cp.id, label: 'Checkpoint saved' } : null,
        now: doneNow,
      });
      finalizeActivityTurn(activityTurn, {
        status: 'done',
        headline: fileDiffs.length
          ? `Edited ${fileDiffs.length} file${fileDiffs.length === 1 ? '' : 's'}`
          : 'Done',
        elapsedSec: elapsedFinal,
        tokens: finalTokenCount,
        files: fileDiffs,
        checkpointId: cp?.id || '',
        hasBeforeFiles: Boolean(cp?.beforeFiles),
      });
      this._syncLovableTurnBubble(aiBubbleId, activityTurn);

      this._saveChatHistory();
      this._clearGenJob();
      this._updateStatusBar({ tokens: finalTokenCount, time: elapsedFinal, done: true });

      this.preview.update(this.VFS);
      this._scheduleThumbnailCapture(true);
      this.preview.hideLoader();
      if (this.stageView !== 'inspector') {
        this.switchWorkspaceView('preview');
      }
      this.showPromiseToast({
        message: fileDiffs.length
          ? `Built cleanly · ${fileDiffs.length} file${fileDiffs.length === 1 ? '' : 's'} updated`
          : 'Build completed cleanly',
        tone: 'success',
        actionLabel: cp?.beforeFiles && cp?.id ? 'Undo' : '',
        onAction: cp?.beforeFiles && cp?.id ? () => this.revertToBeforeCheckpoint(cp.id) : null,
      });
      if (approvedPlan?.planId) {
        const rec = this._pendingPlans?.get(approvedPlan.planId);
        if (rec) {
          rec.status = 'completed';
          rec.note = '';
          const cardEl = rec.bubbleEl || document.querySelector(`.plan-card[data-plan-id="${approvedPlan.planId}"]`)?.closest('.msg');
          if (cardEl) this._renderPlanCard(cardEl, rec);
          this._saveChatHistory();
        }
      }
      this._setRetryAvailable(false);
      this._schedulePostGenVerify();
    } catch (e) {
      this.preview.hideLoader();
      const isConn = this._isConnectionError(e);
      const turnRecord = this._activityTurns.get(turnId);
      const errNow = Date.now();
      const providerMeta = resolveProviderMeta(this.provider, PROVIDER_PRESETS);
      let classifiedErr = null;
      if (this._userStoppedGeneration) {
        this.v1StreamAdapter.stopTurn(turnId, { now: errNow });
      } else {
        classifiedErr = this.v1StreamAdapter.failTurn(turnId, e, {
          context: {
            providerName: providerMeta.providerName,
            modelId: providerMeta.modelId || 'the active model',
            endpointUrl: providerMeta.endpointUrl,
          },
          now: errNow,
        });
      }
      if (turnRecord) {
        finalizeActivityTurn(turnRecord, {
          status: this._userStoppedGeneration ? 'stopped' : 'error',
          headline: this._userStoppedGeneration ? 'Stopped' : (isConn ? 'Connection issue' : 'Failed'),
          errorMessage: classifiedErr?.humanMessage || e?.message || 'Generation interrupted',
        });
        if (this.stageView === 'inspector' && this._openActivityTurnId === turnId) this._renderActivityDrawer(turnRecord);
      }
      this._updateTopbarStatusIsland(turnId);

      if (aiBubbleId && this.chatTurnStore.getTurn(turnId)) {
        // Phase 4: Renders either single-line Stopped state OR single deduplicated FB-02 Inline Alert / AI-09 Connect Card
        this._syncLovableTurnBubble(aiBubbleId, turnRecord || { turnId });
      }
      this._saveChatHistory();

      if (e.name === 'AbortError') {
        if (this._userStoppedGeneration) {
          this._clearGenJob();
          this._setRetryAvailable(false);
        } else {
          this._flushGenCheckpoint();
        }
      } else {
        this._lastFailedJob = {
          ...this._activeGenJob,
          turnId,
          status: 'running',
          userMessage: finalMsg,
          projectId: this.activeProjectId,
        };
        this._saveGenJob(this._lastFailedJob);
        this._setRetryAvailable(true);
        this.showPromiseToast({
          message: classifiedErr?.humanMessage || 'Build could not complete',
          tone: 'error',
        });
      }
    } finally {
      this.isGenerating = false;
      this._updateGeneratingUI(false);
      this._autoFixInFlight = false;
      this._drainMessageQueueIfReady();
    }
  }

  stopGeneration() {
    this._userStoppedGeneration = true;
    if (typeof this._cancelPendingAskUser === 'function') {
      this._cancelPendingAskUser();
    }
    this._subAgentAbort?.abort();
    this._subAgentAbort = null;
    this.provider.stop();
    this.isGenerating = false;
    this._updateGeneratingUI(false);
    this.preview.hideLoader();
    this.preview.flushStream();
    const stoppedTurnId = this._activeNormalizedTurnId;
    if (stoppedTurnId) {
      this.v1StreamAdapter.stopTurn(stoppedTurnId, { now: Date.now() });
      const bubbleId = this._turnBubbleMap.get(stoppedTurnId);
      const legacyTurn = this._activityTurns.get(stoppedTurnId);
      if (legacyTurn) {
        finalizeActivityTurn(legacyTurn, { status: 'stopped', headline: 'Stopped' });
      }
      if (bubbleId) {
        this._syncLovableTurnBubble(bubbleId, legacyTurn || { turnId: stoppedTurnId });
      } else {
        this._updateTopbarStatusIsland(stoppedTurnId);
      }
    }
    if (this._activeGenJob?.userMessage) {
      this._lastFailedJob = { ...this._activeGenJob, turnId: stoppedTurnId || '', status: 'running' };
      this._saveGenJob(this._lastFailedJob);
      this._setRetryAvailable(true);
    }
    this.showPromiseToast({
      message: 'Generation stopped',
      tone: 'info',
      actionLabel: this._lastFailedJob ? 'Resume' : '',
      onAction: this._lastFailedJob ? () => this.retryTurnInPlace(stoppedTurnId) : null,
    });
  }

  retryTurnInPlace(turnId = '', opts = {}) {
    if (this.isGenerating) return;
    const savedJob = (turnId && this._turnJobMap.get(turnId)) || this._lastFailedJob || this._loadGenJob();
    const normTurn = turnId ? this.chatTurnStore.getTurn(turnId) : null;
    const fallbackPrompt =
      savedJob?.userMessage ||
      normTurn?.attempts?.[0]?.events?.find((ev) => ev.type === CHAT_EVENT_TYPES.USER_MESSAGE || ev.type === CHAT_EVENT_TYPES.BRIEF)?.text ||
      normTurn?.attempts?.[0]?.events?.find((ev) => ev.type === CHAT_EVENT_TYPES.BRIEF)?.rawText ||
      '';
    if (!fallbackPrompt) {
      return this.showPromiseToast({ message: 'Nothing to retry', tone: 'info' });
    }
    if (opts.lowerEffort && this.provider) {
      this.provider.thinkingBudget = 'low';
      this.showPromiseToast({ message: 'Lowered thinking effort to Low — retrying…', tone: 'info' });
    }
    if (opts.compactHistory && Array.isArray(this.conversationHistory) && this.conversationHistory.length > 4) {
      this.conversationHistory = this.conversationHistory.slice(-4);
      this.showPromiseToast({ message: 'Compacted earlier history — retrying…', tone: 'info' });
    }
    const targetProjectId = savedJob?.projectId || this.activeProjectId;
    if (targetProjectId && targetProjectId !== this.activeProjectId) {
      this.openProject(targetProjectId);
    }
    const targetTurnId = normTurn ? normTurn.id : (savedJob?.turnId || '');
    const resumeJob = {
      ...(savedJob || {}),
      userMessage: fallbackPrompt,
      projectId: targetProjectId || this.activeProjectId,
    };
    this._setRetryAvailable(false);
    this.sendChatMessage({
      retryTurnId: targetTurnId,
      resumeJob,
    });
  }

  retryLastGeneration() {
    const job = this._lastFailedJob || this._loadGenJob();
    const turnId = job?.turnId || this._activeNormalizedTurnId || '';
    this.retryTurnInPlace(turnId);
  }

  _settlePriorFailedAlerts() {
    const container = document.getElementById('chatMessages');
    if (!container) return;
    container.querySelectorAll('.wf-inline-alert:not(.is-resolved), .wf-connect-card').forEach((card) => {
      const turnEl = card.closest('[data-turn-id]');
      const tid = turnEl?.getAttribute('data-turn-id') || '';
      const quiet = document.createElement('div');
      quiet.className = 'wf-turn-footer wf-settled-alert-note';
      quiet.innerHTML = `
        <span>Previous attempt did not complete.</span>
        ${tid ? `<button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-open-activity-turn="${escapeHtml(tid)}">Inspector</button>` : ''}
      `;
      card.replaceWith(quiet);
      this._bindChatMessageActions(quiet);
    });
  }

  _syncComposerConnectCard() {
    const readiness = inspectProviderReadiness(this.provider, PROVIDER_PRESETS);
    this._editorComposerState = {
      ...(this._editorComposerState || {}),
      connectReadiness: readiness,
    };
    window.WebForgeEditorShell?.sync?.();

    const slot = document.getElementById('wfComposerConnectSlot');
    if (!slot) return;
    if (readiness.ready) {
      window.WebForgeEditorShell?.unmountConnectBanner?.();
      slot.innerHTML = '';
      slot.classList.add('hidden');
      return;
    }
    const handlePrimary = async () => {
      if (readiness.isLocal && typeof this.provider?.testConnection === 'function') {
        const res = await this.provider.testConnection();
        if (res?.ok) {
          this._populateModelSelect();
          this._updateConnectionStatus();
          this._updateHomeStatusStrip();
          this._syncComposerConnectCard();
          this._maybeResumePendingConnectTurn?.();
          this.showPromiseToast({ message: `Connected to ${readiness.providerName}`, tone: 'success' });
          return;
        }
      }
      this.openSettingsModal(null, 'models');
    };
    const handleSimulate = async () => {
      const targetId = this.provider?.preset?.isLocal ? this.provider.type : 'strata';
      await this.provider.enableSimulationMode(targetId);
      this._populateModelSelect?.();
      this._updateConnectionStatus();
      this._updateHomeStatusStrip();
      this._syncComposerConnectCard();
      this._maybeResumePendingConnectTurn?.();
      this.showPromiseToast({ message: 'Local LLM Simulation Key active (wf-sim-local)', tone: 'success' });
    };

    slot.classList.remove('hidden');
    if (window.WebForgeEditorShell?.mountConnectBanner) {
      window.WebForgeEditorShell.mountConnectBanner(slot, {
        readiness,
        onPrimaryAction: handlePrimary,
        onSimulate: handleSimulate,
      });
      return;
    }

    slot.innerHTML = renderComposerConnectBanner(readiness);
    slot.querySelector('[data-composer-connect="primary"]')?.addEventListener('click', handlePrimary);
    slot.querySelector('[data-composer-connect="simulate"]')?.addEventListener('click', handleSimulate);
    slot.querySelector('[data-composer-connect="switch-model"]')?.addEventListener('click', () => {
      this.openSettingsModal(null, 'models');
    });
  }

  _maybeResumePendingConnectTurn() {
    const pendingTurnId = this._pendingConnectResumeTurnId;
    if (!pendingTurnId || this.isGenerating) return;
    const readiness = inspectProviderReadiness(this.provider, PROVIDER_PRESETS);
    if (!readiness.ready) return;
    this._pendingConnectResumeTurnId = null;
    this.showPromiseToast({ message: 'Provider connected — resuming turn…', tone: 'success' });
    this.retryTurnInPlace(pendingTurnId);
  }

  _schedulePostGenVerify() {
    clearTimeout(this._postGenVerifyTimer);
    this._postGenVerifyTimer = setTimeout(() => {
      const errors = this.preview.activeErrors || [];
      const staticIssues = collectStaticProjectIssues(this.VFS);
      const decision = evaluateAutoFixCircuit({
        attempts: this._autoFixAttempts,
        maxAttempts: MAX_AUTO_FIX_ATTEMPTS,
        previewErrors: errors,
        staticIssues,
        isGenerating: this.isGenerating,
        autoFixInFlight: this._autoFixInFlight,
        userStopped: this._userStoppedGeneration,
      });

      if (decision.action === 'autofix') {
        this._autoFixAttempts = decision.attemptNumber;
        this.preview.renderErrorIndicator({
          autoFixing: true,
          attemptNumber: decision.attemptNumber,
          maxAttempts: MAX_AUTO_FIX_ATTEMPTS,
        });
        this.showPromiseToast({
          message: `Preview reported ${decision.errorCount} issue${decision.errorCount === 1 ? '' : 's'} — auto-fixing (${decision.attemptNumber}/${MAX_AUTO_FIX_ATTEMPTS})…`,
          tone: 'info',
        });
        this.triggerAutoFix({
          silent: true,
          staticIssues,
          attemptNumber: decision.attemptNumber,
        });
      } else if (decision.action === 'paused') {
        this.preview.renderErrorIndicator({ paused: true });
        this.showPromiseToast({
          message: `Auto-fix paused after ${MAX_AUTO_FIX_ATTEMPTS} tries — inspect details or retry manually.`,
          tone: 'error',
        });
        if (!this._autoFixPausedNoticeShown) {
          this._autoFixPausedNoticeShown = true;
          const diagList = [
            ...errors.slice(0, 3).map((err) => ({ message: err?.message || String(err) })),
            ...staticIssues.slice(0, 3).map((msg) => ({ message: String(msg) })),
          ];
          const pauseTurnId = 'turn-autofix-' + generateId();
          const nowTs = Date.now();
          const providerMeta = resolveProviderMeta(this.provider, PROVIDER_PRESETS);
          this.v1StreamAdapter.beginTurn({
            turnId: pauseTurnId,
            projectId: this.activeProjectId || 'default',
            legacyMode: 'DEBUG',
            model: { id: providerMeta.modelId || 'unconfigured', provider: providerMeta.providerName || '' },
            prompt: 'Verify preview and fix errors',
            startedAt: nowTs,
          });
          this.v1StreamAdapter.failTurn(pauseTurnId, { code: ERROR_CODES.COMPILE_GATE_FAILED, message: 'Auto-fix paused after maximum attempts.' }, {
            context: {
              providerName: providerMeta.providerName,
              modelId: providerMeta.modelId || 'the active model',
              diagnostics: diagList.length ? diagList : [{ message: 'Preview still reports runtime or compile errors.' }],
            },
            now: nowTs,
          });
          const bubbleId = this._addMessageBubble(
            'ai',
            '',
            { mode: 'DEBUG', model: providerMeta.modelId || 'unconfigured' }
          );
          if (bubbleId) {
            this._turnBubbleMap.set(pauseTurnId, bubbleId);
            this._syncLovableTurnBubble(bubbleId, { turnId: pauseTurnId });
          }
          this._saveChatHistory();
        }
      }
    }, 1500);
  }

  triggerAutoFix(opts = {}) {
    if (this.isGenerating) {
      if (!opts.silent) this.showToast('Wait for current build to finish');
      return;
    }
    if (!opts.silent) {
      this._autoFixAttempts = 0;
      this._autoFixPausedNoticeShown = false;
    }

    const errors = this.preview.activeErrors || [];
    const staticIssues = opts.staticIssues || collectStaticProjectIssues(this.VFS);
    const debugContext = this.preview.getDebugContext();

    if (!errors.length && !staticIssues.length) {
      if (!opts.silent) {
        this._autoFixInFlight = true;
        this.sendChatMessage({
          isAutoFix: true,
          autoFixAttempt: 0,
          customUserMessage: 'VERIFY & FIX MODE: Inspect the project for broken imports, invalid JSX, runtime errors, or layout bugs. Output complete changed files only if fixes are needed; otherwise reply briefly.',
        });
      }
      return;
    }

    const parts = [
      'DEBUG MODE: Fix the root cause with the smallest targeted patch. Output only complete changed or new files.',
      debugContext ? `\nPreview diagnostics:\n${debugContext}` : '',
      staticIssues.length ? `\nStatic checks:\n${staticIssues.map((i) => `- ${i}`).join('\n')}` : '',
    ].filter(Boolean);

    this._autoFixInFlight = true;
    this.sendChatMessage({
      isAutoFix: true,
      autoFixAttempt: Number(opts.attemptNumber || 0),
      customUserMessage: parts.join('\n'),
    });
  }

  // ── Phase 3: Unboxed Live Turn Body, Top-Bar Status Island & Docked Right-Stage Inspector ──

  _ensureNormalizedTurnFromLegacy(turn) {
    if (!turn) return null;
    const tid = turn.turnId || turn.id;
    let norm = tid ? this.chatTurnStore.getTurn(tid) : null;
    if (norm) return norm;
    if (!tid) return null;
    const startedAt = Number(turn.startedAt) || Date.now();
    norm = this.v1StreamAdapter.beginTurn({
      turnId: tid,
      projectId: this.activeProjectId || 'default',
      legacyMode: turn.mode || 'BUILD',
      model: {
        id: turn.observabilityReport?.model?.modelId || this.provider?.model || 'unconfigured',
        provider: turn.observabilityReport?.model?.providerId || this.provider?.type || '',
      },
      prompt: turn.prompt || '',
      startedAt,
    });
    if (turn.reasoning) {
      this.v1StreamAdapter.ingestChunk(tid, {
        fullText: '',
        explicitReasoning: turn.reasoning,
        now: startedAt + Math.round((Number(turn.elapsedSec) || 0) * 1000),
      });
    }
    for (const st of turn.steps || []) {
      const label = st.codeLabel ? `${st.label} ${st.codeLabel}` : st.label;
      this.v1StreamAdapter.recordStep(tid, {
        id: st.key || undefined,
        label,
        kind: 'write',
        status: st.status === 'active' ? 'running' : st.status === 'error' ? 'failed' : 'done',
      });
    }
    if (Array.isArray(turn.subAgents) && turn.subAgents.length) {
      this.v1StreamAdapter.recordSubAgentPlan(tid, turn.subAgents, {
        mode: turn.subAgentMode || `Parallel · ${turn.subAgents.length} lanes`,
        ts: startedAt,
      });
    }
    if (Array.isArray(turn.webSources) && turn.webSources.length) {
      this.v1StreamAdapter.recordWebSources(tid, turn.webSources, turn.webEngine || 'Web', startedAt);
    }
    const endTs = startedAt + Math.round((Number(turn.elapsedSec) || 0) * 1000);
    if (turn.status === 'done') {
      this.v1StreamAdapter.completeTurn(tid, {
        fileDiffs: turn.files || [],
        checkpoint: turn.checkpointId ? { id: turn.checkpointId, label: 'Checkpoint saved' } : null,
        now: endTs,
      });
    } else if (turn.status === 'stopped') {
      this.v1StreamAdapter.stopTurn(tid, { now: endTs });
    } else if (turn.status === 'error') {
      this.v1StreamAdapter.failTurn(tid, turn.errorMessage || turn.abortMessage || 'Build error', { now: endTs });
    }
    return this.chatTurnStore.getTurn(tid);
  }

  _updateTopbarStatusIsland(turnId = null) {
    const tid = turnId || this._activeNormalizedTurnId || this._openActivityTurnId;
    const turn = tid ? this.chatTurnStore.getTurn(tid) : null;
    if (this._editorShellState) {
      this._editorShellState.activeTurn = turn
        ? {
            id: turn.id,
            status: turn.status || 'running',
            label: turn.statusLabel || turn.status || 'Working',
          }
        : null;
      this._syncEditorShell();
      return;
    }
    const island = document.getElementById('wsStatusIsland');
    if (!island) return;
    if (!turn) {
      island.classList.add('hidden');
      island.innerHTML = '';
      return;
    }
    island.innerHTML = renderTopbarStatusIslandHtml(turn);
    island.dataset.turnId = turn.id;
    island.dataset.status = turn.status;
    island.classList.remove('hidden');
  }

  _renderLovableCardHtml(turn) {
    const normTurn = this._ensureNormalizedTurnFromLegacy(turn);
    if (normTurn) {
      return renderLiveTurnInlineBody(normTurn, {
        uiState: this._chatUiState,
        reasoningStore: this.chatTurnStore.reasoningStore,
      });
    }
    return '';
  }

  _mountTurnActivityInBubble(bubbleEl, normTurn, { proseHtml = '' } = {}) {
    if (!bubbleEl || !normTurn) return;
    const headerEl = bubbleEl.querySelector('.wf-assistant-head');
    if (headerEl) {
      headerEl.outerHTML = renderTurnHeaderFromModel(normTurn);
    }
    const content = bubbleEl.querySelector('.message-content');
    if (!content) return;

    const shell = window.WebForgeEditorShell;
    if (shell && typeof shell.mountTurnActivity === 'function') {
      let activityHost = content.querySelector(':scope > .wf-turn-activity-host');
      let bodyHost = content.querySelector(':scope > .wf-turn-body-host');
      if (!activityHost || !bodyHost) {
        content.innerHTML = '';
        activityHost = document.createElement('div');
        activityHost.className = 'wf-turn-activity-host wf-kokonut-root';
        activityHost.dataset.turnActivityId = normTurn.id;
        bodyHost = document.createElement('div');
        bodyHost.className = 'wf-turn-body-host';
        content.appendChild(activityHost);
        content.appendChild(bodyHost);
      }

      const latestAttempt = normTurn.attempts?.[normTurn.attempts.length - 1] || null;
      const thinkingEv = (latestAttempt?.events || []).find((e) => e.type === 'thinking') || null;
      const reasoningPreview =
        thinkingEv?.rawRef && this.chatTurnStore?.reasoningStore
          ? this.chatTurnStore.reasoningStore.getSlice(thinkingEv.rawRef, {
              startLine: 0,
              lineCount: 24,
              query: '',
            })
          : null;
      const providerMeta = resolveProviderMeta(this.provider, PROVIDER_PRESETS);

      shell.mountTurnActivity(activityHost, normTurn.id, {
        turn: normTurn,
        providerMeta,
        reasoningPreview,
        onOpenInspector: (tid) => this.openActivityDrawer(tid),
        onConnectProvider: async (tid, isLocal) => {
          if (isLocal && typeof this.provider?.testConnection === 'function') {
            const res = await this.provider.testConnection();
            if (res?.ok) {
              this._populateModelSelect();
              this._updateConnectionStatus();
              this._updateHomeStatusStrip();
              this._syncComposerConnectCard();
              this.showPromiseToast({
                message: `Connected to ${providerMeta.providerName} — resuming…`,
                tone: 'success',
              });
              this.retryTurnInPlace(tid);
              return;
            }
            this._pendingConnectResumeTurnId = tid;
            this.openSettingsModal(null, 'models');
            throw new Error(res?.error || `Could not reach ${providerMeta.providerName}.`);
          }
          this._pendingConnectResumeTurnId = tid;
          this.openSettingsModal(null, 'models');
        },
        onEnableSimulation: async (tid) => {
          const targetId = this.provider?.preset?.isLocal
            ? String(this.provider?.type || 'strata')
            : 'strata';
          await this.provider?.enableSimulationMode?.(targetId);
          this._populateModelSelect();
          this._updateConnectionStatus();
          this._updateHomeStatusStrip();
          this._syncComposerConnectCard();
          this._updateContextBudgetMeter();
          this.showPromiseToast({
            message: 'Local LLM Simulation Key active (wf-sim-local)',
            tone: 'success',
          });
          this.retryTurnInPlace(tid);
        },
        onSkipConnect: () => {
          // Handled inside verbatim Kokonut AIConnect skipped state
        },
      });

      bodyHost.innerHTML = renderLiveTurnInlineBody(normTurn, {
        uiState: this._chatUiState,
        reasoningStore: this.chatTurnStore.reasoningStore,
        proseHtml,
        skipKokonutActivity: true,
      });
    } else {
      content.innerHTML = renderLiveTurnInlineBody(normTurn, {
        uiState: this._chatUiState,
        reasoningStore: this.chatTurnStore.reasoningStore,
        proseHtml,
      });
    }

    this._bindChatMessageActions(bubbleEl);
    this._safeCreateIcons(bubbleEl);
  }

  _rerenderInlineTurn(turnId) {
    const bubbleId = this._turnBubbleMap.get(turnId);
    const turn = this.chatTurnStore.getTurn(turnId);
    if (!bubbleId || !turn) return;
    const bubbleEl = document.getElementById(bubbleId);
    if (!bubbleEl) return;
    this._mountTurnActivityInBubble(bubbleEl, turn);
  }

  _syncLovableTurnBubble(bubbleId, turn) {
    const tid = turn?.turnId || turn?.id;
    const normTurn = this._ensureNormalizedTurnFromLegacy(turn);
    if (bubbleId) {
      const bubbleEl = document.getElementById(bubbleId);
      if (bubbleEl && normTurn) {
        this._mountTurnActivityInBubble(bubbleEl, normTurn);
      } else {
        const content = bubbleEl?.querySelector('.message-content');
        if (content) {
          content.innerHTML = this._renderLovableCardHtml(turn);
          this._bindChatMessageActions(bubbleEl);
          this._safeCreateIcons(bubbleEl);
        }
      }
      this._chatScrollCtrl?.scrollToBottom({ force: false, smooth: false });
    }
    if (tid) this._updateTopbarStatusIsland(tid);
    if (this.stageView === 'inspector' && (!this._openActivityTurnId || this._openActivityTurnId === tid)) {
      this._openActivityTurnId = tid || this._openActivityTurnId;
      this._renderActivityDrawer(turn);
    }
  }

  openActivityDrawer(turnId, fallbackEncoded = '') {
    let legacyTurn = turnId ? this._activityTurns.get(turnId) : null;
    if (!legacyTurn && fallbackEncoded) {
      legacyTurn = hydrateTurnActivity(fallbackEncoded);
      if (legacyTurn && turnId) this._activityTurns.set(turnId, legacyTurn);
    }
    if (legacyTurn) {
      this._ensureNormalizedTurnFromLegacy(legacyTurn);
    }
    const resolvedId =
      (turnId && this.chatTurnStore.getTurn(turnId) ? turnId : null) ||
      this._activeNormalizedTurnId ||
      this.chatTurnStore.turns[this.chatTurnStore.turns.length - 1]?.id ||
      turnId ||
      null;

    this._openActivityTurnId = resolvedId;
    // On mobile workspace view, switch to stage pane so the docked Inspector tab is immediately visible
    if (window.innerWidth <= 900) {
      this.mobilePane = 'stage';
      this._updateMobilePaneUI();
    }
    // Docked right-stage Inspector tab — never overlays the live preview
    this.switchWorkspaceView('inspector');
  }

  closeActivityDrawer() {
    if (this.stageView === 'inspector') {
      this.switchWorkspaceView('preview');
    }
  }

  async _getV2StorageAdapter() {
    if (!this._v2StoragePromise) {
      this._v2StoragePromise = createStorageAdapter({ preferDisk: true }).catch(() =>
        createStorageAdapter({ preferDisk: false })
      );
    }
    return this._v2StoragePromise;
  }

  _getV2StackProfile() {
    if (!this._v2StackProfile) {
      this._v2StackProfile = createReactSandboxProfile({
        compilerMode: 'auto',
        getIframe: () => document.querySelector('#previewFrameWrap iframe') || document.getElementById('previewIframe') || null,
      });
    }
    return this._v2StackProfile;
  }

  async _copyTurnDiagnostics(turnId) {
    const tid = turnId || this._openActivityTurnId || this._activeNormalizedTurnId;
    const turn = this._activityTurns.get(tid);
    const normTurn = this.chatTurnStore.getTurn(tid);
    if (!turn && !normTurn) {
      this.showToast('No turn diagnostics available', true);
      return '';
    }
    let text = '';
    if (turn) {
      const report = turn.observabilityReport || buildTurnObservabilityReport({
        turnId: turn.id || turn.turnId || tid || '',
        projectId: this.activeProjectId || '',
        stackId: turn.stackId || 'react-sandbox',
        status: turn.status === 'done' ? 'green' : (turn.status || 'aborted'),
        prompt: turn.prompt || '',
        totalMs: Math.round(Number(turn.elapsedSec || 0) * 1000),
        modelMeta: {
          providerId: this.provider?.type || '',
          modelId: this.provider?.model || '',
          reliabilityTier: typeof this.provider?.getEffectiveReliabilityTier === 'function'
            ? this.provider.getEffectiveReliabilityTier()
            : 'low',
          thinkingLevel: this.provider?.thinkingBudget || 'auto',
          disableThinking: Boolean(this.provider?.disableThinking),
          contextBudgetLabel: typeof this.provider?.getEffectiveContextBudget === 'function'
            ? this.provider.getEffectiveContextBudget().label
            : 'Auto',
        },
        abortCause: turn.abortCause || (turn.status === 'error' ? 'internal_error' : null),
        abortMessage: turn.abortMessage || '',
        diagnostics: turn.diagnostics || [],
      });
      text = turn.copyDiagnosticsText || formatCopyDiagnosticsText(report);
    } else if (normTurn) {
      text = this.chatTurnStore.formatTurnDiagnostics(normTurn);
    }
    try {
      window.__wfLastCopiedDiagnostics = text;
    } catch {}
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      this.showPromiseToast({ message: 'Diagnostics copied (stack noise stripped)', tone: 'success' });
    } catch {
      this.showPromiseToast({ message: 'Diagnostics prepared for copy', tone: 'info' });
    }
    return text;
  }

  async _restoreLastGreenV2Checkpoint() {
    const projectId = this.activeProjectId;
    if (!projectId) return false;
    try {
      const adapter = await this._getV2StorageAdapter();
      const latest = await adapter.getLatestGreenCheckpoint(projectId);
      if (!latest?.files || !Object.keys(latest.files).length) {
        this.showToast('No saved v2 green checkpoint for this project yet', true);
        return false;
      }
      this.VFS = { ...latest.files };
      this._saveVFS();
      this._renderFileTree();
      this._ensureValidActiveFile();
      try {
        await this._getV2StackProfile().preview.start(this.VFS);
      } catch {
        this.preview?.update?.(this.VFS);
      }
      this.showToast(`Restored green checkpoint ${latest.id}`);
      return true;
    } catch (err) {
      this.showToast(err?.message || 'Could not restore green checkpoint', true);
      return false;
    }
  }

  async _runPipelineV2Turn(finalMsg, { turnId, vfsBeforeTurn } = {}) {
    const projectId = this.activeProjectId || 'default-project';
    const profile = this._getV2StackProfile();
    const adapter = await this._getV2StorageAdapter();
    const tier = typeof this.provider?.getEffectiveReliabilityTier === 'function'
      ? this.provider.getEffectiveReliabilityTier()
      : 'low';
    const ctxBudget = typeof this.provider?.getEffectiveContextBudget === 'function'
      ? this.provider.getEffectiveContextBudget()
      : { label: 'Auto' };

    const activityTurn = {
      id: turnId,
      mode: 'PIPELINE V2',
      stackId: profile.id,
      status: 'running',
      headline: 'Running Pipeline v2…',
      prompt: finalMsg,
      elapsedSec: '0.0',
      tokens: 0,
      steps: [],
      files: [],
      observabilityReport: null,
      copyDiagnosticsText: '',
    };
    this._activityTurns.set(turnId, activityTurn);

    const startedAt = Date.now();
    this.isGenerating = true;
    this._updateGeneratingUI?.(true);
    this._lastV2Prompt = finalMsg;
    this.openActivityDrawer(turnId);

    try {
      const hasLiveProvider = Boolean(this.provider?.model && (this.provider?.apiKey || this.provider?.preset?.isLocal));
      const res = await executeV2Turn({
        projectId,
        turnId,
        prompt: finalMsg,
        stackProfile: profile,
        catalog: DEFAULT_REACT_SLOT_CATALOG,
        storageAdapter: adapter,
        modelTier: tier,
        thinkingLevel: this.provider?.thinkingBudget || 'auto',
        disableThinking: Boolean(this.provider?.disableThinking),
        contextBudgetLabel: ctxBudget.label,
        modelMeta: {
          providerId: this.provider?.type || '',
          modelId: this.provider?.model || 'deterministic-local',
          temperature: this.provider?.temperature ?? 0.7,
          maxTokens: this.provider?.maxTokens ?? 16384,
        },
        fallbackFiles: vfsBeforeTurn || this.VFS,
        callModel: hasLiveProvider
          ? async ({ prompt: stagePrompt, signal }) => {
              let fullText = '';
              let reasoning = '';
              await this.provider.streamChat(
                [{ role: 'user', content: stagePrompt }],
                (chunk) => { fullText += chunk; },
                {
                  signal,
                  onReasoning: (rChunk) => { reasoning += rChunk; },
                }
              );
              return { text: fullText, reasoning };
            }
          : null,
        runPreviewVerify: async ({ files, compiled }) => {
          await profile.preview.start(files, { compiled, title: finalMsg.slice(0, 48) });
          await new Promise((r) => setTimeout(r, 120));
          return profile.preview.collectQaSnapshot({ timeoutMs: 2500, measureMobile375: true });
        },
        onStageEvent: ({ type, stage, payload }) => {
          if (type === 'stage/start' && stage) {
            activityTurn.headline = `Stage: ${stage}`;
            activityTurn.steps.push({ label: `Stage ${stage}`, status: 'active' });
          } else if (type === 'stage/end' && stage) {
            const last = activityTurn.steps[activityTurn.steps.length - 1];
            if (last) {
              last.status = 'done';
              last.codeLabel = `${payload?.elapsedMs ?? 0}ms`;
            }
          }
          activityTurn.elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
          if (this._openActivityTurnId === turnId) this._renderActivityDrawer(activityTurn);
        },
      });

      activityTurn.elapsedSec = (res.report.totalMs / 1000).toFixed(1);
      activityTurn.observabilityReport = res.report;
      activityTurn.copyDiagnosticsText = res.copyDiagnosticsText;
      activityTurn.diagnostics = res.report.diagnostics || [];
      activityTurn.abortCause = res.report.abort?.cause || null;
      activityTurn.abortMessage = res.report.abort?.message || '';
      activityTurn.v2CheckpointId = res.checkpoint?.id || res.report.checkpoint?.baseCheckpointId || null;

      if (res.ok) {
        activityTurn.status = 'done';
        activityTurn.headline = 'Green build committed';
        const vfsBeforeV2 = JSON.parse(JSON.stringify(this.VFS || {}));
        this.VFS = { ...res.files };
        this._saveVFS();
        this._renderFileTree();
        this._ensureValidActiveFile();
        const v2Diffs = computeFileSetDiff(vfsBeforeV2, this.VFS);
        const v2Cp = createCheckpoint({
          projectId: this.activeProjectId,
          label: finalMsg.slice(0, 48),
          prompt: finalMsg,
          files: this.VFS,
          prevFiles: vfsBeforeV2,
          type: 'auto',
        });
        this._renderCheckpointsBadge();
        const providerMeta = resolveProviderMeta(this.provider, PROVIDER_PRESETS);
        this.v1StreamAdapter.beginTurn({
          turnId,
          projectId: this.activeProjectId || 'default',
          legacyMode: 'BUILD',
          model: { id: providerMeta.modelId || 'deterministic-local', provider: providerMeta.providerName || '' },
          prompt: finalMsg,
          startedAt,
        });
        this.v1StreamAdapter.completeTurn(turnId, {
          fileDiffs: v2Diffs,
          checkpoint: v2Cp?.id ? { id: v2Cp.id, label: 'Checkpoint saved' } : null,
          now: Date.now(),
        });
        const normTurn = this.chatTurnStore.getTurn(turnId);
        const bubbleId = this._addMessageBubble(
          'ai',
          '',
          { mode: 'BUILD', model: providerMeta.modelId || 'deterministic-local' }
        );
        if (bubbleId) {
          this._turnBubbleMap.set(turnId, bubbleId);
          const bubbleEl = document.getElementById(bubbleId);
          if (bubbleEl && normTurn) {
            this._mountTurnActivityInBubble(bubbleEl, normTurn, {
              proseHtml: `<p>${escapeHtml(res.report.qa?.passed ? 'All quality gates passed.' : 'Compile gate passed.')}</p>`,
            });
          }
        }
      } else {
        activityTurn.status = 'error';
        activityTurn.headline = `Build rolled back (${res.report.abort?.cause || 'gate_failed'})`;
        this._setRetryAvailable(true);
        const providerMeta = resolveProviderMeta(this.provider, PROVIDER_PRESETS);
        this.v1StreamAdapter.beginTurn({
          turnId,
          projectId: this.activeProjectId || 'default',
          legacyMode: 'BUILD',
          model: { id: providerMeta.modelId || 'deterministic-local', provider: providerMeta.providerName || '' },
          prompt: finalMsg,
          startedAt,
        });
        this.v1StreamAdapter.failTurn(
          turnId,
          { code: res.report.abort?.cause || ERROR_CODES.COMPILE_GATE_FAILED, message: res.report.abort?.message || 'Pre-commit gate failed.' },
          {
            context: {
              providerName: providerMeta.providerName,
              modelId: providerMeta.modelId || 'deterministic-local',
              diagnostics: res.report.diagnostics || [],
            },
          }
        );
        const bubbleId = this._addMessageBubble(
          'ai',
          '',
          { mode: 'BUILD', model: providerMeta.modelId || 'deterministic-local' }
        );
        if (bubbleId) {
          this._turnBubbleMap.set(turnId, bubbleId);
          this._syncLovableTurnBubble(bubbleId, activityTurn);
        }
      }
      this._bindChatMessageActions(document.getElementById('chatMessages'));
      if (this._openActivityTurnId === turnId) this._renderActivityDrawer(activityTurn);
      this._saveChatHistory();
    } catch (err) {
      activityTurn.status = 'error';
      activityTurn.headline = 'Pipeline v2 error';
      activityTurn.abortCause = err?.cause || 'internal_error';
      activityTurn.abortMessage = err?.message || String(err);
      this._setRetryAvailable(true);
      if (this._openActivityTurnId === turnId) this._renderActivityDrawer(activityTurn);
      this.showPromiseToast({ message: err?.message || 'Build could not complete', tone: 'error' });
    } finally {
      this.isGenerating = false;
      this._updateGeneratingUI?.(false);
    }
  }

  _renderActivityDrawer(turn = null) {
    const container = document.getElementById('viewport-inspector');
    if (!container) return;

    const tid =
      turn?.turnId ||
      turn?.id ||
      this._openActivityTurnId ||
      this._activeNormalizedTurnId ||
      this.chatTurnStore.turns[this.chatTurnStore.turns.length - 1]?.id ||
      null;

    const legacyTurn = turn || (tid ? this._activityTurns.get(tid) : null);
    if (legacyTurn) this._ensureNormalizedTurnFromLegacy(legacyTurn);
    const normTurn = tid ? this.chatTurnStore.getTurn(tid) : null;
    if (normTurn) this._openActivityTurnId = normTurn.id;

    const diagnosticsText = normTurn
      ? (legacyTurn?.copyDiagnosticsText || this.chatTurnStore.formatTurnDiagnostics(normTurn))
      : '';

    const activeProj = this._getActiveProject();
    const hasProjectBrief = Boolean(activeProj?.customInstructions && activeProj.customInstructions.trim().length > 40);
    const branches = this._branchState ? listConversationBranches(this._branchState) : [];

    window.WebForgeEditorShell?.unmountLookSelect?.('inspector-turn');
    window.WebForgeEditorShell?.unmountLookSelect?.('inspector-memory-category');

    container.innerHTML = renderDockedInspector(normTurn, {
      turns: this.chatTurnStore.turns,
      reasoningStore: this.chatTurnStore.reasoningStore,
      uiState: this._chatUiState,
      diagnosticsText,
      legacyTurn,
      memoryItems: this._projectMemory,
      memoryEditingId: this._memoryEditingId,
      memorySelectedCategory: this._memorySelectedCategory,
      hasProjectBrief,
      branches,
    });

    container.querySelector('[data-inspector-action="back-preview"]')?.addEventListener('click', () => {
      this.switchWorkspaceView('preview');
    });

    const turnSelectHost = container.querySelector('[data-inspector-select-host="turn"]');
    if (turnSelectHost && normTurn && Array.isArray(this.chatTurnStore.turns) && this.chatTurnStore.turns.length > 1) {
      const turnOptions = this.chatTurnStore.turns.map((t, idx) => ({
        value: t.id,
        label: `Turn ${idx + 1} · ${t.mode === 'plan' ? 'Plan' : 'Build'} · ${String(t.status || 'done').replace(/^\w/, (c) => c.toUpperCase())}`,
      }));
      window.WebForgeEditorShell?.mountLookSelect?.('inspector-turn', turnSelectHost, {
        ariaLabel: 'Select turn to inspect',
        options: turnOptions,
        value: normTurn.id,
        align: 'right',
        widthClass: 'w-64',
        onChange: (nextTurnId) => {
          this._openActivityTurnId = nextTurnId;
          this._renderActivityDrawer();
        },
      });
    }

    this._bindProjectMemoryInteractions(container);
    this._bindBranchBarInteractions(container);
    this._bindChatMessageActions(container, { inInspector: true });
    this._safeCreateIcons(container);
  }

  _bindChatMessageActions(root, { inInspector = false } = {}) {
    if (!root) return;
    root.querySelectorAll('[data-open-activity-turn]').forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => {
        this.openActivityDrawer(btn.dataset.openActivityTurn, btn.dataset.activityJson || '');
      });
    });

    // Phase 3, 4 & 6 inline & Inspector disclosure, Diff Review, checkpoint & recovery controls
    root.querySelectorAll('[data-chat-action]').forEach((btn) => {
      const action = btn.getAttribute('data-chat-action');
      if (
        ![
          'toggle-reasoning',
          'reasoning-page',
          'copy-reasoning',
          'toggle-steps',
          'toggle-tools',
          'toggle-diff',
          'toggle-all-files',
          'toggle-lanes',
          'toggle-citation',
          'close-citation',
          'fork-branch',
          'file-accept',
          'file-reject',
          'file-undo',
          'files-accept-all',
          'files-revert-all',
          'restore-checkpoint',
          'rate-turn',
          'resume-stopped-turn',
          'alert-action',
          'connect-resume',
          'switch-model',
        ].includes(action)
      ) {
        return;
      }
      if (btn.dataset.wfP3Bound) return;
      btn.dataset.wfP3Bound = '1';
      btn.addEventListener('click', async () => {
        const turnId = btn.getAttribute('data-turn-id') || this._openActivityTurnId || '';
        const filePath = btn.getAttribute('data-file-path') || '';
        if (action === 'toggle-reasoning' && turnId) {
          const targetSet = inInspector ? this._chatUiState.inspectorReasoningOpen : this._chatUiState.expandedReasoning;
          if (targetSet.has(turnId)) targetSet.delete(turnId);
          else targetSet.add(turnId);
          if (inInspector) this._renderActivityDrawer();
          else this._rerenderInlineTurn(turnId);
          return;
        }
        if (action === 'reasoning-page' && turnId) {
          const dir = btn.getAttribute('data-dir');
          const pageSize = inInspector ? INSPECTOR_REASONING_PAGE_SIZE : INLINE_REASONING_PAGE_SIZE;
          const prev = this._chatUiState.reasoningPage.get(turnId) || 0;
          const next = dir === 'next' ? prev + pageSize : Math.max(0, prev - pageSize);
          this._chatUiState.reasoningPage.set(turnId, next);
          if (inInspector) this._renderActivityDrawer();
          else this._rerenderInlineTurn(turnId);
          return;
        }
        if (action === 'copy-reasoning') {
          const rawRef = btn.getAttribute('data-raw-ref') || '';
          const entry = this.chatTurnStore.reasoningStore.get(rawRef);
          if (entry?.text && navigator.clipboard?.writeText) {
            try { await navigator.clipboard.writeText(entry.text); } catch {}
          }
          this.showPromiseToast({ message: 'Reasoning trace copied', tone: 'success' });
          return;
        }
        if (action === 'toggle-steps' && turnId) {
          if (this._chatUiState.expandedSteps.has(turnId)) this._chatUiState.expandedSteps.delete(turnId);
          else this._chatUiState.expandedSteps.add(turnId);
          this._rerenderInlineTurn(turnId);
          return;
        }
        if (action === 'toggle-tools' && turnId) {
          if (this._chatUiState.expandedTools.has(turnId)) this._chatUiState.expandedTools.delete(turnId);
          else this._chatUiState.expandedTools.add(turnId);
          this._rerenderInlineTurn(turnId);
          return;
        }
        if (action === 'toggle-diff' && turnId && filePath) {
          const key = `${turnId}:${filePath}`;
          if (this._chatUiState.expandedDiffs.has(key)) this._chatUiState.expandedDiffs.delete(key);
          else this._chatUiState.expandedDiffs.add(key);
          this._rerenderInlineTurn(turnId);
          if (this.stageView === 'inspector') this._renderActivityDrawer();
          return;
        }
        if (action === 'toggle-all-files' && turnId) {
          if (this._chatUiState.expandedAllFiles.has(turnId)) this._chatUiState.expandedAllFiles.delete(turnId);
          else this._chatUiState.expandedAllFiles.add(turnId);
          this._rerenderInlineTurn(turnId);
          if (this.stageView === 'inspector') this._renderActivityDrawer();
          return;
        }
        if (action === 'toggle-lanes' && turnId) {
          if (this._chatUiState.collapsedLanes.has(turnId)) this._chatUiState.collapsedLanes.delete(turnId);
          else this._chatUiState.collapsedLanes.add(turnId);
          this._rerenderInlineTurn(turnId);
          if (this.stageView === 'inspector') this._renderActivityDrawer();
          return;
        }
        if (action === 'toggle-citation' && turnId) {
          const idx = Number(btn.getAttribute('data-cite-index'));
          const prev = this._chatUiState.activeCitations.get(turnId);
          if (prev === idx) this._chatUiState.activeCitations.delete(turnId);
          else if (Number.isFinite(idx)) this._chatUiState.activeCitations.set(turnId, idx);
          this._rerenderInlineTurn(turnId);
          if (this.stageView === 'inspector') this._renderActivityDrawer();
          return;
        }
        if (action === 'close-citation' && turnId) {
          this._chatUiState.activeCitations.delete(turnId);
          this._rerenderInlineTurn(turnId);
          if (this.stageView === 'inspector') this._renderActivityDrawer();
          return;
        }
        if (action === 'fork-branch') {
          const cpId = btn.getAttribute('data-cp-id') || '';
          this.forkConversationBranchNow({ checkpointId: cpId, sourceTurnId: turnId });
          return;
        }
        if ((action === 'file-accept' || action === 'file-reject' || action === 'file-undo') && turnId && filePath) {
          const decision = action === 'file-accept' ? 'accept' : action === 'file-reject' ? 'reject' : 'undo';
          this.handleInlineFileDecision(turnId, filePath, decision);
          return;
        }
        if ((action === 'files-accept-all' || action === 'files-revert-all') && turnId) {
          this.handleBatchFileDecision(turnId, action === 'files-revert-all' ? 'revert_all' : 'accept_all');
          return;
        }
        if (action === 'restore-checkpoint') {
          const cpId = btn.getAttribute('data-cp-id') || '';
          if (cpId) {
            this.restoreCheckpoint(cpId, { preferBeforeIfCurrent: true });
          }
          return;
        }
        if (action === 'rate-turn' && turnId) {
          const rating = btn.getAttribute('data-rating');
          const t = this.chatTurnStore.getTurn(turnId);
          const nextRating = t?.rating === rating ? null : rating;
          this.chatTurnStore.setTurnRating(turnId, nextRating);
          this._rerenderInlineTurn(turnId);
          if (nextRating) {
            this.showPromiseToast({
              message: nextRating === 'up' ? 'Marked helpful' : 'Feedback noted',
              tone: 'info',
            });
          }
          return;
        }
        if (action === 'resume-stopped-turn') {
          this.retryTurnInPlace(turnId);
          return;
        }
        if (action === 'alert-action') {
          const alertAct = btn.getAttribute('data-alert-action') || '';
          const normTurn = turnId ? this.chatTurnStore.getTurn(turnId) : null;
          const activeErr = normTurn ? this.chatTurnStore.getActiveError(normTurn) : null;
          if (alertAct === 'retry') {
            this.retryTurnInPlace(turnId, {
              lowerEffort: activeErr?.code === ERROR_CODES.THINKING_BUDGET_EXCEEDED,
              compactHistory: activeErr?.code === ERROR_CODES.CONTEXT_OVERFLOW,
            });
          } else if (alertAct === 'connect_provider') {
            this._pendingConnectResumeTurnId = turnId || null;
            this.openSettingsModal(btn, 'models');
          } else if (alertAct === 'stronger_model') {
            this._pendingConnectResumeTurnId = turnId || null;
            this.openSettingsModal(btn, 'models');
          } else if (alertAct === 'restore_green') {
            const cps = this._getProjectCheckpoints?.() || [];
            if (this.isPipelineV2Enabled()) {
              this._restoreLastGreenV2Checkpoint();
            } else if (cps.length) {
              this.restoreCheckpoint(cps[0].id);
            } else {
              this.showPromiseToast({ message: 'No earlier checkpoint available to restore', tone: 'info' });
            }
          } else if (alertAct === 'open_inspector') {
            this.openActivityDrawer(turnId || this._openActivityTurnId);
          } else if (alertAct === 'copy_diagnostics') {
            this._copyTurnDiagnostics(turnId || this._openActivityTurnId);
          }
          return;
        }
        if (action === 'connect-resume') {
          const providerMeta = resolveProviderMeta(this.provider, PROVIDER_PRESETS);
          if (providerMeta.isLocal && typeof this.provider?.testConnection === 'function') {
            btn.disabled = true;
            const prevLabel = btn.textContent;
            btn.textContent = 'Checking…';
            try {
              const res = await this.provider.testConnection();
              if (res?.ok) {
                this._populateModelSelect();
                this._updateConnectionStatus();
                this._updateHomeStatusStrip();
                this.showPromiseToast({ message: `Connected to ${providerMeta.providerName} — resuming…`, tone: 'success' });
                this.retryTurnInPlace(turnId);
                return;
              }
            } catch {}
            btn.disabled = false;
            btn.textContent = prevLabel;
            this.showPromiseToast({ message: `Still cannot reach ${providerMeta.providerName}. Opening provider settings…`, tone: 'error' });
          }
          this._pendingConnectResumeTurnId = turnId || null;
          this.openSettingsModal(btn, 'models');
          return;
        }
        if (action === 'switch-model') {
          this._pendingConnectResumeTurnId = turnId || null;
          this.openSettingsModal(btn, 'models');
        }
      });
    });

    root.querySelectorAll('[data-chat-input="reasoning-search"]').forEach((input) => {
      if (input.dataset.wfP3Bound) return;
      input.dataset.wfP3Bound = '1';
      input.addEventListener('input', (e) => {
        const turnId = input.getAttribute('data-turn-id') || this._openActivityTurnId || '';
        const val = e.target.value;
        const pos = e.target.selectionStart ?? val.length;
        this._chatUiState.reasoningSearch.set(turnId, val);
        this._chatUiState.reasoningPage.set(turnId, 0);
        if (inInspector) {
          this._renderActivityDrawer();
          const nextEl = document.querySelector(`#viewport-inspector [data-chat-input="reasoning-search"][data-turn-id="${turnId}"]`);
          if (nextEl) {
            nextEl.focus();
            try { nextEl.setSelectionRange(pos, pos); } catch {}
          }
        } else {
          this._rerenderInlineTurn(turnId);
          const nextEl = document.querySelector(`#chatMessages [data-chat-input="reasoning-search"][data-turn-id="${turnId}"]`);
          if (nextEl) {
            nextEl.focus();
            try { nextEl.setSelectionRange(pos, pos); } catch {}
          }
        }
      });
    });

    root.querySelectorAll('[data-turn-action]').forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => {
        const action = btn.dataset.turnAction;
        const filePath = btn.dataset.filePath || btn.closest('[data-file-path]')?.dataset.filePath;
        if (action === 'open' && filePath) {
          this.openFile(filePath, true);
        } else if (action === 'diff' && filePath) {
          this.openFileInDiff(filePath, btn.dataset.cpId || 'latest');
        } else if (action === 'restore-cp' && btn.dataset.cpId) {
          this.restoreCheckpoint(btn.dataset.cpId);
        } else if (action === 'revert-before-cp' && btn.dataset.cpId) {
          this.revertToBeforeCheckpoint(btn.dataset.cpId);
        } else if (action === 'copy-diagnostics') {
          this._copyTurnDiagnostics(btn.dataset.turnId || this._openActivityTurnId);
        } else if (action === 'copy-blind-payload') {
          const turn = this._activityTurns.get(btn.dataset.turnId || this._openActivityTurnId);
          const ba = turn?.blindAudit;
          if (ba) {
            const dump = [
              `=== SYSTEM PROMPT (${ba.systemPromptTokens} tok) ===`,
              ba.rawSystemPrompt || '',
              '',
              `=== USER PAYLOAD (${ba.userPayloadTokens} tok) ===`,
              ba.rawUserPayload || '',
            ].join('\n');
            try { window.__wfLastCopiedBlindPayload = dump; } catch {}
            try { navigator?.clipboard?.writeText?.(dump); } catch {}
            this.showPromiseToast({ message: 'Blind-model prompt payload copied', tone: 'success' });
          }
        } else if (action === 'retry-turn') {
          const turn = this._activityTurns.get(btn.dataset.turnId || this._openActivityTurnId);
          if (turn?.prompt && this.isPipelineV2Enabled()) {
            this.sendChatMessage({ customUserMessage: turn.prompt });
          } else {
            this.retryLastGeneration?.();
          }
        } else if (action === 'restore-v2-checkpoint') {
          this._restoreLastGreenV2Checkpoint();
        }
      });
    });
    root.querySelectorAll('[data-copy-msg-id]').forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => this.copyMessagePrompt(btn.dataset.copyMsgId));
    });
  }

  _normalizeSavedChatUI(root) {
    root.querySelectorAll('.agent-turn-card:not(.done), .gen-status-card:not(.done)').forEach((card) => {
      const title = card.querySelector('.gen-status-title');
      if (title && title.textContent !== 'App ready') title.textContent = 'Interrupted session';
      const ind = card.querySelector('.agent-status-indicator');
      if (ind) ind.classList.remove('running');
    });
    root.querySelectorAll('.lovable-activity-card.status-running').forEach((card) => {
      card.classList.remove('status-running');
      card.classList.add('status-stopped');
      const hl = card.querySelector('.lovable-activity-headline');
      if (hl) {
        hl.classList.remove('kokonut-shimmer');
        hl.textContent = 'Interrupted session';
      }
      const sp = card.querySelector('.lovable-spinner');
      if (sp) sp.classList.add('is-stopped');
    });
    root.querySelectorAll('.plan-card.approved').forEach((card) => {
      card.querySelector('.plan-card-note')?.remove();
      const st = card.querySelector('.plan-card-status');
      if (st && /building/i.test(st.textContent || '')) {
        st.textContent = 'Approved — Built';
      }
    });
  }

  _ensureWorkspaceChatBindings() {
    const chatMsgs = document.getElementById('chatMessages');
    if (!chatMsgs) return;
    if (!this._chatScrollCtrl) {
      this._chatScrollCtrl = attachStickyScrollController(
        chatMsgs,
        document.getElementById('chatJumpLatestBtn')
      );
    }
    bindWorkspaceChatInteractions(chatMsgs, {
      onUseStarter: (idx) => {
        const starter = this._workspaceStarters?.[idx];
        if (!starter) return;
        const input = document.getElementById('chatInput');
        if (starter.mode === 'plan' && !this.agentPrefs?.planMode) {
          this.togglePlanMode?.(true);
        } else if (starter.mode === 'build' && this.agentPrefs?.planMode) {
          this.togglePlanMode?.(false);
        }
        if (input) {
          input.value = starter.prompt || starter.label;
          this.autoGrow(input);
          input.focus();
          this._updateContextBudgetMeter();
        }
      },
      onCopySuccess: () => this.showToast('Code copied'),
    });
  }

  _addMessageBubble(role, contentHtml, opts = {}) {
    const container = document.getElementById('chatMessages');
    if (!container) return null;
    this._ensureWorkspaceChatBindings();

    // Dismiss empty state on first real message
    const emptyEl = container.querySelector('[data-wf-empty-state]');
    if (emptyEl) {
      window.WebForgeEditorShell?.unmountChatEmptyState?.();
      emptyEl.remove();
    }

    const bubbleId = 'msg-' + Date.now() + '-' + generateId();
    const div = document.createElement('div');
    div.id = bubbleId;

    if (role === 'user' && opts.rawText !== undefined) {
      div.className = 'msg user wf-user-turn';
      const built = buildUserMessageHtml({
        rawText: opts.rawText,
        attachmentsHtml: opts.attachmentsHtml || '',
        componentsHtml: opts.componentsHtml || '',
        bubbleId,
      });
      div.innerHTML = built.html;
      try { div.dataset.prompt = encodeURIComponent(opts.rawText); } catch {}
    } else if (role === 'ai') {
      div.className = 'msg ai wf-unboxed-turn';
      const headerHtml = buildAssistantTurnHeaderHtml({
        mode: opts.mode || (this.agentPrefs?.planMode ? 'PLAN' : 'BUILD'),
        model: opts.model || this.provider?.model || 'unconfigured',
        elapsed: opts.elapsed || '',
      });
      div.innerHTML = `
        <div class="bubble">
          ${headerHtml}
          <div class="message-content ai-content">${contentHtml}</div>
        </div>`;
    } else {
      div.className = `msg ${role}`;
      const copyBtn = role === 'user' && opts.rawText
        ? `<button type="button" class="msg-action-btn" data-copy-msg-id="${bubbleId}" title="Copy prompt"><i data-lucide="copy"></i> Copy</button>`
        : '';
      div.innerHTML = `
        <div class="avatar"><i data-lucide="${role === 'user' ? 'user' : 'bot'}"></i></div>
        <div class="bubble">
          <div class="msg-head">
            <span class="name">${role === 'user' ? 'You' : 'WebForge'}</span>
            ${copyBtn}
          </div>
          <div class="message-content ${role}-content">${contentHtml}</div>
        </div>`;
    }

    container.appendChild(div);
    this._bindChatMessageActions(div);
    this._safeCreateIcons(div);
    this._chatScrollCtrl?.scrollToBottom({ force: role === 'user', smooth: true });
    return bubbleId;
  }

  async copyMessagePrompt(bubbleId) {
    const el = document.getElementById(bubbleId);
    if (!el) return;
    let text = '';
    try { text = decodeURIComponent(el.dataset.prompt || ''); } catch {}
    if (!text) text = el.querySelector('.message-content')?.innerText?.trim() || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      this.showToast('Prompt copied');
    } catch {
      this.showToast('Copy failed', true);
    }
  }

  _saveChatHistory() {
    if (!this.activeProjectId) return;
    safeStorageSet(`wf_chat_llm_${this.activeProjectId}`, JSON.stringify(this.conversationHistory.slice(-12)), this.activeProjectId);
    const chatMsgs = document.getElementById('chatMessages');
    if (chatMsgs) safeStorageSet(`wf_chat_ui_${this.activeProjectId}`, chatMsgs.innerHTML, this.activeProjectId);
  }

  _updateGeneratingUI(generating) {
    // Keep #chatInput enabled during active runs so users can queue follow-ups
    const input = document.getElementById('chatInput');
    if (input) input.disabled = false;
    this._syncPlanModeUI();
    this._syncComposerSendState();
  }

  _syncComposerSendState() {
    window.WebForgeEditorShell?.sync?.();
  }

  _setRetryAvailable() {
    // Phase 4: Retired duplicate composer #btnRetryGen — Retry lives once inline on the failed turn's FB-02 Alert.
  }

  _updateStatusBar() {
    // Phase 3: Legacy "#statusInfo" spinner text ("3595t · 555.2s") is retired in favor of
    // honest turn header telemetry + top-bar Status Island (NV-09). Keep #statusInfo hidden cleanly.
    const el = document.getElementById('statusInfo');
    if (el) {
      el.classList.add('hidden');
      el.textContent = '';
    }
    this._updateTopbarStatusIsland();
  }

  _isConnectionError(err) {
    const msg = String(err?.message || err || '').toLowerCase();
    return err?.name === 'TypeError' || /failed to fetch|network|timed out|timeout|econnrefused|api error (429|500|502|503|504)/i.test(msg);
  }

  // ── Workspace Views & Split Resizers ──

  switchWorkspaceView(view) {
    this.stageView = view;
    const previewBtn = document.getElementById('btnViewPreview');
    const filesBtn = document.getElementById('btnViewFiles');
    const diffBtn = document.getElementById('btnViewDiff');
    const inspectorBtn = document.getElementById('btnViewInspector');
    const previewFrame = document.getElementById('previewFrameWrap');
    const codeView = document.getElementById('viewport-files');
    const diffView = document.getElementById('viewport-diff');
    const inspectorView = document.getElementById('viewport-inspector');

    previewBtn?.classList.toggle('active', view === 'preview');
    filesBtn?.classList.toggle('active', view === 'files');
    diffBtn?.classList.toggle('active', view === 'diff');
    inspectorBtn?.classList.toggle('active', view === 'inspector');

    previewBtn?.setAttribute('aria-selected', view === 'preview' ? 'true' : 'false');
    filesBtn?.setAttribute('aria-selected', view === 'files' ? 'true' : 'false');
    diffBtn?.setAttribute('aria-selected', view === 'diff' ? 'true' : 'false');
    inspectorBtn?.setAttribute('aria-selected', view === 'inspector' ? 'true' : 'false');

    previewFrame?.classList.toggle('hide', view !== 'preview');
    codeView?.classList.toggle('show', view === 'files');
    diffView?.classList.toggle('show', view === 'diff');
    inspectorView?.classList.toggle('show', view === 'inspector');

    const toolDock = document.getElementById('wfPreviewToolDock');
    if (toolDock) toolDock.classList.toggle('is-hidden', view !== 'preview');
    const devBtns = document.getElementById('previewDeviceBtns');
    if (devBtns) devBtns.style.display = view === 'preview' ? 'flex' : 'none';

    if (view === 'files') {
      this._renderFileTree();
      this._ensureValidActiveFile(this.activeFilePath);
    } else if (view === 'diff') {
      this._renderDiffView();
    } else if (view === 'inspector') {
      this._renderActivityDrawer();
    }

    this._updateMobilePaneUI();

    const seg = previewBtn?.closest('.seg');
    if (seg) requestAnimationFrame(() => syncSlidingTabIndicator(seg));
    this._syncEditorShell();
  }

  _applyLayoutPrefs() {
    const chatPane = document.getElementById('chatPane');
    const drawer = document.getElementById('devtoolsDrawer');
    if (chatPane) {
      const clampedW = clampChatPaneWidth(this.layoutPrefs.chatWidth);
      this.layoutPrefs.chatWidth = clampedW;
      chatPane.style.width = `${clampedW}px`;
    }
    if (drawer && this.layoutPrefs.devtoolsHeight) {
      drawer.style.height = `${Math.max(130, Math.min(460, this.layoutPrefs.devtoolsHeight))}px`;
    }
    this._applyChatCollapseState();
    this._applyHomeSidebarState();
  }

  _applyChatCollapseState() {
    const main = document.getElementById('workspaceMain');
    const collapsed = Boolean(this.layoutPrefs?.chatCollapsed);
    main?.classList.toggle('chat-collapsed', collapsed);
    if (this._editorShellState) {
      this._syncEditorShell();
      return;
    }
    const btn = document.getElementById('btnToggleChatPane');
    if (btn) {
      btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      btn.setAttribute('aria-label', collapsed ? 'Expand chat panel' : 'Collapse chat panel');
      btn.setAttribute('title', collapsed ? 'Show chat panel (Ctrl+\\)' : 'Collapse chat panel (Ctrl+\\)');
      btn.innerHTML = `<i data-lucide="${collapsed ? 'panel-left-open' : 'panel-left-close'}"></i>`;
      this._safeCreateIcons(btn);
    }
  }

  toggleChatPane(force) {
    const next = typeof force === 'boolean' ? force : !this.layoutPrefs.chatCollapsed;
    this.layoutPrefs.chatCollapsed = next;
    this._applyChatCollapseState();
    safeStorageSet(STORAGE_KEYS.LAYOUT, JSON.stringify(this.layoutPrefs));
  }

  _setupResizers() {
    const chatResizer = document.getElementById('chatPaneResizer');
    const chatPane = document.getElementById('chatPane');
    if (chatResizer && chatPane) {
      let dragging = false;
      chatResizer.addEventListener('mousedown', (e) => {
        dragging = true;
        document.body.classList.add('is-resizing');
        e.preventDefault();
      });
      document.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        const nextW = clampChatPaneWidth(e.clientX);
        chatPane.style.width = `${nextW}px`;
        this.layoutPrefs.chatWidth = nextW;
      });
      document.addEventListener('mouseup', () => {
        if (!dragging) return;
        dragging = false;
        document.body.classList.remove('is-resizing');
        safeStorageSet(STORAGE_KEYS.LAYOUT, JSON.stringify(this.layoutPrefs));
      });
      chatResizer.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const delta = e.key === 'ArrowRight' ? 16 : -16;
        const nextW = clampChatPaneWidth((this.layoutPrefs.chatWidth || 420) + delta);
        chatPane.style.width = `${nextW}px`;
        this.layoutPrefs.chatWidth = nextW;
        safeStorageSet(STORAGE_KEYS.LAYOUT, JSON.stringify(this.layoutPrefs));
      });
    }

    const devResizer = document.getElementById('devtoolsResizer');
    const drawer = document.getElementById('devtoolsDrawer');
    if (devResizer && drawer) {
      let dragging = false;
      let startY = 0;
      let startH = 0;
      devResizer.addEventListener('mousedown', (e) => {
        dragging = true;
        startY = e.clientY;
        startH = drawer.offsetHeight;
        document.body.classList.add('is-resizing');
        e.preventDefault();
      });
      document.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        const nextH = Math.max(130, Math.min(460, startH + (startY - e.clientY)));
        drawer.style.height = `${nextH}px`;
        this.layoutPrefs.devtoolsHeight = nextH;
      });
      document.addEventListener('mouseup', () => {
        if (!dragging) return;
        dragging = false;
        document.body.classList.remove('is-resizing');
        safeStorageSet(STORAGE_KEYS.LAYOUT, JSON.stringify(this.layoutPrefs));
      });
    }
  }

  setMobilePane(target = 'chat') {
    if (target === 'chat') {
      this.mobilePane = 'chat';
      this._updateMobilePaneUI();
    } else {
      this.mobilePane = 'stage';
      this.switchWorkspaceView(target);
    }
    this._syncEditorShell?.();
  }

  _updateMobilePaneUI() {
    const main = document.getElementById('workspaceMain');
    if (!main) return;
    const isChat = this.mobilePane === 'chat';
    main.dataset.mobilePane = isChat ? 'chat' : 'stage';
    const activeTab = isChat ? 'chat' : (this.stageView === 'diff' ? 'files' : this.stageView || 'preview');
    document.querySelectorAll('[data-mobile-pane-btn]').forEach((btn) => {
      const match = btn.dataset.mobilePaneBtn === activeTab;
      btn.classList.toggle('active', match);
      btn.setAttribute('aria-selected', match ? 'true' : 'false');
    });
  }

  // ── Command Palette (NV-05: Ctrl/Cmd + K & Ctrl/Cmd + P) ──

  _setupCommandPalette() {
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        this.openCommandPalette('');
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        if (this.activeProjectId) this.openCommandPalette('file:');
      }
    });

    const input = document.getElementById('commandPaletteInput');
    input?.addEventListener('input', () => this._renderCommandPaletteResults(input.value));
    input?.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (this._paletteItems.length) {
          this._paletteIndex = (this._paletteIndex + 1) % this._paletteItems.length;
          this._highlightPaletteRow();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (this._paletteItems.length) {
          this._paletteIndex = (this._paletteIndex - 1 + this._paletteItems.length) % this._paletteItems.length;
          this._highlightPaletteRow();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const picked = this._paletteItems[this._paletteIndex];
        if (picked) {
          document.getElementById('commandPaletteModal')?.close();
          picked.run();
        }
      }
    });

    document.getElementById('commandPaletteScopes')?.addEventListener('click', (e) => {
      const btn = e.target.closest?.('[data-palette-scope]');
      if (!btn) return;
      this._paletteScope = btn.dataset.paletteScope || 'all';
      this._syncPaletteScopeTabs();
      this._renderCommandPaletteResults(input?.value || '');
      input?.focus();
    });
  }

  _syncPaletteScopeTabs() {
    document.querySelectorAll('#commandPaletteScopes [data-palette-scope]').forEach((btn) => {
      const active = btn.dataset.paletteScope === this._paletteScope;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }

  openCommandPalette(prefill = '') {
    const modal = document.getElementById('commandPaletteModal');
    const input = document.getElementById('commandPaletteInput');
    if (!modal || !input) return;
    this._paletteScope = prefill.startsWith('file:') ? 'files' : prefill.startsWith('cp:') ? 'checkpoints' : 'all';
    this._syncPaletteScopeTabs();
    input.value = prefill;
    this._renderCommandPaletteResults(prefill);
    openDialogWithOrigin(modal, null, { instant: true });
    requestAnimationFrame(() => input.focus());
  }

  _renderCommandPaletteResults(query = '') {
    const listEl = document.getElementById('commandPaletteList');
    if (!listEl) return;

    const checkpoints = this.activeProjectId ? listCheckpoints(this.activeProjectId) : [];
    const catalog = buildCommandPaletteCatalog({
      hasActiveProject: Boolean(this.activeProjectId),
      theme: document.documentElement.getAttribute('data-theme') || 'light',
      mode: this.agentPrefs?.planMode ? 'plan' : 'build',
      effort: this.provider?.reasoningEffort || 'auto',
      webSearch: Boolean(this.agentPrefs?.webSearch),
      subAgents: Boolean(this.agentPrefs?.subAgents),
      chatCollapsed: Boolean(this.layoutPrefs?.chatCollapsed),
      previewDevice: this.preview?.currentDevice || 'desktop',
      files: this.activeProjectId ? Object.keys(this.VFS || {}) : [],
      checkpoints,
      projects: this.projectsList || [],
      handlers: {
        switchPreview: () => {
          this.mobilePane = 'stage';
          this.switchWorkspaceView('preview');
        },
        switchFiles: () => {
          this.mobilePane = 'stage';
          this.switchWorkspaceView('files');
        },
        switchDiff: () => {
          this.mobilePane = 'stage';
          this.switchWorkspaceView('diff');
        },
        switchInspector: () => {
          this.mobilePane = 'stage';
          this.switchWorkspaceView('inspector');
        },
        toggleChatPane: () => this.toggleChatPane(),
        toggleInspect: () => {
          this.mobilePane = 'stage';
          this.switchWorkspaceView('preview');
          const active = this.preview.toggleInspectMode();
          this.showToast(active ? 'Select an element in preview to inline-edit or swap' : 'Element selection off');
        },
        setDevice: (device) => {
          this.mobilePane = 'stage';
          this.switchWorkspaceView('preview');
          this.preview.setDevice(device);
        },
        refreshPreview: () => this.preview.refresh(),
        toggleDevtools: () => this.toggleDevtools(),
        exportZip: () => this.exportAsZip(),
        showHome: () => this.showHomeView(),
        setMode: (nextMode) => this.togglePlanMode(nextMode === 'plan'),
        openModelEffort: () => this._toggleComposerPopover('model', true),
        compactHistory: () => this.compactChatHistory(),
        openProjectMemory: () => this.openProjectMemoryPanel(),
        forkBranch: () => this.forkConversationBranchNow(),
        resetWorkspace: () => this.resetProjectVFS(),
        openCheckpoints: () => this.openCheckpointsModal(),
        saveCheckpointNow: () => {
          const cp = this.saveManualCheckpointNow();
          this.showPromiseToast({
            message: cp ? `Saved checkpoint: ${cp.label}` : 'Checkpoint saved',
            tone: 'success',
          });
        },
        restoreCheckpoint: (cpId) => this.restoreCheckpoint(cpId),
        toggleTheme: () => this.toggleTheme(),
        toggleWebSearch: () => this.toggleWebSearchPref(),
        toggleSubAgents: () => this.toggleSubAgentsPref(),
        openUiLibrary: () => this.uiLibraryModal.open(),
        openPromptBuilder: () => this.openPromptBuilderModal(),
        openProviderSettings: () => this.settingsView.open('model-provider'),
        openSettings: () => this.settingsView.open(),
        openFile: (filePath) => {
          this.mobilePane = 'stage';
          this.openFile(filePath, true);
        },
        openProject: (projectId) => this.openProject(projectId),
      },
    });

    this._paletteItems = filterCommandPalette(catalog, query, {
      category: this._paletteScope,
      limit: 30,
    });
    this._paletteIndex = 0;

    const grouped = groupPaletteItems(this._paletteItems);
    listEl.innerHTML = renderCommandPaletteResults(grouped, {
      activeIndex: this._paletteIndex,
      query: String(query || '').trim(),
    });

    listEl.querySelectorAll('[data-pal-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const picked = this._paletteItems[Number(btn.dataset.palIdx)];
        document.getElementById('commandPaletteModal')?.close();
        picked?.run();
      });
    });
    this._safeCreateIcons(listEl);
  }

  _highlightPaletteRow() {
    document.querySelectorAll('#commandPaletteList .palette-row').forEach((row) => {
      const idx = Number(row.dataset.palIdx);
      const isActive = idx === this._paletteIndex;
      row.classList.toggle('active', isActive);
      row.setAttribute('aria-selected', isActive ? 'true' : 'false');
      if (isActive) row.scrollIntoView({ block: 'nearest' });
    });
  }

  // ── Settings Modal & Provider Combobox ──

  _setupSettingsModal() {
    document.getElementById('modalProviderType')?.addEventListener('change', (e) => {
      this.provider.configure({ type: e.target.value, baseUrl: '' });
      const bu = document.getElementById('modalBaseUrl');
      if (bu) bu.value = '';
      this._updateProviderUI();
      this._updateModalProviderFields();
      this._populateModelSelect();
      this._updateHomeStatusStrip();
    });

    document.getElementById('modelSelect')?.addEventListener('change', (e) => {
      this.provider.configure({ model: e.target.value });
      this._syncModelComboboxLabel();
      this._updateHomeStatusStrip();
    });

    document.getElementById('modalApiKey')?.addEventListener('input', (e) => {
      this.provider.configure({ apiKey: e.target.value.trim() });
    });
    document.getElementById('modalBaseUrl')?.addEventListener('input', (e) => {
      this.provider.configure({ baseUrl: e.target.value.trim() });
    });
    document.getElementById('modalTemperature')?.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      if (Number.isFinite(val)) {
        this.provider.configure({ temperature: val });
        this._updateSettingsParamsSummary();
      }
    });
    document.getElementById('modalTopP')?.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      if (Number.isFinite(val)) {
        this.provider.configure({ topP: val });
        this._updateSettingsParamsSummary();
      }
    });
    document.getElementById('modalMaxTokens')?.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      if (Number.isFinite(val) && val > 0) {
        this.provider.configure({ maxTokens: val });
        this._updateSettingsParamsSummary();
      }
    });
    document.getElementById('modalContextWindow')?.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      if (Number.isFinite(val) && val >= 2048) {
        this.provider.configure({ contextWindow: val });
        this._updateContextBudgetMeter();
        this._updateHomeStatusStrip();
        this._updateSettingsParamsSummary();
      }
    });

    this._wireModelCombobox();
    this._wireSettingsTabs();

    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    setVal('modalProviderType', this.provider.type);
    setVal('modalApiKey', this.provider.apiKey);
    setVal('modalBaseUrl', this.provider.baseUrl);
    setVal('modalTemperature', this.provider.temperature);
    setVal('modalTopP', this.provider.topP ?? 0.95);
    setVal('modalMaxTokens', this.provider.maxTokens);
    setVal('modalContextWindow', this.provider.contextWindow || 32768);
    this._updateModalProviderFields();
    this._populateModelSelect();
    this._updateSettingsParamsSummary();
  }

  _wireSettingsTabs() {
    document.querySelectorAll('[data-settings-tab]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        this.switchSettingsTab(tabBtn.dataset.settingsTab);
      });
    });
  }

  switchSettingsTab(tabName = 'model') {
    document.querySelectorAll('[data-settings-tab]').forEach((btn) => {
      const active = btn.dataset.settingsTab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    document.querySelectorAll('[data-settings-panel]').forEach((panel) => {
      const active = panel.dataset.settingsPanel === tabName;
      panel.classList.toggle('active', active);
      panel.hidden = !active;
    });
    const tabsEl = document.querySelector('.settings-tabs');
    if (tabsEl) requestAnimationFrame(() => syncSlidingTabIndicator(tabsEl));
  }

  _updateSettingsParamsSummary() {
    const el = document.getElementById('settingsParamsSummary');
    if (!el) return;
    const temp = this.provider.temperature ?? 0.7;
    const topP = this.provider.topP ?? 0.95;
    const maxTok = Math.round((this.provider.maxTokens || 16384) / 1024);
    const ctx = Math.round((this.provider.contextWindow || 32768) / 1024);
    el.textContent = `${temp} · ${topP} top-p · ${maxTok}k out · ${ctx}k ctx`;
  }

  _updateModalProviderFields() {
    const type = document.getElementById('modalProviderType')?.value;
    if (!type) return;
    const preset = PROVIDER_PRESETS[type];
    const providerGroup = document.getElementById('modalProviderGroup');
    const keyGroup = document.getElementById('modalApiKeyGroup');
    const urlGroup = document.getElementById('modalBaseUrlGroup');
    const showKey = preset.requiresKey || type === 'custom';
    if (keyGroup) keyGroup.style.display = showKey ? '' : 'none';
    if (providerGroup) providerGroup.classList.toggle('settings-span-2', !showKey);
    if (urlGroup) urlGroup.style.display = ['custom', 'lmstudio', 'ollama'].includes(type) ? '' : 'none';

    const keyInput = document.getElementById('modalApiKey');
    if (keyInput) keyInput.placeholder = preset.placeholder || '';
    const urlInput = document.getElementById('modalBaseUrl');
    if (urlInput) {
      urlInput.placeholder = preset.baseUrl || 'https://api.example.com/v1';
      if (document.activeElement !== urlInput) urlInput.value = this.provider.baseUrl || '';
    }

    const freeRow = document.getElementById('modelFreeFilterRow');
    if (freeRow) freeRow.hidden = type !== 'openrouter';
    if (type !== 'openrouter' && this._modelFilter === 'free') {
      this._modelFilter = 'all';
      document.querySelectorAll('#modelFreeFilterRow .model-chip').forEach((c) => c.classList.toggle('active', c.dataset.filter === 'all'));
    }
  }

  _wireModelCombobox() {
    const trigger = document.getElementById('modelComboboxTrigger');
    const panel = document.getElementById('modelComboboxPanel');
    const search = document.getElementById('modelSearch');
    const combobox = document.getElementById('modelCombobox');
    if (!trigger || !panel || !search || !combobox) return;

    trigger.addEventListener('click', () => {
      const open = panel.hidden;
      this._setModelPanelOpen(open);
      if (open) {
        search.value = '';
        this._renderModelComboboxList();
        search.focus();
      }
    });
    search.addEventListener('input', () => this._renderModelComboboxList());
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { this._setModelPanelOpen(false); trigger.focus(); }
    });
    document.getElementById('modelFreeFilterRow')?.addEventListener('click', (e) => {
      const chip = e.target.closest('.model-chip');
      if (!chip) return;
      this._modelFilter = chip.dataset.filter || 'all';
      document.querySelectorAll('#modelFreeFilterRow .model-chip').forEach((c) => c.classList.toggle('active', c.dataset.filter === this._modelFilter));
      this._renderModelComboboxList();
    });
    document.addEventListener('click', (e) => {
      if (!combobox.contains(e.target)) this._setModelPanelOpen(false);
    });
  }

  _setModelPanelOpen(open) {
    const panel = document.getElementById('modelComboboxPanel');
    const trigger = document.getElementById('modelComboboxTrigger');
    if (!panel || !trigger) return;
    panel.hidden = !open;
    trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
    document.getElementById('modelCombobox')?.classList.toggle('open', open);
  }

  _populateModelSelect() {
    const select = document.getElementById('modelSelect');
    if (select) {
      select.innerHTML = this.provider.models.length
        ? this.provider.models.map((m) => `<option value="${escapeHtml(m.id)}" ${m.id === this.provider.model ? 'selected' : ''}>${escapeHtml(m.name)}</option>`).join('')
        : '<option value="">No models loaded</option>';
      if (this.provider.model) select.value = this.provider.model;
    }
    this._syncModelComboboxLabel();
    this._renderModelComboboxList();
    this._syncComposerModelEffort();
  }

  _renderModelComboboxList() {
    const list = document.getElementById('modelComboboxList');
    const hint = document.getElementById('modelCountHint');
    if (!list) return;
    const q = (document.getElementById('modelSearch')?.value || '').trim().toLowerCase();
    const wantsFree = /\bfree\b/.test(q);
    const query = q.replace(/\bfree\b/g, '').trim();

    const models = (this.provider.models || []).filter((m) => {
      if ((this._modelFilter === 'free' || wantsFree) && !m.free) return false;
      if (!query) return true;
      return m.name.toLowerCase().includes(query) || m.id.toLowerCase().includes(query);
    });

    if (hint) {
      const total = this.provider.models?.length || 0;
      const freeCount = (this.provider.models || []).filter((m) => m.free).length;
      hint.textContent = !total ? '' : this.provider.type === 'openrouter' ? `${total} models · ${freeCount} free` : `${models.length} / ${total}`;
    }

    if (!this.provider.models?.length) {
      list.innerHTML = '<div class="model-empty">Click Load Models to fetch available models</div>';
      return;
    }
    if (!models.length) {
      list.innerHTML = '<div class="model-empty">No matching models</div>';
      return;
    }

    list.innerHTML = models.map((m) => `
      <button type="button" class="model-option ${m.id === this.provider.model ? 'selected' : ''}" role="option" data-id="${escapeHtml(m.id)}">
        <span class="model-option-name">${escapeHtml(m.name)}</span>
        <span class="model-option-id">${escapeHtml(m.id)}${m.free ? ' · Free' : ''}</span>
      </button>`).join('');

    list.querySelectorAll('.model-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        const meta = this.provider.models.find((m) => m.id === btn.dataset.id);
        this.provider.configure({
          model: btn.dataset.id,
          contextWindow: meta?.contextLength || this.provider.contextWindow,
        });
        const cwEl = document.getElementById('modalContextWindow');
        if (cwEl) cwEl.value = this.provider.contextWindow;
        this._updateSettingsParamsSummary();
        this._syncModelComboboxLabel();
        this._setModelPanelOpen(false);
        this._renderModelComboboxList();
        this._updateContextBudgetMeter();
        this._updateHomeStatusStrip();
      });
    });
  }

  _syncModelComboboxLabel() {
    const label = document.getElementById('modelComboboxLabel');
    if (!label) return;
    if (!this.provider.models?.length) {
      label.textContent = this.provider.model || 'No models loaded';
      return;
    }
    const cur = this.provider.models.find((m) => m.id === this.provider.model);
    label.textContent = cur ? cur.name : (this.provider.model || 'Select a model');
  }

  async testConnection() {
    const btn = document.getElementById('btnTestConnection');
    if (!btn) return;
    const labelSpan = btn.querySelector('span');
    const setBtnLabel = (txt) => { if (labelSpan) labelSpan.textContent = txt; else btn.textContent = txt; };
    btn.disabled = true;
    setBtnLabel('Testing…');
    this.provider.configure({
      type: document.getElementById('modalProviderType')?.value,
      apiKey: document.getElementById('modalApiKey')?.value,
      baseUrl: document.getElementById('modalBaseUrl')?.value,
    });
    this._updateAiConnectBridge('connecting', 'Handshaking with provider…');
    const result = await this.provider.testConnection();
    btn.disabled = false;
    if (result.ok) {
      setBtnLabel(`Connected (${result.models})`);
      this._populateModelSelect();
      this._updateConnectionStatus();
      this._updateHomeStatusStrip();
      this._updateAiConnectBridge('connected', `${result.models} models available`);
      setTimeout(() => { setBtnLabel('Test Connect'); }, 2800);
      this._maybeResumePendingConnectTurn();
    } else {
      setBtnLabel('Failed');
      this._updateAiConnectBridge('error', result.error || 'Connection failed');
      this.showToast(result.error, true);
      setTimeout(() => { setBtnLabel('Test Connect'); }, 2800);
    }
  }

  setProjectModelOverride(modelId, providerId = null, effort = null) {
    if (!modelId) return;
    const resolvedProviderId = providerId || this.provider.type;
    const proj = this.projectsList.find((p) => p.id === this.activeProjectId) || null;
    if (proj) {
      const nextEffort = effort !== null ? effort : (proj.modelOverride?.effort ?? null);
      proj.modelOverride = {
        providerId: resolvedProviderId,
        modelId,
        effort: nextEffort,
      };
      this._saveProjects();
    }
    if (typeof this.provider.applySessionModelOverride === 'function') {
      this.provider.applySessionModelOverride({
        providerId: resolvedProviderId,
        modelId,
        effort: effort !== null ? effort : undefined,
      });
    } else {
      this.provider.configure({ model: modelId });
    }
    this._syncModelComboboxLabel?.();
    this._syncComposerModelEffort?.();
    this._syncComposerConnectCard?.();
    this._updateContextBudgetMeter?.();
    this._updateHomeStatusStrip?.();
    this._syncEditorShell?.();
    const shortName = String(modelId).split('/').pop() || modelId;
    if (effort === null) {
      this.showPromiseToast?.({
        message: `Project model set to ${shortName}`,
        tone: 'info',
      });
    }
  }

  makeModelGlobalDefault(modelId, providerId = null) {
    if (!modelId) return;
    const resolvedProviderId = providerId || this.provider.type;
    if (typeof this.provider.setRoleModel === 'function') {
      this.provider.setRoleModel('build', modelId, resolvedProviderId);
    } else {
      this.provider.configure({ model: modelId });
    }
    const proj = this.projectsList.find((p) => p.id === this.activeProjectId) || null;
    if (proj && proj.modelOverride) {
      proj.modelOverride = null;
      this._saveProjects();
    }
    this._syncModelComboboxLabel?.();
    this._syncComposerModelEffort?.();
    this._syncComposerConnectCard?.();
    this._updateContextBudgetMeter?.();
    this._updateHomeStatusStrip?.();
    this._syncEditorShell?.();
    const shortName = String(modelId).split('/').pop() || modelId;
    this.showPromiseToast?.({
      message: `Default model set to ${shortName}`,
      tone: 'success',
    });
  }

  async fetchModels() {
    this._updateAiConnectBridge('connecting', 'Fetching model catalog…');
    try {
      await this.provider.fetchModels();
      this._populateModelSelect();
      this._updateConnectionStatus();
      this._updateHomeStatusStrip();
      this._updateAiConnectBridge('connected', `${this.provider.models.length} models ready`);
      this.showToast(`Loaded ${this.provider.models.length} models`);
      this._maybeResumePendingConnectTurn();
    } catch (e) {
      this._updateAiConnectBridge('error', e.message || 'Could not load models');
      this.showToast(e.message, true);
    } finally {
      this._syncEditorShell?.();
    }
  }

  _updateAiConnectBridge(forcedState = null, detailText = '') {
    const bridge = document.getElementById('wfAiConnectBridge');
    if (!bridge) return;
    const state = forcedState || (this.provider.connected ? 'connected' : 'idle');
    bridge.dataset.state = state;

    const providerLabel = PROVIDER_PRESETS[this.provider.type]?.name || 'Provider';
    const targetNameEl = document.getElementById('wfBridgeTargetName');
    const statusTextEl = document.getElementById('wfBridgeStatusText');
    if (targetNameEl) targetNameEl.textContent = providerLabel;

    if (statusTextEl) {
      if (detailText) {
        statusTextEl.textContent = detailText;
      } else if (state === 'connected') {
        const shortModel = (this.provider.model || '').split('/').pop() || providerLabel;
        statusTextEl.textContent = `Connected · ${shortModel}`;
      } else if (state === 'connecting') {
        statusTextEl.textContent = `Connecting to ${providerLabel}…`;
      } else if (state === 'error') {
        statusTextEl.textContent = `Unable to reach ${providerLabel}`;
      } else {
        statusTextEl.textContent = this.provider.model
          ? (this.provider.model || '').split('/').pop()
          : `Click Test Connect or Load Models to link ${providerLabel}`;
      }
    }
  }

  _updateConnectionStatus() {
    const dot = document.querySelector('.project-name .dot');
    if (dot) dot.style.background = this.provider.connected ? 'var(--md-success)' : 'var(--md-text-dim)';
    this._updateAiConnectBridge();
    this._syncComposerConnectCard();
    this._syncComposerModelEffort();
    this._syncEditorShell();
  }

  _updateProviderUI() {
    this._updateConnectionStatus();
    this.provider.models = [];
    this.provider.connected = false;
    this._populateModelSelect();
    this._updateAiConnectBridge('idle');
  }

  // ── Phase 5: Unified Composer Controllers (AI-01, AI-19, AI-16, AI-24, Skills, Slash) ──

  _syncComposerModelEffort() {
    window.WebForgeEditorShell?.sync?.();
    if (this._activeComposerPopover === 'model') {
      this._renderModelEffortPopover();
    }
  }

  _toggleComposerPopover(name = '', force) {
    const map = {
      add: { pop: 'wsAddMenuPopover', btn: 'btnWsAddMenu' },
      model: { pop: 'wsModelEffortPopover', btn: 'btnWsModelEffort' },
      skills: { pop: 'wsSkillsPopover', btn: 'btnWsSkillsChip' },
      context: { pop: 'contextBudgetPopover', btn: 'contextBudgetMeter' },
    };
    const isSame = this._activeComposerPopover === name;
    const nextName =
      typeof force === 'boolean'
        ? (force ? name : (isSame || !name ? '' : this._activeComposerPopover))
        : (isSame ? '' : name);

    this._activeComposerPopover = nextName;
    this.skillsDockOpen = nextName === 'skills';

    Object.entries(map).forEach(([key, ids]) => {
      const open = key === nextName;
      const pop = document.getElementById(ids.pop);
      const btn = document.getElementById(ids.btn);
      if (pop) pop.classList.toggle('hidden', !open);
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    const ctxWrap = document.getElementById('contextBudgetWrap');
    if (ctxWrap) ctxWrap.classList.toggle('is-open', nextName === 'context');

    if (nextName === 'add') this._renderComposerAddMenu();
    else if (nextName === 'model') this._renderModelEffortPopover();
    else if (nextName === 'skills') this._renderSkillsPopoverContent();
    else if (nextName === 'context') this._updateContextBudgetMeter();
  }

  _renderComposerAddMenu() {
    const pop = document.getElementById('wsAddMenuPopover');
    if (!pop) return;
    const activeLib = this.uiLibraryManager?.getActiveLibrary();
    const skillsSummary = getUnifiedSkillsSummary(this.skillManager);
    const pinnedSet = this._getPinnedSet();
    const vfsPaths = Object.keys(this.VFS || {}).sort();

    pop.innerHTML = renderComposerAddMenu({
      vfsPaths,
      pinnedSet,
      activeLibraryName: activeLib ? activeLib.name : 'Off',
      skillsSummary,
      webSearch: Boolean(this.agentPrefs.webSearch),
      subAgents: Boolean(this.agentPrefs.subAgents),
    });

    pop.querySelector('[data-composer-action="attach-image"]')?.addEventListener('click', () => {
      this._toggleComposerPopover('', false);
      document.getElementById('wsAttachInput')?.click();
    });
    pop.querySelector('[data-composer-action="open-ui-library"]')?.addEventListener('click', () => {
      this._toggleComposerPopover('', false);
      this.uiLibraryModal.open(null, null, { mode: 'attach-chat', chatTarget: 'ws' });
    });
    pop.querySelector('[data-composer-action="open-prompt-builder"]')?.addEventListener('click', (e) => {
      this._toggleComposerPopover('', false);
      this.openPromptBuilderModal(e.currentTarget);
    });
    pop.querySelector('[data-composer-action="open-skills"]')?.addEventListener('click', () => {
      this._toggleComposerPopover('skills', true);
    });
    pop.querySelector('[data-composer-action="project-memory"]')?.addEventListener('click', () => {
      this._toggleComposerPopover('', false);
      this.openProjectMemoryPanel();
    });
    pop.querySelector('[data-composer-action="verify-fix"]')?.addEventListener('click', () => {
      this._toggleComposerPopover('', false);
      this.triggerAutoFix();
    });
    pop.querySelector('[data-composer-toggle="web-search"]')?.addEventListener('change', (e) => {
      this.toggleWebSearchPref(e.target.checked);
    });
    pop.querySelector('[data-composer-toggle="sub-agents"]')?.addEventListener('change', (e) => {
      this.toggleSubAgentsPref(e.target.checked);
    });
    pop.querySelectorAll('[data-composer-pin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.togglePinFile(btn.dataset.composerPin);
        this._renderComposerAddMenu();
      });
    });
  }

  _renderModelEffortPopover() {
    const pop = document.getElementById('wsModelEffortPopover');
    if (!pop) return;
    const meta = resolveProviderMeta(this.provider, PROVIDER_PRESETS);
    pop.innerHTML = renderModelEffortPopover({
      providerName: meta.providerName,
      activeModel: this.provider?.model || '',
      activeEffort: this.provider?.thinkingBudget || 'auto',
      models: this.provider?.models || [],
    });

    pop.querySelectorAll('[data-composer-effort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextEffort = btn.dataset.composerEffort;
        this.provider.configure({ thinkingBudget: nextEffort });
        this._syncComposerModelEffort();
        this._updateSettingsParamsSummary?.();
        this.showPromiseToast({
          message: `Thinking effort set to ${nextEffort.toUpperCase()}`,
          tone: 'info',
        });
      });
    });

    pop.querySelectorAll('[data-composer-model]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const modelId = btn.dataset.composerModel;
        const found = (this.provider.models || []).find((m) => m.id === modelId);
        this.provider.configure({
          model: modelId,
          contextWindow: found?.contextLength || this.provider.contextWindow,
        });
        this._syncModelComboboxLabel();
        this._syncComposerModelEffort();
        this._syncComposerConnectCard();
        this._updateContextBudgetMeter();
        this._updateHomeStatusStrip();
        this._toggleComposerPopover('', false);
        this.showPromiseToast({ message: `Switched model to ${modelId.split('/').pop()}`, tone: 'info' });
      });
    });

    pop.querySelector('[data-composer-action="open-providers"]')?.addEventListener('click', () => {
      this._toggleComposerPopover('', false);
      this.settingsView.open('model-provider');
    });
  }

  // ── Skills UI (Single Source of Truth) ──

  _renderSkillsIndicator() {
    const summary = getUnifiedSkillsSummary(this.skillManager);
    this._syncPopoverSkillCounts();
    const tabCount = document.getElementById('settingsSkillsTabCount');
    if (tabCount) tabCount.textContent = String(summary.enabled);
    window.WebForgeEditorShell?.sync?.();
    if (this._activeComposerPopover === 'skills') {
      this._renderSkillsPopoverContent();
    }
    if (this._activeComposerPopover === 'add') {
      this._renderComposerAddMenu();
    }
  }

  _renderSkillsPopoverContent() {
    const pop = document.getElementById('wsSkillsPopover');
    if (!pop) return;
    const summary = getUnifiedSkillsSummary(this.skillManager);
    pop.innerHTML = renderSkillsPopover({
      skills: this.skillManager.skills,
      enabled: summary.enabled,
      total: summary.total,
    });

    pop.querySelector('[data-composer-action="open-system-instructions"]')?.addEventListener('click', () => {
      this._toggleComposerPopover('', false);
      this.openSystemDrawer();
    });
    pop.querySelectorAll('[data-ws-skill-toggle]').forEach((cb) => {
      cb.addEventListener('change', () => {
        this.skillManager.toggle(cb.dataset.wsSkillToggle);
        this._renderSkillsIndicator();
        this._renderSkillsSettingsList();
        this._updateContextBudgetMeter();
      });
    });
  }

  // ── AI-24 Message Queue ──

  _enqueueComposerInput(explicitText = '') {
    const input = document.getElementById('chatInput');
    const raw = explicitText || (input?.value || '').trim();
    if (!raw) return null;
    const item = this.messageQueue.enqueue(raw, {
      mode: this.agentPrefs.planMode ? 'plan' : 'build',
    });
    if (!item) return null;
    if (input && !explicitText) {
      input.value = '';
      this.autoGrow(input);
    } else if (input && input.value.trim() === raw) {
      input.value = '';
      this.autoGrow(input);
    }
    this._closeSlashMenu();
    this._renderMessageQueue();
    this._syncComposerSendState();
    this._updateContextBudgetMeter();
    this.showPromiseToast({
      message: `Queued (${this.messageQueue.size}) — will send when current run finishes`,
      tone: 'info',
    });
    return item;
  }

  _renderMessageQueue() {
    window.WebForgeEditorShell?.sync?.();
    const slot = document.getElementById('wfMessageQueueSlot');
    if (!slot) return;
    const items = this.messageQueue.list();
    if (!items.length) {
      this._queueEditingId = '';
      slot.innerHTML = '';
      slot.classList.add('hidden');
      return;
    }
    slot.classList.remove('hidden');
    slot.innerHTML = renderMessageQueueInteractive(items, { editingId: this._queueEditingId });

    slot.querySelector('[data-queue-action="clear-all"]')?.addEventListener('click', () => {
      const snapshot = this.messageQueue.clear();
      this._queueEditingId = '';
      this._renderMessageQueue();
      this.showPromiseToast({
        message: `Cleared ${snapshot.length} queued message${snapshot.length === 1 ? '' : 's'}`,
        tone: 'info',
        actionLabel: 'Undo',
        onAction: () => {
          snapshot.forEach((it) => this.messageQueue.restore(it));
          this._renderMessageQueue();
        },
      });
    });

    slot.querySelectorAll('[data-queue-action]').forEach((btn) => {
      const action = btn.dataset.queueAction;
      const qid = btn.dataset.queueId;
      if (!qid) return;

      if (action === 'up') {
        btn.addEventListener('click', () => {
          this.messageQueue.move(qid, -1);
          this._renderMessageQueue();
        });
      } else if (action === 'down') {
        btn.addEventListener('click', () => {
          this.messageQueue.move(qid, 1);
          this._renderMessageQueue();
        });
      } else if (action === 'edit') {
        btn.addEventListener('click', () => {
          this._queueEditingId = qid;
          this._renderMessageQueue();
          const editInput = slot.querySelector(`[data-queue-edit-input="${CSS.escape(qid)}"]`);
          if (editInput) {
            editInput.focus();
            editInput.select();
          }
        });
      } else if (action === 'save-edit') {
        btn.addEventListener('click', () => {
          const editInput = slot.querySelector(`[data-queue-edit-input="${CSS.escape(qid)}"]`);
          if (editInput && editInput.value.trim()) {
            this.messageQueue.update(qid, editInput.value.trim());
          }
          this._queueEditingId = '';
          this._renderMessageQueue();
        });
      } else if (action === 'cancel-edit') {
        btn.addEventListener('click', () => {
          this._queueEditingId = '';
          this._renderMessageQueue();
        });
      } else if (action === 'remove') {
        btn.addEventListener('click', () => {
          const removed = this.messageQueue.remove(qid);
          if (this._queueEditingId === qid) this._queueEditingId = '';
          this._renderMessageQueue();
          if (removed) {
            this.showPromiseToast({
              message: 'Removed queued message',
              tone: 'info',
              actionLabel: 'Undo',
              onAction: () => {
                this.messageQueue.restore(removed.item, removed.index);
                this._renderMessageQueue();
              },
            });
          }
        });
      } else if (action === 'send-now') {
        btn.addEventListener('click', () => {
          const taken = this.messageQueue.takeById(qid);
          this._queueEditingId = '';
          this._renderMessageQueue();
          if (!taken) return;
          if (this.isGenerating) {
            this._pendingSendNowItem = taken;
            this.stopGeneration();
            setTimeout(() => this._drainMessageQueueIfReady(), 120);
          } else {
            this._dispatchQueuedItem(taken);
          }
        });
      }
    });

    slot.querySelectorAll('[data-queue-edit-input]').forEach((inp) => {
      const qid = inp.dataset.queueEditInput;
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (inp.value.trim()) this.messageQueue.update(qid, inp.value.trim());
          this._queueEditingId = '';
          this._renderMessageQueue();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          this._queueEditingId = '';
          this._renderMessageQueue();
        }
      });
    });
  }

  _dispatchQueuedItem(item) {
    if (!item || !item.text) return;
    if (item.mode === 'plan' && !this.agentPrefs.planMode) {
      this.agentPrefs.planMode = true;
      this._saveAgentPrefs();
      this._syncPlanModeUI();
    } else if (item.mode === 'build' && this.agentPrefs.planMode) {
      this.agentPrefs.planMode = false;
      this._saveAgentPrefs();
      this._syncPlanModeUI();
    }
    this.sendChatMessage({ customUserMessage: item.text });
  }

  _drainMessageQueueIfReady() {
    if (this.isGenerating) return;
    if (this._pendingSendNowItem) {
      const next = this._pendingSendNowItem;
      this._pendingSendNowItem = null;
      this._dispatchQueuedItem(next);
      return;
    }
    if (this._userStoppedGeneration) return;
    if (this.messageQueue.size > 0) {
      const next = this.messageQueue.shift();
      this._renderMessageQueue();
      if (next) {
        setTimeout(() => {
          if (!this.isGenerating) this._dispatchQueuedItem(next);
        }, 180);
      }
    }
  }

  // ── Slash Commands (/plan /fix /library /skill /clear /checkpoint) ──

  _closeSlashMenu() {
    this._slashMatches = [];
    this._slashIndex = 0;
    const menu = document.getElementById('wfSlashMenu');
    if (menu) {
      menu.classList.add('hidden');
      menu.innerHTML = '';
    }
  }

  _updateSlashMenu() {
    const input = document.getElementById('chatInput');
    const menu = document.getElementById('wfSlashMenu');
    if (!input || !menu) return;
    const matches = matchSlashCommands(input.value);
    this._slashMatches = matches;
    if (!matches.length) {
      this._closeSlashMenu();
      return;
    }
    this._slashIndex = Math.max(0, Math.min(this._slashIndex, matches.length - 1));
    menu.classList.remove('hidden');
    menu.innerHTML = renderSlashCommandMenu(matches, this._slashIndex);
    menu.querySelectorAll('[data-slash-cmd]').forEach((btn, idx) => {
      btn.addEventListener('mousemove', () => {
        if (this._slashIndex === idx) return;
        this._slashIndex = idx;
        menu.querySelectorAll('[data-slash-cmd]').forEach((b, i) => {
          b.classList.toggle('is-active', i === idx);
          b.setAttribute('aria-selected', i === idx ? 'true' : 'false');
        });
      });
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        this._executeSlashCommand(btn.dataset.slashCmd);
      });
    });
  }

  _executeSlashCommand(cmdId) {
    const input = document.getElementById('chatInput');
    if (input) {
      input.value = '';
      this.autoGrow(input);
    }
    this._closeSlashMenu();
    this._syncComposerSendState();
    this._updateContextBudgetMeter();

    if (cmdId === 'plan') {
      this.togglePlanMode();
      input?.focus();
    } else if (cmdId === 'fix') {
      this.triggerAutoFix();
    } else if (cmdId === 'library') {
      this.uiLibraryModal.open(null, null, { mode: 'attach-chat', chatTarget: 'ws' });
    } else if (cmdId === 'skill') {
      if (window.WebForgeEditorShell?.openComposerMenu) {
        window.WebForgeEditorShell.openComposerMenu('add-skills');
      } else {
        this._toggleComposerPopover('skills', true);
      }
    } else if (cmdId === 'clear') {
      this.clearProjectChatWithUndo();
    } else if (cmdId === 'checkpoint') {
      const cp = this.saveManualCheckpointNow();
      this.showPromiseToast({
        message: cp ? `Checkpoint saved: ${cp.label}` : 'Checkpoint saved',
        tone: 'success',
      });
    }
    window.WebForgeEditorShell?.sync?.();
  }

  clearProjectChatWithUndo() {
    const chatMsgs = document.getElementById('chatMessages');
    if (!chatMsgs) return;
    const prevHtml = chatMsgs.innerHTML;
    const prevHistory = this.conversationHistory.map((m) => ({ ...m }));
    this.conversationHistory = [];
    const proj = this._getActiveProject();
    this._mountWorkspaceEmptyState(chatMsgs, proj);
    this._safeCreateIcons(chatMsgs);
    this._saveChatHistory();
    this._updateContextBudgetMeter();
    this.showPromiseToast({
      message: 'Cleared workspace chat history',
      tone: 'info',
      actionLabel: 'Undo',
      onAction: () => {
        this.conversationHistory = prevHistory;
        this._workspaceStarters = [];
        chatMsgs.innerHTML = prevHtml;
        this._bindChatMessageActions(chatMsgs);
        this._saveChatHistory();
        this._updateContextBudgetMeter();
      },
    });
  }

  _renderSkillsSettingsList() {
    const list = document.getElementById('skillsList');
    if (!list) return;
    list.innerHTML = this.skillManager.skills.map((s, idx) => {
      const safeId = escapeHtml(s.id);
      const safeName = escapeHtml(s.name);
      const staggerMs = computeStaggerDelayMs(idx, { stepMs: 28, maxTotalMs: 240 });
      const repoLabel = s.source
        ? String(s.source).replace(/^https?:\/\/(?:www\.)?github\.com\//i, '').replace(/\/blob\/.*$/, '')
        : '';
      const repoLink = s.source && /^https?:\/\//i.test(s.source)
        ? `<span class="skill-meta-sep" aria-hidden="true">·</span><a class="skill-source-link" href="${escapeHtml(s.source)}" target="_blank" rel="noopener noreferrer">${escapeHtml(repoLabel || 'GitHub')}</a>`
        : '';
      return `
        <div class="skill-row wf-stagger-in" data-skill-id="${safeId}" style="--wf-stagger:${staggerMs}ms">
          <div class="skill-row-copy">
            <div class="skill-name-line">
              <span class="skill-name">${safeName}</span>${repoLink}
            </div>
            <span class="skill-card-desc">${escapeHtml(s.description)}</span>
          </div>
          <div class="skill-row-controls">
            <button type="button" class="skill-link-btn" data-action="view-skill">Prompt</button>
            ${!s.builtin ? `<button type="button" class="skill-link-btn danger" data-action="delete-skill">Delete</button>` : ''}
            <input type="checkbox" class="m3-switch m3-switch-sm" data-action="toggle-skill" ${s.enabled ? 'checked' : ''} aria-label="Toggle ${safeName}">
          </div>
        </div>`;
    }).join('');

    list.querySelectorAll('.skill-row').forEach((row) => {
      const id = row.dataset.skillId;
      row.querySelector('[data-action="toggle-skill"]')?.addEventListener('change', () => {
        this.skillManager.toggle(id);
        this._renderSkillsIndicator();
        this._updateContextBudgetMeter();
      });
      row.querySelector('[data-action="view-skill"]')?.addEventListener('click', (e) => {
        const sk = this.skillManager.skills.find((x) => x.id === id);
        if (!sk) return;
        const area = document.getElementById('skillPromptPreview');
        if (area) area.value = sk.prompt;
        openDialogWithOrigin(document.getElementById('skillPromptModal'), e.currentTarget);
      });
      row.querySelector('[data-action="delete-skill"]')?.addEventListener('click', async () => {
        const sk = this.skillManager.skills.find((x) => x.id === id);
        if (!sk) return;
        const ok = await this.openAppPromptModal({
          title: 'Delete Skill',
          message: `Remove custom skill "${sk.name}"?`,
          confirmText: 'Delete',
          danger: true,
        });
        if (ok && this.skillManager.delete(id)) {
          this._renderSkillsSettingsList();
          this._renderSkillsIndicator();
        }
      });
    });
  }

  async testWebSearchInSettings() {
    const btn = document.getElementById('btnTestWebSearch');
    const out = document.getElementById('webSearchTestResult');
    if (btn) { btn.disabled = true; btn.textContent = 'Searching…'; }
    try {
      const res = await performWebSearch('React 19 Tailwind CSS latest features', {
        limit: 4,
        provider: this.agentPrefs.searchProvider || 'free',
        apiKey: this.agentPrefs.searchApiKey || '',
      });
      if (out) {
        out.classList.remove('hidden');
        if (!res.results?.length) {
          out.innerHTML = `<span>${escapeHtml(res.error || 'No results returned (check internet connection).')}</span>`;
        } else {
          out.innerHTML = `
            <div class="gh-discover-head">
              <span>Live Search OK · ${escapeHtml(res.engine)} (${res.elapsedMs}ms)</span>
              <span class="tabular-nums">${res.results.length} results</span>
            </div>
            ${res.results
              .filter((r) => /^https?:\/\//i.test(String(r.url || '')))
              .slice(0, 3)
              .map((r) => `
              <div class="web-search-result-item">
                <a href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(r.title)}</a>
                ${r.snippet ? `<small>${escapeHtml(r.snippet.slice(0, 140))}</small>` : ''}
              </div>`).join('')}`;
        }
      }
      this.showToast(`Web search ready (${res.results?.length || 0} live hits)`);
    } catch (err) {
      this.showToast(err?.message || 'Web search test failed', true);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i data-lucide="globe"></i><span>Test Search</span>';
        this._safeCreateIcons(btn);
      }
    }
  }

  async importGitHubSkill(source = 'settings') {
    const isDrawer = source === 'drawer';
    const input = document.getElementById(isDrawer ? 'sysDrawerGithubUrl' : 'githubSkillUrl');
    const btn = document.getElementById(isDrawer ? 'btnSysDrawerImportGithub' : 'btnImportGithubSkill');
    const resultsBox = document.getElementById(isDrawer ? 'sysDrawerGithubResults' : 'githubSkillDiscoverResults');
    const url = (input?.value || '').trim();
    if (!url) return this.showToast('Paste a GitHub repo URL or owner/repo', true);

    if (btn) { btn.disabled = true; btn.textContent = 'Scanning…'; }
    if (resultsBox) { resultsBox.classList.add('hidden'); resultsBox.innerHTML = ''; }

    try {
      const { imported, discovered } = await this.skillManager.importFromGitHub(url);

      if (imported.length === 1) {
        if (input) input.value = '';
        this._renderSkillsSettingsList();
        this._renderSkillsIndicator();
        this._renderSystemDrawerSkills();
        this._updateSystemDrawerPreview();
        this._updateContextBudgetMeter();
        this.showToast(`Imported skill "${imported[0].name}"`);
        return;
      }

      // Multiple skills discovered inside repo — show clean 1-click picker
      if (resultsBox && discovered?.skills?.length) {
        resultsBox.classList.remove('hidden');
        resultsBox.innerHTML = `
          <div class="gh-discover-head">
            <span>Found ${discovered.skills.length} skills in ${escapeHtml(discovered.owner)}/${escapeHtml(discovered.repo)}</span>
            <button type="button" class="btn btn-primary btn-sm" data-action="import-all-gh">Import All</button>
          </div>
          ${discovered.skills.map((sk, idx) => `
            <div class="gh-discover-row">
              <div class="gh-discover-copy">
                <strong>${escapeHtml(sk.name)}</strong>
                <small class="truncate">${escapeHtml(sk.description)} · ${escapeHtml(sk.path)}</small>
              </div>
              <button type="button" class="btn btn-outline btn-sm" data-gh-idx="${idx}">Add</button>
            </div>`).join('')}`;

        const syncAllSkillViews = () => {
          this._renderSkillsSettingsList();
          this._renderSkillsIndicator();
          this._renderSystemDrawerSkills();
          this._updateSystemDrawerPreview();
          this._updateContextBudgetMeter();
        };

        resultsBox.querySelector('[data-action="import-all-gh"]')?.addEventListener('click', () => {
          let count = 0;
          for (const item of discovered.skills) {
            this.skillManager.importDiscoveredSkill(item);
            count++;
          }
          if (input) input.value = '';
          resultsBox.classList.add('hidden');
          resultsBox.innerHTML = '';
          syncAllSkillViews();
          this.showToast(`Imported ${count} skills from ${discovered.owner}/${discovered.repo}`);
        });

        resultsBox.querySelectorAll('[data-gh-idx]').forEach((addBtn) => {
          addBtn.addEventListener('click', () => {
            const item = discovered.skills[Number(addBtn.dataset.ghIdx)];
            if (!item) return;
            const { skill } = this.skillManager.importDiscoveredSkill(item);
            addBtn.disabled = true;
            addBtn.textContent = 'Added';
            syncAllSkillViews();
            this.showToast(`Added skill "${skill.name}"`);
          });
        });
      }
    } catch (e) {
      this.showToast(e.message, true);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Scan & Add'; }
    }
  }

  importTextSkill() {
    const name = (document.getElementById('customSkillName')?.value || '').trim();
    const desc = (document.getElementById('customSkillDesc')?.value || '').trim();
    const prompt = (document.getElementById('customSkillPrompt')?.value || '').trim();
    if (!name || !prompt) return this.showToast('Name and prompt are required', true);
    const skill = this.skillManager.importFromText(name, desc || 'Custom skill', prompt);
    ['customSkillName', 'customSkillDesc', 'customSkillPrompt'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    document.getElementById('customSkillForm')?.classList.add('hidden');
    this._renderSkillsSettingsList();
    this._renderSkillsIndicator();
    this.showToast(`Saved skill "${skill.name}"`);
  }

  // ── Export, Inspector & Helpers ──

  exportAsHTML() {
    if (!Object.keys(this.VFS).length) return this.showToast('Nothing to export', true);
    downloadBlob(new Blob([this.preview.getStandaloneTemplate(this.VFS)], { type: 'text/html' }), 'index.html');
    this.showToast('Downloaded standalone index.html');
  }

  exportAsZip() {
    if (!Object.keys(this.VFS).length) return this.showToast('Nothing to export', true);
    const proj = this._getActiveProject();
    const attachedManifests = [
      ...(Array.isArray(proj?.attachedManifests) ? proj.attachedManifests : []),
      ...(Array.isArray(this.wsComponentAttachments) ? this.wsComponentAttachments.map((a) => a.manifest).filter(Boolean) : []),
      ...(Array.isArray(this.homeComponentAttachments) ? this.homeComponentAttachments.map((a) => a.manifest).filter(Boolean) : []),
    ];
    const { safeSlug, files } = buildProjectExportFiles(
      proj?.name,
      this.VFS,
      this.preview.getStandaloneTemplate(this.VFS),
      { attachedManifests }
    );
    downloadBlob(createZipBlob(files), `${safeSlug}.zip`);
    this.showToast(`Downloaded ${safeSlug}.zip`);
  }

  async copyCode() {
    if (!this.activeFilePath || this.VFS[this.activeFilePath] === undefined) return;
    try {
      await navigator.clipboard.writeText(this._getEditorFileContent(this.activeFilePath));
      this.showToast(`Copied ${this.activeFilePath}`);
    } catch {
      this.showToast('Copy failed', true);
    }
  }

  editSelectedElement(customPrompt = '') {
    const ctx = this.preview.getSelectedElementContext();
    if (!ctx) return;
    this.closeInlineEdit({ keepSelection: true });
    this.preview.tooltip?.classList.remove('visible');
    if (this.preview.inspectMode) this.preview.toggleInspectMode(false);
    if (window.innerWidth <= 900) {
      this.mobilePane = 'chat';
      this._updateMobilePaneUI();
    }
    const input = document.getElementById('chatInput');
    if (input) {
      if (customPrompt) {
        input.value = customPrompt;
      }
      input.focus();
    }
    window.WebForgeEditorShell?.sync?.();
  }

  /**
   * AI-23: Open word-level Inline Edit panel for the selected preview element.
   */
  openInlineEditForSelectedElement() {
    const sel = this.preview?.selectedElement;
    const tooltip = this.preview?.tooltip;
    const quickBar = document.getElementById('wfTooltipQuickBar');
    const panel = document.getElementById('wfInlineEditPanel');
    if (!sel || !tooltip || !panel) return;

    const originalText = String(sel.text || '').trim();
    const matchInfo = findTextMatchesInVfs(this.VFS, originalText);
    const wordDiff = computeWordDiff(originalText, originalText);

    this._inlineEditState = {
      element: { ...sel },
      originalText,
      draftText: originalText,
      matchInfo,
    };

    panel.innerHTML = renderInlineEditCard({
      element: sel,
      originalText,
      draftText: originalText,
      wordDiff,
      matchInfo,
    });
    if (quickBar) quickBar.classList.add('hidden');
    panel.classList.remove('hidden');
    tooltip.classList.add('visible', 'is-inline-editing');

    // Keep expanded inline-edit card comfortably inside viewport bounds
    const rect = tooltip.getBoundingClientRect();
    if (rect.right > window.innerWidth - 12) {
      tooltip.style.left = `${Math.max(12, window.innerWidth - rect.width - 12)}px`;
    }
    if (rect.bottom > window.innerHeight - 12) {
      tooltip.style.top = `${Math.max(56, window.innerHeight - rect.height - 12)}px`;
    }

    const inputEl = document.getElementById('wfInlineEditInput');
    const applyBtn = document.getElementById('btnInlineEditApply');
    const sendAiBtn = document.getElementById('btnInlineEditSendAi');
    const cancelBtn = document.getElementById('btnInlineEditCancel');

    inputEl?.addEventListener('input', () => {
      if (!this._inlineEditState) return;
      this._inlineEditState.draftText = inputEl.value;
      this._refreshInlineEditDiffSlot();
    });

    inputEl?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.closeInlineEdit();
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        this.applyInlineEditChanges();
      }
    });

    applyBtn?.addEventListener('click', () => this.applyInlineEditChanges());
    sendAiBtn?.addEventListener('click', () => {
      const st = this._inlineEditState;
      const nextText = String(st?.draftText || '').trim();
      const origText = String(st?.originalText || '').trim();
      const prefill =
        nextText && nextText !== origText
          ? `Update this element's copy from "${origText}" to "${nextText}".`
          : '';
      this.editSelectedElement(prefill);
    });
    cancelBtn?.addEventListener('click', () => this.closeInlineEdit());

    requestAnimationFrame(() => {
      if (inputEl) {
        inputEl.focus();
        inputEl.select();
      }
    });
  }

  _refreshInlineEditDiffSlot() {
    const st = this._inlineEditState;
    const diffSlot = document.getElementById('wfInlineEditDiffSlot');
    const applyBtn = document.getElementById('btnInlineEditApply');
    if (!st || !diffSlot) return;

    const wordDiff = computeWordDiff(st.originalText, st.draftText);
    if (applyBtn) {
      applyBtn.disabled = !(st.matchInfo?.matched && wordDiff.changed);
    }

    if (wordDiff.changed) {
      diffSlot.innerHTML = `
        <div class="wf-inline-edit-diff" aria-label="Word-level diff preview">
          <div class="wf-inline-edit-diff-head wf-tabular">
            <span>Word diff</span>
            <span class="wf-diff-stats wf-mono">
              ${wordDiff.addedWords > 0 ? `<span class="wf-stat-add">+${wordDiff.addedWords}w</span>` : ''}
              ${wordDiff.removedWords > 0 ? `<span class="wf-stat-del">-${wordDiff.removedWords}w</span>` : ''}
            </span>
          </div>
          <div class="wf-inline-edit-diff-body">
            ${wordDiff.tokens
              .map((t) => {
                if (t.kind === 'del') return `<del class="wf-wdiff-del">${escapeHtml(t.text)}</del>`;
                if (t.kind === 'add') return `<ins class="wf-wdiff-add">${escapeHtml(t.text)}</ins>`;
                return `<span class="wf-wdiff-eq">${escapeHtml(t.text)}</span>`;
              })
              .join('')}
          </div>
        </div>`;
    } else {
      diffSlot.innerHTML = `<div class="wf-inline-edit-hint">Edit text above to preview word-level changes.</div>`;
    }
  }

  applyInlineEditChanges() {
    const st = this._inlineEditState;
    if (!st) return;
    const prevVfs = JSON.parse(JSON.stringify(this.VFS || {}));
    const result = applyInlineTextEditToVfs(this.VFS, {
      filePath: st.matchInfo?.filePath || '',
      originalText: st.originalText,
      nextText: st.draftText,
    });

    if (!result.ok) {
      this.showPromiseToast({
        message: result.reason || 'Could not apply inline edit directly.',
        tone: 'error',
      });
      return;
    }

    this.saveVFSHistory();
    this.VFS = result.nextVfs;
    this._syncVfsSurfaceAfterMutation();
    this.closeInlineEdit({ keepSelection: false });
    this.preview.clearSelectedElement();
    if (this.preview.inspectMode) this.preview.toggleInspectMode(false);

    this.showPromiseToast({
      message: `Updated copy in ${result.filePath}`,
      tone: 'success',
      undoLabel: 'Undo',
      onUndo: () => {
        this.VFS = prevVfs;
        this._syncVfsSurfaceAfterMutation();
        this.showPromiseToast({ message: `Restored ${result.filePath}`, tone: 'info' });
      },
    });
  }

  closeInlineEdit({ keepSelection = false } = {}) {
    this._inlineEditState = null;
    const panel = document.getElementById('wfInlineEditPanel');
    const quickBar = document.getElementById('wfTooltipQuickBar');
    if (panel) {
      panel.classList.add('hidden');
      panel.innerHTML = '';
    }
    if (quickBar) quickBar.classList.remove('hidden');
    this.preview?.tooltip?.classList.remove('is-inline-editing');
    if (!keepSelection) {
      this.preview?.tooltip?.classList.remove('visible');
    }
  }

  openPromptBuilderModal(triggerEl = null) {
    const modal = document.getElementById('promptBuilderModal');
    if (!modal) return;
    if (!modal.hasAttribute('tabindex')) modal.setAttribute('tabindex', '-1');
    openDialogWithOrigin(modal, triggerEl);
    try { modal.focus({ preventScroll: true }); } catch {}
    this.promptBuilder.syncStudioState();
    this.promptBuilder.showStep(this.promptBuilder.currentStep || 1);
    this.promptBuilder.renderProgress();
  }

  openSettingsModal(_triggerEl = null, pageId = null) {
    this.settingsView?.open(pageId || null);
  }

  openAppPromptModal({ title = 'Confirm', message = '', showInput = false, inputValue = '', placeholder = '', confirmText = 'Confirm', danger = false } = {}) {
    const modal = document.getElementById('appPromptModal');
    if (!modal) return Promise.resolve(null);
    if (this._appPromptResolver) {
      const prev = this._appPromptResolver;
      this._appPromptResolver = null;
      prev(null);
    }

    document.getElementById('appPromptTitle').textContent = title;
    document.getElementById('appPromptMessage').textContent = message;
    const wrap = document.getElementById('appPromptInputWrap');
    const input = document.getElementById('appPromptInput');
    const confirmBtn = document.getElementById('appPromptConfirmBtn');

    if (wrap) wrap.style.display = showInput ? '' : 'none';
    if (input) { input.value = inputValue; input.placeholder = placeholder; }
    if (confirmBtn) {
      confirmBtn.textContent = confirmText;
      confirmBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary';
      confirmBtn.onclick = () => this.closeAppPromptModal(showInput ? (input?.value || '').trim() : true);
    }

    return new Promise((resolve) => {
      this._appPromptResolver = resolve;
      modal.showModal();
      requestAnimationFrame(() => (showInput && input ? (input.focus(), input.select()) : confirmBtn?.focus()));
    });
  }

  closeAppPromptModal(result) {
    const modal = document.getElementById('appPromptModal');
    if (modal?.open) modal.close();
    if (this._appPromptResolver) {
      const res = this._appPromptResolver;
      this._appPromptResolver = null;
      res(result);
    }
  }

  autoGrow(el) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }

  _populateCardIcons() {
    const iconMap = {
      business: 'briefcase', restaurant: 'utensils', 'real estate': 'building-2', health: 'heart-pulse',
      law: 'scale', gym: 'dumbbell', portfolio: 'user', photography: 'camera', blog: 'newspaper',
      music: 'music', wedding: 'heart', travel: 'plane', saas: 'rocket', 'e-commerce': 'shopping-cart',
      education: 'graduation-cap', event: 'calendar', 'non-profit': 'hand-heart', church: 'church',
      minimalist: 'minus', corporate: 'building', swiss: 'grid-3x3', flat: 'layers', nordic: 'snowflake',
      bento: 'layout-grid', japanese: 'fan', neomorphism: 'circle', luxury: 'gem', 'dark modern': 'moon',
      cyberpunk: 'zap', brutalist: 'hammer', maximalist: 'sparkles', gradient: 'rainbow', playful: 'smile',
      editorial: 'book-open', parallax: 'move-vertical', terminal: 'terminal', glassmorphism: 'glasses',
      glasspunk: 'eye', skeuomorphic: 'box', 'art deco': 'hexagon', bohemian: 'flower-2',
      industrial: 'wrench', 'vintage rustic': 'pen-tool', organic: 'leaf', retro: 'disc',
    };
    document.querySelectorAll('#promptBuilderModal .card-icon').forEach((el) => {
      if (el.querySelector('i, svg')) return;
      const title = el.closest('.select-card')?.querySelector('.card-title')?.textContent?.trim().toLowerCase() || '';
      const icon = Object.entries(iconMap).find(([k]) => title.includes(k))?.[1] || 'star';
      el.innerHTML = `<i data-lucide="${icon}" style="width:16px;height:16px"></i>`;
    });
  }

  // ── Centralized DOM Event Bindings ──

  _setupEventBindings() {
    // Theme toggles
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => this.toggleTheme());
    });
    document.getElementById('btnHomeThemeSwitch')?.addEventListener('click', () => this.toggleTheme());

    // Desktop collapsible sidebar & mobile drawer on Home
    document.getElementById('btnHomeNavToggle')?.addEventListener('click', () => this.setHomeDrawerOpen(true));
    document.getElementById('homeSidebarBackdrop')?.addEventListener('click', () => this.setHomeDrawerOpen(false));
    document.getElementById('btnCloseHomeDrawer')?.addEventListener('click', () => this.setHomeDrawerOpen(false));
    document.getElementById('btnCollapseHomeSidebar')?.addEventListener('click', () => this.toggleHomeSidebar(true));
    document.getElementById('btnExpandHomeSidebar')?.addEventListener('click', () => this.toggleHomeSidebar(false));
    document.getElementById('btnCloseActivityDrawer')?.addEventListener('click', () => this.closeActivityDrawer());

    // Home actions
    document.getElementById('homeSendBtn')?.addEventListener('click', () => this.sendHomePrompt());
    const homeInput = document.getElementById('homePromptInput');
    homeInput?.addEventListener('input', () => {
      this.autoGrow(homeInput);
      this._updateHomeStatusStrip();
    });
    homeInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.sendHomePrompt(); }
    });
    document.getElementById('homeProjectSearch')?.addEventListener('input', (e) => {
      this.homeSearchQuery = e.target.value;
      this._renderHomeProjects();
    });
    document.getElementById('btnClearHomeSearch')?.addEventListener('click', () => {
      this.homeSearchQuery = '';
      const input = document.getElementById('homeProjectSearch');
      if (input) {
        input.value = '';
        input.focus();
      }
      this._renderHomeProjects();
    });
    document.getElementById('homeProjectsSort')?.querySelectorAll('[data-home-sort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.homeProjectSort = btn.dataset.homeSort || 'all';
        this._renderHomeProjects();
      });
    });
    document.getElementById('homeModelBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleHomeModelPopover();
    });
    document.getElementById('homeModelSearchInput')?.addEventListener('input', (e) => {
      this.homeModelSearchQuery = e.target.value;
      this._renderHomeModelPopover();
    });
    const runHomeSimulation = async () => {
      const targetId = this.provider?.preset?.isLocal ? this.provider.type : 'strata';
      await this.provider.enableSimulationMode(targetId);
      this._populateModelSelect?.();
      this._updateConnectionStatus();
      this._updateHomeStatusStrip();
      this._updateContextBudgetMeter();
      this.toggleHomeModelPopover(false);
      this.showPromiseToast({ message: 'Local LLM Simulation Key active (wf-sim-local)', tone: 'success' });
    };
    document.getElementById('btnHomeModelSimulate')?.addEventListener('click', runHomeSimulation);
    document.getElementById('btnHomeConnectSimulate')?.addEventListener('click', runHomeSimulation);
    document.getElementById('btnHomeConnectPrimary')?.addEventListener('click', async () => {
      const readiness = inspectProviderReadiness(this.provider, PROVIDER_PRESETS);
      if (readiness?.isLocal && typeof this.provider?.testConnection === 'function') {
        const res = await this.provider.testConnection();
        if (res?.ok) {
          this._populateModelSelect?.();
          this._updateConnectionStatus();
          this._updateHomeStatusStrip();
          this._updateContextBudgetMeter();
          this.showPromiseToast({ message: `Connected to ${readiness.providerName}`, tone: 'success' });
          return;
        }
      }
      this.settingsView.open('model-provider');
    });
    document.getElementById('btnHomeManageProviders')?.addEventListener('click', () => {
      this.toggleHomeModelPopover(false);
      this.settingsView.open('model-provider');
    });
    document.getElementById('btnHeroUiCatalog')?.addEventListener('click', () => this.uiLibraryModal.open('awesome-components'));
    document.getElementById('btnHomeQuickUiLib')?.addEventListener('click', () => this.uiLibraryModal.open());
    document.getElementById('btnHomeQuickGithub')?.addEventListener('click', () => this.uiLibraryModal.open(null, 'github'));
    document.getElementById('btnHomeBuildMode')?.addEventListener('click', () => {
      if (this.agentPrefs.planMode) this.togglePlanMode(false);
    });
    document.getElementById('btnHomePlanToggle')?.addEventListener('click', () => {
      if (!this.agentPrefs.planMode) this.togglePlanMode(true);
    });
    document.getElementById('btnNewProjectHome')?.addEventListener('click', () => {
      this.setHomeDrawerOpen(false);
      this.createNewProject();
    });
    document.getElementById('btnOpenSettingsHome')?.addEventListener('click', () => {
      this.setHomeDrawerOpen(false);
      this.settingsView.open();
    });
    document.getElementById('btnOpenCommandHome')?.addEventListener('click', () => {
      this.toggleComposerToolsMenu('home', false);
      this.openCommandPalette('');
    });
    document.getElementById('btnOpenPromptBuilderHome')?.addEventListener('click', (e) => this.openPromptBuilderModal(e.currentTarget));
    document.getElementById('btnOpenPromptBuilderHomeSidebar')?.addEventListener('click', (e) => {
      this.setHomeDrawerOpen(false);
      this.openPromptBuilderModal(e.currentTarget);
    });
    document.getElementById('btnOpenUiLibraryHomeSidebar')?.addEventListener('click', () => {
      this.setHomeDrawerOpen(false);
      this.uiLibraryModal.open();
    });

    // Workspace Top Bar & Tier 3 More Menus
    document.getElementById('btnBackHome')?.addEventListener('click', () => {
      this.closeActivityDrawer();
      this.showHomeView();
    });
    document.getElementById('projectNameBtn')?.addEventListener('click', () => this.toggleProjectDropdown());
    document.getElementById('btnNewProjectDropdown')?.addEventListener('click', () => {
      this.createNewProject();
      this.toggleProjectDropdown(false);
    });
    document.getElementById('btnOpenUiLibraryTopbar')?.addEventListener('click', () => this.uiLibraryModal.open());
    document.getElementById('btnCheckpointsModal')?.addEventListener('click', () => this.openCheckpointsModal());
    document.getElementById('btnCommandPalette')?.addEventListener('click', () => {
      this.toggleToolbarMoreMenu('topbar', false);
      this.openCommandPalette('');
    });
    document.getElementById('btnOpenSettings')?.addEventListener('click', () => {
      this.toggleToolbarMoreMenu('topbar', false);
      this.settingsView.open();
    });
    document.getElementById('btnExportZip')?.addEventListener('click', () => this.exportAsZip());
    document.getElementById('btnExportHtml')?.addEventListener('click', () => {
      this.toggleToolbarMoreMenu('ws', false);
      this.exportAsHTML();
    });
    document.getElementById('btnTopbarMore')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleToolbarMoreMenu('ws', false);
      this.toggleToolbarMoreMenu('topbar');
    });
    document.getElementById('btnWsToolbarMore')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleToolbarMoreMenu('topbar', false);
      this.toggleToolbarMoreMenu('ws');
    });
    document.getElementById('topbarMoreMenu')?.addEventListener('click', (e) => {
      if (e.target.closest('[data-theme-toggle]')) {
        this.toggleToolbarMoreMenu('topbar', false);
      }
    });
    document.getElementById('wsToolbarMoreMenu')?.addEventListener('click', (e) => {
      if (e.target.closest('#btnRefreshPreview, #btnNewTabPreview')) {
        this.toggleToolbarMoreMenu('ws', false);
      }
    });

    document.addEventListener('click', (e) => {
      const dd = document.getElementById('projectDropdown');
      const btn = document.getElementById('projectNameBtn');
      if (dd && btn && !dd.contains(e.target) && !btn.contains(e.target)) {
        this.toggleProjectDropdown(false);
      }
      const composerDock = document.getElementById('wsComposerDock');
      const evtPath = typeof e.composedPath === 'function' ? e.composedPath() : [];
      const insideComposer = Boolean(composerDock && (evtPath.includes(composerDock) || composerDock.contains(e.target)));
      if (composerDock && !insideComposer) {
        if (this._activeComposerPopover) this._toggleComposerPopover('', false);
        if (this._slashMatches.length) this._closeSlashMenu();
      }
      const homeRingWrap = document.getElementById('homeTokenRingWrap');
      if (homeRingWrap && !homeRingWrap.contains(e.target)) {
        homeRingWrap.classList.remove('is-open');
      }
      const homeTools = document.getElementById('homeToolsWrap');
      if (homeTools && !homeTools.contains(e.target)) {
        this.toggleComposerToolsMenu('home', false);
      }
      const topbarMore = document.getElementById('topbarMoreWrap');
      if (topbarMore && !topbarMore.contains(e.target)) {
        this.toggleToolbarMoreMenu('topbar', false);
      }
      const wsMore = document.getElementById('wsToolbarMoreWrap');
      if (wsMore && !wsMore.contains(e.target)) {
        this.toggleToolbarMoreMenu('ws', false);
      }
      const homeModelWrap = document.getElementById('homeModelWrap');
      if (homeModelWrap && !homeModelWrap.contains(e.target)) {
        this.toggleHomeModelPopover(false);
      }
    });

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === ',' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        this.toggleHomeModelPopover(false);
        this.settingsView.open();
        return;
      }
      if (e.key === 'Escape') {
        if (this._slashMatches.length) {
          this._closeSlashMenu();
          return;
        }
        if (this._activeComposerPopover) {
          this._toggleComposerPopover('', false);
          return;
        }
        const pop = document.getElementById('homeModelPopover');
        if (pop && !pop.hidden) {
          this.toggleHomeModelPopover(false);
          return;
        }
        this.toggleComposerToolsMenu('home', false);
        this.toggleToolbarMoreMenu('topbar', false);
        this.toggleToolbarMoreMenu('ws', false);
        document.getElementById('homeTokenRingWrap')?.classList.remove('is-open');
        if (this._openActivityTurnId) this.closeActivityDrawer();
        if (this.settingsView?.isOpen && !document.querySelector('dialog[open]')) {
          this.settingsView.close();
          return;
        }
        if (this.isGenerating && !document.querySelector('dialog[open]')) {
          this.stopGeneration();
          return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b' && !e.shiftKey && !e.altKey) {
        const homeView = document.getElementById('homeView');
        if (homeView && homeView.style.display !== 'none' && window.innerWidth > 900) {
          e.preventDefault();
          this.toggleHomeSidebar();
        }
      }
    });

    // Mobile & Tablet Responsive Workspace Pane Switcher (Chat | Preview | Code | Inspector)
    document.querySelectorAll('[data-mobile-pane-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setMobilePane(btn.dataset.mobilePaneBtn || 'chat');
      });
    });

    // Chat Pane Collapse Toggle (Phase 2)
    document.getElementById('btnToggleChatPane')?.addEventListener('click', () => this.toggleChatPane());
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        const ws = document.getElementById('workspaceView');
        if (ws && ws.style.display !== 'none') {
          e.preventDefault();
          this.toggleChatPane();
        }
      }
    });

    // Workspace composer events (#wsComposerDock) are handled directly by EditorComposer (React).
    document.getElementById('homeTokenRingBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      document.getElementById('homeTokenRingWrap')?.classList.toggle('is-open');
    });

    // Stage Toolbar & Top-Bar Status Island
    document.getElementById('btnViewPreview')?.addEventListener('click', () => this.switchWorkspaceView('preview'));
    document.getElementById('btnViewFiles')?.addEventListener('click', () => this.switchWorkspaceView('files'));
    document.getElementById('btnViewDiff')?.addEventListener('click', () => this.switchWorkspaceView('diff'));
    document.getElementById('btnViewInspector')?.addEventListener('click', () => this.switchWorkspaceView('inspector'));
    document.getElementById('wsStatusIsland')?.addEventListener('click', (e) => {
      const turnId = e.currentTarget?.dataset?.turnId || this._activeNormalizedTurnId || this._openActivityTurnId;
      this.openActivityDrawer(turnId);
    });
    document.getElementById('btnInspectPreview')?.addEventListener('click', () => {
      const active = this.preview.toggleInspectMode();
      this.showToast(active ? 'Inspect mode active — click an element in preview to edit or swap' : 'Inspect mode off');
    });
    document.getElementById('btnSwapSection')?.addEventListener('click', (e) => {
      this.sectionSwapModal.open({ triggerEl: e.currentTarget });
    });
    document.getElementById('btnRefreshPreview')?.addEventListener('click', () => this.preview.refresh());
    document.getElementById('btnNewTabPreview')?.addEventListener('click', () => this.preview.openInNewTab());
    document.getElementById('btnToggleDevtools')?.addEventListener('click', () => this.toggleDevtools());

    // Element Tooltip & AI-23 Inline Edit
    document.getElementById('btnOpenInlineEdit')?.addEventListener('click', () => this.openInlineEditForSelectedElement());
    document.getElementById('btnTooltipSwapLibrary')?.addEventListener('click', (e) => {
      const sel = this.preview.selectedElement ? { ...this.preview.selectedElement } : null;
      this.closeInlineEdit({ keepSelection: true });
      this.preview.tooltip?.classList.remove('visible');
      if (this.preview.inspectMode) this.preview.toggleInspectMode(false);
      this.sectionSwapModal.open({ inspectedElement: sel, triggerEl: e.currentTarget });
    });
    document.getElementById('btnEditSelectedEl')?.addEventListener('click', () => this.editSelectedElement());
    document.getElementById('btnDismissSelectedEl')?.addEventListener('click', () => this.preview.clearSelectedElement());

    // Code Explorer & Editor
    document.getElementById('fileSearchInput')?.addEventListener('input', (e) => {
      this.fileSearchQuery = e.target.value;
      this._renderFileTree();
    });
    document.getElementById('btnCreateVfsFile')?.addEventListener('click', () => this.createVFSFile());
    document.getElementById('btnRevertVFS')?.addEventListener('click', () => this.revertVFS());
    document.getElementById('btnResetVFS')?.addEventListener('click', () => this.resetProjectVFS());
    document.getElementById('btnQuickOpenFile')?.addEventListener('click', () => this.openCommandPalette('file:'));
    document.getElementById('btnCompareActiveFile')?.addEventListener('click', () => {
      if (this.activeFilePath) this.openFileInDiff(this.activeFilePath);
    });
    document.getElementById('btnSaveFileToLibrary')?.addEventListener('click', () => {
      if (!this.activeFilePath) return this.showToast('Open a file first', true);
      const code = this._getEditorFileContent(this.activeFilePath);
      this.uiLibraryModal.openSaveActiveFileFlow(this.activeFilePath, code);
    });
    document.getElementById('btnSaveCode')?.addEventListener('click', () => this.saveActiveFileEdits());
    document.getElementById('btnDiscardCode')?.addEventListener('click', () => this.discardActiveFileEdits());
    document.getElementById('btnCopyCode')?.addEventListener('click', () => this.copyCode());

    // Diff View Controls
    document.getElementById('diffBaselineSelect')?.addEventListener('change', (e) => {
      this.diffBaselineId = e.target.value;
      this._renderDiffView();
    });
    document.getElementById('btnDiffUnified')?.addEventListener('click', () => {
      this.diffMode = 'unified';
      document.getElementById('btnDiffUnified')?.classList.add('active');
      document.getElementById('btnDiffSplit')?.classList.remove('active');
      this._renderDiffView();
    });
    document.getElementById('btnDiffSplit')?.addEventListener('click', () => {
      this.diffMode = 'split';
      document.getElementById('btnDiffSplit')?.classList.add('active');
      document.getElementById('btnDiffUnified')?.classList.remove('active');
      this._renderDiffView();
    });

    // DevTools Drawer
    document.querySelectorAll('[data-devtools-tab]').forEach((btn) => {
      btn.addEventListener('click', () => this.setDevtoolsTab(btn.dataset.devtoolsTab));
    });
    document.getElementById('devtoolsConsoleLevel')?.addEventListener('change', (e) => {
      this.consoleFilter = e.target.value;
      this._renderDevtoolsContent();
    });
    document.getElementById('btnDevtoolsClear')?.addEventListener('click', () => {
      if (this.devtoolsTab === 'console') this.preview.clearConsole();
      else if (this.devtoolsTab === 'network') this.preview.clearNetwork();
      this._renderDevtoolsContent();
      this._updateDevtoolsBadges();
    });
    document.getElementById('btnDevtoolsAutoFix')?.addEventListener('click', () => this.triggerAutoFix());
    document.getElementById('btnDevtoolsClose')?.addEventListener('click', () => this.toggleDevtools(false));

    // Checkpoints Modal
    document.getElementById('btnCreateCheckpoint')?.addEventListener('click', () => this.createManualCheckpoint());
    document.getElementById('checkpointNameInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); this.createManualCheckpoint(); }
    });

    // Composer Controls Popovers (Model, Web Search, Sub-Agents, System)
    document.getElementById('btnHomeToolsMenu')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleComposerToolsMenu('home');
    });
    document.getElementById('btnWsToolsMenu')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleComposerToolsMenu('ws');
    });
    document.getElementById('btnHomePopoverModel')?.addEventListener('click', () => {
      this.toggleComposerToolsMenu('home', false);
      this.settingsView.open('model-provider');
    });
    document.getElementById('btnWsPopoverModel')?.addEventListener('click', () => {
      this.toggleComposerToolsMenu('ws', false);
      this.settingsView.open('model-provider');
    });
    document.getElementById('toggleHomeWebSearch')?.addEventListener('change', (e) => this.toggleWebSearchPref(e.target.checked));
    document.getElementById('toggleWsWebSearch')?.addEventListener('change', (e) => this.toggleWebSearchPref(e.target.checked));
    document.getElementById('toggleHomeSubAgents')?.addEventListener('change', (e) => this.toggleSubAgentsPref(e.target.checked));
    document.getElementById('toggleWsSubAgents')?.addEventListener('change', (e) => this.toggleSubAgentsPref(e.target.checked));
    document.getElementById('btnHomePopoverUiLibrary')?.addEventListener('click', () => {
      this.toggleComposerToolsMenu('home', false);
      this.uiLibraryModal.open(null, null, { mode: 'attach-chat', chatTarget: 'home' });
    });
    document.getElementById('btnWsPopoverUiLibrary')?.addEventListener('click', () => {
      this.toggleComposerToolsMenu('ws', false);
      this.uiLibraryModal.open(null, null, { mode: 'attach-chat', chatTarget: 'ws' });
    });
    document.getElementById('btnHomePopoverSystem')?.addEventListener('click', () => {
      this.toggleComposerToolsMenu('home', false);
      this.openSystemDrawer();
    });
    document.getElementById('btnWsPopoverSystem')?.addEventListener('click', () => {
      this.toggleComposerToolsMenu('ws', false);
      this.openSystemDrawer();
    });
    document.getElementById('toggleSettingsWebSearch')?.addEventListener('change', (e) => this.toggleWebSearchPref(e.target.checked));
    document.getElementById('toggleSettingsSubAgents')?.addEventListener('change', (e) => this.toggleSubAgentsPref(e.target.checked));
    document.getElementById('btnTestWebSearch')?.addEventListener('click', () => this.testWebSearchInSettings());

    // System Instructions Drawer
    document.getElementById('sysBaseInstructions')?.addEventListener('input', () => this._updateSystemDrawerPreview());
    document.getElementById('sysProjectInstructions')?.addEventListener('input', () => this._updateSystemDrawerPreview());
    document.getElementById('btnResetSystemBase')?.addEventListener('click', () => this.resetSystemBase());
    document.getElementById('btnSaveSystemDrawer')?.addEventListener('click', () => this.saveSystemDrawer());
    document.getElementById('btnSysDrawerImportGithub')?.addEventListener('click', () => this.importGitHubSkill('drawer'));
    document.getElementById('sysDrawerGithubUrl')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); this.importGitHubSkill('drawer'); }
    });

    // Settings & Skills
    document.getElementById('btnTestConnection')?.addEventListener('click', () => this.testConnection());
    document.getElementById('btnFetchModels')?.addEventListener('click', () => this.fetchModels());
    document.getElementById('btnImportGithubSkill')?.addEventListener('click', () => this.importGitHubSkill('settings'));
    document.getElementById('githubSkillUrl')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); this.importGitHubSkill('settings'); }
    });
    document.getElementById('btnToggleCustomSkillForm')?.addEventListener('click', () => {
      document.getElementById('customSkillForm')?.classList.toggle('hidden');
    });
    document.getElementById('btnCancelCustomSkill')?.addEventListener('click', () => {
      document.getElementById('customSkillForm')?.classList.add('hidden');
    });
    document.getElementById('btnSaveCustomSkill')?.addEventListener('click', () => this.importTextSkill());

    // Backdrop dismiss on all dialogs (Principle 18: fast close faster than open)
    document.querySelectorAll('dialog').forEach((d) => {
      d.addEventListener('click', (e) => {
        if (e.target === d) {
          if (d.id === 'appPromptModal') this.closeAppPromptModal(null);
          else if (d.id === 'wfToolApprovalModal') {
            if (typeof this._cancelPendingToolApproval === 'function') this._cancelPendingToolApproval();
            else closeDialogFast(d);
          }
          else if (d.id === 'wfAskUserModal') {
            if (typeof this._cancelPendingAskUser === 'function') this._cancelPendingAskUser();
            else closeDialogFast(d);
          }
          else closeDialogFast(d);
        }
      });
    });
    const promptModal = document.getElementById('appPromptModal');
    promptModal?.addEventListener('cancel', (e) => { e.preventDefault(); this.closeAppPromptModal(null); });
    document.getElementById('appPromptInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); this.closeAppPromptModal(e.target.value.trim()); }
    });
    document.getElementById('btnAppPromptCancel')?.addEventListener('click', () => this.closeAppPromptModal(null));
    document.getElementById('btnAppPromptClose')?.addEventListener('click', () => this.closeAppPromptModal(null));
  }

  /* ═══════════════════════════════════════════════════════════════════
     PHASE 8 — ADVANCED AGENT UX
     AI-26 Project Memory · AI-21 Conversation Branches · AI-06/BT-05 Tool Approval
     ═══════════════════════════════════════════════════════════════════ */

  _getEffectiveCustomInstructions(proj) {
    const base = String(proj?.customInstructions || '').trim();
    const memoryBlock = formatMemoryForSystemPrompt(this._projectMemory || []);
    if (base && memoryBlock) return `${base}\n\n${memoryBlock}`;
    return base || memoryBlock;
  }

  _loadProjectMemory(projectId) {
    if (!projectId) {
      this._projectMemory = [];
      this._memoryEditingId = '';
      return;
    }
    const raw = safeStorageJsonGet(`wf_project_memory_${projectId}`, []);
    this._projectMemory = normalizeMemoryItems(raw);
    this._memoryEditingId = '';
  }

  _saveProjectMemory() {
    if (!this.activeProjectId) return;
    safeStorageSet(
      `wf_project_memory_${this.activeProjectId}`,
      JSON.stringify(this._projectMemory || []),
      this.activeProjectId
    );
  }

  openProjectMemoryPanel() {
    if (window.innerWidth <= 900) {
      this.mobilePane = 'stage';
      this._updateMobilePaneUI();
    }
    this.switchWorkspaceView('inspector');
    this._renderActivityDrawer();
    setTimeout(() => {
      const input = document.getElementById('wfMemoryTextInput');
      if (input) {
        input.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        input.focus();
      }
    }, 60);
  }

  _bindProjectMemoryInteractions(container) {
    if (!container) return;

    const catInput = container.querySelector('#wfMemoryCategory');
    const catHost = container.querySelector('[data-memory-cat-host]');
    if (catHost) {
      const mountMemoryCatSelect = (currentCat) => {
        window.WebForgeEditorShell?.mountLookSelect?.('inspector-memory-category', catHost, {
          ariaLabel: 'Memory category',
          options: MEMORY_CATEGORIES.map((c) => ({ value: c.id, label: c.label })),
          value: currentCat || 'locked',
          align: 'left',
          widthClass: 'w-44',
          onChange: (nextCat) => {
            this._memorySelectedCategory = nextCat || 'locked';
            if (catInput) catInput.value = this._memorySelectedCategory;
            const catMeta = MEMORY_CATEGORIES.find((c) => c.id === this._memorySelectedCategory);
            const input = container.querySelector('#wfMemoryTextInput');
            if (input && catMeta) input.placeholder = catMeta.placeholder;
            mountMemoryCatSelect(this._memorySelectedCategory);
          },
        });
      };
      mountMemoryCatSelect(this._memorySelectedCategory || catInput?.value || 'locked');
    }

    const addForm = container.querySelector('[data-memory-form="add"]');
    if (addForm) {
      addForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const cat = addForm.querySelector('[name="category"]')?.value || this._memorySelectedCategory || 'locked';
        const input = addForm.querySelector('[name="text"]');
        const text = String(input?.value || '').trim();
        if (!text) {
          input?.focus();
          return;
        }
        const res = addMemoryItem(this._projectMemory, { category: cat, text });
        if (res.ok) {
          this._projectMemory = res.items;
          this._memorySelectedCategory = cat;
          this._saveProjectMemory();
          this._updateContextBudgetMeter();
          this._renderActivityDrawer();
          this.showPromiseToast({ message: 'Saved to Project Memory', tone: 'success' });
          setTimeout(() => document.getElementById('wfMemoryTextInput')?.focus(), 40);
        }
      });
    }

    const extractBtn = container.querySelector('[data-memory-action="extract-brief"]');
    if (extractBtn) {
      extractBtn.addEventListener('click', () => {
        const briefMsg = (this.conversationHistory || []).find(
          (m) => m.role === 'user' && typeof m.content === 'string' && m.content.trim().length > 40
        );
        const briefText = briefMsg?.content || '';
        const extracted = extractMemoryFromBrief(briefText);
        if (!extracted.length) {
          this.showPromiseToast({ message: 'No structured brief constraints found yet', tone: 'info' });
          return;
        }
        const existingLower = new Set((this._projectMemory || []).map((i) => i.text.toLowerCase()));
        const prevItems = JSON.parse(JSON.stringify(this._projectMemory || []));
        let addedCount = 0;
        let next = [...(this._projectMemory || [])];
        for (const item of extracted) {
          if (existingLower.has(item.text.toLowerCase())) continue;
          existingLower.add(item.text.toLowerCase());
          next = [item, ...next];
          addedCount += 1;
        }
        if (!addedCount) {
          this.showPromiseToast({ message: 'Brief constraints are already in Project Memory', tone: 'info' });
          return;
        }
        this._projectMemory = next;
        this._saveProjectMemory();
        this._updateContextBudgetMeter();
        this._renderActivityDrawer();
        this.showPromiseToast({
          message: `Extracted ${addedCount} constraint${addedCount === 1 ? '' : 's'} from brief`,
          tone: 'success',
          actionLabel: 'Undo',
          onAction: () => {
            this._projectMemory = prevItems;
            this._saveProjectMemory();
            this._updateContextBudgetMeter();
            this._renderActivityDrawer();
            this.showPromiseToast({ message: 'Undid brief extraction', tone: 'info' });
          },
        });
      });
    }

    container.querySelectorAll('[data-memory-action="toggle"]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const id = cb.dataset.memoryId;
        const res = toggleMemoryItem(this._projectMemory, id, cb.checked);
        if (res.ok) {
          this._projectMemory = res.items;
          this._saveProjectMemory();
          this._updateContextBudgetMeter();
          this._renderActivityDrawer();
        }
      });
    });

    container.querySelectorAll('[data-memory-action="edit"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._memoryEditingId = btn.dataset.memoryId || '';
        this._renderActivityDrawer();
        setTimeout(() => {
          const editInput = document.querySelector(`[data-memory-edit-input="${this._memoryEditingId}"]`);
          if (editInput) {
            editInput.focus();
            editInput.select();
          }
        }, 30);
      });
    });

    container.querySelectorAll('[data-memory-action="cancel-edit"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._memoryEditingId = '';
        this._renderActivityDrawer();
      });
    });

    const commitEdit = (id) => {
      const editInput = container.querySelector(`[data-memory-edit-input="${id}"]`);
      const text = String(editInput?.value || '').trim();
      if (!text) {
        editInput?.focus();
        return;
      }
      const res = updateMemoryItem(this._projectMemory, id, { text });
      if (res.ok) {
        this._projectMemory = res.items;
        this._memoryEditingId = '';
        this._saveProjectMemory();
        this._updateContextBudgetMeter();
        this._renderActivityDrawer();
        this.showPromiseToast({ message: 'Updated memory rule', tone: 'success' });
      }
    };

    container.querySelectorAll('[data-memory-action="save-edit"]').forEach((btn) => {
      btn.addEventListener('click', () => commitEdit(btn.dataset.memoryId || ''));
    });

    container.querySelectorAll('[data-memory-edit-input]').forEach((input) => {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitEdit(input.dataset.memoryEditInput || '');
        } else if (e.key === 'Escape') {
          e.preventDefault();
          this._memoryEditingId = '';
          this._renderActivityDrawer();
        }
      });
    });

    container.querySelectorAll('[data-memory-action="remove"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.memoryId || '';
        const prevItems = JSON.parse(JSON.stringify(this._projectMemory || []));
        const res = removeMemoryItem(this._projectMemory, id);
        if (!res.ok) return;
        this._projectMemory = res.items;
        if (this._memoryEditingId === id) this._memoryEditingId = '';
        this._saveProjectMemory();
        this._updateContextBudgetMeter();
        this._renderActivityDrawer();
        this.showPromiseToast({
          message: 'Removed memory rule',
          tone: 'info',
          actionLabel: 'Undo',
          onAction: () => {
            this._projectMemory = prevItems;
            this._saveProjectMemory();
            this._updateContextBudgetMeter();
            this._renderActivityDrawer();
            this.showPromiseToast({ message: 'Restored memory rule', tone: 'success' });
          },
        });
      });
    });
  }

  _loadBranchState(projectId) {
    const chatHtml = document.getElementById('chatMessages')?.innerHTML || '';
    const fallback = {
      vfs: this.VFS || {},
      conversationHistory: this.conversationHistory || [],
      chatUiHtml: chatHtml,
    };
    if (!projectId) {
      this._branchState = createInitialBranchState(fallback);
      return;
    }
    const raw = safeStorageJsonGet(`wf_branches_${projectId}`, null);
    this._branchState = normalizeBranchState(raw, fallback);
    // Keep active branch snapshot in sync with current disk state on open
    this._branchState = saveActiveBranchSnapshot(this._branchState, fallback);
  }

  _saveBranchState() {
    if (!this.activeProjectId || !this._branchState) return;
    safeStorageSet(
      `wf_branches_${this.activeProjectId}`,
      JSON.stringify(this._branchState),
      this.activeProjectId
    );
  }

  _renderBranchBar() {
    const slot = document.getElementById('wsBranchBarSlot');
    if (!slot) return;
    const branches = listConversationBranches(this._branchState);
    if (branches.length <= 1) {
      slot.innerHTML = '';
      slot.classList.add('hidden');
      return;
    }
    slot.innerHTML = renderBranchBar(branches, { compact: true });
    slot.classList.remove('hidden');
    this._bindBranchBarInteractions(slot);
  }

  _bindBranchBarInteractions(root) {
    if (!root) return;
    root.querySelectorAll('[data-branch-action="switch"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.branchId;
        if (targetId) this.switchConversationBranchNow(targetId);
      });
    });
    root.querySelectorAll('[data-branch-action="fork-current"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.forkConversationBranchNow();
      });
    });
    root.querySelectorAll('[data-branch-action="delete"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.branchId;
        if (targetId) this.deleteConversationBranchNow(targetId);
      });
    });
  }

  forkConversationBranchNow({ checkpointId = '', sourceTurnId = '', name = '' } = {}) {
    if (!this.activeProjectId) return null;
    if (this.isGenerating) {
      this.showPromiseToast({ message: 'Wait for the active run to finish before forking', tone: 'info' });
      return null;
    }

    const chatMsgs = document.getElementById('chatMessages');
    const currentChatHtml = chatMsgs ? chatMsgs.innerHTML : '';
    let resolvedCpId = String(checkpointId || '');
    let resolvedCpLabel = '';
    let forkVfs = JSON.parse(JSON.stringify(this.VFS || {}));
    let switchedVfs = false;

    if (resolvedCpId) {
      const cp = getCheckpoint(this.activeProjectId, resolvedCpId);
      if (cp?.files) {
        forkVfs = JSON.parse(JSON.stringify(cp.files));
        resolvedCpLabel = cp.label || 'Turn checkpoint';
        switchedVfs = true;
      }
    }
    if (!resolvedCpId) {
      const anchor = this.saveManualCheckpointNow(name ? `Fork anchor: ${name}` : 'Branch anchor');
      if (anchor) {
        resolvedCpId = anchor.id;
        resolvedCpLabel = anchor.label;
      }
    }

    const res = forkConversationBranch(this._branchState, {
      name,
      checkpointId: resolvedCpId,
      checkpointLabel: resolvedCpLabel,
      vfs: forkVfs,
      conversationHistory: this.conversationHistory || [],
      chatUiHtml: currentChatHtml,
      currentLiveVfs: this.VFS || {},
      currentLiveHistory: this.conversationHistory || [],
      currentLiveChatHtml: currentChatHtml,
    });

    this._branchState = res.state;
    this._saveBranchState();

    if (switchedVfs) {
      this.VFS = JSON.parse(JSON.stringify(res.branch.vfsSnapshot || {}));
      this._saveVFS();
      this._ensureValidActiveFile();
      this._renderFileTree();
      this.preview.update(this.VFS);
    }

    this._renderBranchBar();
    if (this.stageView === 'inspector') this._renderActivityDrawer();

    const createdId = res.branch.id;
    const prevId = res.previousBranchId;
    const createdName = res.branch.name;
    this.showPromiseToast({
      message: `Forked branch “${createdName}”${sourceTurnId ? ' from turn' : ''}`,
      tone: 'success',
      actionLabel: 'Undo',
      onAction: () => {
        if (prevId) {
          this.switchConversationBranchNow(prevId, { skipUndoToast: true });
        }
        const del = deleteConversationBranch(this._branchState, createdId);
        if (del.ok) {
          this._branchState = del.state;
          this._saveBranchState();
          this._renderBranchBar();
          if (this.stageView === 'inspector') this._renderActivityDrawer();
          this.showPromiseToast({ message: `Removed branch “${createdName}”`, tone: 'info' });
        }
      },
    });
    return res.branch;
  }

  switchConversationBranchNow(targetBranchId, { skipUndoToast = false } = {}) {
    if (!this.activeProjectId || !targetBranchId) return false;
    if (this.isGenerating) {
      this.showPromiseToast({ message: 'Stop or wait for the current run before switching branches', tone: 'info' });
      return false;
    }

    const chatMsgs = document.getElementById('chatMessages');
    const currentChatHtml = chatMsgs ? chatMsgs.innerHTML : '';

    const res = switchConversationBranch(this._branchState, targetBranchId, {
      currentLiveVfs: this.VFS || {},
      currentLiveHistory: this.conversationHistory || [],
      currentLiveChatHtml: currentChatHtml,
    });
    if (!res.ok || !res.branch) return false;

    this._branchState = res.state;
    this._saveBranchState();

    // Atomically restore VFS + conversation history + chat UI for the target branch
    this.VFS = JSON.parse(JSON.stringify(res.branch.vfsSnapshot || {}));
    this.draftFiles = {};
    this.dirtyFiles.clear();
    this._saveVFS();
    this._ensureValidActiveFile();
    this._renderFileTree();
    this._updateUnsavedBar();
    this.preview.update(this.VFS);

    this.conversationHistory = JSON.parse(JSON.stringify(res.branch.conversationHistory || []));
    if (chatMsgs) {
      if (res.branch.chatUiHtml && res.branch.chatUiHtml.trim()) {
        chatMsgs.innerHTML = res.branch.chatUiHtml;
        this._normalizeSavedChatUI(chatMsgs);
        this._bindChatMessageActions(chatMsgs);
        this._workspaceStarters = [];
      } else {
        const proj = this._getActiveProject();
        this._mountWorkspaceEmptyState(chatMsgs, proj);
      }
      this._safeCreateIcons(chatMsgs);
      this._chatScrollCtrl?.scrollToBottom({ force: true, smooth: false });
    }
    this._saveChatHistory();
    this._updateContextBudgetMeter();
    this._renderBranchBar();
    if (this.stageView === 'inspector') this._renderActivityDrawer();

    if (!skipUndoToast) {
      const prevId = res.previousBranchId;
      const targetName = res.branch.name;
      this.showPromiseToast({
        message: `Switched to branch “${targetName}”`,
        tone: 'info',
        actionLabel: 'Undo',
        onAction: () => {
          this.switchConversationBranchNow(prevId, { skipUndoToast: true });
        },
      });
    }
    return true;
  }

  async deleteConversationBranchNow(branchId) {
    const branches = listConversationBranches(this._branchState);
    const target = branches.find((b) => b.id === branchId);
    if (!target || target.isMain) {
      this.showPromiseToast({ message: 'The main branch cannot be deleted', tone: 'info' });
      return false;
    }

    const ok = await this.requestToolApproval({
      title: `Delete branch “${target.name}”`,
      toolName: 'Branch Manager',
      riskLevel: 'destructive',
      summary: 'Permanently delete this conversation branch and its isolated file snapshot.',
      input: {
        branch: target.name,
        contents: `${target.fileCount} files · ${target.messageCount} messages`,
      },
      impactItems: [
        `Removes branch “${target.name}” (${target.fileCount} files, ${target.messageCount} messages)`,
        'Your main branch and saved checkpoints remain untouched',
      ],
      confirmLabel: 'Hold to delete',
      cancelLabel: 'Cancel',
    });
    if (!ok) return false;

    const wasActive = target.isActive;
    const del = deleteConversationBranch(this._branchState, branchId);
    if (!del.ok) {
      this.showPromiseToast({ message: del.reason || 'Could not delete branch', tone: 'error' });
      return false;
    }

    this._branchState = del.state;
    this._saveBranchState();

    if (wasActive) {
      const nextActive = this._branchState.branches.find((b) => b.id === this._branchState.activeBranchId);
      if (nextActive) {
        this.VFS = JSON.parse(JSON.stringify(nextActive.vfsSnapshot || {}));
        this.draftFiles = {};
        this.dirtyFiles.clear();
        this._saveVFS();
        this._ensureValidActiveFile();
        this._renderFileTree();
        this._updateUnsavedBar();
        this.preview.update(this.VFS);
        this.conversationHistory = JSON.parse(JSON.stringify(nextActive.conversationHistory || []));
        const chatMsgs = document.getElementById('chatMessages');
        if (chatMsgs) {
          if (nextActive.chatUiHtml && nextActive.chatUiHtml.trim()) {
            chatMsgs.innerHTML = nextActive.chatUiHtml;
            this._normalizeSavedChatUI(chatMsgs);
            this._bindChatMessageActions(chatMsgs);
          } else {
            this._mountWorkspaceEmptyState(chatMsgs, this._getActiveProject());
          }
          this._safeCreateIcons(chatMsgs);
        }
        this._saveChatHistory();
      }
    }

    this._renderBranchBar();
    if (this.stageView === 'inspector') this._renderActivityDrawer();
    this.showPromiseToast({ message: `Deleted branch “${target.name}”`, tone: 'success' });
    return true;
  }

  requestToolApproval(options = {}) {
    const modal = document.getElementById('wfToolApprovalModal');
    const slot = document.getElementById('wfToolApprovalSlot');
    if (!modal || !slot) return Promise.resolve(false);

    if (!this._alwaysApprovedTools) {
      this._alwaysApprovedTools = new Set();
    }

    const baseSpec = createToolApprovalSpec(options);
    const spec = {
      ...baseSpec,
      tool: options.tool || baseSpec.toolName,
      destructive:
        typeof options.destructive === 'boolean'
          ? options.destructive
          : baseSpec.riskLevel === 'destructive' || baseSpec.riskLevel === 'high',
      input: options.input,
      reason: options.reason || baseSpec.summary,
    };
    const toolSlug = String(spec.tool || spec.toolName || 'workspace_action')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');

    if (!spec.destructive && toolSlug && this._alwaysApprovedTools.has(toolSlug)) {
      return Promise.resolve(true);
    }

    if (typeof this._cancelPendingToolApproval === 'function') {
      this._cancelPendingToolApproval();
    }

    const shell = window.WebForgeEditorShell;
    const useKokonut = Boolean(shell && typeof shell.mountToolApproval === 'function');

    return new Promise((resolve) => {
      let settled = false;
      const cleanup = () => {
        if (typeof this._activeHoldDestroy === 'function') {
          this._activeHoldDestroy();
          this._activeHoldDestroy = null;
        }
        if (useKokonut) {
          shell.unmountToolApproval?.();
        }
        this._cancelPendingToolApproval = null;
        modal.removeEventListener('cancel', onCancelEvent);
        modal.removeEventListener('close', onCloseEvent);
      };

      const finish = (approved) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (modal.open) closeDialogFast(modal);
        resolve(Boolean(approved));
      };

      const onCancelEvent = (e) => {
        e.preventDefault();
        finish(false);
      };
      const onCloseEvent = () => {
        finish(false);
      };

      this._cancelPendingToolApproval = () => finish(false);
      modal.addEventListener('cancel', onCancelEvent);
      modal.addEventListener('close', onCloseEvent);

      if (useKokonut) {
        slot.innerHTML = '';
        shell.mountToolApproval(slot, {
          spec,
          onRespond: (approved, always, slug) => {
            if (approved && always && !spec.destructive && slug) {
              this._alwaysApprovedTools.add(slug);
            }
            finish(approved);
          },
        });
        openDialogWithOrigin(modal);
        setTimeout(() => {
          const focusTarget =
            slot.querySelector('button[aria-label*="Hold"]') ||
            slot.querySelector('button:last-of-type');
          focusTarget?.focus();
        }, 40);
      } else {
        slot.innerHTML = renderToolApprovalCard(baseSpec, { inline: false });
        const holdBtn = slot.querySelector('#btnToolApprovalHold');
        const statusEl = slot.querySelector(`[data-hold-status="${baseSpec.id}"]`);
        const cancelBtn = slot.querySelector('[data-approval-action="cancel"]');

        cancelBtn?.addEventListener('click', () => finish(false));

        if (holdBtn) {
          const ctrl = attachHoldToConfirm(holdBtn, {
            durationMs: baseSpec.holdDurationMs,
            statusEl,
            onConfirm: () => finish(true),
          });
          this._activeHoldDestroy = () => ctrl?.destroy?.();
        }

        openDialogWithOrigin(modal);
        setTimeout(() => holdBtn?.focus(), 40);
      }
    });
  }

  requestUserClarification(spec = {}) {
    const modal = document.getElementById('wfAskUserModal');
    const slot = document.getElementById('wfAskUserSlot');
    const questions = Array.isArray(spec?.questions) ? spec.questions : [];
    if (!modal || !slot || !questions.length) {
      return Promise.resolve({ cancelled: true, usedDefaults: true, answers: [] });
    }

    if (typeof this._cancelPendingAskUser === 'function') {
      this._cancelPendingAskUser();
    }

    const shell = window.WebForgeEditorShell;
    const useKokonut = Boolean(shell && typeof shell.mountAskUser === 'function');

    this.preview?.showLoader?.('Waiting for your input…', spec.title || 'Choose your preferences to continue');

    return new Promise((resolve) => {
      let settled = false;
      const cleanup = () => {
        if (useKokonut) {
          shell.unmountAskUser?.();
        }
        this._cancelPendingAskUser = null;
        modal.removeEventListener('cancel', onCancelEvent);
        modal.removeEventListener('close', onCloseEvent);
      };

      const finish = (result) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (modal.open) closeDialogFast(modal);
        resolve(result);
      };

      const useDefaultsFallback = () => {
        const answers = questions.map((q) => {
          const rec = (q.options || []).find((o) => o.recommended) || (q.options || [])[0];
          return {
            id: q.id,
            question: q.question,
            choice: rec?.label || '',
            isCustom: false,
          };
        });
        finish({ answers, usedDefaults: true, cancelled: true });
      };

      const onCancelEvent = (e) => {
        e.preventDefault();
        useDefaultsFallback();
      };
      const onCloseEvent = () => {
        useDefaultsFallback();
      };

      this._cancelPendingAskUser = () => useDefaultsFallback();
      modal.addEventListener('cancel', onCancelEvent);
      modal.addEventListener('close', onCloseEvent);

      if (useKokonut) {
        slot.innerHTML = '';
        shell.mountAskUser(slot, {
          spec,
          onSubmit: (result) => finish(result),
        });
        openDialogWithOrigin(modal);
        setTimeout(() => {
          const firstBtn = slot.querySelector('button[role="radio"]');
          firstBtn?.focus();
        }, 40);
      } else {
        useDefaultsFallback();
      }
    });
  }
}
