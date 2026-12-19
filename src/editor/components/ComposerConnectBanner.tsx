import { ExternalLink, Loader2 } from "lucide-react";
import { useState } from "react";
import {
  deriveConnectBannerCopy,
  type ConnectBannerReadiness,
} from "@/editor/lib/shell-state";
import { cn } from "@/lib/utils";

export interface ComposerConnectBannerProps {
  readiness: ConnectBannerReadiness;
  onPrimaryAction: () => Promise<void> | void;
  onSimulate: () => Promise<void> | void;
}

export function ComposerConnectBanner({
  readiness,
  onPrimaryAction,
  onSimulate,
}: ComposerConnectBannerProps) {
  const [busy, setBusy] = useState<"primary" | "simulate" | null>(null);
  const copy = deriveConnectBannerCopy(readiness);

  const handlePrimary = async () => {
    if (busy) return;
    setBusy("primary");
    try {
      await onPrimaryAction();
    } finally {
      setBusy(null);
    }
  };

  const handleSimulate = async () => {
    if (busy) return;
    setBusy("simulate");
    try {
      await onSimulate();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="flex items-center justify-between gap-2 rounded-2xl bg-black/[0.04] px-3 py-2 ring-1 ring-black/10 dark:bg-white/[0.06] dark:ring-white/10"
      data-composer-connect-banner="1"
      role="status"
      title={copy.title}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden="true"
          className={cn(
            "size-2 shrink-0 rounded-full",
            copy.tone === "offline" ? "bg-red-500" : "bg-orange-500"
          )}
        />
        <span className="truncate text-xs font-medium text-zinc-700 dark:text-zinc-200">
          {copy.message}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {copy.apiKeyUrl && (
          <a
            className="inline-flex h-7 items-center gap-1 rounded-full bg-blue-950/10 px-2.5 text-xs font-medium text-blue-950 outline-hidden transition-colors duration-150 hover:bg-blue-950/15 focus-visible:ring-2 focus-visible:ring-blue-500/50 dark:bg-white/10 dark:text-zinc-100 dark:hover:bg-white/15"
            data-composer-connect="get-key"
            href={copy.apiKeyUrl}
            rel="noopener noreferrer"
            target="_blank"
          >
            <span className="sm:hidden">Get key</span>
            <span className="hidden sm:inline">Get API key</span>
            <ExternalLink aria-hidden="true" className="size-3 opacity-75" strokeWidth={2} />
          </a>
        )}

        <button
          className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-medium text-zinc-600 outline-hidden transition-colors duration-150 hover:bg-black/5 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-zinc-100"
          data-composer-connect="simulate"
          disabled={busy !== null}
          onClick={handleSimulate}
          title="Use built-in local LLM Simulation Key (wf-sim-local)"
          type="button"
        >
          {busy === "simulate" && (
            <Loader2 aria-hidden="true" className="size-3 animate-spin" strokeWidth={2} />
          )}
          <span>Simulate</span>
        </button>

        <button
          className="inline-flex h-7 items-center gap-1 rounded-full bg-zinc-900 px-3 text-xs font-medium text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(0_0_0/0.16)] outline-hidden transition-colors duration-150 hover:bg-zinc-800 focus-visible:ring-2 focus-visible:ring-zinc-400/50 disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
          data-composer-connect="primary"
          disabled={busy !== null}
          onClick={handlePrimary}
          type="button"
        >
          {busy === "primary" && (
            <Loader2 aria-hidden="true" className="size-3 animate-spin" strokeWidth={2} />
          )}
          <span>{copy.primaryLabel}</span>
        </button>
      </div>
    </div>
  );
}
