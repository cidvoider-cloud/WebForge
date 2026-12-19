import {
  ArrowUpRight,
  Brain,
  ClipboardList,
  Code2,
  Eye,
  EyeOff,
  Maximize2,
  ShieldCheck,
  SlidersHorizontal,
  Thermometer,
  Zap,
} from "lucide-react";
import { motion } from "motion/react";
import { LookSelectPopover } from "@/editor/components/LookSelectPopover";
import { ModelPicker } from "@/editor/components/ModelPicker";
import type { ModelCatalogItem } from "@/editor/lib/model-picker";
import { useMotionProfile } from "@/editor/lib/motion-presets";
import type { SelectOptionItem } from "@/editor/lib/shell-state";
import { cn } from "@/lib/utils";

export interface DefaultModelsSnapshot {
  models: ModelCatalogItem[];
  recentKeys: string[];
  activeProviderId: string;
  activeProviderName: string;
  roles: {
    build: string;
    quick: string;
    planning: string;
    vision: string;
  };
  reliabilityTier: string;
  inferredTierLabel: string;
  thinkingLevel: string;
  thinkingDescription: string;
  disableThinking: boolean;
  contextBudgetMode: string;
  contextBudgetLabel: string;
  customContextWindow: number;
  overrideSampling: boolean;
  temperature: number;
  topP: number;
  maxTokens: number;
}

export interface DefaultModelsActions {
  onSelectRoleModel: (
    role: "build" | "quick" | "planning" | "vision",
    modelId: string,
    providerId: string
  ) => void;
  onClearRoleModel: (role: "quick" | "planning" | "vision") => void;
  onSyncModels: () => Promise<void> | void;
  onEnableSimulation: () => Promise<void> | void;
  onManageProviders: () => void;
  onSelectReliabilityTier: (tier: string) => void;
  onSelectThinkingLevel: (level: string) => void;
  onToggleDisableThinking: (disabled: boolean) => void;
  onSelectContextPreset: (mode: "auto" | "preset" | "custom", tokens?: number) => void;
  onChangeCustomContext: (tokens: number) => void;
  onToggleOverrideSampling: (enabled: boolean) => void;
  onChangeTemperature: (val: number) => void;
  onChangeTopP: (val: number) => void;
  onChangeMaxTokens: (val: number) => void;
}

const THINKING_STOPS = [
  { id: "off", label: "Off" },
  { id: "auto", label: "Auto" },
  { id: "low", label: "Low" },
  { id: "medium", label: "Med" },
  { id: "high", label: "High" },
  { id: "xhigh", label: "Max" },
] as const;

const CONTEXT_PRESETS = [
  { id: "auto", label: "Auto", tokens: undefined },
  { id: "16k", label: "16k", tokens: 16384 },
  { id: "32k", label: "32k", tokens: 32768 },
  { id: "64k", label: "64k", tokens: 65536 },
  { id: "128k", label: "128k", tokens: 131072 },
  { id: "custom", label: "Custom", tokens: undefined },
] as const;

function RowFrame({
  icon,
  label,
  description,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-2.5 sm:pr-3">
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 ring-1 ring-slate-900/8 dark:bg-white/5 dark:text-zinc-400 dark:ring-0"
        >
          {icon}
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900 dark:font-medium dark:text-zinc-100">
            {label}
          </p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-zinc-400">
            {description}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center sm:justify-end">{children}</div>
    </div>
  );
}

export function DefaultModelsPage({
  snapshot,
  actions,
}: {
  snapshot: DefaultModelsSnapshot;
  actions: DefaultModelsActions;
}) {
  const profile = useMotionProfile();
  const reliabilityOptions: SelectOptionItem[] = [
    {
      value: "auto",
      label: `Auto (${snapshot.inferredTierLabel})`,
    },
    { value: "low", label: "Low — Strict Slot Mode" },
    { value: "medium", label: "Medium — Hybrid" },
    { value: "high", label: "High — Frontier Full Access" },
  ];

  return (
    <div className="space-y-6 pb-8">
      <header className="space-y-1">
        <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:font-medium dark:text-zinc-100">
          Default models
        </h1>
        <p className="text-xs text-slate-600 dark:text-zinc-400">
          Assign searchable default models by task and tune generation parameters.
        </p>
      </header>

      {/* Models Card */}
      <section aria-label="Role models">
        <h2 className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:font-medium dark:text-zinc-500">
          Models
        </h2>
        <div className="divide-y divide-slate-200/80 rounded-2xl bg-white shadow-[0_1px_3px_rgb(15_23_42/0.06),0_6px_18px_-8px_rgb(15_23_42/0.08)] ring-1 ring-slate-900/10 dark:divide-white/10 dark:bg-zinc-900 dark:shadow-none dark:ring-white/10">
          <RowFrame
            description="Primary model used for code generation and edits when no project override is set."
            icon={<Code2 className="size-3.5" strokeWidth={2} />}
            label="Build model"
          >
            <ModelPicker
              ariaLabel="Build model"
              id="stRoleBuild"
              mode="settings"
              models={snapshot.models}
              onEnableSimulation={actions.onEnableSimulation}
              onManageProviders={actions.onManageProviders}
              onSelect={(modelId, providerId) =>
                actions.onSelectRoleModel("build", modelId, providerId)
              }
              onSyncModels={actions.onSyncModels}
              placeholder={
                snapshot.models.length ? "Select build model…" : "Sync a provider first"
              }
              providerName={snapshot.activeProviderName}
              recentKeys={snapshot.recentKeys}
              selectedModelId={snapshot.roles.build}
              selectedProviderId={snapshot.activeProviderId}
            />
          </RowFrame>

          <RowFrame
            description="Fast model for project naming, summaries, and prompt enhancements."
            icon={<Zap className="size-3.5" strokeWidth={2} />}
            label="Quick model"
          >
            <ModelPicker
              allowClear
              ariaLabel="Quick model"
              clearLabel="Follow Build model"
              id="stRoleQuick"
              mode="settings"
              models={snapshot.models}
              onClear={() => actions.onClearRoleModel("quick")}
              onEnableSimulation={actions.onEnableSimulation}
              onManageProviders={actions.onManageProviders}
              onSelect={(modelId, providerId) =>
                actions.onSelectRoleModel("quick", modelId, providerId)
              }
              onSyncModels={actions.onSyncModels}
              placeholder="Follow Build model"
              providerName={snapshot.activeProviderName}
              recentKeys={snapshot.recentKeys}
              selectedModelId={snapshot.roles.quick}
              selectedProviderId={snapshot.activeProviderId}
            />
          </RowFrame>

          <RowFrame
            description="Model used to architect editable plans in Plan mode."
            icon={<ClipboardList className="size-3.5" strokeWidth={2} />}
            label="Planning model"
          >
            <ModelPicker
              allowClear
              ariaLabel="Planning model"
              clearLabel="Follow Build model"
              id="stRolePlanning"
              mode="settings"
              models={snapshot.models}
              onClear={() => actions.onClearRoleModel("planning")}
              onEnableSimulation={actions.onEnableSimulation}
              onManageProviders={actions.onManageProviders}
              onSelect={(modelId, providerId) =>
                actions.onSelectRoleModel("planning", modelId, providerId)
              }
              onSyncModels={actions.onSyncModels}
              placeholder="Follow Build model"
              providerName={snapshot.activeProviderName}
              recentKeys={snapshot.recentKeys}
              selectedModelId={snapshot.roles.planning}
              selectedProviderId={snapshot.activeProviderId}
            />
          </RowFrame>

          <RowFrame
            description="Multimodal model for analyzing attached screenshots and mockups."
            icon={<Eye className="size-3.5" strokeWidth={2} />}
            label="Vision model"
          >
            <ModelPicker
              allowClear
              ariaLabel="Vision model"
              clearLabel="Follow Build model"
              id="stRoleVision"
              mode="settings"
              models={snapshot.models}
              onClear={() => actions.onClearRoleModel("vision")}
              onEnableSimulation={actions.onEnableSimulation}
              onManageProviders={actions.onManageProviders}
              onSelect={(modelId, providerId) =>
                actions.onSelectRoleModel("vision", modelId, providerId)
              }
              onSyncModels={actions.onSyncModels}
              placeholder="Follow Build model"
              prioritizeVision
              providerName={snapshot.activeProviderName}
              recentKeys={snapshot.recentKeys}
              selectedModelId={snapshot.roles.vision}
              selectedProviderId={snapshot.activeProviderId}
            />
          </RowFrame>
        </div>
      </section>

      {/* Generation Card */}
      <section aria-label="Generation parameters">
        <h2 className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:font-medium dark:text-zinc-500">
          Generation
        </h2>
        <div className="divide-y divide-slate-200/80 rounded-2xl bg-white shadow-[0_1px_3px_rgb(15_23_42/0.06),0_6px_18px_-8px_rgb(15_23_42/0.08)] ring-1 ring-slate-900/10 dark:divide-white/10 dark:bg-zinc-900 dark:shadow-none dark:ring-white/10">
          <RowFrame
            description={`Controls slot strictness and per-stage budgets. Active: ${snapshot.inferredTierLabel}.`}
            icon={<ShieldCheck className="size-3.5" strokeWidth={2} />}
            label="Model reliability profile"
          >
            <LookSelectPopover
              align="right"
              ariaLabel="Model reliability profile"
              id="stGenReliabilityTier"
              onChange={actions.onSelectReliabilityTier}
              options={reliabilityOptions}
              value={snapshot.reliabilityTier}
              widthClass="w-64"
            />
          </RowFrame>

          <RowFrame
            description={snapshot.thinkingDescription}
            icon={<Brain className="size-3.5" strokeWidth={2} />}
            label="Thinking budget"
          >
            <div
              aria-label="Thinking budget presets"
              className="inline-flex h-8 items-center rounded-full bg-slate-200/75 p-0.5 dark:bg-white/5"
              role="group"
            >
              {THINKING_STOPS.map((stop) => {
                const active =
                  (snapshot.disableThinking ? "off" : snapshot.thinkingLevel) ===
                  stop.id;
                return (
                  <button
                    aria-pressed={active}
                    className={cn(
                      "relative h-7 rounded-full px-2.5 text-xs font-medium outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:focus-visible:ring-zinc-400/50",
                      active
                        ? "font-semibold text-blue-950 dark:font-medium dark:text-white"
                        : "text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                    )}
                    key={stop.id}
                    onClick={() => actions.onSelectThinkingLevel(stop.id)}
                    type="button"
                  >
                    {active && (
                      <motion.span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full bg-white shadow-[0_1px_2px_rgb(15_23_42/0.12)] ring-1 ring-slate-900/10 dark:bg-zinc-700 dark:shadow-none dark:ring-white/10"
                        layoutId="dm-thinking-budget-pill"
                        transition={profile.springGlider}
                      />
                    )}
                    <span className="relative z-10">{stop.label}</span>
                  </button>
                );
              })}
            </div>
          </RowFrame>

          <RowFrame
            description="Turns off extended reasoning tokens where the model or server supports it."
            icon={<EyeOff className="size-3.5" strokeWidth={2} />}
            label="Disable thinking"
          >
            <button
              aria-checked={snapshot.disableThinking}
              aria-label="Disable thinking"
              className={cn(
                "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:focus-visible:ring-zinc-400/50",
                snapshot.disableThinking
                  ? "bg-emerald-500"
                  : "bg-slate-300 dark:bg-zinc-700"
              )}
              id="stGenDisableThinking"
              onClick={() =>
                actions.onToggleDisableThinking(!snapshot.disableThinking)
              }
              role="switch"
              type="button"
            >
              <motion.span
                animate={{ x: snapshot.disableThinking ? 16 : 0 }}
                aria-hidden="true"
                className="block size-5 rounded-full bg-white shadow-xs"
                initial={false}
                transition={profile.springSnappy}
              />
            </button>
          </RowFrame>

          <RowFrame
            description={`Active limit: ${snapshot.contextBudgetLabel}. Defaults to provider-reported window or Auto.`}
            icon={<Maximize2 className="size-3.5" strokeWidth={2} />}
            label="Context budget"
          >
            <div className="flex flex-col items-end gap-2">
              <div
                aria-label="Context budget presets"
                className="inline-flex h-8 items-center rounded-full bg-slate-200/75 p-0.5 dark:bg-white/5"
                role="group"
              >
                {CONTEXT_PRESETS.map((preset) => {
                  const active =
                    preset.id === "auto"
                      ? snapshot.contextBudgetMode === "auto"
                      : preset.id === "custom"
                        ? snapshot.contextBudgetMode === "custom"
                        : snapshot.contextBudgetMode === "preset" &&
                          snapshot.customContextWindow === preset.tokens;
                  return (
                    <button
                      aria-pressed={active}
                      className={cn(
                        "relative h-7 rounded-full px-2.5 text-xs font-medium tabular-nums outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:focus-visible:ring-zinc-400/50",
                        active
                          ? "font-semibold text-blue-950 dark:font-medium dark:text-white"
                          : "text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                      )}
                      key={preset.id}
                      onClick={() =>
                        actions.onSelectContextPreset(
                          preset.id === "auto"
                            ? "auto"
                            : preset.id === "custom"
                              ? "custom"
                              : "preset",
                          preset.tokens
                        )
                      }
                      type="button"
                    >
                      {active && (
                        <motion.span
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full bg-white shadow-[0_1px_2px_rgb(15_23_42/0.12)] ring-1 ring-slate-900/10 dark:bg-zinc-700 dark:shadow-none dark:ring-white/10"
                          layoutId="dm-context-budget-pill"
                          transition={profile.springGlider}
                        />
                      )}
                      <span className="relative z-10">{preset.label}</span>
                    </button>
                  );
                })}
              </div>

              {snapshot.contextBudgetMode === "custom" && (
                <div className="flex items-center gap-1.5">
                  <input
                    aria-label="Custom context budget tokens"
                    className="h-8 w-28 rounded-lg bg-black/5 px-2.5 text-right text-xs tabular-nums text-zinc-900 outline-hidden focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:bg-white/5 dark:text-zinc-100"
                    id="stGenContextWindow"
                    max={2097152}
                    min={2048}
                    onChange={(e) => {
                      const v = parseInt(e.target.value, 10);
                      if (Number.isFinite(v) && v >= 2048) {
                        actions.onChangeCustomContext(v);
                      }
                    }}
                    step={1024}
                    type="number"
                    value={snapshot.customContextWindow}
                  />
                  <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                    tokens
                  </span>
                </div>
              )}
            </div>
          </RowFrame>

          <RowFrame
            description={
              snapshot.overrideSampling
                ? "Sending custom temperature, top-p, and max tokens on every request."
                : "Using provider and model defaults — recommended for local & reasoning models."
            }
            icon={<SlidersHorizontal className="size-3.5" strokeWidth={2} />}
            label="Override provider sampling"
          >
            <button
              aria-checked={snapshot.overrideSampling}
              aria-label="Override provider sampling"
              className={cn(
                "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-zinc-400/50",
                snapshot.overrideSampling
                  ? "bg-emerald-500"
                  : "bg-slate-300 dark:bg-zinc-700"
              )}
              data-testid="switch-override-sampling"
              id="stGenOverrideSampling"
              onClick={() =>
                actions.onToggleOverrideSampling(!snapshot.overrideSampling)
              }
              role="switch"
              type="button"
            >
              <motion.span
                animate={{ x: snapshot.overrideSampling ? 16 : 0 }}
                aria-hidden="true"
                className="block size-5 rounded-full bg-white shadow-xs"
                initial={false}
                transition={profile.springSnappy}
              />
            </button>
          </RowFrame>

          {snapshot.overrideSampling && (
            <>
              <RowFrame
                description="Sampling randomness between 0.0 and 2.0."
                icon={<Thermometer className="size-3.5" strokeWidth={2} />}
                label="Temperature"
              >
                <input
                  aria-label="Temperature"
                  className="h-8 w-24 rounded-lg bg-black/5 px-2.5 text-right text-xs tabular-nums text-zinc-900 outline-hidden focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:bg-white/5 dark:text-zinc-100"
                  id="stGenTemp"
                  max={2}
                  min={0}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v)) actions.onChangeTemperature(v);
                  }}
                  step={0.1}
                  type="number"
                  value={snapshot.temperature}
                />
              </RowFrame>

              <RowFrame
                description="Nucleus sampling probability cutoff between 0.0 and 1.0."
                icon={<SlidersHorizontal className="size-3.5" strokeWidth={2} />}
                label="Top-P"
              >
                <input
                  aria-label="Top-P"
                  className="h-8 w-24 rounded-lg bg-black/5 px-2.5 text-right text-xs tabular-nums text-zinc-900 outline-hidden focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:bg-white/5 dark:text-zinc-100"
                  id="stGenTopP"
                  max={1}
                  min={0}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v)) actions.onChangeTopP(v);
                  }}
                  step={0.05}
                  type="number"
                  value={snapshot.topP}
                />
              </RowFrame>

              <RowFrame
                description="Upper token budget per generated response."
                icon={<ArrowUpRight className="size-3.5" strokeWidth={2} />}
                label="Max output tokens"
              >
                <input
                  aria-label="Max output tokens"
                  className="h-8 w-28 rounded-lg bg-black/5 px-2.5 text-right text-xs tabular-nums text-zinc-900 outline-hidden focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:bg-white/5 dark:text-zinc-100"
                  id="stGenMaxTokens"
                  max={128000}
                  min={1024}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (Number.isFinite(v) && v > 0) actions.onChangeMaxTokens(v);
                  }}
                  step={1024}
                  type="number"
                  value={snapshot.maxTokens}
                />
              </RowFrame>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
