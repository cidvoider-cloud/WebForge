import { ChevronDown, RefreshCw, Settings2, Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import type { ProviderStatusSnapshot } from "@/editor/lib/shell-state";
import { cn } from "@/lib/utils";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

interface ProviderStatusPillProps {
  provider: ProviderStatusSnapshot;
  onRetry: () => Promise<void>;
  onManageProviders: () => void;
  onEnableSimulation: () => Promise<void>;
}

export function ProviderStatusPill({
  provider,
  onRetry,
  onManageProviders,
  onEnableSimulation,
}: ProviderStatusPillProps) {
  const [open, setOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const dotClass =
    provider.tone === "connected" || provider.tone === "simulation"
      ? "bg-emerald-500"
      : provider.tone === "setup"
        ? "bg-orange-500"
        : "bg-red-500";

  const badgeClass =
    provider.tone === "connected" || provider.tone === "simulation"
      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
      : provider.tone === "setup"
        ? "bg-orange-500/10 text-orange-700 dark:text-orange-400"
        : "bg-red-500/10 text-red-600 dark:text-red-400";

  const handleRetry = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="relative inline-flex" ref={rootRef}>
      <button
        aria-controls={panelId}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Provider status: ${provider.pillLabel}`}
        className={cn(
          "inline-flex h-8 items-center gap-2 rounded-full bg-black/5 px-2.5 text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-black/10 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10",
          open && "bg-black/10 text-zinc-900 dark:bg-white/10 dark:text-zinc-100"
        )}
        id="btnProviderStatusPill"
        onClick={() => setOpen((v) => !v)}
        ref={triggerRef}
        type="button"
      >
        <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", dotClass)} />
        <span className="max-w-[168px] truncate font-medium">{provider.pillLabel}</span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-3.5 shrink-0 text-zinc-400 transition-transform duration-150",
            open && "rotate-180"
          )}
          strokeWidth={2}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            animate={{ opacity: 1, scale: 1, y: 0 }}
            aria-label="Provider connection status"
            className="absolute top-full right-0 z-50 mt-2 w-72 origin-top-right rounded-2xl bg-white p-3 shadow-[0_8px_24px_-8px_rgb(0_0_0/0.18)] ring-1 ring-black/10 dark:bg-zinc-900 dark:ring-white/10"
            exit={{ opacity: 0, scale: 0.97, y: -4 }}
            id={panelId}
            initial={{ opacity: 0, scale: 0.97, y: -4 }}
            role="dialog"
            transition={{ duration: 0.16, ease: EASE_OUT }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", dotClass)} />
                  <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {provider.providerName}
                  </p>
                </div>
                <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  {provider.detail}
                </p>
              </div>
              <span
                className={cn(
                  "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                  badgeClass
                )}
              >
                {provider.badgeLabel}
              </span>
            </div>

            <div className="mt-3 space-y-1 border-t border-zinc-100 pt-2.5 text-xs dark:border-white/10">
              <div className="flex items-center justify-between gap-2 rounded-lg px-1.5 py-1">
                <span className="text-zinc-500 dark:text-zinc-400">Model</span>
                <span className="max-w-[160px] truncate font-medium text-zinc-900 dark:text-zinc-100">
                  {provider.modelLabel}
                </span>
              </div>
              {provider.endpointHost && (
                <div className="flex items-center justify-between gap-2 rounded-lg px-1.5 py-1">
                  <span className="text-zinc-500 dark:text-zinc-400">Endpoint</span>
                  <span className="max-w-[160px] truncate font-mono text-[11px] text-zinc-600 dark:text-zinc-300">
                    {provider.endpointHost}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 rounded-lg px-1.5 py-1">
                <span className="text-zinc-500 dark:text-zinc-400">Catalog</span>
                <span className="tabular-nums text-zinc-600 dark:text-zinc-300">
                  {provider.modelsCount} {provider.modelsCount === 1 ? "model" : "models"}
                </span>
              </div>
            </div>

            {!provider.ready && (
              <div className="mt-2 border-t border-zinc-100 pt-2 dark:border-white/10">
                <button
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-100 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-200 dark:hover:bg-white/5"
                  onClick={async () => {
                    await onEnableSimulation();
                    setOpen(false);
                  }}
                  type="button"
                >
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Sparkles className="size-3.5 text-zinc-500 dark:text-zinc-400" strokeWidth={2} />
                    <span>Use Simulation Key</span>
                  </span>
                  <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                    wf-sim-local
                  </span>
                </button>
              </div>
            )}

            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-zinc-100 pt-2.5 dark:border-white/10">
              <button
                className="inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-zinc-600 outline-hidden transition-colors duration-150 hover:bg-black/5 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                disabled={retrying}
                onClick={handleRetry}
                type="button"
              >
                <RefreshCw
                  className={cn("size-3.5", retrying && "animate-spin")}
                  strokeWidth={2}
                />
                <span>{retrying ? "Checking…" : "Retry"}</span>
              </button>

              <button
                className="inline-flex h-7 items-center gap-1.5 rounded-full bg-zinc-900 px-3 text-xs font-medium text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(0_0_0/0.16)] outline-hidden transition-colors duration-150 hover:bg-zinc-800 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
                onClick={() => {
                  setOpen(false);
                  onManageProviders();
                }}
                type="button"
              >
                <Settings2 className="size-3.5" strokeWidth={2} />
                <span>Manage providers</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
