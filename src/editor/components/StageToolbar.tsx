import {
  Download,
  ExternalLink,
  Monitor,
  MoreHorizontal,
  MousePointerClick,
  RefreshCw,
  Replace,
  Smartphone,
  Tablet,
  Terminal,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { useMotionProfile } from "@/editor/lib/motion-presets";
import type { EditorShellSnapshot } from "@/editor/lib/shell-state";
import { cn } from "@/lib/utils";

export interface StageToolbarActions {
  onSelectStageView: (view: "preview" | "files" | "diff" | "inspector") => void;
  onToggleInspect: () => void;
  onSelectDevice: (device: "desktop" | "tablet" | "mobile") => void;
  onRefreshPreview: () => void;
  onOpenNewTabPreview: () => void;
  onOpenSwapSection: (triggerEl: HTMLElement | null) => void;
  onToggleDevtools: () => void;
  onExportHtml: () => void;
}

interface StageToolbarProps {
  snapshot: EditorShellSnapshot;
  actions: StageToolbarActions;
}

const STAGE_TABS = [
  { id: "preview", domId: "btnViewPreview", label: "Preview" },
  { id: "files", domId: "btnViewFiles", label: "Code" },
  { id: "diff", domId: "btnViewDiff", label: "Diff" },
  { id: "inspector", domId: "btnViewInspector", label: "Inspector" },
] as const;

const DEVICES = [
  { id: "desktop", label: "Desktop viewport", title: "Desktop viewport (100%)", Icon: Monitor },
  { id: "tablet", label: "Tablet viewport", title: "Tablet viewport (768px)", Icon: Tablet },
  { id: "mobile", label: "Mobile viewport", title: "Mobile viewport (390px)", Icon: Smartphone },
] as const;

export function StageToolbar({ snapshot, actions }: StageToolbarProps) {
  const profile = useMotionProfile();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const moreMenuId = useId();

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMoreOpen(false);
        moreBtnRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [moreOpen]);

  const showPreviewTools = snapshot.stageView === "preview";

  return (
    <div className="@container flex h-12 w-full min-w-0 items-center justify-between gap-2 border-b border-slate-900/10 bg-white px-3 text-slate-900 dark:border-white/10 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Left: Detent segmented pill for Preview / Code / Diff / Inspector (desktop) + compact Diff toggle (mobile) */}
      <div className="flex min-w-0 items-center gap-2">
        <div
          aria-label="Workspace mode"
          className="relative hidden h-8 items-center rounded-full bg-slate-200/75 p-0.5 md:flex dark:bg-white/5"
          role="tablist"
        >
          {STAGE_TABS.map((tab) => {
            const active = snapshot.stageView === tab.id;
            return (
              <button
                aria-selected={active}
                className={cn(
                  "relative z-10 inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 @[680px]:px-3 text-xs font-medium outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:focus-visible:ring-zinc-400/50",
                  active
                    ? "font-semibold text-blue-950 dark:font-medium dark:text-zinc-100"
                    : "text-slate-600 hover:text-blue-950 dark:text-zinc-400 dark:hover:text-zinc-200"
                )}
                id={tab.domId}
                key={tab.id}
                onClick={() => actions.onSelectStageView(tab.id)}
                role="tab"
                type="button"
              >
                {active && (
                  <motion.span
                    aria-hidden="true"
                    className="absolute inset-0 -z-10 rounded-full bg-white shadow-[0_1px_3px_rgb(15_23_42/0.12)] ring-1 ring-slate-900/10 dark:bg-zinc-800 dark:shadow-none dark:ring-white/10"
                    layoutId="ws-stage-tab-pill"
                    transition={profile.springGlider}
                  />
                )}
                <span>{tab.label}</span>
                {tab.id === "diff" && snapshot.diffChangedCount > 0 && (
                  <span
                    className="rounded-full bg-slate-900/10 px-1.5 py-0.5 text-[11px] leading-none tabular-nums text-slate-800 dark:bg-white/10 dark:text-zinc-200"
                    id="diffChangedBadge"
                  >
                    {snapshot.diffChangedCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Mobile compact Diff pill (mobile topbar already houses Chat | Preview | Code | Inspector) */}
        <button
          aria-pressed={snapshot.stageView === "diff"}
          className={cn(
            "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-blue-500/40 md:hidden dark:focus-visible:ring-zinc-400/50",
            snapshot.stageView === "diff"
              ? "bg-blue-950 text-white dark:bg-white dark:text-zinc-900"
              : "bg-slate-200/75 text-slate-800 hover:bg-slate-300/75 hover:text-slate-950 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10"
          )}
          onClick={() =>
            actions.onSelectStageView(snapshot.stageView === "diff" ? "preview" : "diff")
          }
          type="button"
        >
          <span>Diff</span>
          {snapshot.diffChangedCount > 0 && (
            <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[11px] leading-none tabular-nums dark:bg-white/15">
              {snapshot.diffChangedCount}
            </span>
          )}
        </button>

        <span className="sr-only" id="workspaceProjectTitle">
          {snapshot.activeProjectName || "project"}
        </span>
      </div>

      {/* Right: Preview Tool Pill Group, Swap Secondary Pill, DevTools, Overflow */}
      <div className="flex shrink-0 items-center gap-1.5">
        {showPreviewTools && (
          <div
            aria-label="Preview tools"
            className="flex h-8 items-center gap-0.5 rounded-full bg-slate-200/75 px-1 dark:bg-white/5"
            id="wfPreviewToolDock"
            role="toolbar"
          >
            <button
              aria-label="Select element in preview"
              aria-pressed={snapshot.inspectMode}
              className={cn(
                "inline-flex h-6 items-center gap-1.5 rounded-full px-2 @[760px]:px-2.5 text-xs font-medium outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:focus-visible:ring-zinc-400/50",
                snapshot.inspectMode
                  ? "bg-blue-950 text-white shadow-[0_1px_2px_rgb(15_23_42/0.18)] dark:bg-white dark:text-zinc-900"
                  : "text-slate-700 hover:bg-slate-900/8 hover:text-slate-950 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-zinc-100"
              )}
              id="btnInspectPreview"
              onClick={actions.onToggleInspect}
              title="Select element to inline-edit copy, edit with AI, or swap"
              type="button"
            >
              <MousePointerClick className="size-3.5 shrink-0" strokeWidth={2} />
              <span className="hidden @[760px]:inline">Select</span>
            </button>

            <span
              aria-hidden="true"
              className="mx-0.5 hidden h-3.5 w-px bg-slate-900/15 @[580px]:inline-block dark:bg-white/10"
            />

            <div
              aria-label="Preview viewport size"
              className="hidden items-center gap-0.5 @[580px]:flex"
              id="previewDeviceBtns"
              role="group"
            >
              {DEVICES.map(({ id, label, title, Icon }) => {
                const active = snapshot.previewDevice === id;
                return (
                  <button
                    aria-label={label}
                    aria-pressed={active}
                    className={cn(
                      "inline-flex size-6 items-center justify-center rounded-full outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:focus-visible:ring-zinc-400/50",
                      active
                        ? "bg-white text-slate-950 shadow-[0_1px_2px_rgb(15_23_42/0.12)] ring-1 ring-slate-900/10 dark:bg-zinc-800 dark:text-zinc-100 dark:shadow-none dark:ring-white/10"
                        : "text-slate-600 hover:bg-slate-900/8 hover:text-slate-950 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                    )}
                    data-device={id}
                    key={id}
                    onClick={() => actions.onSelectDevice(id)}
                    title={title}
                    type="button"
                  >
                    <Icon className="size-3.5" strokeWidth={2} />
                  </button>
                );
              })}
            </div>

            <span
              aria-hidden="true"
              className="mx-0.5 h-3.5 w-px bg-slate-900/15 dark:bg-white/10"
            />

            <button
              aria-label="Refresh preview"
              className="inline-flex size-6 items-center justify-center rounded-full text-slate-600 outline-hidden transition-colors duration-150 hover:bg-slate-900/8 hover:text-slate-950 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
              id="btnRefreshPreview"
              onClick={actions.onRefreshPreview}
              title="Refresh live preview"
              type="button"
            >
              <RefreshCw className="size-3.5" strokeWidth={2} />
            </button>
            <button
              aria-label="Open preview in new tab"
              className="inline-flex size-6 items-center justify-center rounded-full text-slate-600 outline-hidden transition-colors duration-150 hover:bg-slate-900/8 hover:text-slate-950 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
              id="btnNewTabPreview"
              onClick={actions.onOpenNewTabPreview}
              title="Open preview in new tab"
              type="button"
            >
              <ExternalLink className="size-3.5" strokeWidth={2} />
            </button>
          </div>
        )}

        {/* Swap: single secondary labeled pill */}
        <button
          aria-label="Swap section"
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-slate-200/75 px-2.5 @[700px]:px-3 text-xs font-medium text-slate-800 outline-hidden transition-colors duration-150 hover:bg-slate-300/75 hover:text-slate-950 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10 dark:hover:text-zinc-100"
          id="btnSwapSection"
          onClick={(e) => actions.onOpenSwapSection(e.currentTarget)}
          title="Swap section from UI Library"
          type="button"
        >
          <Replace className="size-3.5 shrink-0" strokeWidth={2} />
          <span className="hidden @[700px]:inline">Swap</span>
        </button>

        {/* DevTools toggle */}
        <button
          aria-label="Toggle DevTools drawer"
          aria-pressed={snapshot.devtoolsOpen}
          className={cn(
            "relative inline-flex size-8 shrink-0 items-center justify-center rounded-full text-slate-700 outline-hidden transition-colors duration-150 hover:bg-slate-900/8 hover:text-slate-950 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-zinc-100",
            snapshot.devtoolsOpen && "bg-slate-200/90 text-slate-950 dark:bg-white/10 dark:text-zinc-100"
          )}
          id="btnToggleDevtools"
          onClick={actions.onToggleDevtools}
          title="Toggle DevTools drawer"
          type="button"
        >
          <Terminal className="size-4" strokeWidth={2} />
          {snapshot.devtoolsProblemCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-medium leading-4 tabular-nums text-white">
              {snapshot.devtoolsProblemCount}
            </span>
          )}
        </button>

        {/* Preview overflow menu (...) */}
        <div className="relative inline-flex" ref={moreRef}>
          <button
            aria-controls={moreMenuId}
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            aria-label="More preview actions"
            className={cn(
              "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-slate-700 outline-hidden transition-colors duration-150 hover:bg-slate-900/8 hover:text-slate-950 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-zinc-100",
              moreOpen && "bg-slate-200/90 text-slate-950 dark:bg-white/10 dark:text-zinc-100"
            )}
            id="btnWsToolbarMore"
            onClick={() => setMoreOpen((v) => !v)}
            ref={moreBtnRef}
            title="More preview actions"
            type="button"
          >
            <MoreHorizontal className="size-4" strokeWidth={2} />
          </button>

          <AnimatePresence>
            {moreOpen && (
              <motion.div
                animate={{ opacity: 1, scale: 1, y: 0 }}
                aria-label="Preview options"
                className="absolute top-full right-0 z-50 mt-2 w-56 origin-top-right rounded-2xl bg-white p-1.5 shadow-[0_12px_32px_-8px_rgb(15_23_42/0.16),0_4px_10px_-2px_rgb(15_23_42/0.06)] ring-1 ring-slate-900/12 dark:bg-zinc-900 dark:shadow-[0_12px_32px_-8px_rgb(0_0_0/0.55)] dark:ring-white/10"
                exit={{ opacity: 0, scale: 0.96, y: -4, transition: profile.exitFast }}
                id={moreMenuId}
                initial={{ opacity: 0, scale: 0.96, y: -5 }}
                role="menu"
                transition={profile.springPopover}
              >
                {showPreviewTools && (
                  <div className="mb-1 border-b border-slate-900/10 pb-1 @[580px]:hidden dark:border-white/10">
                    {DEVICES.map(({ id, label, Icon }) => {
                      const active = snapshot.previewDevice === id;
                      return (
                        <button
                          className={cn(
                            "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs outline-hidden transition-colors duration-150 hover:bg-slate-100 hover:text-slate-950 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:hover:bg-white/5 dark:hover:text-zinc-100",
                            active
                              ? "font-semibold text-slate-950 dark:text-zinc-100"
                              : "text-slate-700 dark:text-zinc-300"
                          )}
                          key={id}
                          onClick={() => {
                            setMoreOpen(false);
                            actions.onSelectDevice(id);
                          }}
                          role="menuitem"
                          type="button"
                        >
                          <Icon className="size-3.5 text-slate-500 dark:text-zinc-500" strokeWidth={2} />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
                <button
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-slate-700 outline-hidden transition-colors duration-150 hover:bg-slate-100 hover:text-slate-950 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                  id="btnExportHtml"
                  onClick={() => {
                    setMoreOpen(false);
                    actions.onExportHtml();
                  }}
                  role="menuitem"
                  type="button"
                >
                  <Download className="size-3.5 text-slate-500 dark:text-zinc-500" strokeWidth={2} />
                  <span>Download standalone HTML</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
