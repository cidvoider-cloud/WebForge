import { Moon, RotateCcw, Sun } from "lucide-react";
import { MotionConfig } from "motion/react";
import { type ReactNode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import AIAttachment from "@/components/kokonut/ai-attachment";
import AIConnect from "@/components/kokonut/ai-connect";
import AIContextMeter from "@/components/kokonut/ai-context-meter";
import AIDiffReview from "@/components/kokonut/ai-diff-review";
import AILoadingState from "@/components/kokonut/ai-loading";
import AIMessageQueue from "@/components/kokonut/ai-message-queue";
import AIModelSelector from "@/components/kokonut/ai-model-selector";
import AI_Prompt from "@/components/kokonut/ai-prompt";
import AITextLoading from "@/components/kokonut/ai-text-loading";
import AIToolApproval from "@/components/kokonut/ai-tool-approval";
import AIToolCalls from "@/components/kokonut/ai-tool-calls";
import AI_Voice from "@/components/kokonut/ai-voice";
import { cn } from "@/lib/utils";

interface GalleryEntry {
  slug: string;
  title: string;
  phase: string;
  referenceImg?: string;
  stageMinHeight?: string;
  render: () => ReactNode;
}

const ENTRIES: GalleryEntry[] = [
  {
    slug: "ai-prompt",
    title: "AI Input Selector",
    phase: "Phase 3 · Composer",
    referenceImg: "/public/assets/aistudio/Screenshot_2026-11-30_003403_d5543a9b.png",
    stageMinHeight: "min-h-[260px]",
    render: () => <AI_Prompt />,
  },
  {
    slug: "ai-context-meter",
    title: "AI Context Meter",
    phase: "Phase 3 · Context Usage",
    referenceImg: "/public/assets/aistudio/Screenshot_2026-11-30_003447_796f57c0.png",
    stageMinHeight: "min-h-[420px]",
    render: () => (
      <div className="flex w-full items-end justify-center pt-72 pb-2">
        <AIContextMeter defaultOpen />
      </div>
    ),
  },
  {
    slug: "ai-model-selector",
    title: "AI Model Selector",
    phase: "Phase 4 · Model Picker & Effort",
    stageMinHeight: "min-h-[440px]",
    render: () => (
      <div className="flex w-full items-end justify-center pt-80 pb-2">
        <AIModelSelector defaultOpen />
      </div>
    ),
  },
  {
    slug: "ai-connect",
    title: "AI Connect",
    phase: "Phase 5 · Missing Provider Card",
    referenceImg: "/public/assets/aistudio/Screenshot_2026-11-30_003435_eea0bcae.png",
    stageMinHeight: "min-h-[380px]",
    render: () => <AIConnect />,
  },
  {
    slug: "ai-tool-calls",
    title: "AI Tool Calls",
    phase: "Phase 5 · Tool Call Trace",
    referenceImg: "/public/assets/aistudio/Screenshot_2026-11-30_003427_f6314b08.png",
    stageMinHeight: "min-h-[260px]",
    render: () => <AIToolCalls />,
  },
  {
    slug: "ai-tool-approval",
    title: "AI Tool Approval",
    phase: "Phase 5 · Risky Action Gate",
    referenceImg: "/public/assets/aistudio/Screenshot_2026-11-30_003423_dde43477.png",
    stageMinHeight: "min-h-[280px]",
    render: () => <AIToolApproval />,
  },
  {
    slug: "ai-loading",
    title: "AI State Loading",
    phase: "Phase 5 · Execution Steps",
    referenceImg: "/public/assets/aistudio/Screenshot_2026-11-30_003410_918ef49b.png",
    stageMinHeight: "min-h-[260px]",
    render: () => <AILoadingState />,
  },
  {
    slug: "ai-text-loading",
    title: "AI Text Loading",
    phase: "Phase 5 · Thinking Wave",
    referenceImg: "/public/assets/aistudio/Screenshot_2026-11-30_003414_f87bd523.png",
    stageMinHeight: "min-h-[200px]",
    render: () => <AITextLoading />,
  },
  {
    slug: "ai-voice",
    title: "AI Voice",
    phase: "Gallery · Optional Dictation",
    referenceImg: "/public/assets/aistudio/Screenshot_2026-11-30_003419_45fcc8dc.png",
    stageMinHeight: "min-h-[280px]",
    render: () => <AI_Voice />,
  },
  {
    slug: "ai-message-queue",
    title: "AI Message Queue",
    phase: "Phase 3 · Queued Follow-ups",
    stageMinHeight: "min-h-[300px]",
    render: () => <AIMessageQueue />,
  },
  {
    slug: "ai-attachment",
    title: "AI Attachment",
    phase: "Phase 3 · Pinned & Attached Files",
    stageMinHeight: "min-h-[260px]",
    render: () => <AIAttachment />,
  },
  {
    slug: "ai-diff-review",
    title: "AI Diff Review",
    phase: "Phase 5 · File Edit Review",
    stageMinHeight: "min-h-[280px]",
    render: () => <AIDiffReview />,
  },
];

type FilterTab = "all" | "referenced" | "extra";

function GalleryCard({ entry }: { entry: GalleryEntry }) {
  const [replayKey, setReplayKey] = useState(0);

  return (
    <section
      className="overflow-hidden rounded-2xl bg-white shadow-[0_8px_24px_-8px_rgb(0_0_0/0.18)] ring-1 ring-black/10 dark:bg-zinc-900 dark:ring-white/10"
      data-testid={`gallery-card-${entry.slug}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            {entry.title}
          </h2>
          <span className="rounded-full bg-black/5 px-2.5 py-0.5 font-mono text-[11px] text-zinc-600 dark:bg-white/5 dark:text-zinc-400">
            {entry.slug}
          </span>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            {entry.phase}
          </span>
        </div>
        <button
          aria-label={`Replay ${entry.title}`}
          className="inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-zinc-600 outline-hidden transition-colors duration-150 hover:bg-black/5 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-zinc-100"
          onClick={() => setReplayKey((k) => k + 1)}
          type="button"
        >
          <RotateCcw className="size-3.5" strokeWidth={2} />
          <span>Replay</span>
        </button>
      </div>

      <div
        className={cn(
          "border-t border-zinc-100 dark:border-white/10",
          entry.referenceImg ? "grid grid-cols-1 lg:grid-cols-2" : "block"
        )}
      >
        <div
          className={cn(
            "flex flex-col bg-zinc-50 p-6 dark:bg-zinc-950",
            entry.stageMinHeight ?? "min-h-[240px]"
          )}
        >
          <div className="mb-3 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
            Live Verbatim Component
          </div>
          <div className="flex flex-1 w-full items-center justify-center" key={replayKey}>
            {entry.render()}
          </div>
        </div>

        {entry.referenceImg && (
          <div className="flex flex-col border-t border-zinc-100 bg-zinc-100/70 p-6 lg:border-t-0 lg:border-l dark:border-white/10 dark:bg-black">
            <div className="mb-3 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Kokonut Reference Screenshot
            </div>
            <div className="flex flex-1 items-center justify-center overflow-hidden rounded-lg bg-black/5 ring-1 ring-black/10 dark:bg-white/5 dark:ring-white/10">
              <img
                alt={`${entry.title} Kokonut reference`}
                className="max-h-[420px] w-full object-contain"
                loading="lazy"
                src={entry.referenceImg}
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function EditorGalleryApp() {
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const initial = document.documentElement.getAttribute("data-theme");
    return initial === "light" ? "light" : "dark";
  });
  const [filter, setFilter] = useState<FilterTab>("all");

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const visibleEntries = ENTRIES.filter((entry) => {
    if (filter === "referenced") return Boolean(entry.referenceImg);
    if (filter === "extra") return !entry.referenceImg;
    return true;
  });

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-zinc-100 text-zinc-900 transition-colors duration-150 dark:bg-zinc-950 dark:text-zinc-100">
        <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md dark:border-white/10 dark:bg-zinc-950/90">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-6">
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                WebForge · Kokonut Reference Gallery
              </span>
              <span className="rounded-full bg-black/5 px-2.5 py-0.5 text-[11px] tabular-nums text-zinc-600 dark:bg-white/5 dark:text-zinc-400">
                {ENTRIES.length} verbatim components
              </span>
            </div>

            <div className="flex items-center gap-3">
              <div
                aria-label="Filter components"
                className="flex h-8 items-center rounded-full bg-black/5 p-0.5 dark:bg-white/5"
                role="tablist"
              >
                {(
                  [
                    { id: "all", label: "All (12)" },
                    { id: "referenced", label: "With Reference (8)" },
                    { id: "extra", label: "Extra AI (4)" },
                  ] as const
                ).map((tab) => {
                  const active = filter === tab.id;
                  return (
                    <button
                      aria-selected={active}
                      className={cn(
                        "h-7 rounded-full px-3 text-xs font-medium outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-zinc-400/50",
                        active
                          ? "bg-white text-zinc-900 shadow-[0_1px_2px_rgb(0_0_0/0.08)] ring-1 ring-black/5 dark:bg-zinc-800 dark:text-zinc-100 dark:ring-white/10"
                          : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                      )}
                      key={tab.id}
                      onClick={() => setFilter(tab.id)}
                      role="tab"
                      type="button"
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <button
                aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                className="inline-flex h-8 items-center gap-2 rounded-full bg-black/5 px-3 text-xs font-medium text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-black/10 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10"
                onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
                type="button"
              >
                {theme === "dark" ? (
                  <>
                    <Sun className="size-3.5" strokeWidth={2} />
                    <span>Light</span>
                  </>
                ) : (
                  <>
                    <Moon className="size-3.5" strokeWidth={2} />
                    <span>Dark</span>
                  </>
                )}
              </button>

              <a
                className="inline-flex h-8 items-center rounded-full bg-zinc-900 px-3 text-xs font-medium text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(0_0_0/0.16)] outline-hidden transition-colors duration-150 hover:bg-zinc-800 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
                href="/"
              >
                Back to Studio
              </a>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl space-y-6 px-6 py-8">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 ring-1 ring-black/10 dark:bg-zinc-900 dark:ring-white/10">
            <div className="space-y-0.5">
              <h1 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Phase 1 Foundation — Verbatim Kokonut UI Gallery
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Every component below is compiled locally from unmodified upstream Kokonut TSX sources under{" "}
                <code className="rounded-lg bg-black/5 px-1.5 py-0.5 font-mono text-[11px] dark:bg-white/5">
                  src/components/kokonut/
                </code>
                . Toggle Dark/Light to verify Tailwind v4{" "}
                <code className="rounded-lg bg-black/5 px-1.5 py-0.5 font-mono text-[11px] dark:bg-white/5">
                  [data-theme="dark"]
                </code>{" "}
                parity.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="size-2.5 rounded-[3px] bg-emerald-500" />
              <span>Theme: {theme}</span>
            </div>
          </div>

          <div className="space-y-6">
            {visibleEntries.map((entry) => (
              <GalleryCard entry={entry} key={entry.slug} />
            ))}
          </div>
        </main>
      </div>
    </MotionConfig>
  );
}

const rootEl = document.getElementById("editorGalleryRoot");
if (rootEl) {
  createRoot(rootEl).render(<EditorGalleryApp />);
}
