import {
  AlertCircle,
  Brain,
  ChevronDown,
  Eye,
  RefreshCw,
  Search,
  Settings2,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { deriveEffortDisplay } from "@/editor/lib/composer-state";
import {
  buildModelPickerRows,
  computeVirtualWindow,
  EFFORT_OPTIONS,
  formatContextLength,
  makeModelKey,
  supportsThinkingBudget,
  type ModelCatalogItem,
} from "@/editor/lib/model-picker";
import { useMotionProfile } from "@/editor/lib/motion-presets";
import { cn } from "@/lib/utils";

const LIST_VIEWPORT_HEIGHT = 240;

function ProviderLogoBadge({
  providerId,
  providerName,
}: {
  providerId?: string;
  providerName?: string;
}) {
  const id = (providerId || "").toLowerCase();
  const label = providerName || providerId || "Provider";

  if (id.includes("anthropic") || id.includes("claude")) {
    return (
      <span
        aria-hidden="true"
        className="flex size-4 shrink-0 items-center justify-center rounded-[3px] bg-orange-500/15 text-orange-600 dark:bg-orange-400/15 dark:text-orange-400"
        title={label}
      >
        <svg className="size-3" fill="currentColor" viewBox="0 0 16 16">
          <path d="M9.6 3h2l3.4 10h-2l-.7-2.2H9.2L8.5 13H6.6L9.6 3Zm.2 6.1h1.9l-.95-3.1-.95 3.1ZM4.3 3h1.9L9 13H7L4.3 3Z" />
        </svg>
      </span>
    );
  }
  if (id.includes("openai")) {
    return (
      <span
        aria-hidden="true"
        className="flex size-4 shrink-0 items-center justify-center rounded-[3px] bg-black/5 text-zinc-800 dark:bg-white/10 dark:text-zinc-200"
        title={label}
      >
        <svg className="size-3" fill="none" stroke="currentColor" strokeWidth={1.6} viewBox="0 0 16 16">
          <circle cx="8" cy="8" r="5" />
          <path d="M8 3v10M3.7 5.5l8.6 5M12.3 5.5l-8.6 5" />
        </svg>
      </span>
    );
  }
  if (id.includes("openrouter")) {
    return (
      <span
        aria-hidden="true"
        className="flex size-4 shrink-0 items-center justify-center rounded-[3px] bg-black/5 text-zinc-700 dark:bg-white/10 dark:text-zinc-200"
        title={label}
      >
        <svg className="size-3" fill="none" stroke="currentColor" strokeWidth={1.7} viewBox="0 0 16 16">
          <path d="M3 11.5h2.5l3-7H13M10.5 2.5L13 4.5l-2.5 2M3 4.5h2.5l1.1 2.6M9.6 9.1l.9 2.4H13M10.5 9.5l2.5 2-2.5 2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    );
  }
  if (id.includes("lmstudio") || id.includes("ollama") || id.includes("strata") || id.includes("local")) {
    return (
      <span
        aria-hidden="true"
        className="flex size-4 shrink-0 items-center justify-center rounded-[3px] bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-400"
        title={label}
      >
        <svg className="size-3" fill="none" stroke="currentColor" strokeWidth={1.7} viewBox="0 0 16 16">
          <rect height="9" rx="1.5" width="11" x="2.5" y="2.5" />
          <path d="M5 13.5h6M6 6.5l1.5 1.5L6 9.5M8.5 9.5h2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    );
  }
  if (id.includes("gemini") || id.includes("google")) {
    return (
      <span
        aria-hidden="true"
        className="flex size-4 shrink-0 items-center justify-center rounded-[3px] bg-blue-500/15 text-blue-600 dark:bg-blue-400/15 dark:text-blue-400"
        title={label}
      >
        <svg className="size-3" fill="currentColor" viewBox="0 0 16 16">
          <path d="M8 1.5c.6 3.3 3.2 5.9 6.5 6.5-3.3.6-5.9 3.2-6.5 6.5-.6-3.3-3.2-5.9-6.5-6.5C4.8 7.4 7.4 4.8 8 1.5Z" />
        </svg>
      </span>
    );
  }

  const initial = (label.trim()[0] || "M").toUpperCase();
  return (
    <span
      aria-hidden="true"
      className="flex size-4 shrink-0 items-center justify-center rounded-[3px] bg-black/5 text-[10px] font-semibold leading-none text-zinc-600 dark:bg-white/10 dark:text-zinc-300"
      title={label}
    >
      {initial}
    </span>
  );
}

export interface ModelPickerProps {
  mode: "composer" | "settings";
  models: ModelCatalogItem[];
  selectedModelId: string;
  selectedProviderId?: string;
  globalDefaultModelId?: string;
  globalDefaultProviderId?: string;
  isProjectOverride?: boolean;
  activeEffort?: string;
  recentKeys?: string[];
  loading?: boolean;
  providerError?: string;
  providerName?: string;
  placeholder?: string;
  allowClear?: boolean;
  clearLabel?: string;
  clearDescription?: string;
  prioritizeVision?: boolean;
  id?: string;
  ariaLabel?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSelect: (modelId: string, providerId: string) => void;
  onClear?: () => void;
  onMakeDefault?: (modelId: string, providerId: string) => void;
  onSelectEffort?: (effort: string) => void;
  onSyncModels?: () => Promise<void> | void;
  onEnableSimulation?: () => Promise<void> | void;
  onManageProviders?: () => void;
}

function DetentEffortTrack({
  value,
  onChange,
  labelId,
}: {
  value: string;
  onChange: (effortId: string) => void;
  labelId: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const normalized = (value || "auto").toLowerCase();
  const activeIdx = Math.max(
    0,
    EFFORT_OPTIONS.findIndex((o) => o.id === normalized)
  );
  const count = EFFORT_OPTIONS.length;

  const indexAt = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect) return activeIdx;
    const share = (clientX - rect.left) / rect.width;
    return Math.min(count - 1, Math.max(0, Math.floor(share * count)));
  };

  const profile = useMotionProfile();
  const commitIdx = (idx: number) => {
    const opt = EFFORT_OPTIONS[idx];
    if (opt && opt.id !== normalized) {
      onChange(opt.id);
    }
  };

  return (
    <div>
      <div
        aria-labelledby={labelId}
        aria-valuemax={count - 1}
        aria-valuemin={0}
        aria-valuenow={activeIdx}
        aria-valuetext={EFFORT_OPTIONS[activeIdx]?.label}
        className="h-8 cursor-pointer touch-none select-none rounded-full bg-zinc-100 p-0.5 outline-hidden focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:bg-white/5"
        onKeyDown={(e) => {
          const moves: Record<string, number> = {
            ArrowLeft: activeIdx - 1,
            ArrowDown: activeIdx - 1,
            ArrowRight: activeIdx + 1,
            ArrowUp: activeIdx + 1,
            Home: 0,
            End: count - 1,
          };
          if (e.key in moves) {
            e.preventDefault();
            commitIdx(Math.min(count - 1, Math.max(0, moves[e.key])));
          }
        }}
        onLostPointerCapture={() => setDragging(false)}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
          commitIdx(indexAt(e.clientX));
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          commitIdx(indexAt(e.clientX));
        }}
        onPointerUp={() => setDragging(false)}
        role="slider"
        tabIndex={0}
      >
        <div className="relative flex h-full" ref={trackRef}>
          <span
            aria-hidden="true"
            className={cn(
              "absolute inset-y-0 left-0 rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.08)] ring-1 ring-black/5 transition-[translate,width] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none dark:bg-zinc-700 dark:ring-white/10",
              dragging && "duration-150"
            )}
            style={{
              translate: `${activeIdx * 100}% 0`,
              width: `${100 / count}%`,
            }}
          />
          {EFFORT_OPTIONS.map((opt, idx) => (
            <span
              aria-hidden="true"
              className={cn(
                "relative flex flex-1 items-center justify-center text-xs transition-colors duration-150",
                idx === activeIdx
                  ? "font-medium text-zinc-900 dark:text-white"
                  : "text-zinc-500 dark:text-zinc-400"
              )}
              key={opt.id}
            >
              {opt.label}
            </span>
          ))}
        </div>
      </div>

      <div className="relative mt-1.5 h-4 overflow-hidden">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.p
            animate={{ opacity: 1, y: 0 }}
            className="truncate text-[11px] text-zinc-500 dark:text-zinc-400"
            exit={{ opacity: 0, y: profile.reduced ? 0 : -2 }}
            initial={{ opacity: 0, y: profile.reduced ? 0 : 2 }}
            key={EFFORT_OPTIONS[activeIdx]?.id}
            transition={profile.easeFast}
          >
            {EFFORT_OPTIONS[activeIdx]?.hint}
          </motion.p>
        </AnimatePresence>
      </div>
    </div>
  );
}

export function ModelPicker({
  mode,
  models,
  selectedModelId,
  selectedProviderId = "",
  globalDefaultModelId = "",
  globalDefaultProviderId = "",
  isProjectOverride = false,
  activeEffort = "auto",
  recentKeys = [],
  loading = false,
  providerError = "",
  providerName = "Provider",
  placeholder = "Select model",
  allowClear = false,
  clearLabel = "Follow Build model",
  clearDescription = "Inherit whichever model is assigned to Build",
  prioritizeVision = false,
  id,
  ariaLabel,
  open: openProp,
  onOpenChange,
  onSelect,
  onClear,
  onMakeDefault,
  onSelectEffort,
  onSyncModels,
  onEnableSimulation,
  onManageProviders,
}: ModelPickerProps) {
  const profile = useMotionProfile();
  const [innerOpen, setInnerOpen] = useState(false);
  const open = openProp !== undefined ? openProp : innerOpen;
  const setOpen = (next: boolean) => {
    if (openProp === undefined) setInnerOpen(next);
    onOpenChange?.(next);
  };

  const [query, setQuery] = useState("");
  const [scrollTop, setScrollTop] = useState(0);
  const [activeRowIdx, setActiveRowIdx] = useState<number>(-1);
  const [syncing, setSyncing] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const listboxId = useId();
  const effortLabelId = useId();

  const selectedModel = useMemo(() => {
    if (!selectedModelId) return null;
    return (
      models.find(
        (m) =>
          m.id === selectedModelId &&
          (!selectedProviderId || m.providerId === selectedProviderId)
      ) ||
      models.find((m) => m.id === selectedModelId) ||
      null
    );
  }, [models, selectedModelId, selectedProviderId]);

  const rows = useMemo(
    () =>
      buildModelPickerRows({
        models,
        query,
        recentKeys,
        activeProviderId: selectedProviderId,
        allowClear,
        clearLabel,
        clearDescription,
        prioritizeVision,
      }),
    [
      models,
      query,
      recentKeys,
      selectedProviderId,
      allowClear,
      clearLabel,
      clearDescription,
      prioritizeVision,
    ]
  );

  const selectableIndices = useMemo(() => {
    const out: number[] = [];
    rows.forEach((r, idx) => {
      if (r.kind === "model" || r.kind === "clear") out.push(idx);
    });
    return out;
  }, [rows]);

  const virtual = useMemo(
    () =>
      computeVirtualWindow({
        rows,
        scrollTop,
        viewportHeight: LIST_VIEWPORT_HEIGHT,
        overscan: 6,
      }),
    [rows, scrollTop]
  );

  // Reset search & focus search box whenever popover opens
  useEffect(() => {
    if (!open) {
      setQuery("");
      setScrollTop(0);
      return;
    }
    const selIdx = rows.findIndex(
      (r) =>
        r.kind === "model" &&
        r.item.id === selectedModelId &&
        (!selectedProviderId || r.item.providerId === selectedProviderId)
    );
    setActiveRowIdx(selIdx >= 0 ? selIdx : selectableIndices[0] ?? -1);
    const frame = requestAnimationFrame(() => {
      searchRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Keep activeRowIdx valid as search filters rows
  useEffect(() => {
    if (!open) return;
    if (!selectableIndices.length) {
      setActiveRowIdx(-1);
      return;
    }
    if (!selectableIndices.includes(activeRowIdx)) {
      setActiveRowIdx(selectableIndices[0]);
      if (listRef.current) {
        listRef.current.scrollTop = 0;
        setScrollTop(0);
      }
    }
  }, [open, selectableIndices, activeRowIdx]);

  // Outside click & Escape handling (capture phase prevents parent Settings modal from closing on Esc)
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const scrollRowIntoView = (rowIdx: number) => {
    const container = listRef.current;
    if (!container || rowIdx < 0 || rowIdx >= rows.length) return;
    const top = virtual.offsetByIndex[rowIdx] ?? 0;
    const h = rows[rowIdx].kind === "model" ? 46 : 40;
    const stickyPad = virtual.stickyHeaderLabel ? 28 : 0;
    if (top - stickyPad < container.scrollTop) {
      container.scrollTop = Math.max(0, top - stickyPad);
      setScrollTop(container.scrollTop);
    } else if (top + h > container.scrollTop + LIST_VIEWPORT_HEIGHT) {
      container.scrollTop = top + h - LIST_VIEWPORT_HEIGHT;
      setScrollTop(container.scrollTop);
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!selectableIndices.length) return;
    const pos = selectableIndices.indexOf(activeRowIdx);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const nextIdx =
        selectableIndices[pos >= 0 ? (pos + 1) % selectableIndices.length : 0];
      setActiveRowIdx(nextIdx);
      scrollRowIntoView(nextIdx);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prevIdx =
        selectableIndices[
          pos >= 0
            ? (pos - 1 + selectableIndices.length) % selectableIndices.length
            : selectableIndices.length - 1
        ];
      setActiveRowIdx(prevIdx);
      scrollRowIntoView(prevIdx);
    } else if (e.key === "Home") {
      e.preventDefault();
      const first = selectableIndices[0];
      setActiveRowIdx(first);
      scrollRowIntoView(first);
    } else if (e.key === "End") {
      e.preventDefault();
      const last = selectableIndices[selectableIndices.length - 1];
      setActiveRowIdx(last);
      scrollRowIntoView(last);
    } else if (e.key === "Enter" && activeRowIdx >= 0) {
      e.preventDefault();
      const row = rows[activeRowIdx];
      if (!row) return;
      if (row.kind === "clear") {
        onClear?.();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (row.kind === "model") {
        onSelect(row.item.id, row.item.providerId);
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
  };

  const handleSync = async () => {
    if (!onSyncModels || syncing) return;
    setSyncing(true);
    try {
      await onSyncModels();
    } finally {
      setSyncing(false);
    }
  };

  const showThinkingEffort =
    mode === "composer" &&
    Boolean(onSelectEffort) &&
    supportsThinkingBudget(selectedModel);
  const effortDisplay = deriveEffortDisplay(activeEffort);

  const displayName = selectedModel
    ? selectedModel.name || selectedModel.id.split("/").pop() || selectedModel.id
    : selectedModelId
      ? selectedModelId.split("/").pop() || selectedModelId
      : placeholder;

  const isBusy = loading || syncing;
  const hasModels = models.length > 0;
  const totalModelsCount = models.length;
  const matchCount = rows.filter((r) => r.kind === "model").length;

  return (
    <div
      className={cn(
        "relative inline-flex items-center gap-1",
        mode === "settings" ? "w-full max-w-[320px]" : "min-w-0"
      )}
      ref={rootRef}
    >
      {/* Trigger Pill */}
      {mode === "composer" ? (
        <button
          aria-controls={panelId}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={ariaLabel || `Select model: ${displayName}`}
          className={cn(
            "inline-flex h-8 min-w-0 max-w-[160px] items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-black/5 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-200 dark:hover:bg-white/10 dark:hover:text-zinc-100",
            open && "bg-black/5 text-zinc-900 dark:bg-white/10 dark:text-zinc-100"
          )}
          id={id || "btnWsModelEffort"}
          onClick={() => setOpen(!open)}
          ref={triggerRef}
          title={
            selectedModelId
              ? `${selectedModelId} (${selectedModel?.providerName || providerName})${
                  isProjectOverride ? " · Project override" : ""
                }`
              : `Select model (${providerName})`
          }
          type="button"
        >
          {isProjectOverride ? (
            <span
              aria-hidden="true"
              className="size-1.5 shrink-0 rounded-full bg-orange-500"
              title="Project model override"
            />
          ) : selectedModel ? (
            <ProviderLogoBadge
              providerId={selectedModel.providerId}
              providerName={selectedModel.providerName}
            />
          ) : null}
          <span className="truncate" id="wsModelEffortLabel">
            {displayName}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-3.5 shrink-0 text-zinc-400 transition-transform duration-150",
              open && "rotate-180"
            )}
            strokeWidth={2}
          />
        </button>
      ) : (
        <button
          aria-controls={panelId}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={ariaLabel || placeholder}
          className={cn(
            "inline-flex h-9 w-full items-center justify-between gap-2 rounded-full bg-slate-100 px-3 text-left text-xs text-slate-900 ring-1 ring-slate-900/10 outline-hidden transition-colors duration-150 hover:bg-slate-200/80 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:bg-white/5 dark:text-zinc-100 dark:ring-0 dark:hover:bg-white/10 dark:focus-visible:ring-zinc-400/50",
            open && "bg-slate-200/90 dark:bg-white/10"
          )}
          id={id}
          onClick={() => setOpen(!open)}
          ref={triggerRef}
          type="button"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <span
              className={cn(
                "truncate font-medium",
                !selectedModelId && "font-normal text-slate-600 dark:text-zinc-400"
              )}
            >
              {displayName}
            </span>
            {selectedModel && (
              <span className="shrink-0 text-[11px] text-slate-500 dark:text-zinc-500">
                {selectedModel.providerName}
              </span>
            )}
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            {selectedModel?.contextLength ? (
              <span className="text-[11px] tabular-nums text-slate-500 dark:text-zinc-500">
                {formatContextLength(selectedModel.contextLength)}
              </span>
            ) : null}
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "size-3.5 text-slate-500 transition-transform duration-150 dark:text-zinc-400",
                open && "rotate-180"
              )}
              strokeWidth={2}
            />
          </span>
        </button>
      )}

      {/* Conditional Rising 3-Bar Effort Glyph (Composer only, hidden if unsupported or auto/off) */}
      {showThinkingEffort && effortDisplay.visible && (
        <button
          aria-label={`Thinking effort: ${effortDisplay.label}. Change`}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-2 text-xs text-zinc-600 outline-hidden transition-colors duration-150 hover:bg-black/5 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-zinc-100"
          onClick={() => setOpen(!open)}
          title={`Thinking effort: ${effortDisplay.label}`}
          type="button"
        >
          <span aria-hidden="true" className="inline-flex h-3 items-end gap-[2px]">
            {[1, 2, 3].map((bar) => (
              <span
                className={cn(
                  "w-[3px] rounded-full transition-colors duration-150",
                  bar === 1 ? "h-1.5" : bar === 2 ? "h-2.5" : "h-3",
                  bar <= effortDisplay.activeBars
                    ? "bg-orange-500 dark:bg-orange-400"
                    : "bg-zinc-300 dark:bg-zinc-600"
                )}
                key={bar}
              />
            ))}
          </span>
        </button>
      )}

      {/* Searchable Virtualized Popover */}
      <AnimatePresence>
        {open && (
          <motion.div
            animate={{ opacity: 1, scale: 1, y: 0 }}
            aria-label={ariaLabel || "Select model"}
            className={cn(
              "z-50 rounded-2xl bg-white p-2 shadow-[0_16px_38px_-8px_rgb(15_23_42/0.20)] ring-1 ring-slate-900/12 dark:bg-zinc-900 dark:ring-white/10",
              mode === "composer"
                ? "fixed inset-x-3 bottom-[84px] origin-bottom sm:absolute sm:inset-x-auto sm:bottom-full sm:left-0 sm:mb-2 sm:w-80 sm:max-w-[calc(100vw-2rem)] sm:origin-bottom-left"
                : "absolute top-full right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] origin-top-right"
            )}
            data-model-picker-panel="1"
            exit={{
              opacity: 0,
              scale: profile.reduced ? 1 : 0.96,
              y: profile.reduced ? 0 : mode === "composer" ? 5 : -5,
              transition: profile.exitFast,
            }}
            id={panelId}
            initial={{
              opacity: 0,
              scale: profile.reduced ? 1 : 0.95,
              y: profile.reduced ? 0 : mode === "composer" ? 6 : -6,
            }}
            role="dialog"
            transition={profile.springPopover}
          >
            {/* Search Input Bar */}
            <div className="relative flex items-center">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 size-3.5 text-slate-500 dark:text-zinc-500"
                strokeWidth={2}
              />
              <input
                aria-activedescendant={
                  activeRowIdx >= 0 && rows[activeRowIdx]
                    ? `${listboxId}-opt-${activeRowIdx}`
                    : undefined
                }
                aria-autocomplete="list"
                aria-controls={listboxId}
                aria-label="Search models"
                className="h-8 w-full rounded-full bg-slate-100/90 pr-14 pl-8 text-xs text-slate-900 ring-1 ring-slate-900/10 placeholder:text-slate-500 outline-hidden focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:bg-white/5 dark:text-zinc-100 dark:ring-0 dark:placeholder:text-zinc-500 dark:focus-visible:bg-white/5 dark:focus-visible:ring-zinc-400/50"
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Search models…"
                ref={searchRef}
                role="combobox"
                aria-expanded={true}
                type="text"
                value={query}
              />
              <div className="absolute right-2 flex items-center gap-1">
                {query ? (
                  <button
                    aria-label="Clear search"
                    className="flex size-5 items-center justify-center rounded-full text-zinc-400 outline-hidden hover:bg-black/10 hover:text-zinc-900 dark:text-zinc-500 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                    onClick={() => {
                      setQuery("");
                      searchRef.current?.focus();
                    }}
                    type="button"
                  >
                    <X className="size-3" strokeWidth={2.5} />
                  </button>
                ) : (
                  hasModels && (
                    <span className="text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
                      {totalModelsCount}
                    </span>
                  )
                )}
              </div>
            </div>

            {/* Provider Unreachable / Error State */}
            {providerError && (
              <div className="mt-2 flex items-start gap-2 rounded-lg bg-red-500/10 px-2.5 py-2 text-xs text-red-600 dark:text-red-400">
                <AlertCircle
                  aria-hidden="true"
                  className="mt-0.5 size-3.5 shrink-0"
                  strokeWidth={2}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">Provider unreachable</p>
                  <p className="mt-0.5 truncate text-[11px] opacity-85">
                    {providerError}
                  </p>
                </div>
                {onSyncModels && (
                  <button
                    className="shrink-0 rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-medium outline-hidden hover:bg-red-500/20"
                    onClick={handleSync}
                    type="button"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            {/* Loading State */}
            {isBusy && !hasModels ? (
              <div className="mt-2 space-y-1.5 px-1 py-4 text-center">
                <RefreshCw
                  aria-hidden="true"
                  className="mx-auto size-4 animate-spin text-zinc-400 dark:text-zinc-500"
                  strokeWidth={2}
                />
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Syncing models from {providerName}…
                </p>
              </div>
            ) : !hasModels ? (
              /* Empty Catalog State */
              <div className="mt-2 rounded-lg bg-black/[0.03] px-3 py-4 text-center dark:bg-white/[0.03]">
                <p className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
                  No models synced yet
                </p>
                <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Sync {providerName}, enable the built-in Simulation Key, or configure a provider.
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                  {onSyncModels && (
                    <button
                      className="inline-flex h-7 items-center gap-1 rounded-full bg-black/5 px-2.5 text-xs font-medium text-zinc-700 outline-hidden hover:bg-black/10 dark:bg-white/10 dark:text-zinc-200 dark:hover:bg-white/15"
                      onClick={handleSync}
                      type="button"
                    >
                      <RefreshCw className="size-3" strokeWidth={2} />
                      <span>Sync</span>
                    </button>
                  )}
                  {onEnableSimulation && (
                    <button
                      className="inline-flex h-7 items-center gap-1 rounded-full bg-zinc-900 px-3 text-xs font-medium text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(0_0_0/0.16)] outline-hidden hover:bg-zinc-800 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
                      onClick={async () => {
                        await onEnableSimulation();
                      }}
                      type="button"
                    >
                      <Sparkles className="size-3" strokeWidth={2} />
                      <span>Simulate</span>
                    </button>
                  )}
                </div>
              </div>
            ) : rows.length === 0 ? (
              /* No Search Matches State */
              <div className="mt-2 px-3 py-6 text-center">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  No models match &ldquo;{query.trim()}&rdquo;
                </p>
                <div className="mt-2.5 flex items-center justify-center gap-1.5">
                  <button
                    className="inline-flex h-7 items-center rounded-full bg-black/5 px-3 text-xs font-medium text-zinc-700 outline-hidden hover:bg-black/10 dark:bg-white/10 dark:text-zinc-200 dark:hover:bg-white/15"
                    onClick={() => {
                      setQuery("");
                      searchRef.current?.focus();
                    }}
                    type="button"
                  >
                    Clear search
                  </button>
                  {onSyncModels && (
                    <button
                      className="inline-flex h-7 items-center gap-1 rounded-full bg-zinc-900 px-3 text-xs font-medium text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(0_0_0/0.16)] outline-hidden hover:bg-zinc-800 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
                      onClick={handleSync}
                      type="button"
                    >
                      <RefreshCw className="size-3" strokeWidth={2} />
                      <span>Sync models</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* Virtualized Scroll List (Handles 500+ models smoothly) */
              <div className="relative mt-2">
                {virtual.stickyHeaderLabel && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 z-10 flex h-7 items-center justify-between bg-white/95 px-2 text-[11px] font-medium text-zinc-400 backdrop-blur-[2px] dark:bg-zinc-900/95 dark:text-zinc-500"
                  >
                    <span className="truncate">{virtual.stickyHeaderLabel}</span>
                    <span className="tabular-nums">{virtual.stickyHeaderCount}</span>
                  </div>
                )}

                <div
                  aria-label="Available models"
                  className="overflow-y-auto overscroll-contain pr-0.5"
                  id={listboxId}
                  onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
                  ref={listRef}
                  role="listbox"
                  style={{ height: Math.min(LIST_VIEWPORT_HEIGHT, virtual.totalHeight) }}
                >
                  <div className="relative w-full" style={{ height: virtual.totalHeight }}>
                    {virtual.visibleRows.map(({ row, index, top, height }) => {
                      if (row.kind === "header") {
                        return (
                          <div
                            className="absolute inset-x-0 flex items-center justify-between px-2 text-[11px] font-medium text-zinc-400 dark:text-zinc-500"
                            key={row.id}
                            role="presentation"
                            style={{ top, height }}
                          >
                            <span className="truncate">{row.label}</span>
                            <span className="tabular-nums">{row.count}</span>
                          </div>
                        );
                      }

                      if (row.kind === "clear") {
                        const isSelected = !selectedModelId;
                        const isHighlighted = index === activeRowIdx;
                        return (
                          <button
                            aria-selected={isSelected}
                            className={cn(
                              "absolute inset-x-0 flex items-center justify-between gap-2 rounded-lg px-2 text-left outline-hidden transition-colors duration-150",
                              isHighlighted || isSelected
                                ? "bg-zinc-100 text-zinc-900 dark:bg-white/10 dark:text-zinc-100"
                                : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/5"
                            )}
                            id={`${listboxId}-opt-${index}`}
                            key={row.id}
                            onClick={() => {
                              onClear?.();
                              setOpen(false);
                              triggerRef.current?.focus();
                            }}
                            onMouseEnter={() => setActiveRowIdx(index)}
                            role="option"
                            style={{ top, height }}
                            type="button"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-xs font-medium">
                                {row.label}
                              </span>
                              <span className="block truncate text-[11px] text-zinc-400 dark:text-zinc-500">
                                {row.description}
                              </span>
                            </span>
                            {isSelected && (
                              <span className="flex size-4 shrink-0 items-center justify-center">
                                <svg
                                  aria-hidden="true"
                                  className="size-4 text-zinc-900 dark:text-zinc-100"
                                  fill="none"
                                  viewBox="0 0 16 16"
                                >
                                  <path
                                    d="M3.5 8.5 6.5 11.5 12.5 4.5"
                                    stroke="currentColor"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={1.75}
                                  />
                                </svg>
                              </span>
                            )}
                          </button>
                        );
                      }

                      const item = row.item;
                      const isSelected =
                        item.id === selectedModelId &&
                        (!selectedProviderId || item.providerId === selectedProviderId);
                      const isHighlighted = index === activeRowIdx;
                      const ctxLabel = formatContextLength(item.contextLength);
                      const isGlobalDefault =
                        Boolean(globalDefaultModelId) &&
                        item.id === globalDefaultModelId &&
                        (!globalDefaultProviderId ||
                          item.providerId === globalDefaultProviderId);
                      const showMakeDefault =
                        mode === "composer" &&
                        Boolean(onMakeDefault) &&
                        !isGlobalDefault &&
                        (isSelected || isHighlighted);

                      return (
                        <div
                          aria-selected={isSelected}
                          className={cn(
                            "group absolute inset-x-0 flex cursor-pointer items-center gap-2 rounded-lg px-2 transition-colors duration-150",
                            isHighlighted
                              ? "bg-zinc-100 dark:bg-white/10"
                              : isSelected
                                ? "bg-zinc-100/70 dark:bg-white/[0.06]"
                                : "hover:bg-zinc-100 dark:hover:bg-white/5"
                          )}
                          data-model-row-id={makeModelKey(item.providerId, item.id)}
                          id={`${listboxId}-opt-${index}`}
                          key={row.id}
                          onClick={() => {
                            onSelect(item.id, item.providerId);
                            setOpen(false);
                            triggerRef.current?.focus();
                          }}
                          onMouseEnter={() => setActiveRowIdx(index)}
                          role="option"
                          style={{ top, height }}
                        >
                          <ProviderLogoBadge
                            providerId={item.providerId}
                            providerName={item.providerName}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                                {item.name || item.id.split("/").pop() || item.id}
                              </span>
                              {item.free && (
                                <span className="shrink-0 rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium leading-none text-emerald-600 dark:text-emerald-400">
                                  Free
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 dark:text-zinc-500">
                              <span className="truncate">
                                {row.group === "Recent" || row.group === "Matches"
                                  ? `${item.providerName} · ${item.id}`
                                  : item.id}
                              </span>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {showMakeDefault ? (
                              <button
                                className="rounded-full bg-black/5 px-2 py-0.5 text-[11px] font-medium text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-900 hover:text-white focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:bg-white/10 dark:text-zinc-200 dark:hover:bg-white dark:hover:text-zinc-900"
                                data-make-default="1"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onMakeDefault?.(item.id, item.providerId);
                                }}
                                title="Set as global default Build model"
                                type="button"
                              >
                                Make default
                              </button>
                            ) : (
                              <>
                                <span className="flex items-center gap-1 text-zinc-400 dark:text-zinc-500">
                                  {item.capabilities?.vision && (
                                    <span title="Supports image / vision input">
                                      <Eye aria-hidden="true" className="size-3" strokeWidth={2} />
                                    </span>
                                  )}
                                  {item.capabilities?.reasoning && (
                                    <span title="Supports thinking / reasoning effort">
                                      <Brain aria-hidden="true" className="size-3" strokeWidth={2} />
                                    </span>
                                  )}
                                  {item.capabilities?.tools && (
                                    <span title="Supports tool calling">
                                      <Wrench aria-hidden="true" className="size-3" strokeWidth={2} />
                                    </span>
                                  )}
                                </span>
                                {ctxLabel && (
                                  <span className="w-8 text-right text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
                                    {ctxLabel}
                                  </span>
                                )}
                              </>
                            )}

                            <span className="flex size-4 shrink-0 items-center justify-center">
                              {isSelected && (
                                <svg
                                  aria-hidden="true"
                                  className="size-4 text-zinc-900 dark:text-zinc-100"
                                  fill="none"
                                  viewBox="0 0 16 16"
                                >
                                  <motion.path
                                    animate={{ pathLength: 1 }}
                                    d="M3.5 8.5 6.5 11.5 12.5 4.5"
                                    initial={profile.reduced ? false : { pathLength: 0 }}
                                    stroke="currentColor"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={1.75}
                                    transition={profile.easeBase}
                                  />
                                </svg>
                              )}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Conditional Kokonut Detent Effort Track (only when model supports thinking budgets) */}
            {showThinkingEffort && onSelectEffort && (
              <div className="mt-2 border-t border-zinc-100 px-1 pt-2 dark:border-white/10">
                <div className="mb-1.5 flex items-baseline justify-between">
                  <p
                    className="text-xs font-medium text-zinc-900 dark:text-zinc-100"
                    id={effortLabelId}
                  >
                    Effort
                  </p>
                  <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                    ← → to adjust
                  </p>
                </div>
                <DetentEffortTrack
                  labelId={effortLabelId}
                  onChange={onSelectEffort}
                  value={activeEffort}
                />
              </div>
            )}

            {/* Footer Controls */}
            <div className="mt-2 flex items-center justify-between gap-2 border-t border-zinc-100 pt-1.5 dark:border-white/10">
              {onSyncModels ? (
                <button
                  className="inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs text-zinc-500 outline-hidden transition-colors duration-150 hover:bg-black/5 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                  disabled={isBusy}
                  onClick={handleSync}
                  type="button"
                >
                  <RefreshCw
                    aria-hidden="true"
                    className={cn("size-3", isBusy && "animate-spin")}
                    strokeWidth={2}
                  />
                  <span>
                    {isBusy
                      ? "Syncing…"
                      : query.trim()
                        ? `${matchCount} of ${totalModelsCount}`
                        : "Sync models"}
                  </span>
                </button>
              ) : (
                <span className="px-1 text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
                  {query.trim()
                    ? `${matchCount} of ${totalModelsCount}`
                    : `${totalModelsCount} models`}
                </span>
              )}

              {onManageProviders && (
                <button
                  className="inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-zinc-600 outline-hidden transition-colors duration-150 hover:bg-black/5 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                  onClick={() => {
                    setOpen(false);
                    onManageProviders();
                  }}
                  type="button"
                >
                  <Settings2 aria-hidden="true" className="size-3" strokeWidth={2} />
                  <span>Manage providers</span>
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
