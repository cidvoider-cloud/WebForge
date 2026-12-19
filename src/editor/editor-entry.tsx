import { useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { StudioMotionConfig } from "@/editor/components/StudioMotionConfig";
import { IslandErrorBoundary } from "@/editor/components/IslandErrorBoundary";
import { ChatEmptyState } from "@/editor/components/ChatEmptyState";
import {
  ChatAskUserModal,
  type ChatAskUserModalProps,
} from "@/editor/components/ChatAskUserModal";
import {
  ChatToolApprovalModal,
  type ChatToolApprovalModalProps,
} from "@/editor/components/ChatToolApprovalModal";
import {
  ChatTurnActivity,
  type ChatTurnActivityProps,
} from "@/editor/components/ChatTurnActivity";
import { ComposerConnectBanner } from "@/editor/components/ComposerConnectBanner";
import {
  DefaultModelsPage,
  type DefaultModelsActions,
  type DefaultModelsSnapshot,
} from "@/editor/components/DefaultModelsPage";
import {
  EditorComposer,
  type ComposerMenuRequest,
  type EditorComposerActions,
} from "@/editor/components/EditorComposer";
import { EditorTopBar, type EditorTopBarActions } from "@/editor/components/EditorTopBar";
import {
  LookSelectPopover,
  type LookSelectPopoverProps,
} from "@/editor/components/LookSelectPopover";
import {
  ModelProviderPage,
  type ModelProviderActions,
  type ModelProviderSnapshot,
} from "@/editor/components/ModelProviderPage";
import { PinnedFilesChips } from "@/editor/components/PinnedFilesChips";
import { StageToolbar, type StageToolbarActions } from "@/editor/components/StageToolbar";
import {
  formatComposerModelLabel,
  type ComposerAttachmentItem,
  type ComposerComponentAttachment,
  type ComposerContextSnapshot,
  type ComposerQueueItem,
  type ComposerSkillItem,
  type ComposerSnapshot,
} from "@/editor/lib/composer-state";
import {
  loadRecentModelKeys,
  recordRecentModelKey,
  type ModelCatalogItem,
} from "@/editor/lib/model-picker";
import type {
  ProviderConfigItem,
  ProviderGroupId,
  ProviderProtocolId,
  ProxyMode,
} from "@/editor/lib/model-provider";
import {
  deriveProviderStatusSnapshot,
  deriveSaveStatusSnapshot,
  type ConnectBannerReadiness,
  type EditorShellSnapshot,
  type SelectOptionItem,
  type StarterSuggestionItem,
} from "@/editor/lib/shell-state";

interface ProjectModelOverride {
  providerId?: string;
  modelId?: string;
  effort?: string | null;
}

interface StudioBridgeLike {
  activeProjectId?: string;
  projectsList?: Array<{
    id: string;
    name: string;
    icon?: string;
    pinnedFiles?: string[];
    modelOverride?: ProjectModelOverride | null;
  }>;
  VFS?: Record<string, string>;
  isGenerating?: boolean;
  stageView?: "preview" | "files" | "diff" | "inspector";
  mobilePane?: "chat" | "preview" | "files" | "inspector";
  layoutPrefs?: { chatCollapsed?: boolean };
  agentPrefs?: { planMode?: boolean; webSearch?: boolean; subAgents?: boolean };
  devtoolsOpen?: boolean;
  consoleFilter?: string;
  diffBaselineId?: string;
  conversationHistory?: Array<{ role?: string; content?: unknown }>;
  wsAttachments?: ComposerAttachmentItem[];
  wsComponentAttachments?: ComposerComponentAttachment[];
  skillManager?: {
    skills?: Array<{ id: string; name: string; description?: string; enabled?: boolean }>;
    toggle?: (id: string) => void;
  };
  uiLibraryManager?: {
    getActiveLibrary?: () => { name?: string } | null;
  };
  messageQueue?: {
    list?: () => ComposerQueueItem[];
    reorder?: (orderedIds: string[]) => boolean;
    update?: (id: string, nextText: string) => boolean;
    remove?: (id: string) => { item: ComposerQueueItem; index: number } | null;
    restore?: (item: ComposerQueueItem, index?: number) => boolean;
    takeById?: (id: string) => ComposerQueueItem | null;
    clear?: () => ComposerQueueItem[];
  };
  provider?: Record<string, unknown> & {
    type?: string;
    model?: string;
    defaultBuildProviderId?: string;
    roleModels?: {
      build?: string;
      quick?: string;
      planning?: string;
      vision?: string;
    };
    thinkingBudget?: string;
    disableThinking?: boolean;
    reliabilityTier?: string;
    contextBudgetMode?: string;
    customContextWindow?: number | null;
    contextWindow?: number;
    overrideSampling?: boolean;
    temperature?: number;
    topP?: number;
    maxTokens?: number;
    providerConfigs?: Record<
      string,
      { lastCheck?: { ok?: boolean; error?: string } | null }
    >;
    models?: Array<
      | {
          id?: string;
          name?: string;
          providerId?: string;
          providerName?: string;
          contextLength?: number;
          free?: boolean;
          capabilities?: { vision?: boolean; reasoning?: boolean; tools?: boolean };
        }
      | string
    >;
    getAllAvailableModels?: () => Array<{
      id?: string;
      name?: string;
      providerId?: string;
      providerName?: string;
      contextLength?: number;
      free?: boolean;
      capabilities?: { vision?: boolean; reasoning?: boolean; tools?: boolean };
    }>;
    getEffectiveReliabilityTier?: () => string;
    getEffectiveContextBudget?: () => {
      mode?: string;
      effectiveTokens?: number | null;
      label?: string;
    };
    setRoleModel?: (
      role: string,
      modelId: string,
      providerId?: string | null
    ) => void;
    configure?: (opts: Record<string, unknown>) => void;
    testConnection?: () => Promise<{ ok?: boolean; error?: string; models?: number }>;
    testConnectionForProvider?: (
      providerId: string
    ) => Promise<{ ok?: boolean; error?: string; models?: number; ms?: number }>;
    fetchModelsForProvider?: (providerId: string) => Promise<unknown>;
    getAllProviders?: () => Array<Record<string, unknown>>;
    getProviderConfig?: (providerId: string) => Record<string, unknown> | null;
    updateProvider?: (providerId: string, patch: Record<string, unknown>) => unknown;
    activateProvider?: (providerId: string) => void;
    addCustomProvider?: (opts: {
      name: string;
      baseUrl: string;
      apiKey?: string;
      protocol?: string;
    }) => { id: string } | null;
    deleteCustomProvider?: (providerId: string) => boolean;
    addManualModel?: (
      providerId: string,
      opts: { id: string; name?: string; contextLength?: number }
    ) => unknown;
    updateModelSettings?: (
      providerId: string,
      modelId: string,
      patch: {
        name?: string;
        contextLength?: number;
        capabilities?: { vision?: boolean; reasoning?: boolean; tools?: boolean };
      }
    ) => unknown;
    removeModel?: (providerId: string, modelId: string) => boolean;
    isSimulationActive?: (providerId?: string) => boolean;
    setSimulationScenario?: (scenario: string) => void;
    simulationScenario?: string;
    enableSimulationMode?: (providerId?: string) => Promise<unknown>;
    preset?: { isLocal?: boolean; name?: string };
  };
  openAppPromptModal?: (opts: {
    title: string;
    message: string;
    confirmText?: string;
    danger?: boolean;
  }) => Promise<boolean>;
  preview?: {
    currentDevice?: "desktop" | "tablet" | "mobile";
    inspectMode?: boolean;
    selectedElement?: { label?: string } | null;
    toggleInspectMode?: (force?: boolean) => boolean;
    clearSelectedElement?: () => void;
    setDevice?: (device: "desktop" | "tablet" | "mobile") => void;
    refresh?: () => void;
    openInNewTab?: () => void;
  };
  uiLibraryModal?: {
    open?: (a?: unknown, b?: unknown, opts?: Record<string, unknown>) => void;
  };
  sectionSwapModal?: { open?: (opts?: { triggerEl?: HTMLElement | null }) => void };
  settingsView?: {
    open?: (pageId?: string) => void;
    navigate?: (pageId: string) => void;
  };
  _pendingSendNowItem?: ComposerQueueItem | null;
  _editorShellState?: {
    saveState?: { dirtyCount?: number; isSaving?: boolean; saveError?: string; lastSavedAt?: number };
    checkpointsCount?: number;
    diffChangedCount?: number;
    devtoolsProblemCount?: number;
    activeTurn?: { id: string; status: string; label: string } | null;
    diffBaselineOptions?: SelectOptionItem[];
    providerPresets?: Record<
      string,
      {
        name?: string;
        isLocal?: boolean;
        baseUrl?: string;
        requiresKey?: boolean;
        needsKey?: boolean;
        apiKeyUrl?: string;
        logoCode?: string;
        logoUrl?: string;
        logoDarkUrl?: string;
        logoPadded?: boolean;
      }
    >;
  };
  _editorComposerState?: {
    contextBudget?: {
      total?: number;
      limit?: number;
      breakdown?: {
        system?: number;
        history?: number;
        files?: number;
        prompt?: number;
        images?: number;
      };
    };
    connectReadiness?: ConnectBannerReadiness | null;
  };
  closeActivityDrawer?: () => void;
  showHomeView?: () => void;
  openProject?: (id: string) => void;
  openFile?: (path: string, switchTab?: boolean) => void;
  togglePinFile?: (path: string) => void;
  renameProject?: (id: string) => void;
  deleteProject?: (id: string) => void;
  createNewProject?: () => void;
  toggleChatPane?: () => void;
  setMobilePane?: (pane: string) => void;
  openActivityDrawerForTurn?: (turnId: string) => void;
  openCheckpointsModal?: () => void;
  openCommandPalette?: (prefix?: string) => void;
  openSettingsModal?: (triggerEl?: HTMLElement | null, pageId?: string | null) => void;
  openPromptBuilderModal?: (triggerEl?: HTMLElement | null) => void;
  openSystemDrawer?: () => void;
  openProjectMemoryPanel?: () => void;
  triggerAutoFix?: () => void;
  togglePlanMode?: (force?: boolean) => void;
  toggleWebSearchPref?: (enabled: boolean) => void;
  toggleSubAgentsPref?: (enabled: boolean) => void;
  compactChatHistory?: () => boolean;
  sendChatMessage?: (opts?: Record<string, unknown>) => void;
  stopGeneration?: () => void;
  toggleTheme?: () => void;
  exportAsZip?: () => void;
  exportAsHTML?: () => void;
  switchWorkspaceView?: (view: string) => void;
  toggleDevtools?: (force?: boolean) => void;
  showToast?: (msg: string, isError?: boolean) => void;
  openAppPromptModal?: (opts: {
    title: string;
    message: string;
    confirmText?: string;
    danger?: boolean;
  }) => Promise<boolean>;
  showPromiseToast?: (opts: {
    message: string;
    tone?: string;
    actionLabel?: string;
    onAction?: () => void;
  }) => void;
  _ingestFiles?: (files: FileList | File[], target: string) => Promise<void>;
  _enqueueComposerInput?: (text?: string) => unknown;
  _executeSlashCommand?: (cmdId: string) => void;
  _dispatchQueuedItem?: (item: ComposerQueueItem) => void;
  _drainMessageQueueIfReady?: () => void;
  _populateModelSelect?: () => void;
  _syncModelComboboxLabel?: () => void;
  _updateSettingsParamsSummary?: () => void;
  _updateConnectionStatus?: () => void;
  _updateHomeStatusStrip?: () => void;
  _syncComposerConnectCard?: () => void;
  _syncComposerModelEffort?: () => void;
  _updateContextBudgetMeter?: () => void;
  _renderAttachments?: (target: string) => void;
  _renderSkillsIndicator?: () => void;
  _renderSkillsSettingsList?: () => void;
  _renderMessageQueue?: () => void;
  _maybeResumePendingConnectTurn?: () => void;
  _renderDiffView?: () => void;
  _renderDevtoolsContent?: () => void;
  setProjectModelOverride?: (
    modelId: string,
    providerId?: string | null,
    effort?: string | null
  ) => void;
  makeModelGlobalDefault?: (modelId: string, providerId?: string | null) => void;
  fetchModels?: () => Promise<void>;
}

const CONSOLE_FILTER_OPTIONS: SelectOptionItem[] = [
  { value: "all", label: "All levels" },
  { value: "log", label: "Logs" },
  { value: "warn", label: "Warnings" },
  { value: "error", label: "Errors" },
];

function buildShellSnapshot(studio: StudioBridgeLike): EditorShellSnapshot {
  const meta = studio._editorShellState || {};
  const projects = Array.isArray(studio.projectsList) ? studio.projectsList : [];
  const activeProj = projects.find((p) => p.id === studio.activeProjectId) || null;
  const themeAttr = document.documentElement.getAttribute("data-theme");
  const diffOptions =
    Array.isArray(meta.diffBaselineOptions) && meta.diffBaselineOptions.length > 0
      ? meta.diffBaselineOptions
      : [{ value: "latest", label: "Starter Boilerplate" }];

  const rawMobilePane = studio.mobilePane || "chat";
  const currentStageView = studio.stageView || "preview";
  const resolvedMobilePane: EditorShellSnapshot["mobilePane"] =
    rawMobilePane === "chat"
      ? "chat"
      : currentStageView === "files" || currentStageView === "diff"
        ? "files"
        : currentStageView === "inspector"
          ? "inspector"
          : "preview";

  return {
    theme: themeAttr === "dark" ? "dark" : "light",
    activeProjectId: studio.activeProjectId || "",
    activeProjectName: activeProj?.name || "No Project",
    projects,
    saveStatus: deriveSaveStatusSnapshot(meta.saveState || {}),
    chatCollapsed: Boolean(studio.layoutPrefs?.chatCollapsed),
    mobilePane: resolvedMobilePane,
    stageView: currentStageView,
    previewDevice: studio.preview?.currentDevice || "desktop",
    inspectMode: Boolean(studio.preview?.inspectMode),
    diffChangedCount: Number(meta.diffChangedCount || 0),
    checkpointsCount: Number(meta.checkpointsCount || 0),
    devtoolsOpen: Boolean(studio.devtoolsOpen),
    devtoolsProblemCount: Number(meta.devtoolsProblemCount || 0),
    activeTurn: meta.activeTurn || null,
    provider: deriveProviderStatusSnapshot(studio.provider, meta.providerPresets),
    diffBaselineOptions: diffOptions,
    diffBaselineValue: studio.diffBaselineId || diffOptions[0].value,
    consoleFilterValue: studio.consoleFilter || "all",
  };
}

const RELIABILITY_TIER_LABELS: Record<string, string> = {
  low: "Low — Strict Slot Mode",
  medium: "Medium — Hybrid",
  high: "High — Frontier Full Access",
};

const THINKING_DESCRIPTIONS: Record<string, string> = {
  off: "Off — Disable extended reasoning tokens",
  auto: "Auto — Provider default reasoning budget",
  low: "Low — Fast light reasoning (~1k tokens)",
  medium: "Medium — Balanced reasoning (~4k tokens)",
  high: "High — Deep multi-step reasoning (~12k tokens)",
  xhigh: "Max — Maximum reasoning depth (~24k tokens)",
};

function buildCatalogModels(studio: StudioBridgeLike): ModelCatalogItem[] {
  const shellMeta = studio._editorShellState || {};
  const providerSnap = deriveProviderStatusSnapshot(
    studio.provider,
    shellMeta.providerPresets
  );
  const activeProviderId = String(studio.provider?.type || "openrouter");
  const rawAll =
    typeof studio.provider?.getAllAvailableModels === "function"
      ? studio.provider.getAllAvailableModels()
      : [];

  if (Array.isArray(rawAll) && rawAll.length > 0) {
    return rawAll
      .map((m) => ({
        id: String(m?.id || ""),
        name: String(m?.name || m?.id || ""),
        providerId: String(m?.providerId || activeProviderId),
        providerName: String(m?.providerName || providerSnap.providerName),
        contextLength:
          typeof m?.contextLength === "number" ? m.contextLength : undefined,
        free: Boolean(m?.free),
        capabilities: m?.capabilities
          ? {
              vision: Boolean(m.capabilities.vision),
              reasoning: Boolean(m.capabilities.reasoning),
              tools: Boolean(m.capabilities.tools),
            }
          : undefined,
      }))
      .filter((m) => Boolean(m.id));
  }

  const fallbackRaw = Array.isArray(studio.provider?.models)
    ? studio.provider.models
    : [];
  return fallbackRaw
    .map((m) =>
      typeof m === "string"
        ? {
            id: m,
            name: m,
            providerId: activeProviderId,
            providerName: providerSnap.providerName,
          }
        : {
            id: String(m?.id || ""),
            name: String(m?.name || m?.id || ""),
            providerId: String(m?.providerId || activeProviderId),
            providerName: String(m?.providerName || providerSnap.providerName),
            contextLength:
              typeof m?.contextLength === "number" ? m.contextLength : undefined,
            free: Boolean(m?.free),
            capabilities: m?.capabilities
              ? {
                  vision: Boolean(m.capabilities.vision),
                  reasoning: Boolean(m.capabilities.reasoning),
                  tools: Boolean(m.capabilities.tools),
                }
              : undefined,
          }
    )
    .filter((m) => Boolean(m.id));
}

function buildComposerSnapshot(studio: StudioBridgeLike): ComposerSnapshot {
  const shellMeta = studio._editorShellState || {};
  const compMeta = studio._editorComposerState || {};
  const providerSnap = deriveProviderStatusSnapshot(
    studio.provider,
    shellMeta.providerPresets
  );
  const projects = Array.isArray(studio.projectsList) ? studio.projectsList : [];
  const activeProj = projects.find((p) => p.id === studio.activeProjectId) || null;
  const vfs = studio.VFS || {};
  const vfsPaths = Object.keys(vfs).sort();
  const pinnedFiles = (activeProj?.pinnedFiles || []).filter(
    (p) => vfs[p] !== undefined
  );

  const rawSkills = Array.isArray(studio.skillManager?.skills)
    ? studio.skillManager.skills
    : [];
  const skills: ComposerSkillItem[] = rawSkills.map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description,
    enabled: Boolean(s.enabled),
  }));
  const skillsEnabledCount = skills.filter((s) => s.enabled).length;

  const models = buildCatalogModels(studio);
  const providerId = String(studio.provider?.type || "openrouter");
  const activeModelId = String(studio.provider?.model || "");
  const activeEffort = studio.provider?.disableThinking
    ? "off"
    : String(studio.provider?.thinkingBudget || "auto");
  const activeLib = studio.uiLibraryManager?.getActiveLibrary?.();

  const globalDefaultModelId = String(
    studio.provider?.roleModels?.build || activeModelId
  );
  const globalDefaultProviderId = String(
    studio.provider?.defaultBuildProviderId || providerId
  );
  const override = activeProj?.modelOverride;
  const isProjectOverride = Boolean(
    override?.modelId &&
      (override.modelId !== globalDefaultModelId ||
        (override.providerId && override.providerId !== globalDefaultProviderId))
  );

  const lastCheck = studio.provider?.providerConfigs?.[providerId]?.lastCheck;
  const providerError =
    lastCheck && lastCheck.ok === false && lastCheck.error
      ? String(lastCheck.error)
      : "";

  const b = compMeta.contextBudget;
  const context: ComposerContextSnapshot = {
    total: Number(b?.total || 0),
    limit: Number(b?.limit || studio.provider?.contextWindow || 32768),
    breakdown: {
      system: Number(b?.breakdown?.system || 0),
      history: Number(b?.breakdown?.history || 0),
      files: Number(b?.breakdown?.files || 0),
      prompt: Number(b?.breakdown?.prompt || 0),
      images: Number(b?.breakdown?.images || 0),
    },
  };

  const matchingMetaReadiness =
    compMeta.connectReadiness &&
    compMeta.connectReadiness.ready === false &&
    compMeta.connectReadiness.providerName === providerSnap.providerName
      ? compMeta.connectReadiness
      : null;

  const readiness: ConnectBannerReadiness | null = matchingMetaReadiness
    ? {
        ...matchingMetaReadiness,
        requiresKey: matchingMetaReadiness.requiresKey ?? providerSnap.requiresKey,
        apiKeyUrl: matchingMetaReadiness.apiKeyUrl || providerSnap.apiKeyUrl,
      }
    : !providerSnap.ready
      ? {
          ready: false,
          providerName: providerSnap.providerName,
          isLocal: providerSnap.isLocal,
          needsKey: providerSnap.requiresKey,
          requiresKey: providerSnap.requiresKey,
          apiKeyUrl: providerSnap.apiKeyUrl,
          endpointUrl: providerSnap.endpointHost,
          reason:
            providerSnap.detail ||
            (providerSnap.tone === "unreachable" ? "unreachable" : "missing-key"),
        }
      : null;

  return {
    isGenerating: Boolean(studio.isGenerating),
    planMode: Boolean(studio.agentPrefs?.planMode),
    providerReady: providerSnap.ready,
    connectReadiness: providerSnap.ready ? null : readiness,
    providerId,
    providerName: providerSnap.providerName,
    providerError,
    activeModelId,
    activeModelLabel: (() => {
      const matched = models.find(
        (m) => m.id === activeModelId && m.providerId === providerId
      ) || models.find((m) => m.id === activeModelId);
      const displayLabel = matched?.name || activeModelId;
      return formatComposerModelLabel(displayLabel, providerSnap.providerName);
    })(),
    globalDefaultModelId,
    globalDefaultProviderId,
    isProjectOverride,
    recentModelKeys: loadRecentModelKeys(),
    activeEffort,
    models,
    pinnedFiles,
    vfsPaths,
    selectedElementLabel: String(studio.preview?.selectedElement?.label || ""),
    imageAttachments: Array.isArray(studio.wsAttachments)
      ? studio.wsAttachments.map((img) => ({ ...img }))
      : [],
    componentAttachments: Array.isArray(studio.wsComponentAttachments)
      ? studio.wsComponentAttachments.map((comp) => ({ ...comp }))
      : [],
    skills,
    skillsEnabledCount,
    skillsTotalCount: skills.length,
    activeLibraryName: activeLib?.name || "Off",
    webSearch: Boolean(studio.agentPrefs?.webSearch),
    subAgents: Boolean(studio.agentPrefs?.subAgents),
    context,
    queue: Array.isArray(studio.messageQueue?.list?.())
      ? studio.messageQueue!.list!()
      : [],
    canCompactHistory:
      Array.isArray(studio.conversationHistory) &&
      studio.conversationHistory.length > 4,
  };
}

function buildDefaultModelsSnapshot(
  studio: StudioBridgeLike
): DefaultModelsSnapshot {
  const shellMeta = studio._editorShellState || {};
  const providerSnap = deriveProviderStatusSnapshot(
    studio.provider,
    shellMeta.providerPresets
  );
  const p = studio.provider;
  const roles = p?.roleModels || {};
  const activeProviderId = String(p?.defaultBuildProviderId || p?.type || "openrouter");
  const effectiveTier =
    typeof p?.getEffectiveReliabilityTier === "function"
      ? p.getEffectiveReliabilityTier()
      : "low";
  const thinkingLevel = p?.disableThinking
    ? "off"
    : String(p?.thinkingBudget || "auto");
  const ctxBudget =
    typeof p?.getEffectiveContextBudget === "function"
      ? p.getEffectiveContextBudget()
      : { mode: "auto", effectiveTokens: null, label: "Auto (Model native)" };

  return {
    models: buildCatalogModels(studio),
    recentKeys: loadRecentModelKeys(),
    activeProviderId,
    activeProviderName: providerSnap.providerName,
    roles: {
      build: String(roles.build || p?.model || ""),
      quick: String(roles.quick || ""),
      planning: String(roles.planning || ""),
      vision: String(roles.vision || ""),
    },
    reliabilityTier: String(p?.reliabilityTier || "auto"),
    inferredTierLabel:
      RELIABILITY_TIER_LABELS[effectiveTier] || "Low — Strict Slot Mode",
    thinkingLevel,
    thinkingDescription:
      THINKING_DESCRIPTIONS[thinkingLevel] || THINKING_DESCRIPTIONS.auto,
    disableThinking: Boolean(p?.disableThinking),
    contextBudgetMode: String(p?.contextBudgetMode || "auto"),
    contextBudgetLabel: String(ctxBudget?.label || "Auto (Model native)"),
    customContextWindow: Number(
      p?.customContextWindow ||
        ctxBudget?.effectiveTokens ||
        p?.contextWindow ||
        32768
    ),
    overrideSampling: Boolean(p?.overrideSampling),
    temperature: typeof p?.temperature === "number" ? p.temperature : 0.7,
    topP: typeof p?.topP === "number" ? p.topP : 0.95,
    maxTokens: Number(p?.maxTokens || 16384),
  };
}

function resolveEndpointUrl(
  baseUrl: string,
  protocol: ProviderProtocolId,
  kind: "chat" | "models",
  customEndpoint = ""
): string {
  const cleanBase = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (!cleanBase) return "";
  if (protocol === "ollama") {
    const rootBase = cleanBase.replace(/\/v1$/i, "");
    return kind === "models"
      ? `${rootBase}/api/tags`
      : `${rootBase}/v1/chat/completions`;
  }
  if (protocol === "anthropic-messages") {
    const withV1 = /\/v\d+(?:beta\d*)?$/i.test(cleanBase)
      ? cleanBase
      : `${cleanBase}/v1`;
    return kind === "models" ? `${withV1}/models` : `${withV1}/messages`;
  }
  if (protocol === "openai-responses") {
    const withV1 = /\/v\d+(?:beta\d*)?$/i.test(cleanBase)
      ? cleanBase
      : `${cleanBase}/v1`;
    return kind === "models" ? `${withV1}/models` : `${withV1}/responses`;
  }
  if (customEndpoint) {
    if (/\/v\d+$/i.test(cleanBase) && /^\/v\d+\//i.test(customEndpoint)) {
      return `${cleanBase}${customEndpoint.replace(/^\/v\d+/i, "")}`;
    }
    return `${cleanBase}${customEndpoint}`;
  }
  return kind === "models"
    ? `${cleanBase}/models`
    : `${cleanBase}/chat/completions`;
}

function isLocalOrPrivateEndpoint(urlStr: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(
    String(urlStr || "").trim()
  );
}

function isCloudOrigin(): boolean {
  if (typeof location === "undefined") return false;
  if (!location.protocol.startsWith("http")) return false;
  return !/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/i.test(
    location.hostname || ""
  );
}

function buildModelProviderSnapshot(
  studio: StudioBridgeLike,
  selectedProviderId: string,
  checkingProviderId: string | null,
  syncingProviderId: string | null
): ModelProviderSnapshot {
  const rawList =
    typeof studio.provider?.getAllProviders === "function"
      ? studio.provider.getAllProviders()
      : [];
  const cloudOrigin = isCloudOrigin();

  const providers: ProviderConfigItem[] = rawList.map((raw) => {
    const id = String(raw.id || "");
    const name = String(raw.name || id);
    const rawGroup = String(raw.group || (raw.isLocal ? "local" : "cloud"));
    const group: ProviderGroupId =
      rawGroup === "local" || rawGroup === "cloud" || rawGroup === "gateway"
        ? rawGroup
        : "gateway";
    const rawProto = String(raw.protocol || "openai-chat");
    const protocol: ProviderProtocolId =
      rawProto === "anthropic-messages" ||
      rawProto === "openai-responses" ||
      rawProto === "ollama"
        ? rawProto
        : "openai-chat";
    const supportedProtocols = (
      Array.isArray(raw.supportedProtocols)
        ? raw.supportedProtocols
        : [protocol]
    ).filter(
      (p): p is ProviderProtocolId =>
        p === "openai-chat" ||
        p === "anthropic-messages" ||
        p === "openai-responses" ||
        p === "ollama"
    );
    const rawProxy = String(raw.useProxy || "auto");
    const useProxy: ProxyMode =
      rawProxy === "always" || rawProxy === "direct" ? rawProxy : "auto";
    const effectiveBaseUrl = String(
      raw.effectiveBaseUrl || raw.baseUrl || raw.defaultBaseUrl || ""
    );
    const apiKey = String(raw.apiKey || "");
    const isSimulation =
      typeof studio.provider?.isSimulationActive === "function"
        ? Boolean(studio.provider.isSimulationActive(id))
        : apiKey.trim().toLowerCase() === "wf-sim-local";

    const rawModels = Array.isArray(raw.models) ? raw.models : [];
    const models = rawModels
      .map((m: Record<string, unknown>) => {
        const caps = (m.capabilities || {}) as Record<string, unknown>;
        return {
          id: String(m.id || ""),
          name: String(m.name || m.id || ""),
          contextLength:
            typeof m.contextLength === "number" ? m.contextLength : undefined,
          free: Boolean(m.free),
          manual: Boolean(m.manual),
          simulated: Boolean(m.simulated),
          capabilities: {
            vision: Boolean(caps.vision),
            reasoning: Boolean(caps.reasoning),
            tools: Boolean(caps.tools),
          },
        };
      })
      .filter((m) => Boolean(m.id));

    const endpointPresets = Array.isArray(raw.endpointPresets)
      ? (raw.endpointPresets as Array<Record<string, unknown>>)
          .map((ep) => ({
            label: String(ep.label || ep.url || ""),
            url: String(ep.url || ""),
          }))
          .filter((ep) => Boolean(ep.url))
      : [];

    const lastCheckRaw = raw.lastCheck as Record<string, unknown> | null;
    const lastCheck = lastCheckRaw
      ? {
          ok: Boolean(lastCheckRaw.ok),
          ms:
            typeof lastCheckRaw.latencyMs === "number"
              ? lastCheckRaw.latencyMs
              : typeof lastCheckRaw.ms === "number"
                ? lastCheckRaw.ms
                : undefined,
          models:
            typeof lastCheckRaw.models === "number"
              ? lastCheckRaw.models
              : undefined,
          error:
            typeof lastCheckRaw.error === "string"
              ? lastCheckRaw.error
              : undefined,
        }
      : null;

    return {
      id,
      name,
      group,
      enabled: Boolean(raw.enabled),
      configured: Boolean(raw.configured),
      custom: Boolean(raw.custom),
      isLocal: Boolean(raw.isLocal),
      requiresKey: Boolean(raw.requiresKey),
      apiKey,
      isSimulation,
      baseUrl: String(raw.baseUrl || ""),
      defaultBaseUrl: String(raw.defaultBaseUrl || ""),
      effectiveBaseUrl,
      resolvedChatUrl: resolveEndpointUrl(
        effectiveBaseUrl,
        protocol,
        "chat",
        typeof raw.chatEndpoint === "string" ? raw.chatEndpoint : ""
      ),
      resolvedModelsUrl: resolveEndpointUrl(
        effectiveBaseUrl,
        protocol,
        "models",
        typeof raw.modelsEndpoint === "string" ? raw.modelsEndpoint : ""
      ),
      protocol,
      supportedProtocols:
        supportedProtocols.length > 0 ? supportedProtocols : [protocol],
      useProxy,
      placeholder: String(raw.placeholder || ""),
      apiKeyUrl: String(raw.apiKeyUrl || ""),
      docsUrl: String(raw.docsUrl || ""),
      logoCode: String(raw.logoCode || name.slice(0, 2).toUpperCase()),
      logoUrl: String(raw.logoUrl || ""),
      logoDarkUrl: String(raw.logoDarkUrl || ""),
      logoPadded: Boolean(raw.logoPadded),
      hint: String(raw.hint || ""),
      endpointPresets,
      lastCheck,
      models,
      showCloudPreviewHint:
        id === "strata" &&
        !isSimulation &&
        cloudOrigin &&
        isLocalOrPrivateEndpoint(effectiveBaseUrl),
    };
  });

  const resolvedSelected = providers.some((p) => p.id === selectedProviderId)
    ? selectedProviderId
    : String(studio.provider?.type || providers[0]?.id || "strata");

  return {
    providers,
    selectedProviderId: resolvedSelected,
    activeProviderId: String(studio.provider?.type || "strata"),
    simulationScenario: String(studio.provider?.simulationScenario || "clean"),
    checkingProviderId,
    syncingProviderId,
  };
}

type ShellListener = (snapshot: EditorShellSnapshot) => void;
type ComposerListener = (snapshot: ComposerSnapshot) => void;
type DefaultModelsListener = (snapshot: DefaultModelsSnapshot) => void;
type ModelProviderListener = (snapshot: ModelProviderSnapshot) => void;
type MenuRequestListener = (req: ComposerMenuRequest) => void;

class EditorShellController {
  private studio: StudioBridgeLike | null = null;
  private listeners = new Set<ShellListener>();
  private composerListeners = new Set<ComposerListener>();
  private defaultModelsListeners = new Set<DefaultModelsListener>();
  private modelProviderListeners = new Set<ModelProviderListener>();
  private menuRequestListeners = new Set<MenuRequestListener>();
  private menuRequestSeq = 0;
  private roots: Root[] = [];
  private emptyStateRoot: Root | null = null;
  private emptyStateHost: Element | null = null;
  private connectBannerRoot: Root | null = null;
  private connectBannerHost: Element | null = null;
  private pinnedFilesRoot: Root | null = null;
  private pinnedFilesHost: Element | null = null;
  private defaultModelsRoot: Root | null = null;
  private defaultModelsHost: Element | null = null;
  private modelProviderRoot: Root | null = null;
  private modelProviderHost: Element | null = null;
  private selectedModelProviderId = "strata";
  private checkingProviderId: string | null = null;
  private syncingProviderId: string | null = null;
  private onSelectModelProviderCb: ((providerId: string) => void) | null = null;
  private turnActivityRoots = new Map<string, { host: Element; root: Root }>();
  private lookSelectRoots = new Map<string, { host: Element; root: Root }>();
  private toolApprovalRoot: Root | null = null;
  private toolApprovalHost: Element | null = null;
  private askUserRoot: Root | null = null;
  private askUserHost: Element | null = null;
  private mounted = false;

  mount(studio: StudioBridgeLike) {
    this.studio = studio;
    if (this.mounted) {
      this.sync();
      return;
    }

    const topbarHost = document.getElementById("wsTopBarRoot");
    const stageHost = document.getElementById("wsStageToolbarRoot");
    const composerHost = document.getElementById("wsComposerDock");
    const diffBaselineHost = document.getElementById("diffBaselineSelectRoot");
    const devtoolsFilterHost = document.getElementById("devtoolsConsoleFilters");

    const subscribeShell = (fn: ShellListener) => {
      this.listeners.add(fn);
      return () => {
        this.listeners.delete(fn);
      };
    };

    const subscribeComposer = (fn: ComposerListener) => {
      this.composerListeners.add(fn);
      return () => {
        this.composerListeners.delete(fn);
      };
    };

    const subscribeMenuRequest = (fn: MenuRequestListener) => {
      this.menuRequestListeners.add(fn);
      return () => {
        this.menuRequestListeners.delete(fn);
      };
    };

    const getShellSnapshot = () => buildShellSnapshot(this.studio || studio);
    const getComposerSnapshot = () => buildComposerSnapshot(this.studio || studio);

    const handleEnableSimulation = async () => {
      const targetId = studio.provider?.preset?.isLocal
        ? String(studio.provider?.type || "strata")
        : "strata";
      await studio.provider?.enableSimulationMode?.(targetId);
      studio._populateModelSelect?.();
      studio._updateConnectionStatus?.();
      studio._updateHomeStatusStrip?.();
      studio._syncComposerConnectCard?.();
      studio._updateContextBudgetMeter?.();
      studio._maybeResumePendingConnectTurn?.();
      studio.showPromiseToast?.({
        message: "Local LLM Simulation Key active (wf-sim-local)",
        tone: "success",
      });
      this.sync();
    };

    const topBarActions: EditorTopBarActions = {
      onBackHome: () => {
        studio.closeActivityDrawer?.();
        studio.showHomeView?.();
      },
      onSelectProject: (id) => {
        studio.openProject?.(id);
        this.sync();
      },
      onRenameProject: (id) => studio.renameProject?.(id),
      onDeleteProject: (id) => studio.deleteProject?.(id),
      onNewProject: () => studio.createNewProject?.(),
      onToggleChatPane: () => {
        studio.toggleChatPane?.();
        this.sync();
      },
      onSelectMobilePane: (pane) => {
        studio.setMobilePane?.(pane);
        this.sync();
      },
      onOpenStatusTurn: (turnId) => {
        if (turnId) {
          studio.openActivityDrawerForTurn?.(turnId);
        } else {
          studio.switchWorkspaceView?.("inspector");
        }
        this.sync();
      },
      onRetryProvider: async () => {
        if (typeof studio.provider?.testConnection === "function") {
          const res = await studio.provider.testConnection();
          studio._populateModelSelect?.();
          studio._updateConnectionStatus?.();
          studio._updateHomeStatusStrip?.();
          studio._syncComposerConnectCard?.();
          studio._updateContextBudgetMeter?.();
          if (res?.ok) {
            studio._maybeResumePendingConnectTurn?.();
            studio.showPromiseToast?.({
              message: `Connected (${res.models ?? 0} models)`,
              tone: "success",
            });
          } else if (res?.error) {
            studio.showToast?.(res.error, true);
          }
        }
        this.sync();
      },
      onManageProviders: () => studio.openSettingsModal?.(null, "models"),
      onEnableSimulation: handleEnableSimulation,
      onOpenUiLibrary: () => studio.uiLibraryModal?.open?.(),
      onOpenCheckpoints: () => studio.openCheckpointsModal?.(),
      onOpenCommandPalette: () => studio.openCommandPalette?.(""),
      onOpenSettings: () => studio.openSettingsModal?.(),
      onToggleTheme: () => {
        studio.toggleTheme?.();
        this.sync();
      },
      onExportZip: () => studio.exportAsZip?.(),
    };

    const stageActions: StageToolbarActions = {
      onSelectStageView: (view) => {
        studio.switchWorkspaceView?.(view);
        this.sync();
      },
      onToggleInspect: () => {
        const active = studio.preview?.toggleInspectMode?.();
        studio.showToast?.(
          active
            ? "Inspect mode active — click an element in preview to edit or swap"
            : "Inspect mode off"
        );
        this.sync();
      },
      onSelectDevice: (device) => {
        studio.preview?.setDevice?.(device);
        this.sync();
      },
      onRefreshPreview: () => studio.preview?.refresh?.(),
      onOpenNewTabPreview: () => studio.preview?.openInNewTab?.(),
      onOpenSwapSection: (triggerEl) => studio.sectionSwapModal?.open?.({ triggerEl }),
      onToggleDevtools: () => {
        studio.toggleDevtools?.();
        this.sync();
      },
      onExportHtml: () => studio.exportAsHTML?.(),
    };

    const composerActions: EditorComposerActions = {
      onSend: () => {
        studio.sendChatMessage?.();
        this.sync();
      },
      onQueue: () => {
        studio._enqueueComposerInput?.();
        this.sync();
      },
      onStop: () => {
        studio.stopGeneration?.();
        this.sync();
      },
      onInputChanged: () => {
        studio._updateContextBudgetMeter?.();
      },
      onExecuteSlashCommand: (cmdId) => {
        studio._executeSlashCommand?.(cmdId);
        this.sync();
      },
      onAttachFiles: (files) => {
        void studio._ingestFiles?.(files, "ws");
      },
      onRemoveImageAttachment: (id) => {
        const list = studio.wsAttachments;
        if (Array.isArray(list)) {
          const idx = list.findIndex((item) => item.id === id);
          if (idx >= 0) list.splice(idx, 1);
        }
        studio._renderAttachments?.("ws");
        studio._updateContextBudgetMeter?.();
        this.sync();
      },
      onRemoveComponentAttachment: (id) => {
        const list = studio.wsComponentAttachments;
        if (Array.isArray(list)) {
          const idx = list.findIndex((item) => item.id === id);
          if (idx >= 0) list.splice(idx, 1);
        }
        studio._renderAttachments?.("ws");
        studio._updateContextBudgetMeter?.();
        this.sync();
      },
      onOpenPinnedFile: (path) => studio.openFile?.(path, true),
      onTogglePinFile: (path) => {
        studio.togglePinFile?.(path);
        this.sync();
      },
      onClearSelectedElement: () => {
        studio.preview?.clearSelectedElement?.();
        this.sync();
      },
      onOpenUiLibrary: () =>
        studio.uiLibraryModal?.open?.(null, null, {
          mode: "attach-chat",
          chatTarget: "ws",
        }),
      onOpenPromptBuilder: (triggerEl) =>
        studio.openPromptBuilderModal?.(triggerEl),
      onToggleSkill: (skillId) => {
        studio.skillManager?.toggle?.(skillId);
        studio._renderSkillsIndicator?.();
        studio._renderSkillsSettingsList?.();
        studio._updateContextBudgetMeter?.();
        this.sync();
      },
      onOpenSystemInstructions: () => studio.openSystemDrawer?.(),
      onToggleWebSearch: (enabled) => {
        studio.toggleWebSearchPref?.(enabled);
        this.sync();
      },
      onToggleSubAgents: (enabled) => {
        studio.toggleSubAgentsPref?.(enabled);
        this.sync();
      },
      onOpenProjectMemory: () => studio.openProjectMemoryPanel?.(),
      onVerifyFix: () => studio.triggerAutoFix?.(),
      onSelectModel: (modelId, providerId) => {
        recordRecentModelKey(providerId, modelId);
        if (typeof studio.setProjectModelOverride === "function") {
          studio.setProjectModelOverride(modelId, providerId);
        } else {
          studio.provider?.configure?.({ model: modelId });
        }
        this.sync();
      },
      onMakeDefaultModel: (modelId, providerId) => {
        recordRecentModelKey(providerId, modelId);
        if (typeof studio.makeModelGlobalDefault === "function") {
          studio.makeModelGlobalDefault(modelId, providerId);
        } else {
          studio.provider?.setRoleModel?.("build", modelId, providerId);
        }
        this.sync();
      },
      onSelectEffort: (effort) => {
        const projects = Array.isArray(studio.projectsList)
          ? studio.projectsList
          : [];
        const activeProj = projects.find(
          (p) => p.id === studio.activeProjectId
        );
        if (activeProj?.modelOverride?.modelId && typeof studio.setProjectModelOverride === "function") {
          studio.setProjectModelOverride(
            activeProj.modelOverride.modelId,
            activeProj.modelOverride.providerId || studio.provider?.type,
            effort
          );
        } else {
          studio.provider?.configure?.({
            thinkingBudget: effort,
            disableThinking: effort === "off",
          });
          studio._syncComposerModelEffort?.();
          studio._updateSettingsParamsSummary?.();
        }
        studio.showPromiseToast?.({
          message: `Thinking effort set to ${effort.toUpperCase()}`,
          tone: "info",
        });
        this.sync();
      },
      onSyncModels: async () => {
        if (typeof studio.fetchModels === "function") {
          await studio.fetchModels();
        } else if (typeof studio.provider?.testConnection === "function") {
          await studio.provider.testConnection();
        }
        this.sync();
      },
      onManageProviders: () => {
        if (studio.settingsView?.open) {
          studio.settingsView.open("model-provider");
        } else {
          studio.openSettingsModal?.(null, "models");
        }
      },
      onSelectMode: (mode) => {
        const wantPlan = mode === "plan";
        if (Boolean(studio.agentPrefs?.planMode) !== wantPlan) {
          studio.togglePlanMode?.(wantPlan);
        }
        this.sync();
      },
      onCompactHistory: () => {
        studio.compactChatHistory?.();
        this.sync();
      },
      onConnectPrimary: async () => {
        const snap = getComposerSnapshot();
        const readiness = snap.connectReadiness;
        if (readiness?.isLocal && typeof studio.provider?.testConnection === "function") {
          const res = await studio.provider.testConnection();
          if (res?.ok) {
            studio._populateModelSelect?.();
            studio._updateConnectionStatus?.();
            studio._updateHomeStatusStrip?.();
            studio._syncComposerConnectCard?.();
            studio._updateContextBudgetMeter?.();
            studio._maybeResumePendingConnectTurn?.();
            studio.showPromiseToast?.({
              message: `Connected to ${readiness.providerName}`,
              tone: "success",
            });
            this.sync();
            return;
          }
        }
        studio.openSettingsModal?.(null, "models");
      },
      onConnectSimulate: handleEnableSimulation,
      onQueueReorder: (orderedIds) => {
        studio.messageQueue?.reorder?.(orderedIds);
        studio._renderMessageQueue?.();
        this.sync();
      },
      onQueueEdit: (id, nextText) => {
        studio.messageQueue?.update?.(id, nextText);
        studio._renderMessageQueue?.();
        this.sync();
      },
      onQueueSendNow: (id) => {
        const taken = studio.messageQueue?.takeById?.(id);
        studio._renderMessageQueue?.();
        this.sync();
        if (!taken) return;
        if (studio.isGenerating) {
          studio._pendingSendNowItem = taken;
          studio.stopGeneration?.();
          setTimeout(() => studio._drainMessageQueueIfReady?.(), 120);
        } else {
          studio._dispatchQueuedItem?.(taken);
        }
      },
      onQueueRemove: (id) => {
        const removed = studio.messageQueue?.remove?.(id);
        studio._renderMessageQueue?.();
        this.sync();
        if (removed) {
          studio.showPromiseToast?.({
            message: "Removed queued message",
            tone: "info",
            actionLabel: "Undo",
            onAction: () => {
              studio.messageQueue?.restore?.(removed.item, removed.index);
              studio._renderMessageQueue?.();
              this.sync();
            },
          });
        }
      },
      onQueueClearAll: () => {
        const snapshot = studio.messageQueue?.clear?.() || [];
        studio._renderMessageQueue?.();
        this.sync();
        if (snapshot.length) {
          studio.showPromiseToast?.({
            message: `Cleared ${snapshot.length} queued message${snapshot.length === 1 ? "" : "s"}`,
            tone: "info",
            actionLabel: "Undo",
            onAction: () => {
              snapshot.forEach((it) => studio.messageQueue?.restore?.(it));
              studio._renderMessageQueue?.();
              this.sync();
            },
          });
        }
      },
    };

    function useShellSnapshot() {
      const [snap, setSnap] = useState<EditorShellSnapshot>(getShellSnapshot);
      useEffect(() => subscribeShell(setSnap), []);
      return snap;
    }

    function useComposerSnapshot() {
      const [snap, setSnap] = useState<ComposerSnapshot>(getComposerSnapshot);
      useEffect(() => subscribeComposer(setSnap), []);
      return snap;
    }

    function TopBarIsland() {
      const snap = useShellSnapshot();
      return (
        <IslandErrorBoundary compact name="Top bar" onReset={() => controller.sync()}>
          <StudioMotionConfig>
            <EditorTopBar actions={topBarActions} snapshot={snap} />
          </StudioMotionConfig>
        </IslandErrorBoundary>
      );
    }

    function StageToolbarIsland() {
      const snap = useShellSnapshot();
      return (
        <IslandErrorBoundary compact name="Stage toolbar" onReset={() => controller.sync()}>
          <StudioMotionConfig>
            <StageToolbar actions={stageActions} snapshot={snap} />
          </StudioMotionConfig>
        </IslandErrorBoundary>
      );
    }

    function EditorComposerIsland() {
      const snap = useComposerSnapshot();
      const [menuRequest, setMenuRequest] = useState<ComposerMenuRequest | null>(null);
      useEffect(() => subscribeMenuRequest(setMenuRequest), []);
      return (
        <IslandErrorBoundary name="Workspace composer" onReset={() => controller.sync()}>
          <StudioMotionConfig>
            <EditorComposer
              actions={composerActions}
              menuRequest={menuRequest}
              snapshot={snap}
            />
          </StudioMotionConfig>
        </IslandErrorBoundary>
      );
    }

    function DiffBaselineIsland() {
      const snap = useShellSnapshot();
      return (
        <IslandErrorBoundary compact name="Diff baseline" onReset={() => controller.sync()}>
          <StudioMotionConfig>
            <LookSelectPopover
              ariaLabel="Diff baseline"
              id="diffBaselineSelect"
              onChange={(val) => {
                studio.diffBaselineId = val;
                studio._renderDiffView?.();
                controller.sync();
              }}
              options={snap.diffBaselineOptions}
              prefixLabel="Baseline"
              value={snap.diffBaselineValue}
              widthClass="w-64"
            />
          </StudioMotionConfig>
        </IslandErrorBoundary>
      );
    }

    function DevtoolsConsoleFilterIsland() {
      const snap = useShellSnapshot();
      return (
        <IslandErrorBoundary compact name="Console filter" onReset={() => controller.sync()}>
          <StudioMotionConfig>
            <LookSelectPopover
              align="right"
              ariaLabel="Filter console level"
              direction="up"
              id="devtoolsConsoleLevel"
              onChange={(val) => {
                studio.consoleFilter = val;
                studio._renderDevtoolsContent?.();
                controller.sync();
              }}
              options={CONSOLE_FILTER_OPTIONS}
              value={snap.consoleFilterValue}
              widthClass="w-40"
            />
          </StudioMotionConfig>
        </IslandErrorBoundary>
      );
    }

    if (topbarHost) {
      const r = createRoot(topbarHost);
      r.render(<TopBarIsland />);
      this.roots.push(r);
    }

    if (stageHost) {
      const r = createRoot(stageHost);
      r.render(<StageToolbarIsland />);
      this.roots.push(r);
    }

    if (composerHost) {
      const r = createRoot(composerHost);
      r.render(<EditorComposerIsland />);
      this.roots.push(r);
    }

    if (diffBaselineHost) {
      const r = createRoot(diffBaselineHost);
      r.render(<DiffBaselineIsland />);
      this.roots.push(r);
    }

    if (devtoolsFilterHost) {
      devtoolsFilterHost.innerHTML = "";
      devtoolsFilterHost.classList.add("wf-kokonut-root");
      const r = createRoot(devtoolsFilterHost);
      r.render(<DevtoolsConsoleFilterIsland />);
      this.roots.push(r);
    }

    this.mounted = true;
    this.sync();
  }

  openComposerMenu(menu: "add" | "add-skills" | "model") {
    this.menuRequestSeq += 1;
    const req: ComposerMenuRequest = { menu, nonce: this.menuRequestSeq };
    for (const fn of this.menuRequestListeners) {
      fn(req);
    }
  }

  mountChatEmptyState(
    host: Element | null,
    props: {
      projectName: string;
      summary: string;
      starters: StarterSuggestionItem[];
      onPickStarter: (starter: StarterSuggestionItem) => void;
    }
  ) {
    if (!host) return;
    host.classList.add("wf-kokonut-root");
    if (this.emptyStateHost !== host) {
      try {
        this.emptyStateRoot?.unmount();
      } catch {
        // previous host already removed from DOM
      }
      this.emptyStateHost = host;
      this.emptyStateRoot = createRoot(host);
    }
    this.emptyStateRoot?.render(
      <StudioMotionConfig>
        <ChatEmptyState
          onPickStarter={props.onPickStarter}
          projectName={props.projectName}
          starters={props.starters}
          summary={props.summary}
        />
      </StudioMotionConfig>
    );
  }

  unmountChatEmptyState() {
    if (this.emptyStateRoot) {
      try {
        this.emptyStateRoot.unmount();
      } catch {
        // ignore if already removed
      }
      this.emptyStateRoot = null;
      this.emptyStateHost = null;
    }
  }

  mountConnectBanner(
    host: Element | null,
    props: {
      readiness: ConnectBannerReadiness;
      onPrimaryAction: () => Promise<void> | void;
      onSimulate: () => Promise<void> | void;
    }
  ) {
    if (!host) return;
    host.classList.add("wf-kokonut-root");
    if (this.connectBannerHost !== host) {
      try {
        this.connectBannerRoot?.unmount();
      } catch {
        // ignore
      }
      this.connectBannerHost = host;
      this.connectBannerRoot = createRoot(host);
    }
    this.connectBannerRoot?.render(
      <StudioMotionConfig>
        <ComposerConnectBanner
          onPrimaryAction={props.onPrimaryAction}
          onSimulate={props.onSimulate}
          readiness={props.readiness}
        />
      </StudioMotionConfig>
    );
  }

  unmountConnectBanner() {
    if (this.connectBannerRoot) {
      try {
        this.connectBannerRoot.unmount();
      } catch {
        // ignore
      }
      this.connectBannerRoot = null;
      this.connectBannerHost = null;
    }
  }

  mountPinnedFiles(
    host: Element | null,
    props: {
      files: string[];
      onOpenFile: (path: string) => void;
      onUnpinFile: (path: string) => void;
    }
  ) {
    if (!host) return;
    host.classList.add("wf-kokonut-root");
    if (this.pinnedFilesHost !== host) {
      try {
        this.pinnedFilesRoot?.unmount();
      } catch {
        // ignore
      }
      this.pinnedFilesHost = host;
      this.pinnedFilesRoot = createRoot(host);
    }
    this.pinnedFilesRoot?.render(
      <StudioMotionConfig>
        <PinnedFilesChips
          files={props.files}
          onOpenFile={props.onOpenFile}
          onUnpinFile={props.onUnpinFile}
        />
      </StudioMotionConfig>
    );
  }

  unmountPinnedFiles() {
    if (this.pinnedFilesRoot) {
      try {
        this.pinnedFilesRoot.unmount();
      } catch {
        // ignore
      }
      this.pinnedFilesRoot = null;
      this.pinnedFilesHost = null;
    }
  }

  mountDefaultModelsPage(host: Element | null, studioRef?: StudioBridgeLike) {
    if (!host) return;
    if (studioRef && !this.studio) {
      this.studio = studioRef;
    }
    const studio = this.studio || studioRef;
    if (!studio) return;

    host.classList.add("wf-kokonut-root");
    if (this.defaultModelsHost !== host) {
      try {
        this.defaultModelsRoot?.unmount();
      } catch {
        // ignore if already removed
      }
      this.defaultModelsHost = host;
      this.defaultModelsRoot = createRoot(host);
    }

    const subscribeDefaultModels = (fn: DefaultModelsListener) => {
      this.defaultModelsListeners.add(fn);
      return () => {
        this.defaultModelsListeners.delete(fn);
      };
    };

    const getSnapshot = () => buildDefaultModelsSnapshot(this.studio || studio);

    const actions: DefaultModelsActions = {
      onSelectRoleModel: (role, modelId, providerId) => {
        recordRecentModelKey(providerId, modelId);
        studio.provider?.setRoleModel?.(role, modelId, providerId);
        studio._updateHomeStatusStrip?.();
        studio._updateContextBudgetMeter?.();
        studio._syncComposerModelEffort?.();
        this.sync();
      },
      onClearRoleModel: (role) => {
        studio.provider?.setRoleModel?.(role, "", null);
        studio._updateHomeStatusStrip?.();
        studio._updateContextBudgetMeter?.();
        this.sync();
      },
      onSyncModels: async () => {
        if (typeof studio.fetchModels === "function") {
          await studio.fetchModels();
        } else if (typeof studio.provider?.testConnection === "function") {
          await studio.provider.testConnection();
        }
        this.sync();
      },
      onEnableSimulation: async () => {
        const targetId = studio.provider?.preset?.isLocal
          ? String(studio.provider?.type || "strata")
          : "strata";
        await studio.provider?.enableSimulationMode?.(targetId);
        studio._populateModelSelect?.();
        studio._updateConnectionStatus?.();
        studio._updateHomeStatusStrip?.();
        studio._syncComposerConnectCard?.();
        studio._updateContextBudgetMeter?.();
        studio.showPromiseToast?.({
          message: "Local LLM Simulation Key active (wf-sim-local)",
          tone: "success",
        });
        this.sync();
      },
      onManageProviders: () => {
        if (studio.settingsView?.navigate) {
          studio.settingsView.navigate("model-provider");
        } else {
          studio.openSettingsModal?.(null, "models");
        }
      },
      onSelectReliabilityTier: (tier) => {
        studio.provider?.configure?.({ reliabilityTier: tier || "auto" });
        this.sync();
      },
      onSelectThinkingLevel: (level) => {
        studio.provider?.configure?.({
          thinkingBudget: level,
          disableThinking: level === "off",
        });
        studio._syncComposerModelEffort?.();
        this.sync();
      },
      onToggleDisableThinking: (disabled) => {
        studio.provider?.configure?.({
          disableThinking: disabled,
          thinkingBudget: disabled
            ? "off"
            : studio.provider?.thinkingBudget === "off"
              ? "auto"
              : studio.provider?.thinkingBudget,
        });
        studio._syncComposerModelEffort?.();
        this.sync();
      },
      onSelectContextPreset: (mode, tokens) => {
        if (mode === "auto") {
          studio.provider?.configure?.({
            contextBudgetMode: "auto",
            customContextWindow: null,
          });
        } else if (mode === "custom") {
          const seed =
            studio.provider?.customContextWindow ||
            studio.provider?.contextWindow ||
            65536;
          studio.provider?.configure?.({
            contextBudgetMode: "custom",
            customContextWindow: seed,
          });
        } else if (typeof tokens === "number" && tokens >= 2048) {
          studio.provider?.configure?.({
            contextBudgetMode: "preset",
            customContextWindow: tokens,
            contextWindow: tokens,
          });
        }
        studio._updateContextBudgetMeter?.();
        studio._updateHomeStatusStrip?.();
        this.sync();
      },
      onChangeCustomContext: (tokens) => {
        studio.provider?.configure?.({
          contextBudgetMode: "custom",
          customContextWindow: tokens,
          contextWindow: tokens,
        });
        studio._updateContextBudgetMeter?.();
        studio._updateHomeStatusStrip?.();
        this.sync();
      },
      onToggleOverrideSampling: (enabled) => {
        studio.provider?.configure?.({ overrideSampling: Boolean(enabled) });
        studio._updateSettingsParamsSummary?.();
        this.sync();
      },
      onChangeTemperature: (val) => {
        studio.provider?.configure?.({ temperature: val });
        this.sync();
      },
      onChangeTopP: (val) => {
        studio.provider?.configure?.({ topP: val });
        this.sync();
      },
      onChangeMaxTokens: (val) => {
        studio.provider?.configure?.({ maxTokens: val });
        this.sync();
      },
    };

    function DefaultModelsIsland() {
      const [snap, setSnap] = useState<DefaultModelsSnapshot>(getSnapshot);
      useEffect(() => subscribeDefaultModels(setSnap), []);
      return (
        <IslandErrorBoundary name="Default models" onReset={() => controller.sync()}>
          <StudioMotionConfig>
            <DefaultModelsPage actions={actions} snapshot={snap} />
          </StudioMotionConfig>
        </IslandErrorBoundary>
      );
    }

    this.defaultModelsRoot?.render(<DefaultModelsIsland />);
  }

  unmountDefaultModelsPage() {
    if (this.defaultModelsRoot) {
      try {
        this.defaultModelsRoot.unmount();
      } catch {
        // ignore
      }
      this.defaultModelsRoot = null;
      this.defaultModelsHost = null;
    }
  }

  mountModelProviderPage(
    host: Element | null,
    studioRef?: StudioBridgeLike,
    opts?: {
      selectedProviderId?: string;
      onSelectProvider?: (providerId: string) => void;
    }
  ) {
    if (!host) return;
    if (studioRef && !this.studio) {
      this.studio = studioRef;
    }
    const studio = this.studio || studioRef;
    if (!studio) return;

    if (opts?.selectedProviderId) {
      this.selectedModelProviderId = opts.selectedProviderId;
    } else if (!this.selectedModelProviderId) {
      this.selectedModelProviderId = String(studio.provider?.type || "strata");
    }
    this.onSelectModelProviderCb = opts?.onSelectProvider || null;

    host.classList.add("wf-kokonut-root");
    if (this.modelProviderHost !== host) {
      try {
        this.modelProviderRoot?.unmount();
      } catch {
        // ignore if already removed
      }
      this.modelProviderHost = host;
      this.modelProviderRoot = createRoot(host);
    }

    const subscribeModelProvider = (fn: ModelProviderListener) => {
      this.modelProviderListeners.add(fn);
      return () => {
        this.modelProviderListeners.delete(fn);
      };
    };

    const getSnapshot = () =>
      buildModelProviderSnapshot(
        this.studio || studio,
        this.selectedModelProviderId,
        this.checkingProviderId,
        this.syncingProviderId
      );

    const notifyProviderChrome = () => {
      studio._populateModelSelect?.();
      studio._updateConnectionStatus?.();
      studio._updateHomeStatusStrip?.();
      studio._syncComposerConnectCard?.();
      studio._updateContextBudgetMeter?.();
      this.sync();
    };

    const actions: ModelProviderActions = {
      onSelectProvider: (providerId) => {
        this.selectedModelProviderId = providerId;
        this.onSelectModelProviderCb?.(providerId);
        this.sync();
      },
      onToggleProvider: (providerId, enabled) => {
        studio.provider?.updateProvider?.(providerId, { enabled });
        if (enabled) {
          studio.provider?.activateProvider?.(providerId);
        }
        notifyProviderChrome();
      },
      onUpdateProvider: (providerId, patch) => {
        const wasSim = Boolean(studio.provider?.isSimulationActive?.(providerId));
        studio.provider?.updateProvider?.(providerId, patch);
        if (
          typeof patch.apiKey === "string" &&
          patch.apiKey.trim().toLowerCase() === "wf-sim-local" &&
          !wasSim
        ) {
          void studio.provider?.enableSimulationMode?.(providerId).then(() => {
            notifyProviderChrome();
          });
          return;
        }
        studio._updateHomeStatusStrip?.();
        studio._updateConnectionStatus?.();
        this.sync();
      },
      onCheckProvider: async (providerId) => {
        this.checkingProviderId = providerId;
        this.sync();
        try {
          const res = await studio.provider?.testConnectionForProvider?.(providerId);
          if (res && !res.ok) {
            studio.showToast?.(res.error || "Connection check failed", true);
          } else if (res?.ok) {
            studio._maybeResumePendingConnectTurn?.();
          }
        } finally {
          this.checkingProviderId = null;
          notifyProviderChrome();
        }
      },
      onSyncModels: async (providerId) => {
        this.syncingProviderId = providerId;
        this.sync();
        try {
          await studio.provider?.fetchModelsForProvider?.(providerId);
        } catch (err) {
          studio.showToast?.(
            err instanceof Error ? err.message : "Failed to sync models",
            true
          );
        } finally {
          this.syncingProviderId = null;
          notifyProviderChrome();
        }
      },
      onCreateProvider: (input) => {
        const created = studio.provider?.addCustomProvider?.(input);
        if (created?.id) {
          this.selectedModelProviderId = created.id;
          this.onSelectModelProviderCb?.(created.id);
          notifyProviderChrome();
          return created.id;
        }
        return null;
      },
      onDeleteProvider: async (providerId) => {
        const cfg = studio.provider?.getProviderConfig?.(providerId);
        if (!cfg?.custom) return false;
        const confirmed =
          typeof studio.openAppPromptModal === "function"
            ? await studio.openAppPromptModal({
                title: "Delete provider",
                message: `Remove "${String(cfg.name || providerId)}" and its synced models?`,
                confirmText: "Delete",
                danger: true,
              })
            : true;
        if (confirmed && studio.provider?.deleteCustomProvider?.(providerId)) {
          const fallbackId = String(studio.provider?.type || "strata");
          this.selectedModelProviderId = fallbackId;
          this.onSelectModelProviderCb?.(fallbackId);
          notifyProviderChrome();
          return true;
        }
        return false;
      },
      onEnableSimulation: async (providerId) => {
        await studio.provider?.enableSimulationMode?.(providerId);
        studio.showPromiseToast?.({
          message: "Local LLM Simulation Key active (wf-sim-local)",
          tone: "success",
        });
        notifyProviderChrome();
      },
      onExitSimulation: (providerId) => {
        studio.provider?.updateProvider?.(providerId, { apiKey: "" });
        notifyProviderChrome();
      },
      onSelectSimulationScenario: (scenario) => {
        studio.provider?.setSimulationScenario?.(scenario);
        this.sync();
      },
      onAddManualModel: (providerId, input) => {
        studio.provider?.addManualModel?.(providerId, input);
        notifyProviderChrome();
      },
      onActivateProvider: (providerId) => {
        studio.provider?.activateProvider?.(providerId);
        studio.showPromiseToast?.({
          message: `Active build provider switched`,
          tone: "success",
        });
        notifyProviderChrome();
      },
      onUpdateModelSettings: (providerId, modelId, patch) => {
        studio.provider?.updateModelSettings?.(providerId, modelId, patch);
        studio._populateModelSelect?.();
        studio._updateConnectionStatus?.();
        studio._updateHomeStatusStrip?.();
        studio._updateContextBudgetMeter?.();
        studio._syncComposerModelEffort?.();
        this.sync();
      },
      onRemoveModel: (providerId, modelId) => {
        if (studio.provider?.removeModel?.(providerId, modelId)) {
          notifyProviderChrome();
        }
      },
    };

    function ModelProviderIsland() {
      const [snap, setSnap] = useState<ModelProviderSnapshot>(getSnapshot);
      useEffect(() => subscribeModelProvider(setSnap), []);
      return (
        <IslandErrorBoundary name="Model providers" onReset={() => controller.sync()}>
          <StudioMotionConfig>
            <ModelProviderPage actions={actions} snapshot={snap} />
          </StudioMotionConfig>
        </IslandErrorBoundary>
      );
    }

    this.modelProviderRoot?.render(<ModelProviderIsland />);
    this.sync();
  }

  unmountModelProviderPage() {
    if (this.modelProviderRoot) {
      try {
        this.modelProviderRoot.unmount();
      } catch {
        // ignore
      }
      this.modelProviderRoot = null;
      this.modelProviderHost = null;
      this.onSelectModelProviderCb = null;
    }
  }

  mountTurnActivity(
    host: Element | null,
    turnId: string,
    props: ChatTurnActivityProps
  ) {
    if (!host || !turnId) return;
    host.classList.add("wf-kokonut-root");
    let entry = this.turnActivityRoots.get(turnId);
    if (!entry || entry.host !== host) {
      if (entry) {
        try {
          entry.root.unmount();
        } catch {
          // previous host already removed
        }
      }
      entry = { host, root: createRoot(host) };
      this.turnActivityRoots.set(turnId, entry);
    }
    entry.root.render(
      <StudioMotionConfig>
        <ChatTurnActivity {...props} />
      </StudioMotionConfig>
    );
  }

  unmountTurnActivity(turnId: string) {
    const entry = this.turnActivityRoots.get(turnId);
    if (!entry) return;
    try {
      entry.root.unmount();
    } catch {
      // ignore if already removed
    }
    this.turnActivityRoots.delete(turnId);
  }

  unmountAllTurnActivities() {
    for (const [, entry] of this.turnActivityRoots) {
      try {
        entry.root.unmount();
      } catch {
        // ignore if already removed
      }
    }
    this.turnActivityRoots.clear();
  }

  mountToolApproval(
    host: Element | null,
    props: ChatToolApprovalModalProps
  ) {
    if (!host) return;
    host.classList.add("wf-kokonut-root");
    if (this.toolApprovalHost !== host) {
      try {
        this.toolApprovalRoot?.unmount();
      } catch {
        // ignore
      }
      this.toolApprovalHost = host;
      this.toolApprovalRoot = createRoot(host);
    }
    this.toolApprovalRoot?.render(
      <StudioMotionConfig>
        <ChatToolApprovalModal {...props} />
      </StudioMotionConfig>
    );
  }

  unmountToolApproval() {
    if (this.toolApprovalRoot) {
      try {
        this.toolApprovalRoot.unmount();
      } catch {
        // ignore
      }
      this.toolApprovalRoot = null;
      this.toolApprovalHost = null;
    }
  }

  mountAskUser(
    host: Element | null,
    props: ChatAskUserModalProps
  ) {
    if (!host) return;
    host.classList.add("wf-kokonut-root");
    if (this.askUserHost !== host) {
      try {
        this.askUserRoot?.unmount();
      } catch {
        // ignore
      }
      this.askUserHost = host;
      this.askUserRoot = createRoot(host);
    }
    this.askUserRoot?.render(
      <StudioMotionConfig>
        <ChatAskUserModal {...props} />
      </StudioMotionConfig>
    );
  }

  unmountAskUser() {
    if (this.askUserRoot) {
      try {
        this.askUserRoot.unmount();
      } catch {
        // ignore
      }
      this.askUserRoot = null;
      this.askUserHost = null;
    }
  }

  mountLookSelect(
    key: string,
    host: Element | null,
    props: LookSelectPopoverProps
  ) {
    if (!host || !key) return;
    host.classList.add("wf-kokonut-root");
    let entry = this.lookSelectRoots.get(key);
    if (!entry || entry.host !== host) {
      if (entry) {
        try {
          entry.root.unmount();
        } catch {
          // ignore if already removed
        }
      }
      entry = { host, root: createRoot(host) };
      this.lookSelectRoots.set(key, entry);
    }
    entry.root.render(
      <StudioMotionConfig>
        <LookSelectPopover {...props} />
      </StudioMotionConfig>
    );
  }

  unmountLookSelect(key: string) {
    const entry = this.lookSelectRoots.get(key);
    if (!entry) return;
    try {
      entry.root.unmount();
    } catch {
      // ignore if already removed
    }
    this.lookSelectRoots.delete(key);
  }

  sync() {
    if (!this.studio) return;
    const shellSnap = buildShellSnapshot(this.studio);
    for (const fn of this.listeners) {
      fn(shellSnap);
    }
    const composerSnap = buildComposerSnapshot(this.studio);
    for (const fn of this.composerListeners) {
      fn(composerSnap);
    }
    if (this.defaultModelsListeners.size > 0) {
      const defaultModelsSnap = buildDefaultModelsSnapshot(this.studio);
      for (const fn of this.defaultModelsListeners) {
        fn(defaultModelsSnap);
      }
    }
    if (this.modelProviderListeners.size > 0) {
      const modelProviderSnap = buildModelProviderSnapshot(
        this.studio,
        this.selectedModelProviderId,
        this.checkingProviderId,
        this.syncingProviderId
      );
      for (const fn of this.modelProviderListeners) {
        fn(modelProviderSnap);
      }
    }
  }
}

const controller = new EditorShellController();

declare global {
  interface Window {
    WebForgeEditorShell?: EditorShellController;
    studio?: StudioBridgeLike & { _editorShellState?: unknown };
  }
}

window.WebForgeEditorShell = controller;
if (window.studio?._editorShellState) {
  controller.mount(window.studio);
}
window.dispatchEvent(
  new CustomEvent("wf-editor-shell-ready", { detail: controller })
);
