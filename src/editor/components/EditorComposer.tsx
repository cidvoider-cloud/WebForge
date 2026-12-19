import {
  ArrowUp,
  Blocks,
  Crosshair,
  ExternalLink,
  Loader2,
  Pin,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import AIContextMeter from "@/components/kokonut/ai-context-meter";
import { ComposerAddPopover } from "@/editor/components/ComposerAddPopover";
import { MessageQueueStrip } from "@/editor/components/MessageQueueStrip";
import { ModelPicker } from "@/editor/components/ModelPicker";
import {
  buildContextSegments,
  filterSlashCommands,
  type ComposerSlashCommand,
  type ComposerSnapshot,
} from "@/editor/lib/composer-state";
import { useMotionProfile } from "@/editor/lib/motion-presets";
import { deriveConnectBannerCopy } from "@/editor/lib/shell-state";
import { useAutoResizeTextarea } from "@/hooks/use-auto-resize-textarea";
import { cn } from "@/lib/utils";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export type ComposerMenuRequest = {
  menu: "add" | "add-skills" | "model" | null;
  nonce: number;
};

export interface EditorComposerActions {
  onSend: () => void;
  onQueue: () => void;
  onStop: () => void;
  onInputChanged: (value: string) => void;
  onExecuteSlashCommand: (cmdId: ComposerSlashCommand["id"]) => void;
  onAttachFiles: (files: FileList | File[]) => void;
  onRemoveImageAttachment: (id: string) => void;
  onRemoveComponentAttachment: (id: string) => void;
  onOpenPinnedFile: (path: string) => void;
  onTogglePinFile: (path: string) => void;
  onClearSelectedElement: () => void;
  onOpenUiLibrary: () => void;
  onOpenPromptBuilder: (triggerEl: HTMLElement | null) => void;
  onToggleSkill: (skillId: string) => void;
  onOpenSystemInstructions: () => void;
  onToggleWebSearch: (enabled: boolean) => void;
  onToggleSubAgents: (enabled: boolean) => void;
  onOpenProjectMemory: () => void;
  onVerifyFix: () => void;
  onSelectModel: (modelId: string, providerId: string) => void;
  onMakeDefaultModel: (modelId: string, providerId: string) => void;
  onSelectEffort: (effort: string) => void;
  onSyncModels: () => Promise<void> | void;
  onManageProviders: () => void;
  onSelectMode: (mode: "build" | "plan") => void;
  onCompactHistory: () => void;
  onConnectPrimary: () => Promise<void> | void;
  onConnectSimulate: () => Promise<void> | void;
  onQueueReorder: (orderedIds: string[]) => void;
  onQueueEdit: (id: string, nextText: string) => void;
  onQueueSendNow: (id: string) => void;
  onQueueRemove: (id: string) => void;
  onQueueClearAll: () => void;
}

export interface EditorComposerProps {
  snapshot: ComposerSnapshot;
  actions: EditorComposerActions;
  menuRequest?: ComposerMenuRequest | null;
}

export function EditorComposer({
  snapshot,
  actions,
  menuRequest,
}: EditorComposerProps) {
  const profile = useMotionProfile();
  const { textareaRef, adjustHeight } = useAutoResizeTextarea({
    minHeight: 44,
    maxHeight: 168,
  });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [hasText, setHasText] = useState(false);
  const [slashMatches, setSlashMatches] = useState<ComposerSlashCommand[]>([]);
  const [slashIndex, setSlashIndex] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [openMenu, setOpenMenu] = useState<"add" | "model" | null>(null);
  const [addSubPanel, setAddSubPanel] = useState<"main" | "skills" | "pin">("main");
  const [connectBusy, setConnectBusy] = useState<"primary" | "simulate" | null>(null);
  const slashMenuId = useId();

  // Keep textarea text & height in sync when studio imperatively mutates #chatInput.value
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    const val = el.value || "";
    const trimmed = Boolean(val.trim());
    setHasText(trimmed);
    const nextMatches = filterSlashCommands(val);
    setSlashMatches(nextMatches);
    if (!nextMatches.length) setSlashIndex(0);
    adjustHeight(!val);
  }, [snapshot, textareaRef, adjustHeight]);

  // Support external menu opens (e.g., /skill slash command)
  useEffect(() => {
    if (!menuRequest || !menuRequest.menu) return;
    if (menuRequest.menu === "add-skills") {
      setAddSubPanel("skills");
      setOpenMenu("add");
    } else if (menuRequest.menu === "add") {
      setAddSubPanel("main");
      setOpenMenu("add");
    } else if (menuRequest.menu === "model") {
      setOpenMenu("model");
    }
  }, [menuRequest]);

  const segments = useMemo(
    () => buildContextSegments(snapshot.context),
    [snapshot.context]
  );

  const hasReadyAttachments =
    snapshot.imageAttachments.some((img) => img.status !== "reading" && Boolean(img.dataUrl)) ||
    snapshot.componentAttachments.length > 0;
  const isReadingAttachments = snapshot.imageAttachments.some(
    (img) => img.status === "reading"
  );
  const canSend = (hasText || hasReadyAttachments) && !isReadingAttachments;

  const showConnectShell = Boolean(
    !snapshot.providerReady && snapshot.connectReadiness
  );
  const connectCopy = snapshot.connectReadiness
    ? deriveConnectBannerCopy(snapshot.connectReadiness)
    : null;

  const hasInlineChips =
    Boolean(snapshot.selectedElementLabel) ||
    snapshot.pinnedFiles.length > 0 ||
    snapshot.imageAttachments.length > 0 ||
    snapshot.componentAttachments.length > 0;

  const placeholder = snapshot.isGenerating
    ? "Queue a follow-up… (Enter to queue)"
    : snapshot.selectedElementLabel
      ? "Describe changes to the selected element…"
      : snapshot.planMode
        ? "Plan mode — outline changes first… (/ for commands)"
        : "Ask WebForge to build or refine… (/ for commands)";

  const syncInputState = (val: string) => {
    setHasText(Boolean(val.trim()));
    const matches = filterSlashCommands(val);
    setSlashMatches(matches);
    setSlashIndex((prev) =>
      matches.length ? Math.max(0, Math.min(prev, matches.length - 1)) : 0
    );
    adjustHeight(!val);
    actions.onInputChanged(val);
  };

  const runSlashCommand = (cmd: ComposerSlashCommand) => {
    const el = textareaRef.current;
    if (el) {
      el.value = "";
      adjustHeight(true);
    }
    setHasText(false);
    setSlashMatches([]);
    setSlashIndex(0);
    if (cmd.id === "skill") {
      setAddSubPanel("skills");
      setOpenMenu("add");
      return;
    }
    actions.onExecuteSlashCommand(cmd.id);
    if (cmd.id === "plan") {
      el?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (slashMatches.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSlashIndex((prev) => (prev + 1) % slashMatches.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSlashIndex((prev) => (prev - 1 + slashMatches.length) % slashMatches.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        const chosen = slashMatches[slashIndex] || slashMatches[0];
        if (chosen) runSlashCommand(chosen);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setSlashMatches([]);
        setSlashIndex(0);
        return;
      }
    }

    if (e.key === "Escape" && snapshot.isGenerating) {
      e.preventDefault();
      actions.onStop();
      return;
    }

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (snapshot.isGenerating) {
        if (hasText) {
          actions.onQueue();
        }
      } else if (canSend) {
        actions.onSend();
      }
    }
  };

  const handleConnectPrimary = async () => {
    if (connectBusy) return;
    setConnectBusy("primary");
    try {
      await actions.onConnectPrimary();
    } finally {
      setConnectBusy(null);
    }
  };

  const handleConnectSimulate = async () => {
    if (connectBusy) return;
    setConnectBusy("simulate");
    try {
      await actions.onConnectSimulate();
    } finally {
      setConnectBusy(null);
    }
  };

  const innerCard = (
    <div
      className={cn(
        "relative flex flex-col rounded-2xl bg-white ring-1 ring-slate-900/12 transition-shadow duration-150 focus-within:ring-blue-950/30 dark:bg-zinc-900 dark:ring-white/10 dark:focus-within:ring-white/20",
        !showConnectShell &&
          "shadow-[0_2px_8px_-2px_rgb(15_23_42/0.08),0_1px_2px_rgb(15_23_42/0.04)] dark:shadow-none",
        isDragging && "ring-2 ring-blue-950 dark:ring-white"
      )}
      data-pattern="AI-01"
      id="wsComposerBox"
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragging(false);
        }
      }}
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes("Files")) {
          e.preventDefault();
          setIsDragging(true);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer?.files?.length) {
          actions.onAttachFiles(e.dataTransfer.files);
        }
      }}
      onPaste={(e) => {
        const items = Array.from(e.clipboardData?.items || []);
        const imageFiles = items
          .filter((item) => item.type.startsWith("image/"))
          .map((item) => item.getAsFile())
          .filter((file): file is File => Boolean(file));
        if (imageFiles.length > 0) {
          actions.onAttachFiles(imageFiles);
        }
      }}
    >
      {/* Hidden file picker for image attachments */}
      <input
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="sr-only"
        id="wsAttachInput"
        multiple
        onChange={(e) => {
          if (e.target.files?.length) {
            actions.onAttachFiles(e.target.files);
          }
          e.target.value = "";
        }}
        ref={fileInputRef}
        type="file"
      />

      {/* Drag overlay */}
      <AnimatePresence>
        {isDragging && (
          <motion.div
            animate={{ opacity: 1 }}
            className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-2xl bg-white/90 text-xs font-medium text-zinc-900 backdrop-blur-[2px] dark:bg-zinc-900/90 dark:text-zinc-100"
            exit={{ opacity: 0 }}
            initial={{ opacity: 0 }}
            transition={{ duration: 0.12, ease: EASE_OUT }}
          >
            Drop images to attach
          </motion.div>
        )}
      </AnimatePresence>

      {/* Slash Command Popover */}
      <AnimatePresence>
        {slashMatches.length > 0 && (
          <motion.div
            animate={{ opacity: 1, scale: 1, y: 0 }}
            aria-label="Slash commands"
            className="absolute right-0 bottom-full left-0 z-50 mb-2 origin-bottom rounded-2xl bg-white p-1.5 shadow-[0_8px_24px_-8px_rgb(0_0_0/0.18)] ring-1 ring-black/10 dark:bg-zinc-900 dark:ring-white/10"
            exit={{
              opacity: 0,
              scale: 0.97,
              y: 4,
              transition: { duration: 0.12, ease: EASE_OUT },
            }}
            id={slashMenuId}
            initial={{ opacity: 0, scale: 0.97, y: 4 }}
            role="listbox"
            transition={{ duration: 0.16, ease: EASE_OUT }}
          >
            <div className="flex items-center justify-between px-2 pt-0.5 pb-1 text-[11px] text-zinc-400 dark:text-zinc-500">
              <span className="font-medium">Commands</span>
              <span className="tabular-nums">↑↓ · Enter</span>
            </div>
            <div className="space-y-0.5">
              {slashMatches.map((cmd, idx) => {
                const active = idx === slashIndex;
                return (
                  <button
                    aria-selected={active}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs outline-hidden transition-colors duration-150",
                      active
                        ? "bg-zinc-100 text-zinc-900 dark:bg-white/10 dark:text-zinc-100"
                        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                    )}
                    data-slash-cmd={cmd.id}
                    key={cmd.id}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      runSlashCommand(cmd);
                    }}
                    onMouseEnter={() => setSlashIndex(idx)}
                    role="option"
                    type="button"
                  >
                    <span className="shrink-0 font-mono text-[11px] font-medium text-zinc-900 dark:text-zinc-100">
                      {cmd.command}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                      {cmd.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Inline Context & Attachment Chips (pinned files, selected element, images, UI blocks) */}
      {hasInlineChips && (
        <div
          aria-label="Prompt context and attachments"
          className="flex flex-wrap items-center gap-1.5 px-3 pt-2.5 pb-0.5"
        >
          {snapshot.selectedElementLabel && (
            <span
              className="inline-flex h-6 max-w-full items-center gap-1 rounded-full bg-orange-500/10 pr-1 pl-2 text-[11px] font-medium text-orange-700 dark:bg-orange-400/15 dark:text-orange-300"
              id="selectedElementChip"
            >
              <Crosshair aria-hidden="true" className="size-3 shrink-0" strokeWidth={2} />
              <span className="truncate font-mono" id="selectedElementChipText">
                {snapshot.selectedElementLabel}
              </span>
              <button
                aria-label="Clear selected element"
                className="flex size-4 shrink-0 items-center justify-center rounded-full text-orange-700/70 outline-hidden transition-colors duration-150 hover:bg-orange-500/15 hover:text-orange-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-orange-300/80 dark:hover:text-orange-100"
                id="btnClearSelectedEl"
                onClick={actions.onClearSelectedElement}
                title="Clear selected element"
                type="button"
              >
                <X className="size-2.5" strokeWidth={2.5} />
              </button>
            </span>
          )}

          {snapshot.pinnedFiles.map((filePath) => {
            const fileName = filePath.split("/").pop() || filePath;
            return (
              <span
                className="inline-flex h-6 max-w-[160px] items-center gap-1 rounded-full bg-black/[0.04] pr-1 pl-2 text-[11px] text-zinc-700 ring-1 ring-black/5 dark:bg-white/[0.06] dark:text-zinc-200 dark:ring-white/10"
                key={filePath}
              >
                <Pin
                  aria-hidden="true"
                  className="size-2.5 shrink-0 text-zinc-400 dark:text-zinc-500"
                  strokeWidth={2}
                />
                <button
                  className="truncate font-mono text-[11px] outline-hidden hover:text-zinc-900 focus-visible:underline dark:hover:text-white"
                  onClick={() => actions.onOpenPinnedFile(filePath)}
                  title={`Open ${filePath}`}
                  type="button"
                >
                  {fileName}
                </button>
                <button
                  aria-label={`Unpin ${fileName}`}
                  className="flex size-4 shrink-0 items-center justify-center rounded-full text-zinc-400 outline-hidden transition-colors duration-150 hover:bg-black/10 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-500 dark:hover:bg-white/15 dark:hover:text-zinc-100"
                  onClick={() => actions.onTogglePinFile(filePath)}
                  title={`Unpin ${filePath}`}
                  type="button"
                >
                  <X className="size-2.5" strokeWidth={2.5} />
                </button>
              </span>
            );
          })}

          {snapshot.imageAttachments.map((img) => {
            const reading = img.status === "reading" || !img.dataUrl;
            return (
              <span
                className="inline-flex h-7 max-w-[168px] items-center gap-1.5 rounded-lg bg-black/[0.04] pr-1 pl-1 text-[11px] text-zinc-700 ring-1 ring-black/10 dark:bg-white/[0.06] dark:text-zinc-200 dark:ring-white/10"
                key={img.id}
              >
                {reading ? (
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-lg bg-black/5 dark:bg-white/10">
                    <Loader2 className="size-3 animate-spin text-zinc-500" strokeWidth={2} />
                  </span>
                ) : (
                  <img
                    alt={img.name}
                    className="size-5 shrink-0 rounded-lg object-cover"
                    src={img.dataUrl}
                  />
                )}
                <span className="truncate">{reading ? "Reading…" : img.name}</span>
                <button
                  aria-label={`Remove ${img.name}`}
                  className="flex size-4 shrink-0 items-center justify-center rounded-full text-zinc-400 outline-hidden transition-colors duration-150 hover:bg-black/10 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-500 dark:hover:bg-white/15 dark:hover:text-zinc-100"
                  onClick={() => actions.onRemoveImageAttachment(img.id)}
                  type="button"
                >
                  <X className="size-2.5" strokeWidth={2.5} />
                </button>
              </span>
            );
          })}

          {snapshot.componentAttachments.map((comp) => (
            <span
              className="inline-flex h-6 max-w-[180px] items-center gap-1 rounded-full bg-black/[0.04] pr-1 pl-2 text-[11px] text-zinc-700 ring-1 ring-black/5 dark:bg-white/[0.06] dark:text-zinc-200 dark:ring-white/10"
              key={comp.id}
              title={comp.libraryName ? `${comp.name} · ${comp.libraryName}` : comp.name}
            >
              <Blocks
                aria-hidden="true"
                className="size-3 shrink-0 text-zinc-400 dark:text-zinc-500"
                strokeWidth={2}
              />
              <span className="truncate font-medium">{comp.name}</span>
              <button
                aria-label={`Remove ${comp.name}`}
                className="flex size-4 shrink-0 items-center justify-center rounded-full text-zinc-400 outline-hidden transition-colors duration-150 hover:bg-black/10 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-500 dark:hover:bg-white/15 dark:hover:text-zinc-100"
                onClick={() => actions.onRemoveComponentAttachment(comp.id)}
                type="button"
              >
                <X className="size-2.5" strokeWidth={2.5} />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Auto-resizing Textarea */}
      <div className="px-3 pt-2.5 pb-1">
        <textarea
          aria-activedescendant={undefined}
          aria-autocomplete="list"
          aria-controls={slashMatches.length ? slashMenuId : undefined}
          aria-expanded={slashMatches.length > 0}
          aria-label="Workspace chat composer"
          autoComplete="off"
          className="w-full resize-none bg-transparent text-sm leading-relaxed text-slate-900 placeholder:text-slate-500 outline-hidden dark:text-zinc-100 dark:placeholder:text-zinc-500"
          id="chatInput"
          onInput={(e) => syncInputState(e.currentTarget.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          ref={textareaRef}
          rows={1}
        />
      </div>

      {/* Single-Row Footer: <= 6 visible controls */}
      <div
        className="flex items-center justify-between gap-1.5 px-2.5 pt-1 pb-2.5"
        id="wsComposerFooter"
      >
        {/* Left group: + Add, Model (+ conditional Effort bars), Build | Plan */}
        <div className="flex min-w-0 items-center gap-1">
          <ComposerAddPopover
            activeLibraryName={snapshot.activeLibraryName}
            initialSubPanel={addSubPanel}
            onAttachImage={() => fileInputRef.current?.click()}
            onOpenChange={(nextOpen) => {
              if (!nextOpen) {
                setOpenMenu((curr) => (curr === "add" ? null : curr));
                setAddSubPanel("main");
              } else {
                setAddSubPanel("main");
                setOpenMenu("add");
              }
            }}
            onOpenProjectMemory={actions.onOpenProjectMemory}
            onOpenPromptBuilder={actions.onOpenPromptBuilder}
            onOpenSystemInstructions={actions.onOpenSystemInstructions}
            onOpenUiLibrary={actions.onOpenUiLibrary}
            onTogglePinFile={actions.onTogglePinFile}
            onToggleSkill={actions.onToggleSkill}
            onToggleSubAgents={actions.onToggleSubAgents}
            onToggleWebSearch={actions.onToggleWebSearch}
            onVerifyFix={actions.onVerifyFix}
            open={openMenu === "add"}
            pinnedFiles={snapshot.pinnedFiles}
            skills={snapshot.skills}
            skillsEnabledCount={snapshot.skillsEnabledCount}
            skillsTotalCount={snapshot.skillsTotalCount}
            subAgents={snapshot.subAgents}
            vfsPaths={snapshot.vfsPaths}
            webSearch={snapshot.webSearch}
          />

          <ModelPicker
            activeEffort={snapshot.activeEffort}
            globalDefaultModelId={snapshot.globalDefaultModelId}
            globalDefaultProviderId={snapshot.globalDefaultProviderId}
            id="btnWsModelEffort"
            isProjectOverride={snapshot.isProjectOverride}
            mode="composer"
            models={snapshot.models}
            onEnableSimulation={actions.onConnectSimulate}
            onMakeDefault={actions.onMakeDefaultModel}
            onManageProviders={actions.onManageProviders}
            onOpenChange={(nextOpen) =>
              setOpenMenu(nextOpen ? "model" : null)
            }
            onSelect={actions.onSelectModel}
            onSelectEffort={actions.onSelectEffort}
            onSyncModels={actions.onSyncModels}
            open={openMenu === "model"}
            placeholder={snapshot.activeModelLabel || "Select model"}
            providerError={snapshot.providerError}
            providerName={snapshot.providerName}
            recentKeys={snapshot.recentModelKeys}
            selectedModelId={snapshot.activeModelId}
            selectedProviderId={snapshot.providerId}
          />

          <div
            aria-label="Turn mode"
            className="inline-flex h-7 shrink-0 items-center rounded-full bg-slate-200/80 p-0.5 dark:bg-white/5"
            id="wsModeSwitch"
            role="group"
          >
            {(["build", "plan"] as const).map((mode) => {
              const active = mode === "plan" ? snapshot.planMode : !snapshot.planMode;
              return (
                <button
                  aria-pressed={active}
                  className={cn(
                    "relative inline-flex h-6 items-center rounded-full px-2.5 text-[11px] font-medium outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:focus-visible:ring-zinc-400/50",
                    active
                      ? "font-semibold text-blue-950 dark:font-medium dark:text-zinc-100"
                      : "text-slate-600 hover:text-blue-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                  )}
                  id={mode === "build" ? "btnWsModeBuild" : "btnWsModePlan"}
                  key={mode}
                  onClick={() => actions.onSelectMode(mode)}
                  title={
                    mode === "build"
                      ? "Build mode — apply edits directly to workspace files"
                      : "Plan mode — draft an editable plan before coding"
                  }
                  type="button"
                >
                  {active && (
                    <motion.span
                      className="absolute inset-0 rounded-full bg-white shadow-[0_1px_3px_rgb(15_23_42/0.12)] ring-1 ring-slate-900/10 dark:bg-zinc-800 dark:shadow-none dark:ring-white/10"
                      layoutId="ws-composer-mode-pill"
                      transition={profile.springGlider}
                    />
                  )}
                  <span className="relative z-10">
                    {mode === "build" ? "Build" : "Plan"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right group: Verbatim Kokonut AIContextMeter + Queue (conditional) + Send/Stop */}
        <div className="flex shrink-0 items-center gap-1">
          <div className="relative" id="contextBudgetWrap">
            <AIContextMeter
              className="w-auto [&>div]:h-8 [&>div]:bg-transparent [&>div]:p-0 [&>div>span:first-child]:hidden [&>div>div]:z-50"
              compactAt={0.8}
              limit={Math.max(1000, snapshot.context.limit || 32768)}
              model=""
              onCompact={actions.onCompactHistory}
              segments={segments}
            />
          </div>

          <AnimatePresence initial={false} mode="popLayout">
            {snapshot.isGenerating && hasText && (
              <motion.button
                animate={{ opacity: 1, scale: 1, x: 0 }}
                aria-label="Queue follow-up message"
                className="inline-flex h-8 items-center rounded-full bg-slate-200/80 px-2.5 text-xs font-medium text-slate-800 outline-hidden transition-colors duration-150 hover:bg-slate-300/80 hover:text-slate-950 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:bg-white/10 dark:text-zinc-200 dark:hover:bg-white/15 dark:hover:text-white dark:focus-visible:ring-zinc-400/50"
                exit={{ opacity: 0, scale: 0.92, x: 4, transition: profile.exitFast }}
                id="btnQueueMsg"
                initial={{ opacity: 0, scale: 0.92, x: 4 }}
                key="queue-btn"
                layout={profile.reduced ? false : "position"}
                onClick={actions.onQueue}
                title="Queue follow-up message (Enter)"
                transition={profile.springSnappy}
                type="button"
                whileTap={profile.reduced ? undefined : { scale: profile.tapScale }}
              >
                Queue
              </motion.button>
            )}
          </AnimatePresence>

          {snapshot.isGenerating ? (
            <motion.button
              aria-label="Stop generation"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(0_0_0/0.16)] outline-hidden transition-colors duration-150 hover:bg-zinc-800 focus-visible:ring-2 focus-visible:ring-zinc-400/60 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
              id="btnStop"
              layout={profile.reduced ? false : "position"}
              onClick={actions.onStop}
              title="Stop active generation (Esc)"
              transition={profile.springMorph}
              type="button"
              whileHover={profile.reduced ? undefined : { scale: 1.04 }}
              whileTap={profile.reduced ? undefined : { scale: profile.tapScale }}
            >
              <motion.span
                animate={{ scale: 1, opacity: 1 }}
                aria-hidden="true"
                className="size-2.5 rounded-[3px] bg-current"
                initial={profile.reduced ? false : { scale: 0.65, opacity: 0.6 }}
                transition={profile.springSnappy}
              />
            </motion.button>
          ) : (
            <motion.button
              aria-label="Send prompt"
              className={cn(
                "inline-flex size-8 shrink-0 items-center justify-center rounded-full outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-rose-400/60 dark:focus-visible:ring-zinc-400/60",
                canSend
                  ? "bg-rose-500 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.18),0_1px_2px_rgb(0_0_0/0.14)] hover:bg-rose-600 active:bg-rose-700 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200 dark:active:bg-zinc-300"
                  : "cursor-not-allowed bg-slate-200 text-slate-500 dark:bg-white/10 dark:text-zinc-500"
              )}
              disabled={!canSend}
              id="chatSend"
              layout={profile.reduced ? false : "position"}
              onClick={actions.onSend}
              title={
                isReadingAttachments
                  ? "Waiting for image attachment to finish reading…"
                  : canSend
                    ? "Send prompt (Enter)"
                    : "Type a message or attach an image to send"
              }
              transition={profile.springMorph}
              type="button"
              whileHover={canSend && !profile.reduced ? { scale: 1.05 } : undefined}
              whileTap={canSend && !profile.reduced ? { scale: profile.tapScale } : undefined}
            >
              <ArrowUp aria-hidden="true" className="size-4" strokeWidth={2.25} />
            </motion.button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="relative flex w-full flex-col">
      <span aria-live="polite" className="sr-only" id="statusInfo" />

      {/* Stacked Message Queue above composer */}
      <MessageQueueStrip
        items={snapshot.queue}
        onClearAll={actions.onQueueClearAll}
        onEdit={actions.onQueueEdit}
        onRemove={actions.onQueueRemove}
        onReorder={actions.onQueueReorder}
        onSendNow={actions.onQueueSendNow}
      />

      {/* Concentric outer shell when Connect banner is active (matches Kokonut ai-prompt banner) */}
      {showConnectShell && connectCopy ? (
        <div
          className="flex flex-col rounded-2xl bg-slate-200/85 p-1 shadow-[0_8px_24px_-12px_rgb(15_23_42/0.16)] ring-1 ring-slate-900/12 dark:bg-white/[0.06] dark:shadow-none dark:ring-white/10"
          data-composer-connect-banner="1"
        >
          <div
            className="flex items-center justify-between gap-2 px-2.5 py-1.5"
            role="status"
            title={connectCopy.title}
          >
            <div className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  connectCopy.tone === "offline" ? "bg-red-500" : "bg-orange-500"
                )}
              />
              <span className="truncate text-xs font-medium text-slate-800 dark:text-zinc-200">
                {connectCopy.message}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {connectCopy.apiKeyUrl && (
                <a
                  className="inline-flex h-6 items-center gap-1 rounded-full bg-blue-950/10 px-2 text-[11px] font-medium text-blue-950 ring-1 ring-blue-950/15 outline-hidden transition-colors duration-150 hover:bg-blue-950/15 focus-visible:ring-2 focus-visible:ring-blue-500/50 dark:bg-white/10 dark:text-zinc-100 dark:ring-0 dark:hover:bg-white/15"
                  data-composer-connect="get-key"
                  href={connectCopy.apiKeyUrl}
                  rel="noopener noreferrer"
                  target="_blank"
                  title={`Open ${snapshot.providerName} API key page`}
                >
                  <span className="sm:hidden">Get key</span>
                  <span className="hidden sm:inline">Get API key</span>
                  <ExternalLink aria-hidden="true" className="size-2.5 opacity-80" strokeWidth={2} />
                </a>
              )}

              <button
                className="inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11px] font-medium text-slate-700 outline-hidden transition-colors duration-150 hover:bg-slate-900/10 hover:text-slate-950 focus-visible:ring-2 focus-visible:ring-blue-500/40 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                data-composer-connect="simulate"
                disabled={connectBusy !== null}
                onClick={handleConnectSimulate}
                title="Use built-in local LLM Simulation Key (wf-sim-local)"
                type="button"
              >
                {connectBusy === "simulate" && (
                  <Loader2 aria-hidden="true" className="size-3 animate-spin" strokeWidth={2} />
                )}
                <span>Simulate</span>
              </button>

              <button
                className="inline-flex h-6 items-center gap-1 rounded-full bg-blue-950 px-2.5 text-[11px] font-medium text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(0_0_0/0.16)] outline-hidden transition-colors duration-150 hover:bg-blue-900 focus-visible:ring-2 focus-visible:ring-blue-500/50 disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200 dark:focus-visible:ring-zinc-400/50"
                data-composer-connect="primary"
                disabled={connectBusy !== null}
                onClick={handleConnectPrimary}
                type="button"
              >
                {connectBusy === "primary" && (
                  <Loader2 aria-hidden="true" className="size-3 animate-spin" strokeWidth={2} />
                )}
                <span>{connectCopy.primaryLabel}</span>
              </button>
            </div>
          </div>

          {innerCard}
        </div>
      ) : (
        innerCard
      )}

      {/* Quiet shortcut hint only when actively generating and drafting a follow-up */}
      {snapshot.isGenerating && hasText && (
        <p className="mt-1.5 px-1 text-[11px] text-zinc-400 dark:text-zinc-500">
          Enter to queue · Esc to stop
        </p>
      )}
    </div>
  );
}
