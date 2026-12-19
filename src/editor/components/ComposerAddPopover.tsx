import {
  Blocks,
  BookOpen,
  Check,
  ChevronRight,
  GitFork,
  Globe,
  ImagePlus,
  Pin,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  Wrench,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import type { ComposerSkillItem } from "@/editor/lib/composer-state";
import { useMotionProfile } from "@/editor/lib/motion-presets";
import { cn } from "@/lib/utils";

type AddMenuPanel = "main" | "skills" | "pin";

export interface ComposerAddPopoverProps {
  open: boolean;
  initialSubPanel?: AddMenuPanel;
  onOpenChange: (open: boolean) => void;
  skills: ComposerSkillItem[];
  skillsEnabledCount: number;
  skillsTotalCount: number;
  vfsPaths: string[];
  pinnedFiles: string[];
  activeLibraryName: string;
  webSearch: boolean;
  subAgents: boolean;
  onAttachImage: () => void;
  onOpenUiLibrary: () => void;
  onOpenPromptBuilder: (triggerEl: HTMLElement | null) => void;
  onToggleSkill: (skillId: string) => void;
  onOpenSystemInstructions: () => void;
  onTogglePinFile: (filePath: string) => void;
  onToggleWebSearch: (enabled: boolean) => void;
  onToggleSubAgents: (enabled: boolean) => void;
  onOpenProjectMemory: () => void;
  onVerifyFix: () => void;
}

export function ComposerAddPopover({
  open,
  initialSubPanel = "main",
  onOpenChange,
  skills,
  skillsEnabledCount,
  skillsTotalCount,
  vfsPaths,
  pinnedFiles,
  activeLibraryName,
  webSearch,
  subAgents,
  onAttachImage,
  onOpenUiLibrary,
  onOpenPromptBuilder,
  onToggleSkill,
  onOpenSystemInstructions,
  onTogglePinFile,
  onToggleWebSearch,
  onToggleSubAgents,
  onOpenProjectMemory,
  onVerifyFix,
}: ComposerAddPopoverProps) {
  const profile = useMotionProfile();
  const [panel, setPanel] = useState<AddMenuPanel>(initialSubPanel);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const pinnedSet = new Set(pinnedFiles);

  useEffect(() => {
    if (open) {
      setPanel(initialSubPanel);
    }
  }, [open, initialSubPanel]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        onOpenChange(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (panel !== "main") {
          setPanel("main");
          return;
        }
        onOpenChange(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, panel, onOpenChange]);

  const activeBadgeCount =
    skillsEnabledCount + (webSearch ? 1 : 0) + (subAgents ? 1 : 0);

  return (
    <div className="relative inline-flex" ref={rootRef}>
      <button
        aria-controls={menuId}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Add attachments, skills, pinned files, or tools"
        className={cn(
          "relative inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-black/5 text-zinc-600 outline-hidden transition-colors duration-150 hover:bg-black/10 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-zinc-100",
          open && "bg-black/10 text-zinc-900 dark:bg-white/10 dark:text-zinc-100"
        )}
        id="btnWsAddMenu"
        onClick={() => onOpenChange(!open)}
        ref={triggerRef}
        title="Attach image, Skills, pin files, UI library, or tools"
        type="button"
      >
        <Plus
          aria-hidden="true"
          className={cn("size-4 transition-transform duration-150", open && "rotate-45")}
          strokeWidth={2}
        />
        {activeBadgeCount > 0 && !open && (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 size-1.5 rounded-full bg-orange-500"
          />
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            animate={{ opacity: 1, scale: 1, y: 0 }}
            aria-label="Add to prompt"
            className="absolute bottom-full left-0 z-50 mb-2 w-72 max-w-[calc(100vw-2rem)] origin-bottom-left rounded-2xl bg-white p-1.5 shadow-[0_16px_38px_-8px_rgb(15_23_42/0.20)] ring-1 ring-slate-900/12 dark:bg-zinc-900 dark:ring-white/10"
            exit={{
              opacity: 0,
              scale: 0.96,
              y: 4,
              transition: profile.exitFast,
            }}
            id={menuId}
            initial={{ opacity: 0, scale: 0.96, y: 5 }}
            role="dialog"
            transition={profile.springPopover}
          >
            {panel === "main" && (
              <div className="space-y-0.5">
                <button
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                  onClick={() => {
                    onOpenChange(false);
                    onAttachImage();
                  }}
                  type="button"
                >
                  <ImagePlus className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                  <span className="flex-1">Attach image</span>
                  <span className="text-[11px] text-zinc-400 dark:text-zinc-500">Drop / paste</span>
                </button>

                <button
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                  onClick={() => setPanel("pin")}
                  type="button"
                >
                  <Pin className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                  <span className="flex-1">Pin workspace files</span>
                  <span className="text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
                    {pinnedFiles.length}
                  </span>
                  <ChevronRight className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                </button>

                <button
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                  id="btnWsAddMenuSkills"
                  onClick={() => setPanel("skills")}
                  type="button"
                >
                  <Sparkles className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                  <span className="flex-1">Skills</span>
                  <span className="rounded-full bg-black/5 px-1.5 py-0.5 text-[11px] font-medium leading-none tabular-nums text-zinc-600 dark:bg-white/10 dark:text-zinc-300">
                    {skillsEnabledCount}/{skillsTotalCount}
                  </span>
                  <ChevronRight className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                </button>

                <button
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                  onClick={() => {
                    onOpenChange(false);
                    onOpenUiLibrary();
                  }}
                  type="button"
                >
                  <Blocks className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                  <span className="flex-1">Attach UI library block</span>
                  <span className="max-w-[84px] truncate text-[11px] text-zinc-400 dark:text-zinc-500">
                    {activeLibraryName}
                  </span>
                </button>

                <button
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                  onClick={(e) => {
                    const el = e.currentTarget;
                    onOpenChange(false);
                    onOpenPromptBuilder(el);
                  }}
                  type="button"
                >
                  <Wand2 className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                  <span className="flex-1">Prompt Studio</span>
                </button>

                <div className="my-1 border-t border-zinc-100 dark:border-white/10" />

                <button
                  aria-pressed={webSearch}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                  onClick={() => onToggleWebSearch(!webSearch)}
                  type="button"
                >
                  <Globe className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                  <span className="flex-1">Web search</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[11px] font-medium leading-none",
                      webSearch
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        : "text-zinc-400 dark:text-zinc-500"
                    )}
                  >
                    {webSearch ? "On" : "Off"}
                  </span>
                </button>

                <button
                  aria-pressed={subAgents}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                  onClick={() => onToggleSubAgents(!subAgents)}
                  type="button"
                >
                  <GitFork className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                  <span className="flex-1">Sub-agents</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[11px] font-medium leading-none",
                      subAgents
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        : "text-zinc-400 dark:text-zinc-500"
                    )}
                  >
                    {subAgents ? "On" : "Off"}
                  </span>
                </button>

                <div className="my-1 border-t border-zinc-100 dark:border-white/10" />

                <button
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                  onClick={() => {
                    onOpenChange(false);
                    onOpenProjectMemory();
                  }}
                  type="button"
                >
                  <BookOpen className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                  <span className="flex-1">Project memory</span>
                </button>

                <button
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                  onClick={() => {
                    onOpenChange(false);
                    onVerifyFix();
                  }}
                  type="button"
                >
                  <Wrench className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                  <span className="flex-1">Verify &amp; auto-fix</span>
                </button>
              </div>
            )}

            {panel === "skills" && (
              <div>
                <div className="flex items-center justify-between px-2 pt-1 pb-1.5">
                  <button
                    className="rounded-full px-1.5 py-0.5 text-[11px] font-medium text-zinc-500 outline-hidden hover:bg-black/5 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                    onClick={() => setPanel("main")}
                    type="button"
                  >
                    ← Back
                  </button>
                  <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                    Skills{" "}
                    <span className="tabular-nums text-zinc-400 dark:text-zinc-500">
                      {skillsEnabledCount}/{skillsTotalCount}
                    </span>
                  </span>
                </div>

                <div className="max-h-56 space-y-0.5 overflow-y-auto border-t border-zinc-100 pt-1 dark:border-white/10">
                  {skills.length === 0 ? (
                    <p className="px-2 py-3 text-center text-xs text-zinc-400 dark:text-zinc-500">
                      No skills installed
                    </p>
                  ) : (
                    skills.map((skill) => (
                      <button
                        aria-pressed={skill.enabled}
                        className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-xs outline-hidden transition-colors duration-150 hover:bg-zinc-100 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:hover:bg-white/5"
                        key={skill.id}
                        onClick={() => onToggleSkill(skill.id)}
                        type="button"
                      >
                        <span
                          className={cn(
                            "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-lg transition-colors duration-150",
                            skill.enabled
                              ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                              : "bg-black/5 text-transparent ring-1 ring-black/10 dark:bg-white/5 dark:ring-white/15"
                          )}
                        >
                          <Check className="size-3" strokeWidth={2.5} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-zinc-800 dark:text-zinc-200">
                            {skill.name}
                          </span>
                          {skill.description && (
                            <span className="block truncate text-[11px] text-zinc-400 dark:text-zinc-500">
                              {skill.description}
                            </span>
                          )}
                        </span>
                      </button>
                    ))
                  )}
                </div>

                <div className="mt-1 border-t border-zinc-100 pt-1 dark:border-white/10">
                  <button
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-600 outline-hidden transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-300 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                    onClick={() => {
                      onOpenChange(false);
                      onOpenSystemInstructions();
                    }}
                    type="button"
                  >
                    <SlidersHorizontal className="size-3.5 text-zinc-400 dark:text-zinc-500" strokeWidth={2} />
                    <span>System instructions</span>
                  </button>
                </div>
              </div>
            )}

            {panel === "pin" && (
              <div>
                <div className="flex items-center justify-between px-2 pt-1 pb-1.5">
                  <button
                    className="rounded-full px-1.5 py-0.5 text-[11px] font-medium text-zinc-500 outline-hidden hover:bg-black/5 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                    onClick={() => setPanel("main")}
                    type="button"
                  >
                    ← Back
                  </button>
                  <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                    Pin files{" "}
                    <span className="tabular-nums text-zinc-400 dark:text-zinc-500">
                      {pinnedFiles.length}
                    </span>
                  </span>
                </div>

                <div className="max-h-56 space-y-0.5 overflow-y-auto border-t border-zinc-100 pt-1 dark:border-white/10">
                  {vfsPaths.length === 0 ? (
                    <p className="px-2 py-3 text-center text-xs text-zinc-400 dark:text-zinc-500">
                      No workspace files
                    </p>
                  ) : (
                    vfsPaths.map((filePath) => {
                      const isPinned = pinnedSet.has(filePath);
                      return (
                        <button
                          aria-pressed={isPinned}
                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-200 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                          key={filePath}
                          onClick={() => onTogglePinFile(filePath)}
                          type="button"
                        >
                          <span className="truncate font-mono text-[11px]">{filePath}</span>
                          {isPinned && (
                            <Check
                              aria-hidden="true"
                              className="size-3.5 shrink-0 text-zinc-900 dark:text-zinc-100"
                              strokeWidth={2}
                            />
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
