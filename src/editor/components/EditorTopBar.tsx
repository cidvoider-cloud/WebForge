import {
  Archive,
  Blocks,
  Check,
  ChevronDown,
  Command,
  Cpu,
  Folder,
  History,
  Loader2,
  Moon,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Settings,
  Sun,
  Trash2,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { MorphActionButton, useMorphActionState } from "@/editor/components/MorphActionButton";
import { ProviderStatusPill } from "@/editor/components/ProviderStatusPill";
import { useMotionProfile } from "@/editor/lib/motion-presets";
import type { EditorShellSnapshot } from "@/editor/lib/shell-state";
import { cn } from "@/lib/utils";

export interface EditorTopBarActions {
  onBackHome: () => void;
  onSelectProject: (id: string) => void;
  onRenameProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onNewProject: () => void;
  onToggleChatPane: () => void;
  onSelectMobilePane: (pane: "chat" | "preview" | "files" | "inspector") => void;
  onOpenStatusTurn: (turnId: string) => void;
  onRetryProvider: () => Promise<void>;
  onManageProviders: () => void;
  onEnableSimulation: () => Promise<void>;
  onOpenUiLibrary: () => void;
  onOpenCheckpoints: () => void;
  onOpenCommandPalette: () => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
  onExportZip: () => void;
}

interface EditorTopBarProps {
  snapshot: EditorShellSnapshot;
  actions: EditorTopBarActions;
}

export function EditorTopBar({ snapshot, actions }: EditorTopBarProps) {
  const profile = useMotionProfile();
  const exportMorph = useMorphActionState(1600);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const projectsRef = useRef<HTMLDivElement>(null);
  const projectsBtnRef = useRef<HTMLButtonElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const projectsMenuId = useId();
  const moreMenuId = useId();

  useEffect(() => {
    if (!projectsOpen && !moreOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (projectsOpen && projectsRef.current && !projectsRef.current.contains(target)) {
        setProjectsOpen(false);
      }
      if (moreOpen && moreRef.current && !moreRef.current.contains(target)) {
        setMoreOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (projectsOpen) {
          setProjectsOpen(false);
          projectsBtnRef.current?.focus();
        }
        if (moreOpen) {
          setMoreOpen(false);
          moreBtnRef.current?.focus();
        }
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [projectsOpen, moreOpen]);

  const { saveStatus, activeTurn } = snapshot;

  return (
    <div className="@container flex h-12 w-full min-w-0 items-center justify-between gap-2 border-b border-slate-900/10 bg-white px-3 text-slate-900 dark:border-white/10 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Left zone: Brand, Project Switcher, Saved status, Collapse chat */}
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          aria-label="Back to Dashboard"
          className="inline-flex h-8 items-center gap-2 rounded-full px-2 text-xs font-medium text-blue-950 outline-hidden transition-colors duration-150 hover:bg-slate-900/6 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-zinc-100 dark:hover:bg-white/10 dark:focus-visible:ring-zinc-400/50"
          id="btnBackHome"
          onClick={actions.onBackHome}
          title="Back to Dashboard"
          type="button"
        >
          <span className="flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-lg ring-1 ring-blue-950/15 dark:ring-white/15">
            <img
              alt=""
              className="size-full object-cover"
              referrerPolicy="no-referrer"
              src="/assets/brand/webforge-logo.jpg"
            />
          </span>
          <span className="hidden text-sm font-semibold tracking-tight sm:inline">
            WebForge
          </span>
        </button>

        <span
          aria-hidden="true"
          className="hidden select-none text-xs text-slate-400 sm:inline dark:text-zinc-700"
        >
          /
        </span>

        {/* Project Switcher Trigger Pill + Popover (desktop/tablet; mobile topbar reserves space for pane switcher) */}
        <div className="relative hidden min-w-0 md:inline-flex" ref={projectsRef}>
          <button
            aria-controls={projectsMenuId}
            aria-expanded={projectsOpen}
            aria-haspopup="menu"
            className={cn(
              "inline-flex h-8 max-w-[155px] @[1240px]:max-w-[210px] items-center gap-2 rounded-full bg-slate-100 px-2.5 text-xs font-medium text-blue-950 ring-1 ring-slate-900/10 outline-hidden transition-colors duration-150 hover:bg-slate-200/80 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:bg-white/5 dark:text-zinc-200 dark:ring-0 dark:hover:bg-white/10 dark:focus-visible:ring-zinc-400/50",
              projectsOpen && "bg-slate-200/90 text-blue-950 dark:bg-white/10 dark:text-zinc-100"
            )}
            id="projectNameBtn"
            onClick={() => {
              setMoreOpen(false);
              setProjectsOpen((v) => !v);
            }}
            ref={projectsBtnRef}
            type="button"
          >
            <span
              aria-hidden="true"
              className="size-1.5 shrink-0 rounded-full bg-rose-500 dark:bg-emerald-500"
            />
            <span className="truncate" id="activeProjectName">
              {snapshot.activeProjectName || "No Project"}
            </span>
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "size-3.5 shrink-0 text-slate-500 transition-transform duration-150 dark:text-zinc-400",
                projectsOpen && "rotate-180"
              )}
              strokeWidth={2}
            />
          </button>

          <AnimatePresence>
            {projectsOpen && (
              <motion.div
                animate={{ opacity: 1, scale: 1, y: 0 }}
                aria-label="Switch project"
                className="absolute top-full left-0 z-50 mt-2 w-72 origin-top-left rounded-2xl bg-white p-2 shadow-[0_16px_38px_-8px_rgb(15_23_42/0.20)] ring-1 ring-slate-900/12 dark:bg-zinc-900 dark:ring-white/10"
                exit={{ opacity: 0, scale: 0.96, y: -4, transition: profile.exitFast }}
                id={projectsMenuId}
                initial={{ opacity: 0, scale: 0.96, y: -5 }}
                role="menu"
                transition={profile.springPopover}
              >
                <div className="px-2 pt-1 pb-1.5 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                  Switch project
                </div>
                <div className="max-h-60 space-y-0.5 overflow-y-auto">
                  {snapshot.projects.map((proj) => {
                    const isActive = proj.id === snapshot.activeProjectId;
                    return (
                      <div
                        className={cn(
                          "group flex items-center gap-1 rounded-lg px-1.5 py-1 transition-colors duration-150 hover:bg-zinc-100 dark:hover:bg-white/5",
                          isActive && "bg-zinc-100 dark:bg-white/5"
                        )}
                        key={proj.id}
                      >
                        <button
                          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1 py-0.5 text-left text-xs text-zinc-700 outline-hidden focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-200"
                          onClick={() => {
                            setProjectsOpen(false);
                            actions.onSelectProject(proj.id);
                          }}
                          role="menuitem"
                          type="button"
                        >
                          <Folder
                            aria-hidden="true"
                            className="size-3.5 shrink-0 text-zinc-400 dark:text-zinc-500"
                            strokeWidth={2}
                          />
                          <span
                            className={cn(
                              "truncate",
                              isActive && "font-medium text-zinc-900 dark:text-zinc-100"
                            )}
                          >
                            {proj.name}
                          </span>
                          {isActive && (
                            <Check
                              aria-hidden="true"
                              className="ml-auto size-3.5 shrink-0 text-zinc-900 dark:text-zinc-100"
                              strokeWidth={2}
                            />
                          )}
                        </button>
                        <button
                          aria-label={`Rename ${proj.name}`}
                          className="flex size-6 shrink-0 items-center justify-center rounded-full text-zinc-400 opacity-0 outline-hidden transition-all duration-150 group-hover:opacity-100 hover:bg-black/5 hover:text-zinc-700 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-500 dark:hover:bg-white/10 dark:hover:text-zinc-200"
                          onClick={(e) => {
                            e.stopPropagation();
                            setProjectsOpen(false);
                            actions.onRenameProject(proj.id);
                          }}
                          title={`Rename ${proj.name}`}
                          type="button"
                        >
                          <Pencil className="size-3.5" strokeWidth={2} />
                        </button>
                        <button
                          aria-label={`Delete ${proj.name}`}
                          className="flex size-6 shrink-0 items-center justify-center rounded-full text-zinc-400 opacity-0 outline-hidden transition-all duration-150 group-hover:opacity-100 hover:bg-red-500/10 hover:text-red-600 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-500 dark:hover:text-red-400"
                          onClick={(e) => {
                            e.stopPropagation();
                            setProjectsOpen(false);
                            actions.onDeleteProject(proj.id);
                          }}
                          title={`Delete ${proj.name}`}
                          type="button"
                        >
                          <Trash2 className="size-3.5" strokeWidth={2} />
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-1.5 border-t border-zinc-100 pt-1.5 dark:border-white/10">
                  <button
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-medium text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                    id="btnNewProjectDropdown"
                    onClick={() => {
                      setProjectsOpen(false);
                      actions.onNewProject();
                    }}
                    role="menuitem"
                    type="button"
                  >
                    <Plus className="size-3.5" strokeWidth={2} />
                    <span>New project</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Unboxed Saved status */}
        <span
          aria-live="polite"
          className={cn(
            "hidden items-center gap-1 px-1.5 text-xs tabular-nums @[1080px]:inline-flex",
            saveStatus.state === "error"
              ? "text-red-600 dark:text-red-400"
              : saveStatus.state === "unsaved"
                ? "text-orange-700 dark:text-orange-400"
                : "text-zinc-500 dark:text-zinc-400"
          )}
          id="wsSaveStatus"
          title={saveStatus.title}
        >
          {saveStatus.state === "saving" ? (
            <Loader2 aria-hidden="true" className="size-3.5 animate-spin" strokeWidth={2} />
          ) : saveStatus.state === "saved" ? (
            <Check aria-hidden="true" className="size-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={2} />
          ) : (
            <span
              aria-hidden="true"
              className={cn(
                "size-1.5 rounded-full",
                saveStatus.state === "error" ? "bg-red-500" : "bg-orange-500"
              )}
            />
          )}
          <span>{saveStatus.label}</span>
        </span>

        {/* Collapse / Expand chat pane */}
        <button
          aria-expanded={!snapshot.chatCollapsed}
          aria-label={snapshot.chatCollapsed ? "Expand chat panel" : "Collapse chat panel"}
          className="hidden size-8 shrink-0 items-center justify-center rounded-full text-slate-600 outline-hidden transition-colors duration-150 hover:bg-slate-900/8 hover:text-slate-950 focus-visible:ring-2 focus-visible:ring-blue-500/40 md:inline-flex dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
          id="btnToggleChatPane"
          onClick={actions.onToggleChatPane}
          title={
            snapshot.chatCollapsed
              ? "Show chat panel (Ctrl+\\)"
              : "Collapse chat panel (Ctrl+\\)"
          }
          type="button"
        >
          {snapshot.chatCollapsed ? (
            <PanelLeftOpen className="size-4" strokeWidth={2} />
          ) : (
            <PanelLeftClose className="size-4" strokeWidth={2} />
          )}
        </button>

        {/* Mobile pane switcher */}
        <div
          aria-label="Workspace view"
          className="flex h-8 items-center rounded-full bg-slate-200/80 p-0.5 md:hidden dark:bg-white/5"
          role="tablist"
        >
          {(
            [
              { id: "chat", label: "Chat" },
              { id: "preview", label: "Preview" },
              { id: "files", label: "Code" },
              { id: "inspector", label: "Inspector" },
            ] as const
          ).map((item) => {
            const active = snapshot.mobilePane === item.id;
            return (
              <button
                aria-selected={active}
                className={cn(
                  "h-7 rounded-full px-2.5 text-xs font-medium outline-hidden transition-colors duration-150",
                  active
                    ? "bg-white font-semibold text-slate-950 shadow-[0_1px_2px_rgb(15_23_42/0.12)] ring-1 ring-slate-900/10 dark:bg-zinc-800 dark:font-medium dark:text-zinc-100 dark:shadow-none dark:ring-white/10"
                    : "text-slate-600 dark:text-zinc-400"
                )}
                data-mobile-pane-btn={item.id}
                key={item.id}
                onClick={() => actions.onSelectMobilePane(item.id)}
                role="tab"
                type="button"
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right zone: Active turn status, Provider Status Pill, Ghost actions, Primary Export pill */}
      <div className="flex shrink-0 items-center gap-1.5">
        {activeTurn && (
          <button
            aria-live="polite"
            className="hidden h-8 items-center gap-1.5 rounded-full bg-black/5 px-2.5 text-xs font-medium text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-black/10 focus-visible:ring-2 focus-visible:ring-zinc-400/50 lg:inline-flex dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10"
            data-status={activeTurn.status}
            data-turn-id={activeTurn.id}
            id="wsStatusIsland"
            onClick={() => actions.onOpenStatusTurn(activeTurn.id)}
            title="Open active turn in Inspector"
            type="button"
          >
            {activeTurn.status === "running" ||
            activeTurn.status === "streaming" ||
            activeTurn.status === "thinking" ||
            activeTurn.status === "working" ? (
              <Loader2 className="size-3.5 animate-spin text-zinc-500 dark:text-zinc-400" strokeWidth={2} />
            ) : (
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  activeTurn.status === "failed" || activeTurn.status === "error"
                    ? "bg-red-500"
                    : activeTurn.status === "stopped" || activeTurn.status === "aborted"
                      ? "bg-amber-500"
                      : "bg-emerald-500"
                )}
              />
            )}
            <span className="max-w-[140px] truncate tabular-nums">
              {activeTurn.label
                ? activeTurn.label.charAt(0).toUpperCase() + activeTurn.label.slice(1)
                : "Working"}
            </span>
          </button>
        )}

        <div className="hidden md:inline-flex">
          <ProviderStatusPill
            onEnableSimulation={actions.onEnableSimulation}
            onManageProviders={actions.onManageProviders}
            onRetry={actions.onRetryProvider}
            provider={snapshot.provider}
          />
        </div>

        <button
          aria-label="UI library"
          className="hidden h-8 items-center gap-1.5 rounded-full px-2 @[1240px]:px-2.5 text-xs font-medium text-slate-700 outline-hidden transition-colors duration-150 hover:bg-slate-900/8 hover:text-slate-950 focus-visible:ring-2 focus-visible:ring-blue-500/40 lg:inline-flex dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-zinc-100"
          id="btnOpenUiLibraryTopbar"
          onClick={actions.onOpenUiLibrary}
          title="Browse and apply UI component libraries"
          type="button"
        >
          <Blocks className="size-3.5 shrink-0" strokeWidth={2} />
          <span className="hidden @[1240px]:inline">UI library</span>
        </button>

        <button
          aria-label={
            snapshot.checkpointsCount > 0
              ? `Checkpoints (${snapshot.checkpointsCount})`
              : "Checkpoints"
          }
          className="hidden h-8 items-center gap-1.5 rounded-full px-2 @[1180px]:px-2.5 text-xs font-medium text-slate-700 outline-hidden transition-colors duration-150 hover:bg-slate-900/8 hover:text-slate-950 focus-visible:ring-2 focus-visible:ring-blue-500/40 sm:inline-flex dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-zinc-100"
          id="btnCheckpointsModal"
          onClick={actions.onOpenCheckpoints}
          title="Manage file checkpoints"
          type="button"
        >
          <History className="size-3.5 shrink-0" strokeWidth={2} />
          <span className="hidden @[1180px]:inline">Checkpoints</span>
          {snapshot.checkpointsCount > 0 && (
            <span className="tabular-nums text-[11px] text-slate-500 dark:text-zinc-500">
              {snapshot.checkpointsCount}
            </span>
          )}
        </button>

        {/* Overflow menu (...) */}
        <div className="relative inline-flex" ref={moreRef}>
          <button
            aria-controls={moreMenuId}
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            aria-label="More workspace actions"
            className={cn(
              "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-slate-700 outline-hidden transition-colors duration-150 hover:bg-slate-900/8 hover:text-slate-950 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-zinc-100",
              moreOpen && "bg-slate-200/90 text-slate-950 dark:bg-white/10 dark:text-zinc-100"
            )}
            id="btnTopbarMore"
            onClick={() => {
              setProjectsOpen(false);
              setMoreOpen((v) => !v);
            }}
            ref={moreBtnRef}
            title="More actions"
            type="button"
          >
            <MoreHorizontal className="size-4" strokeWidth={2} />
          </button>

          <AnimatePresence>
            {moreOpen && (
              <motion.div
                animate={{ opacity: 1, scale: 1, y: 0 }}
                aria-label="More workspace actions"
                className="absolute top-full right-0 z-50 mt-2 w-56 origin-top-right rounded-2xl bg-white p-1.5 shadow-[0_16px_38px_-8px_rgb(15_23_42/0.20)] ring-1 ring-slate-900/12 dark:bg-zinc-900 dark:ring-white/10"
                exit={{ opacity: 0, scale: 0.96, y: -4, transition: profile.exitFast }}
                id={moreMenuId}
                initial={{ opacity: 0, scale: 0.96, y: -5 }}
                role="menu"
                transition={profile.springPopover}
              >
                <div className="px-2 pt-1 pb-1.5 md:hidden">
                  <div className="truncate text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                    {snapshot.activeProjectName || "Workspace"}
                  </div>
                </div>
                <button
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 lg:hidden dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                  onClick={() => {
                    setMoreOpen(false);
                    actions.onOpenUiLibrary();
                  }}
                  role="menuitem"
                  type="button"
                >
                  <span className="inline-flex items-center gap-2">
                    <Blocks className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                    <span>UI library</span>
                  </span>
                </button>
                <button
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 sm:hidden dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                  onClick={() => {
                    setMoreOpen(false);
                    actions.onOpenCheckpoints();
                  }}
                  role="menuitem"
                  type="button"
                >
                  <span className="inline-flex items-center gap-2">
                    <History className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                    <span>Checkpoints</span>
                  </span>
                  {snapshot.checkpointsCount > 0 && (
                    <span className="tabular-nums text-[11px] text-zinc-400 dark:text-zinc-500">
                      {snapshot.checkpointsCount}
                    </span>
                  )}
                </button>
                <button
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 md:hidden dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                  onClick={() => {
                    setMoreOpen(false);
                    actions.onManageProviders();
                  }}
                  role="menuitem"
                  type="button"
                >
                  <span className="inline-flex items-center gap-2">
                    <Cpu className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                    <span>Manage providers</span>
                  </span>
                </button>
                <button
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-medium text-blue-950 outline-hidden transition-colors duration-150 hover:bg-zinc-100 focus-visible:ring-2 focus-visible:ring-zinc-400/50 sm:hidden dark:text-zinc-100 dark:hover:bg-white/5"
                  onClick={() => {
                    setMoreOpen(false);
                    actions.onExportZip();
                  }}
                  role="menuitem"
                  type="button"
                >
                  <span className="inline-flex items-center gap-2">
                    <Archive className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                    <span>Export ZIP</span>
                  </span>
                </button>
                <div className="my-1 border-t border-zinc-100 lg:hidden dark:border-white/10" />
                <button
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                  id="btnCommandPalette"
                  onClick={() => {
                    setMoreOpen(false);
                    actions.onOpenCommandPalette();
                  }}
                  role="menuitem"
                  type="button"
                >
                  <span className="inline-flex items-center gap-2">
                    <Command className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                    <span>Command palette</span>
                  </span>
                  <kbd className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                    Ctrl+K
                  </kbd>
                </button>
                <button
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                  id="btnOpenSettings"
                  onClick={() => {
                    setMoreOpen(false);
                    actions.onOpenSettings();
                  }}
                  role="menuitem"
                  type="button"
                >
                  <span className="inline-flex items-center gap-2">
                    <Settings className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                    <span>Settings</span>
                  </span>
                  <kbd className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                    Ctrl+,
                  </kbd>
                </button>
                <div className="my-1 border-t border-zinc-100 dark:border-white/10" />
                <button
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                  onClick={() => {
                    setMoreOpen(false);
                    actions.onToggleTheme();
                  }}
                  role="menuitem"
                  type="button"
                >
                  <span className="inline-flex items-center gap-2">
                    {snapshot.theme === "dark" ? (
                      <Sun className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                    ) : (
                      <Moon className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                    )}
                    <span>
                      {snapshot.theme === "dark" ? "Octopus light mode" : "Classic dark mode"}
                    </span>
                  </span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Single Primary Pill Action: Export (Kokonut stateful morph) */}
        <MorphActionButton
          className="hidden h-8 rounded-full bg-rose-500 px-3 text-xs font-medium text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.18),0_1px_2px_rgb(0_0_0/0.14)] hover:bg-rose-600 focus-visible:ring-2 focus-visible:ring-rose-400/50 sm:inline-flex dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200 dark:focus-visible:ring-zinc-400/50"
          id="btnExportZip"
          idleIcon={<Archive className="size-3.5 shrink-0" strokeWidth={2} />}
          idleLabel="Export"
          onClick={() => {
            actions.onExportZip();
            exportMorph.triggerSuccess();
          }}
          phase={exportMorph.phase}
          successClassName="bg-emerald-600 hover:bg-emerald-600 dark:bg-emerald-400 dark:text-zinc-950"
          successLabel="Exported"
          title="Export Vite project ZIP"
        />
      </div>
    </div>
  );
}
