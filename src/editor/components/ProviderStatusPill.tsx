import {
  ChevronDown,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Settings2,
  Sparkles,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { MorphActionButton, useMorphActionState } from "@/editor/components/MorphActionButton";
import { ProviderLogo } from "@/editor/components/ProviderLogo";
import { useMotionProfile } from "@/editor/lib/motion-presets";
import {
  isSafeHttpsUrl,
  type ProviderStatusSnapshot,
} from "@/editor/lib/shell-state";
import { cn } from "@/lib/utils";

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
  const profile = useMotionProfile();
  const retryMorph = useMorphActionState(1600);
  const [open, setOpen] = useState(false);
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

  const handleRetry = () => {
    void retryMorph.runAction(async () => {
      await onRetry();
    });
  };

  return (
    <div className="relative inline-flex" ref={rootRef}>
      <button
        aria-controls={panelId}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Provider status: ${provider.pillLabel}`}
        className={cn(
          "inline-flex h-8 items-center gap-2 rounded-full bg-slate-100 px-2.5 text-xs text-slate-800 ring-1 ring-slate-900/10 outline-hidden transition-colors duration-150 hover:bg-slate-200/80 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:bg-white/5 dark:text-zinc-200 dark:ring-0 dark:hover:bg-white/10 dark:focus-visible:ring-zinc-400/50",
          open && "bg-slate-200/90 text-slate-950 dark:bg-white/10 dark:text-zinc-100"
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
            "size-3.5 shrink-0 text-slate-500 transition-transform duration-150 dark:text-zinc-400",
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
            className="absolute top-full right-0 z-50 mt-2 w-72 origin-top-right rounded-2xl bg-white p-3 shadow-[0_16px_38px_-8px_rgb(15_23_42/0.20)] ring-1 ring-slate-900/12 dark:bg-zinc-900 dark:ring-white/10"
            exit={{ opacity: 0, scale: 0.96, y: -4, transition: profile.exitFast }}
            id={panelId}
            initial={{ opacity: 0, scale: 0.96, y: -5 }}
            role="dialog"
            transition={profile.springPopover}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  {provider.logoUrl ? (
                    <ProviderLogo
                      logoCode={provider.logoCode}
                      logoDarkUrl={provider.logoDarkUrl}
                      logoPadded={provider.logoPadded}
                      logoUrl={provider.logoUrl}
                      name={provider.providerName}
                      size="sm"
                    />
                  ) : (
                    <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", dotClass)} />
                  )}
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

            <div className="mt-3 space-y-1 border-t border-slate-200/80 pt-2.5 text-xs dark:border-white/10">
              <div className="flex items-center justify-between gap-2 rounded-lg px-1.5 py-1">
                <span className="text-slate-600 dark:text-zinc-400">Model</span>
                <span className="max-w-[160px] truncate font-medium text-slate-900 dark:text-zinc-100">
                  {provider.modelLabel}
                </span>
              </div>
              {provider.endpointHost && (
                <div className="flex items-center justify-between gap-2 rounded-lg px-1.5 py-1">
                  <span className="text-slate-600 dark:text-zinc-400">Endpoint</span>
                  <span className="max-w-[160px] truncate font-mono text-[11px] text-slate-700 dark:text-zinc-300">
                    {provider.endpointHost}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 rounded-lg px-1.5 py-1">
                <span className="text-slate-600 dark:text-zinc-400">Catalog</span>
                <span className="tabular-nums text-slate-700 dark:text-zinc-300">
                  {provider.modelsCount} {provider.modelsCount === 1 ? "model" : "models"}
                </span>
              </div>
            </div>

            {!provider.ready && (
              <div className="mt-2 space-y-1 border-t border-slate-200/80 pt-2 dark:border-white/10">
                {provider.requiresKey && isSafeHttpsUrl(provider.apiKeyUrl) && (
                  <a
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-medium text-blue-950 outline-hidden transition-colors duration-150 hover:bg-blue-950/8 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-zinc-100 dark:hover:bg-white/10"
                    data-testid="pill-get-api-key"
                    href={provider.apiKeyUrl}
                    onClick={() => setOpen(false)}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <KeyRound
                        aria-hidden="true"
                        className="size-3.5 shrink-0 text-blue-900 dark:text-zinc-300"
                        strokeWidth={2}
                      />
                      <span className="truncate">Get API key</span>
                    </span>
                    <ExternalLink
                      aria-hidden="true"
                      className="size-3.5 shrink-0 text-slate-500 dark:text-zinc-400"
                      strokeWidth={2}
                    />
                  </a>
                )}

                <button
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-slate-800 outline-hidden transition-colors duration-150 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-zinc-200 dark:hover:bg-white/5"
                  onClick={async () => {
                    await onEnableSimulation();
                    setOpen(false);
                  }}
                  type="button"
                >
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Sparkles className="size-3.5 text-slate-600 dark:text-zinc-400" strokeWidth={2} />
                    <span>Use Simulation Key</span>
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-500">
                    wf-sim-local
                  </span>
                </button>
              </div>
            )}

            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5 dark:border-white/10">
              <MorphActionButton
                busyLabel="Checking…"
                className="h-7 rounded-full px-3 text-xs font-medium text-slate-700 hover:bg-slate-900/8 hover:text-slate-950 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                idleIcon={<RefreshCw className="size-3.5 shrink-0" strokeWidth={2} />}
                idleLabel="Retry"
                onClick={handleRetry}
                phase={retryMorph.phase}
                successClassName="text-emerald-700 dark:text-emerald-400"
                successLabel="Checked"
              />

              <button
                className="inline-flex h-7 items-center gap-1.5 rounded-full bg-blue-950 px-3 text-xs font-medium text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(15_23_42/0.18)] outline-hidden transition-colors duration-150 hover:bg-blue-900 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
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
