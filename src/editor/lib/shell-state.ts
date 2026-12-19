export type ProviderTone = "connected" | "simulation" | "setup" | "unreachable";

export interface ProviderStatusSnapshot {
  tone: ProviderTone;
  providerId: string;
  providerName: string;
  pillStatus: string;
  pillLabel: string;
  badgeLabel: string;
  modelLabel: string;
  endpointHost: string;
  modelsCount: number;
  isLocal: boolean;
  isSimulation: boolean;
  requiresKey: boolean;
  apiKeyUrl: string;
  logoCode: string;
  logoUrl: string;
  logoDarkUrl: string;
  logoPadded: boolean;
  ready: boolean;
  detail: string;
}

export interface SaveStatusSnapshot {
  state: "saved" | "saving" | "unsaved" | "error";
  label: string;
  title: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  icon?: string;
}

export interface ActiveTurnSummary {
  id: string;
  status: string;
  label: string;
}

export interface SelectOptionItem {
  value: string;
  label: string;
}

export interface StarterSuggestionItem {
  label: string;
  hint?: string;
  mode?: string;
  prompt?: string;
}

export interface EditorShellSnapshot {
  theme: "dark" | "light";
  activeProjectId: string;
  activeProjectName: string;
  projects: ProjectSummary[];
  saveStatus: SaveStatusSnapshot;
  chatCollapsed: boolean;
  mobilePane: "chat" | "preview" | "files" | "inspector";
  stageView: "preview" | "files" | "diff" | "inspector";
  previewDevice: "desktop" | "tablet" | "mobile";
  inspectMode: boolean;
  diffChangedCount: number;
  checkpointsCount: number;
  devtoolsOpen: boolean;
  devtoolsProblemCount: number;
  activeTurn: ActiveTurnSummary | null;
  provider: ProviderStatusSnapshot;
  diffBaselineOptions: SelectOptionItem[];
  diffBaselineValue: string;
  consoleFilterValue: string;
}

export function isSafeHttpsUrl(url?: string): boolean {
  const raw = String(url || "").trim();
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function extractHost(url?: string): string {
  const raw = String(url || "").trim();
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    return parsed.host || raw;
  } catch {
    return raw.replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  }
}

export interface ProviderPresetLike {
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

export function deriveProviderStatusSnapshot(
  provider: {
    type?: string;
    model?: string;
    apiKey?: string;
    baseUrl?: string;
    connected?: boolean;
    models?: Array<{ id?: string; name?: string }>;
    preset?: ProviderPresetLike;
    isSimulationMode?: (() => boolean) | boolean;
  } | null | undefined,
  presets?: Record<string, ProviderPresetLike>
): ProviderStatusSnapshot {
  const providerId = String(provider?.type || "openrouter");
  const preset: ProviderPresetLike = provider?.preset || presets?.[providerId] || {};
  const providerName = String(preset?.name || providerId || "Provider");
  const logoCode = String(preset?.logoCode || providerName.slice(0, 2).toUpperCase());
  const logoUrl = String(preset?.logoUrl || "");
  const logoDarkUrl = String(preset?.logoDarkUrl || "");
  const logoPadded = Boolean(preset?.logoPadded);
  const isLocal = Boolean(preset?.isLocal);
  const models = Array.isArray(provider?.models) ? provider.models : [];
  const activeModelObj = models.find((m) => m?.id === provider?.model);
  const modelLabel = String(activeModelObj?.name || provider?.model || "No model selected");
  const endpointHost = extractHost(provider?.baseUrl || preset?.baseUrl);

  const rawKey = String(provider?.apiKey || "").trim();
  const isSimulation =
    typeof provider?.isSimulationMode === "function"
      ? Boolean(provider.isSimulationMode())
      : Boolean(provider?.isSimulationMode) || rawKey.toLowerCase() === "wf-sim-local";

  if (isSimulation) {
    return {
      tone: "simulation",
      providerId,
      providerName,
      pillStatus: "Simulated",
      pillLabel: `${providerName} · Simulated`,
      badgeLabel: "Simulation Key",
      modelLabel,
      endpointHost: "wf-sim-local (built-in)",
      modelsCount: models.length,
      isLocal: true,
      isSimulation: true,
      requiresKey: false,
      apiKeyUrl: "",
      logoCode,
      logoUrl,
      logoDarkUrl,
      logoPadded,
      ready: true,
      detail: "Running deterministic local-LLM simulation without external API calls.",
    };
  }

  const requiresKey = (preset?.requiresKey ?? preset?.needsKey) !== false && !isLocal;
  const safeApiKeyUrl =
    requiresKey && isSafeHttpsUrl(preset?.apiKeyUrl)
      ? String(preset?.apiKeyUrl).trim()
      : "";
  const hasKey = rawKey.length > 0;
  const connected = Boolean(provider?.connected);

  if (requiresKey && !hasKey) {
    return {
      tone: "setup",
      providerId,
      providerName,
      pillStatus: "Setup",
      pillLabel: `${providerName} · Setup`,
      badgeLabel: "Needs key",
      modelLabel,
      endpointHost,
      modelsCount: models.length,
      isLocal,
      isSimulation: false,
      requiresKey: true,
      apiKeyUrl: safeApiKeyUrl,
      logoCode,
      logoUrl,
      logoDarkUrl,
      logoPadded,
      ready: false,
      detail: `Add an API key for ${providerName} or activate the built-in Simulation Key.`,
    };
  }

  if (isLocal && !connected) {
    return {
      tone: "unreachable",
      providerId,
      providerName,
      pillStatus: "Offline",
      pillLabel: `${providerName} · Offline`,
      badgeLabel: "Unreachable",
      modelLabel,
      endpointHost,
      modelsCount: models.length,
      isLocal,
      isSimulation: false,
      requiresKey: false,
      apiKeyUrl: "",
      logoCode,
      logoUrl,
      logoDarkUrl,
      logoPadded,
      ready: false,
      detail: endpointHost
        ? `${providerName} isn't responding at ${endpointHost}.`
        : `${providerName} server isn't responding.`,
    };
  }

  return {
    tone: "connected",
    providerId,
    providerName,
    pillStatus: "Connected",
    pillLabel: `${providerName} · Connected`,
    badgeLabel: "Connected",
    modelLabel,
    endpointHost,
    modelsCount: models.length,
    isLocal,
    isSimulation: false,
    requiresKey,
    apiKeyUrl: safeApiKeyUrl,
    logoCode,
    logoUrl,
    logoDarkUrl,
    logoPadded,
    ready: true,
    detail: models.length
      ? `${models.length} model${models.length === 1 ? "" : "s"} available.`
      : "Provider ready for builds and edits.",
  };
}

export function deriveSaveStatusSnapshot({
  dirtyCount = 0,
  isSaving = false,
  saveError = "",
  lastSavedAt = 0,
}: {
  dirtyCount?: number;
  isSaving?: boolean;
  saveError?: string;
  lastSavedAt?: number;
} = {}): SaveStatusSnapshot {
  if (saveError) {
    return { state: "error", label: "Save failed", title: saveError };
  }
  if (isSaving) {
    return { state: "saving", label: "Saving…", title: "Saving changes locally…" };
  }
  if (dirtyCount > 0) {
    return {
      state: "unsaved",
      label: `${dirtyCount} unsaved`,
      title: `${dirtyCount} file${dirtyCount === 1 ? "" : "s"} with unsaved edits`,
    };
  }
  const timeText = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : "";
  return {
    state: "saved",
    label: "Saved",
    title: timeText ? `All changes saved locally at ${timeText}` : "All changes saved locally",
  };
}

export interface ConnectBannerReadiness {
  ready?: boolean;
  providerName?: string;
  endpointUrl?: string;
  needsKey?: boolean;
  requiresKey?: boolean;
  apiKeyUrl?: string;
  isLocal?: boolean;
  reason?: string;
}

export interface ConnectBannerCopy {
  tone: "setup" | "offline";
  message: string;
  primaryLabel: string;
  title: string;
  apiKeyUrl: string;
}

export function deriveConnectBannerCopy(
  readiness: ConnectBannerReadiness = {}
): ConnectBannerCopy {
  const providerName = String(readiness.providerName || "Provider");
  const isLocal = Boolean(readiness.isLocal);
  const host = extractHost(readiness.endpointUrl);

  if (isLocal) {
    const showInlineHost = Boolean(host && host.length <= 20);
    const defaultTitle = host
      ? `${providerName} isn't responding at ${host}. Start your local server or use the Simulation Key.`
      : `${providerName} isn't responding. Start your local server or use the Simulation Key.`;
    return {
      tone: "offline",
      message: showInlineHost ? `${providerName} offline (${host})` : `${providerName} offline`,
      primaryLabel: "Retry",
      title: readiness.reason || defaultTitle,
      apiKeyUrl: "",
    };
  }

  const wantsKey = (readiness.requiresKey ?? readiness.needsKey) !== false;
  const apiKeyUrl =
    wantsKey && isSafeHttpsUrl(readiness.apiKeyUrl)
      ? String(readiness.apiKeyUrl).trim()
      : "";

  return {
    tone: "setup",
    message: `Connect ${providerName} to build`,
    primaryLabel: "Connect",
    title: readiness.reason || `Add an API key for ${providerName} to run builds and edits.`,
    apiKeyUrl,
  };
}

