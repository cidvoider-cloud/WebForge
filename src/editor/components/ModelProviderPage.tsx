import {
  AlertTriangle,
  Brain,
  Check,
  ChevronDown,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  SlidersHorizontal,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { LookSelectPopover } from "@/editor/components/LookSelectPopover";
import { MorphActionButton, useMorphActionState } from "@/editor/components/MorphActionButton";
import { ProviderLogo } from "@/editor/components/ProviderLogo";
import { useMotionProfile } from "@/editor/lib/motion-presets";
import {
  filterAndGroupProviderModels,
  filterAndGroupProviders,
  formatContextWindowShort,
  formatProviderCheckStatus,
  PROVIDER_PROTOCOL_META,
  PROXY_MODE_OPTIONS,
  SIMULATION_SCENARIO_OPTIONS,
  validateManualModelInput,
  validateNewProviderInput,
  type ModelCapabilityFilter,
  type ProviderConfigItem,
  type ProviderFilterMode,
  type ProviderProtocolId,
  type ProxyMode,
} from "@/editor/lib/model-provider";
import { isSafeHttpsUrl, type SelectOptionItem } from "@/editor/lib/shell-state";
import { cn } from "@/lib/utils";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const FAMILY_PREVIEW_CAP = 60;

export interface ModelProviderSnapshot {
  providers: ProviderConfigItem[];
  selectedProviderId: string;
  activeProviderId: string;
  simulationScenario: string;
  checkingProviderId: string | null;
  syncingProviderId: string | null;
}

export interface ModelProviderActions {
  onSelectProvider: (providerId: string) => void;
  onToggleProvider: (providerId: string, enabled: boolean) => void;
  onUpdateProvider: (
    providerId: string,
    patch: {
      name?: string;
      apiKey?: string;
      baseUrl?: string;
      protocol?: ProviderProtocolId;
      useProxy?: ProxyMode;
    }
  ) => void;
  onCheckProvider: (providerId: string) => Promise<void> | void;
  onSyncModels: (providerId: string) => Promise<void> | void;
  onCreateProvider: (input: {
    name: string;
    baseUrl: string;
    apiKey: string;
    protocol: ProviderProtocolId;
  }) => string | null | void;
  onDeleteProvider: (providerId: string) => Promise<boolean> | boolean | void;
  onEnableSimulation: (providerId: string) => Promise<void> | void;
  onExitSimulation: (providerId: string) => void;
  onSelectSimulationScenario: (scenario: string) => void;
  onAddManualModel: (
    providerId: string,
    input: { id: string; name: string; contextLength: number }
  ) => void;
  onActivateProvider?: (providerId: string) => void;
  onUpdateModelSettings: (
    providerId: string,
    modelId: string,
    patch: {
      name?: string;
      contextLength?: number;
      capabilities?: { vision?: boolean; reasoning?: boolean; tools?: boolean };
    }
  ) => void;
  onRemoveModel: (providerId: string, modelId: string) => void;
}

interface ModelProviderPageProps {
  snapshot: ModelProviderSnapshot;
  actions: ModelProviderActions;
}

const PROVIDER_FILTERS: ReadonlyArray<{ id: ProviderFilterMode; label: string }> = [
  { id: "all", label: "All" },
  { id: "enabled", label: "Enabled" },
  { id: "local", label: "Local" },
  { id: "cloud", label: "Cloud" },
];

const MODEL_CAPABILITY_FILTERS: ReadonlyArray<{
  id: ModelCapabilityFilter;
  label: string;
}> = [
  { id: "all", label: "All" },
  { id: "free", label: "Free" },
  { id: "vision", label: "Vision" },
  { id: "reasoning", label: "Reasoning" },
];

const NEW_PROVIDER_PROTOCOL_OPTIONS: SelectOptionItem[] = [
  { value: "openai-chat", label: "OpenAI /v1 (/chat/completions)" },
  { value: "anthropic-messages", label: "Anthropic (/messages)" },
  { value: "openai-responses", label: "OpenAI Responses (/responses)" },
  { value: "ollama", label: "Ollama Native (/api/tags)" },
];

function ProviderStatusDot({ provider }: { provider: ProviderConfigItem }) {
  if (!provider.enabled) return null;
  const failed = provider.lastCheck && provider.lastCheck.ok === false;
  const healthy =
    provider.isSimulation ||
    Boolean(provider.lastCheck?.ok) ||
    provider.configured;
  return (
    <span
      aria-label={
        failed
          ? "Connection error"
          : healthy
            ? "Enabled and ready"
            : "Enabled"
      }
      className={cn(
        "size-2 shrink-0 rounded-full",
        failed
          ? "bg-rose-500"
          : healthy
            ? "bg-emerald-500"
            : "bg-zinc-400 dark:bg-zinc-600"
      )}
    />
  );
}

export function ModelProviderPage({
  snapshot,
  actions,
}: ModelProviderPageProps) {
  const [providerQuery, setProviderQuery] = useState("");
  const [providerFilter, setProviderFilter] =
    useState<ProviderFilterMode>("all");

  // Add custom provider form
  const [showAddProvider, setShowAddProvider] = useState(false);
  const [newProvName, setNewProvName] = useState("");
  const [newProvProtocol, setNewProvProtocol] =
    useState<ProviderProtocolId>("openai-chat");
  const [newProvUrl, setNewProvUrl] = useState("");
  const [newProvKey, setNewProvKey] = useState("");
  const [newProvError, setNewProvError] = useState("");

  // Active provider local editing state (prevents input jitter during typing)
  const active = useMemo(() => {
    return (
      snapshot.providers.find((p) => p.id === snapshot.selectedProviderId) ||
      snapshot.providers[0] ||
      null
    );
  }, [snapshot.providers, snapshot.selectedProviderId]);

  const [apiKeyDraft, setApiKeyDraft] = useState(active?.apiKey || "");
  const [baseUrlDraft, setBaseUrlDraft] = useState(active?.baseUrl || "");
  const [displayNameDraft, setDisplayNameDraft] = useState(active?.name || "");
  const [showSecret, setShowSecret] = useState(false);
  const [showGearPanel, setShowGearPanel] = useState(false);

  // Models card state
  const [modelQuery, setModelQuery] = useState("");
  const [modelFilter, setModelFilter] = useState<ModelCapabilityFilter>("all");
  const [collapsedFamilies, setCollapsedFamilies] = useState<Set<string>>(
    () => new Set()
  );
  const [expandedLargeFamilies, setExpandedLargeFamilies] = useState<
    Set<string>
  >(() => new Set());
  const [showAddModel, setShowAddModel] = useState(false);
  const [manualModelId, setManualModelId] = useState("");
  const [manualModelName, setManualModelName] = useState("");
  const [manualModelCtx, setManualModelCtx] = useState("32768");
  const [manualModelError, setManualModelError] = useState("");

  const [editingModelId, setEditingModelId] = useState<string | null>(null);
  const [editModelName, setEditModelName] = useState("");
  const [editModelCtx, setEditModelCtx] = useState("");

  // Sync drafts when switching selected provider or when external updates happen (e.g. Simulation Key / Reset Host)
  useEffect(() => {
    setApiKeyDraft(active?.apiKey || "");
  }, [active?.id, active?.apiKey]);

  useEffect(() => {
    setBaseUrlDraft(active?.baseUrl || "");
  }, [active?.id, active?.baseUrl]);

  useEffect(() => {
    setDisplayNameDraft(active?.name || "");
  }, [active?.id, active?.name]);

  useEffect(() => {
    setShowSecret(false);
    setShowGearPanel(false);
    setShowAddModel(false);
    setManualModelError("");
    setEditingModelId(null);
    setModelQuery("");
    setModelFilter("all");
    setExpandedLargeFamilies(new Set());
  }, [active?.id]);

  const providerSections = useMemo(
    () =>
      filterAndGroupProviders(snapshot.providers, {
        query: providerQuery,
        filter: providerFilter,
      }),
    [snapshot.providers, providerQuery, providerFilter]
  );

  const mobileProviderOptions = useMemo<SelectOptionItem[]>(
    () =>
      snapshot.providers.map((p) => ({
        value: p.id,
        label: p.enabled ? `${p.name} · On` : p.name,
      })),
    [snapshot.providers]
  );

  const modelGroupsResult = useMemo(
    () =>
      filterAndGroupProviderModels(active?.models || [], {
        query: modelQuery,
        filter: modelFilter,
      }),
    [active?.models, modelQuery, modelFilter]
  );

  const profile = useMotionProfile();
  const checkMorph = useMorphActionState(1800);
  const syncMorph = useMorphActionState(1800);

  const isChecking = Boolean(active && snapshot.checkingProviderId === active.id);
  const isSyncing = Boolean(active && snapshot.syncingProviderId === active.id);
  const checkPhase = isChecking ? "busy" : checkMorph.phase;
  const syncPhase = isSyncing ? "busy" : syncMorph.phase;
  const checkStatus = useMemo(
    () => formatProviderCheckStatus(active?.lastCheck, isChecking),
    [active?.lastCheck, isChecking]
  );

  const activeScenarioObj = useMemo(
    () =>
      SIMULATION_SCENARIO_OPTIONS.find(
        (s) => s.id === snapshot.simulationScenario
      ) || SIMULATION_SCENARIO_OPTIONS[0],
    [snapshot.simulationScenario]
  );

  const handleCreateProviderSubmit = () => {
    const res = validateNewProviderInput({
      name: newProvName,
      baseUrl: newProvUrl,
      protocol: newProvProtocol,
      apiKey: newProvKey,
    });
    if (!res.ok) {
      setNewProvError(res.error);
      return;
    }
    setNewProvError("");
    actions.onCreateProvider(res.normalized);
    setNewProvName("");
    setNewProvUrl("");
    setNewProvKey("");
    setNewProvProtocol("openai-chat");
    setShowAddProvider(false);
  };

  const handleAddManualModelSubmit = () => {
    if (!active) return;
    const res = validateManualModelInput({
      id: manualModelId,
      name: manualModelName,
      contextLength: manualModelCtx,
    });
    if (!res.ok) {
      setManualModelError(res.error);
      return;
    }
    setManualModelError("");
    actions.onAddManualModel(active.id, res.normalized);
    setManualModelId("");
    setManualModelName("");
    setManualModelCtx("32768");
    setShowAddModel(false);
  };

  const toggleFamilyCollapse = (familyKey: string) => {
    setCollapsedFamilies((prev) => {
      const next = new Set(prev);
      if (next.has(familyKey)) next.delete(familyKey);
      else next.add(familyKey);
      return next;
    });
  };

  if (!active) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center ring-1 ring-black/10 dark:bg-zinc-900 dark:ring-white/10">
        <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
          No model providers available
        </p>
      </div>
    );
  }

  const proxyOptions: SelectOptionItem[] = PROXY_MODE_OPTIONS.map((o) => ({
    value: o.value,
    label: o.label,
  }));

  const isBaseUrlCustomized =
    Boolean(active.baseUrl.trim()) &&
    Boolean(active.defaultBaseUrl) &&
    active.baseUrl.trim() !== active.defaultBaseUrl;

  return (
    <div
      className="flex flex-col gap-5 text-slate-900 dark:text-zinc-100"
      data-testid="model-provider-page"
    >
      {/* Page Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
            Model Provider
          </h1>
          <p className="text-xs text-slate-600 dark:text-zinc-400">
            Connect local runtimes, cloud APIs, or OpenAI-compatible gateways
            and sync their model catalogs.
          </p>
        </div>
        <button
          aria-expanded={showAddProvider}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:focus-visible:ring-zinc-400/50",
            showAddProvider
              ? "bg-blue-950 text-white dark:bg-zinc-100 dark:text-zinc-900"
              : "bg-white text-slate-800 shadow-[0_1px_2px_rgb(15_23_42/0.06)] ring-1 ring-slate-900/12 hover:bg-slate-50 hover:text-slate-950 dark:bg-white/10 dark:text-zinc-200 dark:shadow-none dark:ring-0 dark:hover:bg-white/15"
          )}
          data-testid="btn-add-provider"
          onClick={() => {
            setShowAddProvider((v) => !v);
            setNewProvError("");
          }}
          type="button"
        >
          {showAddProvider ? (
            <X aria-hidden="true" className="size-3.5" strokeWidth={2} />
          ) : (
            <Plus aria-hidden="true" className="size-3.5" strokeWidth={2} />
          )}
          <span>{showAddProvider ? "Close form" : "Add provider"}</span>
        </button>
      </header>

      {/* Mobile / Compact Provider Picker (Zero native <select>) */}
      <div className="flex items-center justify-between gap-2 rounded-2xl bg-white p-3 shadow-[0_1px_3px_rgb(15_23_42/0.06)] ring-1 ring-slate-900/10 lg:hidden dark:bg-zinc-900 dark:shadow-none dark:ring-white/10">
        <span className="text-xs font-medium text-slate-600 dark:text-zinc-400">
          Provider
        </span>
        <LookSelectPopover
          align="right"
          ariaLabel="Select model provider"
          onChange={(val) => actions.onSelectProvider(val)}
          options={mobileProviderOptions}
          value={active.id}
          widthClass="w-64"
        />
      </div>

      {/* Master-Detail Grid */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* LEFT RAIL: Provider Directory */}
        <aside
          aria-label="Provider directory"
          className="hidden flex-col overflow-hidden rounded-2xl bg-white shadow-[0_1px_3px_rgb(15_23_42/0.06),0_6px_18px_-8px_rgb(15_23_42/0.08)] ring-1 ring-slate-900/10 lg:flex dark:bg-zinc-900 dark:shadow-none dark:ring-white/10"
          data-testid="provider-directory"
        >
          {/* Search + Filter Pills */}
          <div className="space-y-2.5 border-b border-slate-200/80 p-3 dark:border-white/5">
            <div className="relative flex items-center">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 size-3.5 text-slate-500 dark:text-zinc-400"
                strokeWidth={2}
              />
              <input
                aria-label="Search providers"
                className="h-8 w-full rounded-full bg-slate-100/90 pl-8 pr-7 text-xs text-slate-900 ring-1 ring-slate-900/10 placeholder:text-slate-500 outline-hidden transition-colors duration-150 focus:bg-white focus:ring-2 focus:ring-blue-500/40 dark:bg-white/5 dark:text-zinc-100 dark:ring-0 dark:placeholder:text-zinc-500 dark:focus:bg-white/5 dark:focus:ring-zinc-400/50"
                data-testid="provider-search-input"
                onChange={(e) => setProviderQuery(e.target.value)}
                placeholder="Search providers..."
                type="text"
                value={providerQuery}
              />
              {providerQuery && (
                <button
                  aria-label="Clear provider search"
                  className="absolute right-2 inline-flex size-4 items-center justify-center rounded-full text-slate-500 hover:bg-slate-900/10 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-200"
                  onClick={() => setProviderQuery("")}
                  type="button"
                >
                  <X aria-hidden="true" className="size-3" strokeWidth={2} />
                </button>
              )}
            </div>

            <div
              aria-label="Filter providers"
              className="grid grid-cols-4 gap-0.5 rounded-full bg-slate-200/75 p-0.5 dark:bg-white/5"
              role="group"
            >
              {PROVIDER_FILTERS.map((f) => {
                const selected = providerFilter === f.id;
                return (
                  <button
                    aria-pressed={selected}
                    className={cn(
                      "relative h-6 rounded-full text-[11px] font-medium outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:focus-visible:ring-zinc-400/50",
                      selected
                        ? "font-semibold text-blue-950 dark:font-medium dark:text-zinc-100"
                        : "text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-zinc-200"
                    )}
                    key={f.id}
                    onClick={() => setProviderFilter(f.id)}
                    type="button"
                  >
                    {selected && (
                      <motion.span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full bg-white shadow-[0_1px_2px_rgb(15_23_42/0.12)] ring-1 ring-slate-900/10 dark:bg-zinc-800 dark:shadow-none dark:ring-0"
                        layoutId="mp-provider-filter-pill"
                        transition={profile.springGlider}
                      />
                    )}
                    <span className="relative z-10">{f.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scrollable Provider List */}
          <div className="max-h-[calc(100vh-240px)] space-y-3 overflow-y-auto p-2">
            {providerSections.length === 0 ? (
              <div className="px-2 py-8 text-center">
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  No matching providers
                </p>
                {(providerQuery || providerFilter !== "all") && (
                  <button
                    className="mt-2 rounded-full bg-slate-200/80 px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-300/80 dark:bg-white/10 dark:text-zinc-200 dark:hover:bg-white/15"
                    onClick={() => {
                      setProviderQuery("");
                      setProviderFilter("all");
                    }}
                    type="button"
                  >
                    Reset filters
                  </button>
                )}
              </div>
            ) : (
              providerSections.map((section) => (
                <div className="space-y-0.5" key={section.id}>
                  <div className="px-2 pb-1 pt-1 text-[11px] font-semibold text-slate-500 dark:font-medium dark:text-zinc-500">
                    {section.label}
                  </div>
                  {section.providers.map((p) => {
                    const isSelected = p.id === active.id;
                    return (
                      <button
                        aria-current={isSelected ? "true" : undefined}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-xs outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:focus-visible:ring-zinc-400/50",
                          isSelected
                            ? "bg-blue-950/[0.08] font-semibold text-blue-950 ring-1 ring-blue-950/15 dark:bg-white/10 dark:font-medium dark:text-zinc-100 dark:ring-0"
                            : "text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-zinc-300 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                        )}
                        data-provider-id={p.id}
                        key={p.id}
                        onClick={() => actions.onSelectProvider(p.id)}
                        type="button"
                      >
                        <ProviderLogo
                          logoCode={p.logoCode}
                          logoDarkUrl={p.logoDarkUrl}
                          logoPadded={p.logoPadded}
                          logoUrl={p.logoUrl}
                          name={p.name}
                          selected={isSelected}
                          size="md"
                        />
                        <span className="min-w-0 flex-1 truncate">{p.name}</span>
                        {p.models.length > 0 && (
                          <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-zinc-500">
                            {p.models.length}
                          </span>
                        )}
                        <ProviderStatusDot provider={p} />
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </aside>

        {/* RIGHT PANE: Add Custom Provider + Provider Config + Models */}
        <div className="flex min-w-0 flex-col gap-5">
          {/* Expandable Add Custom Provider Form */}
          <AnimatePresence initial={false}>
            {showAddProvider && (
              <motion.section
                animate={{ opacity: 1, y: 0 }}
                aria-label="Add custom provider"
                className="rounded-2xl bg-white p-5 ring-1 ring-black/10 dark:bg-zinc-900 dark:ring-white/10"
                data-testid="add-provider-panel"
                exit={{ opacity: 0, y: -6 }}
                initial={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: EASE_OUT }}
              >
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Add custom provider
                    </h2>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      Connect any OpenAI-compatible, Anthropic, Responses, or
                      Ollama endpoint.
                    </p>
                  </div>
                  <button
                    aria-label="Close add provider form"
                    className="inline-flex size-7 items-center justify-center rounded-full text-zinc-500 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                    onClick={() => setShowAddProvider(false)}
                    type="button"
                  >
                    <X aria-hidden="true" className="size-4" strokeWidth={2} />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <label
                      className="text-xs font-medium text-zinc-600 dark:text-zinc-400"
                      htmlFor="mpNewProviderName"
                    >
                      Provider name
                    </label>
                    <input
                      className="h-9 w-full rounded-lg bg-black/5 px-3 text-xs text-zinc-900 placeholder:text-zinc-400 outline-hidden transition-colors focus:ring-2 focus:ring-zinc-400/50 dark:bg-white/5 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                      id="mpNewProviderName"
                      onChange={(e) => {
                        setNewProvName(e.target.value);
                        if (newProvError) setNewProvError("");
                      }}
                      placeholder="e.g. Local vLLM or Team Gateway"
                      type="text"
                      value={newProvName}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      API protocol
                    </span>
                    <div className="flex h-9 items-center">
                      <LookSelectPopover
                        ariaLabel="Custom provider API protocol"
                        id="mpNewProviderProtocol"
                        onChange={(val) =>
                          setNewProvProtocol(val as ProviderProtocolId)
                        }
                        options={NEW_PROVIDER_PROTOCOL_OPTIONS}
                        value={newProvProtocol}
                        widthClass="w-64"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <label
                      className="text-xs font-medium text-zinc-600 dark:text-zinc-400"
                      htmlFor="mpNewProviderUrl"
                    >
                      API host URL
                    </label>
                    <input
                      className="h-9 w-full rounded-lg bg-black/5 px-3 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 outline-hidden transition-colors focus:ring-2 focus:ring-zinc-400/50 dark:bg-white/5 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                      id="mpNewProviderUrl"
                      onChange={(e) => {
                        setNewProvUrl(e.target.value);
                        if (newProvError) setNewProvError("");
                      }}
                      placeholder="http://127.0.0.1:4000/v1"
                      type="url"
                      value={newProvUrl}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <label
                      className="text-xs font-medium text-zinc-600 dark:text-zinc-400"
                      htmlFor="mpNewProviderKey"
                    >
                      API key (optional)
                    </label>
                    <input
                      autoComplete="off"
                      className="h-9 w-full rounded-lg bg-black/5 px-3 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 outline-hidden transition-colors focus:ring-2 focus:ring-zinc-400/50 dark:bg-white/5 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                      id="mpNewProviderKey"
                      onChange={(e) => setNewProvKey(e.target.value)}
                      placeholder="sk-..."
                      type="password"
                      value={newProvKey}
                    />
                  </div>
                </div>

                {newProvError && (
                  <p
                    className="mt-3 text-xs font-medium text-rose-600 dark:text-rose-400"
                    role="alert"
                  >
                    {newProvError}
                  </p>
                )}

                <div className="mt-4 flex items-center justify-end gap-2">
                  <button
                    className="inline-flex h-8 items-center rounded-full bg-black/5 px-3 text-xs font-medium text-zinc-700 transition-colors hover:bg-black/10 dark:bg-white/10 dark:text-zinc-200 dark:hover:bg-white/15"
                    onClick={() => setShowAddProvider(false)}
                    type="button"
                  >
                    Cancel
                  </button>
                  <button
                    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-zinc-900 px-3.5 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                    data-testid="btn-submit-new-provider"
                    onClick={handleCreateProviderSubmit}
                    type="button"
                  >
                    <Check aria-hidden="true" className="size-3.5" strokeWidth={2} />
                    <span>Add provider</span>
                  </button>
                </div>
              </motion.section>
            )}
          </AnimatePresence>

          {/* CARD 1: Active Provider Configuration */}
          <section
            aria-label={`${active.name} configuration`}
            className="rounded-2xl bg-white shadow-[0_1px_3px_rgb(15_23_42/0.06),0_6px_18px_-8px_rgb(15_23_42/0.08)] ring-1 ring-slate-900/10 dark:bg-zinc-900 dark:shadow-none dark:ring-white/10"
            data-testid="provider-detail-card"
          >
            {/* Card Header */}
            <div className="flex items-start justify-between gap-4 border-b border-slate-200/80 px-5 py-4 dark:border-white/5">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <ProviderLogo
                  className="mt-0.5"
                  logoCode={active.logoCode}
                  logoDarkUrl={active.logoDarkUrl}
                  logoPadded={active.logoPadded}
                  logoUrl={active.logoUrl}
                  name={active.name}
                  selected
                  size="lg"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-100">
                      {active.name}
                    </h2>
                    <span className="rounded-[3px] bg-slate-200/75 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-white/10 dark:font-medium dark:text-zinc-400">
                      {active.custom
                        ? "Custom"
                        : active.isLocal
                          ? "Local"
                          : "Cloud"}
                    </span>
                    {active.isSimulation && (
                      <span className="inline-flex items-center gap-1 rounded-[3px] bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                        <FlaskConical
                          aria-hidden="true"
                          className="size-2.5"
                          strokeWidth={2}
                        />
                        <span>Simulation</span>
                      </span>
                    )}
                  </div>
                  {active.hint && (
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                      {active.hint}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2 pt-0.5">
                {active.id !== snapshot.activeProviderId &&
                  active.models.length > 0 &&
                  actions.onActivateProvider && (
                    <button
                      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-blue-950 px-3 text-xs font-medium text-white outline-hidden transition-colors duration-150 hover:bg-blue-900 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 dark:focus-visible:ring-zinc-400/50"
                      data-testid="btn-activate-provider"
                      onClick={() => actions.onActivateProvider?.(active.id)}
                      type="button"
                    >
                      <Check
                        aria-hidden="true"
                        className="size-3.5"
                        strokeWidth={2}
                      />
                      <span>Use as active</span>
                    </button>
                  )}

                <button
                  aria-expanded={showGearPanel}
                  aria-label="Provider advanced settings"
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:focus-visible:ring-zinc-400/50",
                    showGearPanel
                      ? "bg-blue-950 text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "bg-slate-100 text-slate-700 ring-1 ring-slate-900/10 hover:bg-slate-200/80 hover:text-slate-950 dark:bg-white/5 dark:text-zinc-300 dark:ring-0 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                  )}
                  data-testid="btn-provider-gear"
                  onClick={() => setShowGearPanel((v) => !v)}
                  type="button"
                >
                  <Settings2
                    aria-hidden="true"
                    className="size-3.5"
                    strokeWidth={2}
                  />
                  <span className="hidden sm:inline">Advanced</span>
                </button>

                <button
                  aria-checked={active.enabled}
                  aria-label={`Enable ${active.name}`}
                  className={cn(
                    "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:focus-visible:ring-zinc-400/50",
                    active.enabled
                      ? "bg-emerald-500"
                      : "bg-slate-300 dark:bg-zinc-700"
                  )}
                  data-testid="switch-provider-enable"
                  onClick={() =>
                    actions.onToggleProvider(active.id, !active.enabled)
                  }
                  role="switch"
                  type="button"
                >
                  <motion.span
                    animate={{ x: active.enabled ? 16 : 0 }}
                    className="block size-5 rounded-full bg-white shadow-xs"
                    initial={false}
                    transition={profile.springSnappy}
                  />
                </button>
              </div>
            </div>

            {/* Expandable Gear / Advanced Settings Drawer */}
            <AnimatePresence initial={false}>
              {showGearPanel && (
                <motion.div
                  animate={{ opacity: 1, y: 0 }}
                  className="border-b border-black/5 bg-zinc-50/70 dark:border-white/5 dark:bg-zinc-950/40"
                  data-testid="provider-gear-panel"
                  exit={{ opacity: 0, y: -4, transition: profile.exitFast }}
                  initial={{ opacity: 0, y: -5 }}
                  transition={profile.springPopover}
                >
                  <div className="space-y-4 px-5 py-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="flex flex-col gap-1.5">
                        <label
                          className="text-xs font-medium text-zinc-600 dark:text-zinc-400"
                          htmlFor="mpEditDisplayName"
                        >
                          Display name
                        </label>
                        <input
                          className="h-8 w-full rounded-lg bg-white px-2.5 text-xs text-zinc-900 ring-1 ring-black/10 outline-hidden focus:ring-2 focus:ring-zinc-400/50 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10"
                          id="mpEditDisplayName"
                          onChange={(e) => {
                            const val = e.target.value;
                            setDisplayNameDraft(val);
                            if (val.trim()) {
                              actions.onUpdateProvider(active.id, {
                                name: val.trim(),
                              });
                            }
                          }}
                          type="text"
                          value={displayNameDraft}
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                          Browser CORS relay
                        </span>
                        <div className="flex h-8 items-center">
                          <LookSelectPopover
                            ariaLabel="Browser CORS relay mode"
                            id="mpProviderProxyMode"
                            onChange={(val) =>
                              actions.onUpdateProvider(active.id, {
                                useProxy: val as ProxyMode,
                              })
                            }
                            options={proxyOptions}
                            value={active.useProxy}
                            widthClass="w-72"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1 rounded-lg bg-black/5 px-3 py-2 font-mono text-[11px] text-zinc-600 dark:bg-white/5 dark:text-zinc-400">
                      <div className="truncate">
                        <span className="mr-2 font-semibold text-zinc-500 dark:text-zinc-500">
                          GET
                        </span>
                        {active.resolvedModelsUrl || "—"}
                      </div>
                      <div className="truncate">
                        <span className="mr-1.5 font-semibold text-zinc-500 dark:text-zinc-500">
                          POST
                        </span>
                        {active.resolvedChatUrl || "—"}
                      </div>
                    </div>

                    {active.custom && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs text-zinc-500 dark:text-zinc-400">
                          Remove this custom provider and its saved models.
                        </span>
                        <button
                          className="inline-flex h-7 items-center gap-1.5 rounded-full bg-rose-500/10 px-3 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-500/20 dark:text-rose-400"
                          data-testid="btn-delete-provider"
                          onClick={() => void actions.onDeleteProvider(active.id)}
                          type="button"
                        >
                          <Trash2
                            aria-hidden="true"
                            className="size-3.5"
                            strokeWidth={2}
                          />
                          <span>Delete provider</span>
                        </button>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Cloud Preview Origin Hint for Local Strata */}
            {active.showCloudPreviewHint && (
              <div className="px-5 pt-4">
                <div className="flex items-start gap-2.5 rounded-2xl bg-amber-500/10 px-4 py-3 text-xs text-amber-800 ring-1 ring-amber-500/20 dark:text-amber-300">
                  <AlertTriangle
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0"
                    strokeWidth={2}
                  />
                  <p className="leading-relaxed">
                    <span className="font-semibold">Cloud preview detected:</span>{" "}
                    <code className="rounded-[3px] bg-amber-500/15 px-1 py-0.5 font-mono text-[11px]">
                      127.0.0.1:9880
                    </code>{" "}
                    cannot be reached directly from a cloud host. Paste a public
                    tunnel URL (Tailscale Funnel, ngrok, or Cloudflare Tunnel) in{" "}
                    <span className="font-medium">API host</span>, or activate
                    the built-in{" "}
                    <code className="rounded-[3px] bg-amber-500/15 px-1 py-0.5 font-mono text-[11px]">
                      wf-sim-local
                    </code>{" "}
                    simulation key below.
                  </p>
                </div>
              </div>
            )}

            {/* Configuration Rows */}
            <div className="divide-y divide-slate-200/80 px-5 dark:divide-white/5">
              {/* Row 1: API Protocol (only when multiple protocols supported) */}
              {active.supportedProtocols.length > 1 && (
                <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-slate-900 dark:font-medium dark:text-zinc-100">
                      API protocol
                    </div>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      {PROVIDER_PROTOCOL_META[active.protocol]?.description ||
                        "Select the wire format used by this endpoint."}
                    </p>
                  </div>
                  <div
                    aria-label="API protocol"
                    className="inline-flex flex-wrap items-center gap-0.5 rounded-full bg-slate-200/75 p-0.5 dark:bg-white/5"
                    role="group"
                  >
                    {active.supportedProtocols.map((protoId) => {
                      const meta = PROVIDER_PROTOCOL_META[protoId];
                      if (!meta) return null;
                      const selected = active.protocol === protoId;
                      return (
                        <button
                          aria-pressed={selected}
                          className={cn(
                            "relative h-7 rounded-full px-2.5 text-xs font-medium outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:focus-visible:ring-zinc-400/50",
                            selected
                              ? "font-semibold text-blue-950 dark:font-medium dark:text-zinc-100"
                              : "text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-zinc-200"
                          )}
                          key={protoId}
                          onClick={() =>
                            actions.onUpdateProvider(active.id, {
                              protocol: protoId,
                            })
                          }
                          type="button"
                        >
                          {selected && (
                            <motion.span
                              aria-hidden="true"
                              className="absolute inset-0 rounded-full bg-white shadow-[0_1px_2px_rgb(15_23_42/0.12)] ring-1 ring-slate-900/10 dark:bg-zinc-800 dark:shadow-none dark:ring-0"
                              layoutId={`mp-protocol-pill-${active.id}`}
                              transition={profile.springGlider}
                            />
                          )}
                          <span className="relative z-10">{meta.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Row 2: API Key */}
              <div className="flex flex-col gap-3 py-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-0.5 sm:max-w-[260px]">
                    <label
                      className="text-xs font-semibold text-slate-900 dark:font-medium dark:text-zinc-100"
                      htmlFor="mpProviderApiKey"
                    >
                      API key
                    </label>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      {active.requiresKey
                        ? "Stored locally in this browser. Never sent to WebForge servers."
                        : "Optional for local runtimes. Enter wf-sim-local to test offline."}
                    </p>
                  </div>

                  <div className="flex w-full flex-col gap-2 sm:max-w-[430px] sm:items-end">
                    <div className="flex w-full items-center gap-2">
                      <div className="relative flex flex-1 items-center">
                        <input
                          autoComplete="off"
                          className="h-9 w-full rounded-lg bg-slate-100/90 pl-3 pr-9 font-mono text-xs text-slate-900 ring-1 ring-slate-900/10 placeholder:text-slate-500 outline-hidden transition-colors focus:bg-white focus:ring-2 focus:ring-blue-500/40 dark:bg-white/5 dark:text-zinc-100 dark:ring-0 dark:placeholder:text-zinc-500 dark:focus:bg-white/5 dark:focus:ring-zinc-400/50"
                          id="mpProviderApiKey"
                          onChange={(e) => {
                            const val = e.target.value;
                            setApiKeyDraft(val);
                            actions.onUpdateProvider(active.id, {
                              apiKey: val.trim(),
                            });
                          }}
                          placeholder={active.placeholder || "sk-..."}
                          type={showSecret ? "text" : "password"}
                          value={apiKeyDraft}
                        />
                        <button
                          aria-label={showSecret ? "Hide API key" : "Show API key"}
                          className="absolute right-1.5 inline-flex size-6 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-900/8 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-200"
                          onClick={() => setShowSecret((v) => !v)}
                          type="button"
                        >
                          {showSecret ? (
                            <EyeOff
                              aria-hidden="true"
                              className="size-3.5"
                              strokeWidth={2}
                            />
                          ) : (
                            <Eye
                              aria-hidden="true"
                              className="size-3.5"
                              strokeWidth={2}
                            />
                          )}
                        </button>
                      </div>

                      <MorphActionButton
                        busyLabel="Checking…"
                        className="h-9 shrink-0 rounded-full bg-blue-950 px-3.5 text-xs font-medium text-white shadow-[0_1px_2px_rgb(15_23_42/0.16)] hover:bg-blue-900 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:bg-zinc-100 dark:text-zinc-900 dark:shadow-none dark:hover:bg-zinc-200 dark:focus-visible:ring-zinc-400/50"
                        dataTestId="btn-check-provider"
                        disabled={isChecking}
                        errorLabel="Retry"
                        idleLabel="Check"
                        onClick={() =>
                          void checkMorph.runAction(async () => {
                            await actions.onCheckProvider(active.id);
                          })
                        }
                        phase={checkPhase}
                        successClassName="bg-emerald-600 hover:bg-emerald-600 dark:bg-emerald-400 dark:text-zinc-950"
                        successLabel="Checked"
                      />
                    </div>

                    {/* Subrow: Get API key / External Docs / Simulation Key + Check Status */}
                    <div className="flex w-full flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {active.requiresKey && isSafeHttpsUrl(active.apiKeyUrl) && (
                          <a
                            className="inline-flex h-7 items-center gap-1.5 rounded-full bg-blue-950/10 px-3 text-xs font-medium text-blue-950 ring-1 ring-blue-950/15 outline-hidden transition-colors duration-150 hover:bg-blue-950/15 focus-visible:ring-2 focus-visible:ring-blue-500/50 dark:bg-white/10 dark:text-zinc-100 dark:ring-white/15 dark:hover:bg-white/15"
                            data-testid="btn-get-api-key"
                            href={active.apiKeyUrl}
                            rel="noopener noreferrer"
                            target="_blank"
                            title={`Open ${active.name} API key page`}
                          >
                            <KeyRound
                              aria-hidden="true"
                              className="size-3"
                              strokeWidth={2}
                            />
                            <span>Get API key</span>
                            <ExternalLink
                              aria-hidden="true"
                              className="size-3 opacity-75"
                              strokeWidth={2}
                            />
                          </a>
                        )}

                        {isSafeHttpsUrl(active.docsUrl) &&
                          active.docsUrl !== (active.requiresKey ? active.apiKeyUrl : "") && (
                            <a
                              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 underline decoration-zinc-400/50 underline-offset-2 transition-colors hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                              data-testid="link-provider-docs"
                              href={active.docsUrl}
                              rel="noopener noreferrer"
                              target="_blank"
                            >
                              <span>Provider docs</span>
                              <ExternalLink
                                aria-hidden="true"
                                className="size-3"
                                strokeWidth={2}
                              />
                            </a>
                          )}

                        {active.isLocal && !active.isSimulation && (
                          <button
                            className="inline-flex h-7 items-center gap-1.5 rounded-full bg-black/5 px-2.5 text-xs font-medium text-zinc-700 outline-hidden transition-colors hover:bg-black/10 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:bg-white/10 dark:text-zinc-200 dark:hover:bg-white/15"
                            data-testid="btn-use-sim-key"
                            onClick={() =>
                              void actions.onEnableSimulation(active.id)
                            }
                            type="button"
                          >
                            <FlaskConical
                              aria-hidden="true"
                              className="size-3"
                              strokeWidth={2}
                            />
                            <span>Use Simulation Key (wf-sim-local)</span>
                          </button>
                        )}

                        {active.isSimulation && (
                          <button
                            className="inline-flex h-7 items-center gap-1 rounded-full bg-black/5 px-2.5 text-xs font-medium text-zinc-600 outline-hidden transition-colors hover:bg-black/10 hover:text-zinc-900 dark:bg-white/10 dark:text-zinc-300 dark:hover:bg-white/15 dark:hover:text-zinc-100"
                            data-testid="btn-exit-sim-key"
                            onClick={() => actions.onExitSimulation(active.id)}
                            type="button"
                          >
                            <X
                              aria-hidden="true"
                              className="size-3"
                              strokeWidth={2}
                            />
                            <span>Exit simulation mode</span>
                          </button>
                        )}
                      </div>

                      {checkStatus.label && (
                        <span
                          className={cn(
                            "text-xs font-medium",
                            checkStatus.tone === "ok" &&
                              "text-emerald-600 dark:text-emerald-400",
                            checkStatus.tone === "error" &&
                              "text-rose-600 dark:text-rose-400",
                            checkStatus.tone === "checking" &&
                              "text-zinc-500 dark:text-zinc-400"
                          )}
                          data-testid="provider-check-status"
                        >
                          {checkStatus.label}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Row 2b: Simulation Scenario (when wf-sim-local is active) */}
              {active.isSimulation && (
                <div
                  className="flex flex-col gap-3 py-4"
                  data-testid="simulation-scenario-row"
                >
                  <div className="flex flex-col gap-1">
                    <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      Simulation scenario
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {activeScenarioObj.description}
                    </p>
                  </div>
                  <div
                    aria-label="Simulation scenario"
                    className="flex flex-wrap items-center gap-1.5"
                    role="group"
                  >
                    {SIMULATION_SCENARIO_OPTIONS.map((sc) => {
                      const selected = snapshot.simulationScenario === sc.id;
                      return (
                        <button
                          aria-pressed={selected}
                          className={cn(
                            "h-7 rounded-full px-2.5 text-xs font-medium outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-zinc-400/50",
                            selected
                              ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                              : "bg-black/5 text-zinc-600 hover:bg-black/10 hover:text-zinc-900 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                          )}
                          data-sim-scenario={sc.id}
                          key={sc.id}
                          onClick={() =>
                            actions.onSelectSimulationScenario(sc.id)
                          }
                          title={sc.description}
                          type="button"
                        >
                          {sc.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Row 3: API Host */}
              <div className="flex flex-col gap-3 py-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-0.5 sm:max-w-[280px]">
                    <label
                      className="text-xs font-semibold text-slate-900 dark:font-medium dark:text-zinc-100"
                      htmlFor="mpProviderBaseUrl"
                    >
                      API host
                    </label>
                    <p className="break-all font-mono text-[11px] leading-relaxed text-slate-600 dark:text-zinc-400">
                      {active.resolvedChatUrl
                        ? `POST ${active.resolvedChatUrl}`
                        : "Enter an endpoint URL to resolve routes."}
                    </p>
                  </div>

                  <div className="flex w-full flex-col gap-2 sm:max-w-[430px]">
                    <div className="flex items-center gap-2">
                      <input
                        className="h-9 flex-1 rounded-lg bg-slate-100/90 px-3 font-mono text-xs text-slate-900 ring-1 ring-slate-900/10 placeholder:text-slate-500 outline-hidden transition-colors focus:bg-white focus:ring-2 focus:ring-blue-500/40 dark:bg-white/5 dark:text-zinc-100 dark:ring-0 dark:placeholder:text-zinc-500 dark:focus:bg-white/5 dark:focus:ring-zinc-400/50"
                        id="mpProviderBaseUrl"
                        onBlur={() =>
                          actions.onUpdateProvider(active.id, {
                            baseUrl: baseUrlDraft.trim(),
                          })
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          setBaseUrlDraft(val);
                          actions.onUpdateProvider(active.id, {
                            baseUrl: val.trim(),
                          });
                        }}
                        placeholder={
                          active.defaultBaseUrl || "https://api.example.com/v1"
                        }
                        type="url"
                        value={baseUrlDraft}
                      />

                      {isBaseUrlCustomized && (
                        <button
                          aria-label="Reset API host to default"
                          className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700 ring-1 ring-slate-900/10 transition-colors hover:bg-slate-200/80 hover:text-slate-950 dark:bg-white/5 dark:text-zinc-300 dark:ring-0 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                          onClick={() => {
                            setBaseUrlDraft("");
                            actions.onUpdateProvider(active.id, {
                              baseUrl: "",
                            });
                          }}
                          title="Reset to default host"
                          type="button"
                        >
                          <RotateCcw
                            aria-hidden="true"
                            className="size-3.5"
                            strokeWidth={2}
                          />
                        </button>
                      )}
                    </div>

                    {active.endpointPresets.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {active.endpointPresets.map((ep) => {
                          const isCurrent =
                            active.effectiveBaseUrl === ep.url.replace(/\/+$/, "");
                          return (
                            <button
                              className={cn(
                                "h-6 rounded-full px-2.5 font-mono text-[11px] outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:focus-visible:ring-zinc-400/50",
                                isCurrent
                                  ? "bg-blue-950 text-white dark:bg-zinc-100 dark:text-zinc-900"
                                  : "bg-slate-100 text-slate-700 ring-1 ring-slate-900/10 hover:bg-slate-200/80 hover:text-slate-950 dark:bg-white/5 dark:text-zinc-300 dark:ring-0 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                              )}
                              key={ep.url}
                              onClick={() => {
                                setBaseUrlDraft(ep.url);
                                actions.onUpdateProvider(active.id, {
                                  baseUrl: ep.url,
                                });
                              }}
                              type="button"
                            >
                              {ep.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* CARD 2: Models Catalog */}
          <section
            aria-label={`${active.name} models`}
            className="rounded-2xl bg-white shadow-[0_1px_3px_rgb(15_23_42/0.06),0_6px_18px_-8px_rgb(15_23_42/0.08)] ring-1 ring-slate-900/10 dark:bg-zinc-900 dark:shadow-none dark:ring-white/10"
            data-testid="provider-models-card"
          >
            {/* Models Card Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-4 dark:border-white/5">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                    Models
                  </h2>
                  <span className="rounded-[3px] bg-slate-200/75 px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-slate-700 dark:bg-white/10 dark:text-zinc-400">
                    {active.models.length}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                  {active.models.length > 0
                    ? `${active.models.length} model${active.models.length === 1 ? "" : "s"} available from ${active.name}`
                    : `Sync from ${active.name} or add a model ID manually.`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <MorphActionButton
                  busyLabel="Syncing…"
                  className="h-8 rounded-full bg-slate-100 px-3 text-xs font-medium text-slate-800 ring-1 ring-slate-900/10 hover:bg-slate-200/80 hover:text-slate-950 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:bg-white/10 dark:text-zinc-200 dark:ring-0 dark:hover:bg-white/15"
                  dataTestId="btn-sync-models"
                  disabled={isSyncing}
                  idleIcon={<RefreshCw aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2} />}
                  idleLabel="Sync models"
                  onClick={() =>
                    void syncMorph.runAction(async () => {
                      await actions.onSyncModels(active.id);
                    })
                  }
                  phase={syncPhase}
                  successClassName="bg-emerald-600 text-white ring-0 hover:bg-emerald-600 dark:bg-emerald-400 dark:text-zinc-950"
                  successLabel="Synced"
                />

                <button
                  aria-expanded={showAddModel}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:focus-visible:ring-zinc-400/50",
                    showAddModel
                      ? "bg-blue-950 text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "bg-slate-100 text-slate-800 ring-1 ring-slate-900/10 hover:bg-slate-200/80 hover:text-slate-950 dark:bg-white/10 dark:text-zinc-200 dark:ring-0 dark:hover:bg-white/15"
                  )}
                  data-testid="btn-add-model"
                  onClick={() => {
                    setShowAddModel((v) => !v);
                    setManualModelError("");
                  }}
                  type="button"
                >
                  <Plus aria-hidden="true" className="size-3.5" strokeWidth={2} />
                  <span>Add model</span>
                </button>
              </div>
            </div>

            {/* Expandable Add Manual Model Form */}
            <AnimatePresence initial={false}>
              {showAddModel && (
                <motion.div
                  animate={{ opacity: 1, height: "auto" }}
                  className="overflow-hidden border-b border-black/5 bg-zinc-50/70 dark:border-white/5 dark:bg-zinc-950/40"
                  data-testid="add-model-panel"
                  exit={{ opacity: 0, height: 0 }}
                  initial={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.18, ease: EASE_OUT }}
                >
                  <div className="space-y-3 px-5 py-4">
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Add model manually
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="flex flex-col gap-1">
                        <label
                          className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                          htmlFor="mpManualModelId"
                        >
                          Model ID
                        </label>
                        <input
                          className="h-8 w-full rounded-lg bg-white px-2.5 font-mono text-xs text-zinc-900 ring-1 ring-black/10 outline-hidden focus:ring-2 focus:ring-zinc-400/50 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10"
                          id="mpManualModelId"
                          onChange={(e) => {
                            setManualModelId(e.target.value);
                            if (manualModelError) setManualModelError("");
                          }}
                          placeholder="e.g. qwen2.5-coder:32b"
                          type="text"
                          value={manualModelId}
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <label
                          className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                          htmlFor="mpManualModelName"
                        >
                          Display name
                        </label>
                        <input
                          className="h-8 w-full rounded-lg bg-white px-2.5 text-xs text-zinc-900 ring-1 ring-black/10 outline-hidden focus:ring-2 focus:ring-zinc-400/50 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10"
                          id="mpManualModelName"
                          onChange={(e) => setManualModelName(e.target.value)}
                          placeholder="Optional friendly name"
                          type="text"
                          value={manualModelName}
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <label
                          className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                          htmlFor="mpManualModelCtx"
                        >
                          Context window
                        </label>
                        <input
                          className="h-8 w-full rounded-lg bg-white px-2.5 font-mono text-xs tabular-nums text-zinc-900 ring-1 ring-black/10 outline-hidden focus:ring-2 focus:ring-zinc-400/50 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10"
                          id="mpManualModelCtx"
                          min={2048}
                          onChange={(e) => {
                            setManualModelCtx(e.target.value);
                            if (manualModelError) setManualModelError("");
                          }}
                          step={1024}
                          type="number"
                          value={manualModelCtx}
                        />
                      </div>
                    </div>

                    {manualModelError && (
                      <p
                        className="text-xs font-medium text-rose-600 dark:text-rose-400"
                        role="alert"
                      >
                        {manualModelError}
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-2">
                      <button
                        className="inline-flex h-7 items-center rounded-full bg-black/5 px-3 text-xs font-medium text-zinc-700 hover:bg-black/10 dark:bg-white/10 dark:text-zinc-200 dark:hover:bg-white/15"
                        onClick={() => setShowAddModel(false)}
                        type="button"
                      >
                        Cancel
                      </button>
                      <button
                        className="inline-flex h-7 items-center gap-1 rounded-full bg-zinc-900 px-3 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                        data-testid="btn-submit-manual-model"
                        onClick={handleAddManualModelSubmit}
                        type="button"
                      >
                        <Check
                          aria-hidden="true"
                          className="size-3.5"
                          strokeWidth={2}
                        />
                        <span>Add model</span>
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Search & Capability Filter Bar (Zero native <select>) */}
            {active.models.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200/80 px-5 py-3 dark:border-white/5">
                <div className="relative flex min-w-[180px] flex-1 items-center">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-2.5 size-3.5 text-slate-500 dark:text-zinc-400"
                    strokeWidth={2}
                  />
                  <input
                    aria-label="Filter synced models"
                    className="h-8 w-full rounded-full bg-slate-100/90 pl-8 pr-7 text-xs text-slate-900 ring-1 ring-slate-900/10 placeholder:text-slate-500 outline-hidden focus:bg-white focus:ring-2 focus:ring-blue-500/40 dark:bg-white/5 dark:text-zinc-100 dark:ring-0 dark:placeholder:text-zinc-500 dark:focus:bg-white/5 dark:focus:ring-zinc-400/50"
                    data-testid="model-search-input"
                    onChange={(e) => setModelQuery(e.target.value)}
                    placeholder="Filter models by name or ID..."
                    type="text"
                    value={modelQuery}
                  />
                  {modelQuery && (
                    <button
                      aria-label="Clear model filter"
                      className="absolute right-2 inline-flex size-4 items-center justify-center rounded-full text-slate-500 hover:bg-slate-900/10 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-200"
                      onClick={() => setModelQuery("")}
                      type="button"
                    >
                      <X aria-hidden="true" className="size-3" strokeWidth={2} />
                    </button>
                  )}
                </div>

                <div
                  aria-label="Filter models by capability"
                  className="inline-flex items-center gap-0.5 rounded-full bg-slate-200/75 p-0.5 dark:bg-white/5"
                  role="group"
                >
                  {MODEL_CAPABILITY_FILTERS.map((f) => {
                    const selected = modelFilter === f.id;
                    return (
                      <button
                        aria-pressed={selected}
                        className={cn(
                          "h-7 rounded-full px-2.5 text-xs font-medium outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:focus-visible:ring-zinc-400/50",
                          selected
                            ? "bg-white font-semibold text-blue-950 shadow-[0_1px_2px_rgb(15_23_42/0.12)] ring-1 ring-slate-900/10 dark:bg-zinc-800 dark:font-medium dark:text-zinc-100 dark:shadow-none dark:ring-0"
                            : "text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-zinc-200"
                        )}
                        data-model-cap-filter={f.id}
                        key={f.id}
                        onClick={() => setModelFilter(f.id)}
                        type="button"
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Models Body */}
            <div className="px-5 py-3">
              {active.models.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <span
                    aria-hidden="true"
                    className="mb-2.5 inline-flex size-10 items-center justify-center rounded-2xl bg-slate-100 text-slate-600 ring-1 ring-slate-900/10 dark:bg-white/5 dark:text-zinc-400 dark:ring-0"
                  >
                    <Cpu className="size-5" strokeWidth={1.75} />
                  </span>
                  <p className="text-sm font-semibold text-slate-900 dark:font-medium dark:text-zinc-100">
                    No models synced yet
                  </p>
                  <p className="mt-1 max-w-xs text-xs text-slate-600 dark:text-zinc-400">
                    {active.isLocal
                      ? "Start your local server or enable the Simulation Key, then sync available models."
                      : "Enter your API key above and sync models from this provider."}
                  </p>
                  <MorphActionButton
                    busyLabel="Syncing…"
                    className="mt-4 h-8 rounded-full bg-blue-950 px-3.5 text-xs font-medium text-white shadow-[0_1px_2px_rgb(15_23_42/0.16)] hover:bg-blue-900 dark:bg-zinc-100 dark:text-zinc-900 dark:shadow-none dark:hover:bg-zinc-200"
                    disabled={isSyncing}
                    idleIcon={<RefreshCw aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2} />}
                    idleLabel="Sync models"
                    onClick={() =>
                      void syncMorph.runAction(async () => {
                        await actions.onSyncModels(active.id);
                      })
                    }
                    phase={syncPhase}
                    successClassName="bg-emerald-600 hover:bg-emerald-600 dark:bg-emerald-400 dark:text-zinc-950"
                    successLabel="Synced"
                  />
                </div>
              ) : modelGroupsResult.totalMatched === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    No matching models
                  </p>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    Try clearing your search query or switching the capability
                    filter.
                  </p>
                  <button
                    className="mt-3 inline-flex h-7 items-center rounded-full bg-black/5 px-3 text-xs font-medium text-zinc-700 hover:bg-black/10 dark:bg-white/10 dark:text-zinc-200 dark:hover:bg-white/15"
                    onClick={() => {
                      setModelQuery("");
                      setModelFilter("all");
                    }}
                    type="button"
                  >
                    Clear filters
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-black/5 dark:divide-white/5">
                  {modelGroupsResult.groups.map((grp) => {
                    const isCollapsed = collapsedFamilies.has(grp.key);
                    const isExpandedAll = expandedLargeFamilies.has(grp.key);
                    const visibleModels = isExpandedAll
                      ? grp.models
                      : grp.models.slice(0, FAMILY_PREVIEW_CAP);
                    const hiddenCount = grp.models.length - visibleModels.length;

                    return (
                      <div className="py-1.5 first:pt-0 last:pb-0" key={grp.key}>
                        <button
                          aria-expanded={!isCollapsed}
                          className="flex h-9 w-full items-center gap-2 rounded-lg px-1.5 text-left text-xs font-semibold text-zinc-900 outline-hidden transition-colors hover:bg-black/5 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-100 dark:hover:bg-white/5"
                          onClick={() => toggleFamilyCollapse(grp.key)}
                          type="button"
                        >
                          <ChevronDown
                            aria-hidden="true"
                            className={cn(
                              "size-3.5 shrink-0 text-zinc-400 transition-transform duration-150",
                              isCollapsed && "-rotate-90"
                            )}
                            strokeWidth={2}
                          />
                          <span>{grp.label}</span>
                          <span className="font-mono text-[11px] font-normal tabular-nums text-zinc-400 dark:text-zinc-500">
                            {grp.models.length}
                          </span>
                        </button>

                        {!isCollapsed && (
                          <div className="mt-1 space-y-0.5 pb-1">
                            {visibleModels.map((m) => {
                              const isEditing = editingModelId === m.id;
                              const ctxLabel = formatContextWindowShort(
                                m.contextLength
                              );
                              const caps = m.capabilities || {};
                              return (
                                <div key={m.id}>
                                  <div
                                    className="group flex items-center justify-between gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                                    data-model-row={m.id}
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                                          {m.name}
                                        </span>
                                        {m.free && (
                                          <span className="rounded-[3px] bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                                            Free
                                          </span>
                                        )}
                                        {m.simulated && (
                                          <span className="rounded-[3px] bg-black/5 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500 dark:bg-white/10 dark:text-zinc-400">
                                            Sim
                                          </span>
                                        )}
                                      </div>
                                      {m.id !== m.name && (
                                        <div className="truncate font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                                          {m.id}
                                        </div>
                                      )}
                                    </div>

                                    <div className="flex shrink-0 items-center gap-2">
                                      {/* Capability indicators */}
                                      <div className="hidden items-center gap-1 text-zinc-400 sm:flex dark:text-zinc-500">
                                        {caps.vision && (
                                          <span
                                            aria-label="Vision capable"
                                            className="inline-flex size-5 items-center justify-center"
                                            title="Vision"
                                          >
                                            <Eye
                                              aria-hidden="true"
                                              className="size-3.5"
                                              strokeWidth={1.75}
                                            />
                                          </span>
                                        )}
                                        {caps.reasoning && (
                                          <span
                                            aria-label="Reasoning capable"
                                            className="inline-flex size-5 items-center justify-center"
                                            title="Reasoning"
                                          >
                                            <Brain
                                              aria-hidden="true"
                                              className="size-3.5"
                                              strokeWidth={1.75}
                                            />
                                          </span>
                                        )}
                                        {caps.tools && (
                                          <span
                                            aria-label="Tool calling capable"
                                            className="inline-flex size-5 items-center justify-center"
                                            title="Tools"
                                          >
                                            <Wrench
                                              aria-hidden="true"
                                              className="size-3.5"
                                              strokeWidth={1.75}
                                            />
                                          </span>
                                        )}
                                      </div>

                                      {ctxLabel && (
                                        <span className="rounded-[3px] bg-black/5 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-zinc-600 dark:bg-white/5 dark:text-zinc-400">
                                          {ctxLabel}
                                        </span>
                                      )}

                                      <button
                                        aria-expanded={isEditing}
                                        aria-label={`Edit model ${m.name}`}
                                        className={cn(
                                          "inline-flex size-7 items-center justify-center rounded-full text-zinc-500 outline-hidden transition-colors hover:bg-black/10 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100",
                                          isEditing &&
                                            "bg-black/10 text-zinc-900 dark:bg-white/15 dark:text-zinc-100"
                                        )}
                                        onClick={() => {
                                          if (isEditing) {
                                            setEditingModelId(null);
                                          } else {
                                            setEditingModelId(m.id);
                                            setEditModelName(m.name);
                                            setEditModelCtx(
                                              String(m.contextLength || 32768)
                                            );
                                          }
                                        }}
                                        type="button"
                                      >
                                        <SlidersHorizontal
                                          aria-hidden="true"
                                          className="size-3.5"
                                          strokeWidth={2}
                                        />
                                      </button>

                                      <button
                                        aria-label={`Remove model ${m.name}`}
                                        className="inline-flex size-7 items-center justify-center rounded-full text-zinc-400 outline-hidden transition-colors hover:bg-rose-500/10 hover:text-rose-600 focus-visible:ring-2 focus-visible:ring-rose-400/50 dark:text-zinc-500 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                                        onClick={() => {
                                          if (editingModelId === m.id) {
                                            setEditingModelId(null);
                                          }
                                          actions.onRemoveModel(active.id, m.id);
                                        }}
                                        type="button"
                                      >
                                        <Trash2
                                          aria-hidden="true"
                                          className="size-3.5"
                                          strokeWidth={2}
                                        />
                                      </button>
                                    </div>
                                  </div>

                                  {isEditing && (
                                    <div
                                      className="mx-2 mb-2 mt-1 space-y-3 rounded-2xl bg-zinc-50 p-3 ring-1 ring-black/10 dark:bg-zinc-950/60 dark:ring-white/10"
                                      data-testid={`model-edit-panel-${m.id}`}
                                    >
                                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div className="flex flex-col gap-1">
                                          <label
                                            className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                                            htmlFor={`editModelName-${m.id}`}
                                          >
                                            Display name
                                          </label>
                                          <input
                                            aria-label="Model display name"
                                            className="h-8 w-full rounded-lg bg-white px-2.5 text-xs text-zinc-900 ring-1 ring-black/10 outline-hidden focus:ring-2 focus:ring-zinc-400/50 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10"
                                            id={`editModelName-${m.id}`}
                                            onChange={(e) => {
                                              const val = e.target.value;
                                              setEditModelName(val);
                                              if (val.trim()) {
                                                actions.onUpdateModelSettings(
                                                  active.id,
                                                  m.id,
                                                  { name: val.trim() }
                                                );
                                              }
                                            }}
                                            type="text"
                                            value={editModelName}
                                          />
                                        </div>

                                        <div className="flex flex-col gap-1">
                                          <label
                                            className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                                            htmlFor={`editModelCtx-${m.id}`}
                                          >
                                            Context window (tokens)
                                          </label>
                                          <input
                                            aria-label="Model context window"
                                            className="h-8 w-full rounded-lg bg-white px-2.5 font-mono text-xs tabular-nums text-zinc-900 ring-1 ring-black/10 outline-hidden focus:ring-2 focus:ring-zinc-400/50 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10"
                                            id={`editModelCtx-${m.id}`}
                                            min={2048}
                                            onChange={(e) => {
                                              const raw = e.target.value;
                                              setEditModelCtx(raw);
                                              const parsed = Number.parseInt(
                                                raw,
                                                10
                                              );
                                              if (
                                                Number.isFinite(parsed) &&
                                                parsed >= 2048
                                              ) {
                                                actions.onUpdateModelSettings(
                                                  active.id,
                                                  m.id,
                                                  { contextLength: parsed }
                                                );
                                              }
                                            }}
                                            step={1024}
                                            type="number"
                                            value={editModelCtx}
                                          />
                                        </div>
                                      </div>

                                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                        <div
                                          aria-label="Model capabilities"
                                          className="flex flex-wrap items-center gap-1.5"
                                          role="group"
                                        >
                                          {(
                                            [
                                              {
                                                key: "vision" as const,
                                                label: "Vision",
                                                icon: Eye,
                                              },
                                              {
                                                key: "reasoning" as const,
                                                label: "Reasoning",
                                                icon: Brain,
                                              },
                                              {
                                                key: "tools" as const,
                                                label: "Tools",
                                                icon: Wrench,
                                              },
                                            ] as const
                                          ).map((cap) => {
                                            const enabled = Boolean(caps[cap.key]);
                                            const Icon = cap.icon;
                                            return (
                                              <button
                                                aria-pressed={enabled}
                                                className={cn(
                                                  "inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-zinc-400/50",
                                                  enabled
                                                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                                                    : "bg-black/5 text-zinc-600 hover:bg-black/10 hover:text-zinc-900 dark:bg-white/5 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                                                )}
                                                data-testid={`toggle-cap-${cap.key}`}
                                                key={cap.key}
                                                onClick={() =>
                                                  actions.onUpdateModelSettings(
                                                    active.id,
                                                    m.id,
                                                    {
                                                      capabilities: {
                                                        vision: Boolean(caps.vision),
                                                        reasoning: Boolean(caps.reasoning),
                                                        tools: Boolean(caps.tools),
                                                        [cap.key]: !enabled,
                                                      },
                                                    }
                                                  )
                                                }
                                                type="button"
                                              >
                                                <Icon
                                                  aria-hidden="true"
                                                  className="size-3"
                                                  strokeWidth={2}
                                                />
                                                <span>{cap.label}</span>
                                              </button>
                                            );
                                          })}
                                        </div>

                                        <button
                                          className="inline-flex h-7 items-center gap-1 rounded-full bg-black/5 px-3 text-xs font-medium text-zinc-700 outline-hidden transition-colors hover:bg-black/10 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:bg-white/10 dark:text-zinc-200 dark:hover:bg-white/15"
                                          data-testid="btn-model-edit-done"
                                          onClick={() => setEditingModelId(null)}
                                          type="button"
                                        >
                                          <Check
                                            aria-hidden="true"
                                            className="size-3"
                                            strokeWidth={2}
                                          />
                                          <span>Done</span>
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}

                            {hiddenCount > 0 && (
                              <div className="pt-1.5 text-center">
                                <button
                                  className="inline-flex h-7 items-center rounded-full bg-black/5 px-3 text-xs font-medium text-zinc-600 hover:bg-black/10 hover:text-zinc-900 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                                  onClick={() =>
                                    setExpandedLargeFamilies((prev) => {
                                      const next = new Set(prev);
                                      next.add(grp.key);
                                      return next;
                                    })
                                  }
                                  type="button"
                                >
                                  Show {hiddenCount} more models
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
