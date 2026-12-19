import {
  Ban,
  ChevronRight,
  Cpu,
  KeyRound,
  Server,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import AIConnect, { type ConnectScope, type ConnectStatus } from "@/components/kokonut/ai-connect";
import AILoadingState from "@/components/kokonut/ai-loading";
import AITextLoading from "@/components/kokonut/ai-text-loading";
import AIToolCalls from "@/components/kokonut/ai-tool-calls";
import {
  formatThinkingDuration,
  mapConnectErrorToKokonut,
  mapTurnStepsToKokonut,
  mapTurnToThinkingProps,
  mapTurnToolCallsToKokonut,
  type NormalizedTurnLike,
  type ProviderMetaLike,
} from "@/editor/lib/chat-activity";
import { cn } from "@/lib/utils";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export interface ChatTurnActivityReasoningSlice {
  lines: string[];
  totalLines: number;
  startLine: number;
}

export interface ChatTurnActivityProps {
  turn: NormalizedTurnLike;
  providerMeta?: ProviderMetaLike | null;
  reasoningPreview?: ChatTurnActivityReasoningSlice | null;
  onOpenInspector?: (turnId: string) => void;
  onConnectProvider?: (turnId: string, isLocal: boolean) => Promise<void>;
  onEnableSimulation?: (turnId: string) => Promise<void>;
  onSkipConnect?: (turnId: string) => void;
}

export function ChatTurnActivity({
  turn,
  providerMeta = null,
  reasoningPreview = null,
  onOpenInspector,
  onConnectProvider,
  onEnableSimulation,
  onSkipConnect,
}: ChatTurnActivityProps) {
  const [reasoningOpen, setReasoningOpen] = useState(false);
  const [connectStatus, setConnectStatus] = useState<ConnectStatus>("needs-access");
  const [simulating, setSimulating] = useState(false);

  const thinking = mapTurnToThinkingProps(turn);
  const steps = mapTurnStepsToKokonut(turn);
  const toolCalls = mapTurnToolCallsToKokonut(turn);
  const connectModel = mapConnectErrorToKokonut(turn, providerMeta);

  const hasContent =
    thinking.active ||
    thinking.hasTrace ||
    steps.length > 0 ||
    toolCalls.length > 0 ||
    Boolean(connectModel);

  if (!hasContent) return null;

  const connectScopes: ConnectScope[] = connectModel
    ? connectModel.scopes.map((scope, idx) => ({
        label: scope.label,
        denied: scope.denied,
        icon: scope.denied ? (
          <Ban className="size-3.5" />
        ) : idx === 0 ? (
          connectModel.isLocal ? (
            <Server className="size-3.5" />
          ) : (
            <KeyRound className="size-3.5" />
          )
        ) : (
          <ShieldCheck className="size-3.5" />
        ),
      }))
    : [];

  const handleConnect = async () => {
    if (!connectModel || !onConnectProvider) return;
    await onConnectProvider(turn.id, connectModel.isLocal);
    if (connectModel.isLocal) {
      setConnectStatus("done");
    }
  };

  const handleSimulate = async () => {
    if (!onEnableSimulation || simulating) return;
    setSimulating(true);
    try {
      await onEnableSimulation(turn.id);
      setConnectStatus("done");
    } finally {
      setSimulating(false);
    }
  };

  return (
    <div
      className="flex flex-col gap-3 py-1"
      data-turn-activity={turn.id}
      data-turn-status={turn.status || "working"}
    >
      {/* 1. Verbatim Kokonut AITextLoading while actively thinking / waiting */}
      {thinking.active ? (
        <div className="flex flex-wrap items-center gap-2.5">
          <AITextLoading
            className="justify-start gap-2 font-medium text-sm text-zinc-900 dark:text-zinc-100 [&>span:last-child]:text-xs [&>span:last-child]:font-mono"
            interval={1600}
            label={thinking.label}
            showElapsed
            texts={thinking.texts}
          />
          {thinking.tps > 0 ? (
            <span className="font-mono text-[11px] text-zinc-400 tabular-nums dark:text-zinc-500">
              {thinking.tps.toFixed(1)} tok/s
            </span>
          ) : null}
        </div>
      ) : null}

      {/* 2. Collapsible reasoning summary when trace exists */}
      {thinking.hasTrace ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <button
              aria-expanded={reasoningOpen}
              className="group inline-flex h-7 max-w-full items-center gap-1.5 rounded-lg px-2 text-left text-xs text-zinc-500 transition-colors hover:bg-black/5 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-zinc-100"
              onClick={() => setReasoningOpen((open) => !open)}
              type="button"
            >
              <ChevronRight
                aria-hidden="true"
                className={cn(
                  "size-3.5 shrink-0 text-zinc-400 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] dark:text-zinc-500",
                  reasoningOpen && "rotate-90"
                )}
              />
              <span className="shrink-0 font-medium text-zinc-700 dark:text-zinc-300">
                {thinking.active
                  ? "Thinking trace"
                  : thinking.durationMs > 0
                    ? `Thought for ${formatThinkingDuration(thinking.durationMs)}`
                    : "Reasoning"}
              </span>
              {thinking.summary ? (
                <span className="min-w-0 truncate text-zinc-500 dark:text-zinc-400">
                  · {thinking.summary}
                </span>
              ) : null}
              {thinking.estTokens > 0 ? (
                <span className="ml-1 shrink-0 font-mono text-[11px] text-zinc-400 tabular-nums dark:text-zinc-500">
                  ~{thinking.estTokens.toLocaleString()} tok
                </span>
              ) : null}
            </button>
            {onOpenInspector ? (
              <button
                className="ml-auto shrink-0 rounded-full px-2 py-0.5 text-[11px] text-zinc-500 transition-colors hover:bg-black/5 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                onClick={() => onOpenInspector(turn.id)}
                type="button"
              >
                Inspector
              </button>
            ) : null}
          </div>

          <AnimatePresence initial={false}>
            {reasoningOpen ? (
              <motion.div
                animate={{ height: "auto", opacity: 1 }}
                className="overflow-hidden"
                exit={{ height: 0, opacity: 0 }}
                initial={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.22, ease: EASE_OUT }}
              >
                <div className="rounded-lg bg-black/[0.03] px-3 py-2.5 ring-1 ring-black/[0.06] dark:bg-white/[0.03] dark:ring-white/[0.08]">
                  {reasoningPreview && reasoningPreview.lines.length > 0 ? (
                    <pre className="max-h-44 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[11.5px] text-zinc-600 leading-relaxed dark:text-zinc-400">
                      {reasoningPreview.lines.join("\n")}
                    </pre>
                  ) : (
                    <p className="text-xs text-zinc-500 leading-relaxed dark:text-zinc-400">
                      {thinking.summary ||
                        "Full reasoning trace is available in the Turn Inspector."}
                    </p>
                  )}
                  {reasoningPreview &&
                  reasoningPreview.totalLines > reasoningPreview.lines.length &&
                  onOpenInspector ? (
                    <div className="mt-2 flex items-center justify-between border-black/[0.06] border-t pt-2 text-[11px] text-zinc-500 dark:border-white/[0.08] dark:text-zinc-400">
                      <span className="font-mono tabular-nums">
                        Showing {reasoningPreview.lines.length} of{" "}
                        {reasoningPreview.totalLines.toLocaleString()} lines
                      </span>
                      <button
                        className="rounded-full px-2 py-0.5 font-medium text-zinc-700 transition-colors hover:bg-black/5 dark:text-zinc-200 dark:hover:bg-white/10"
                        onClick={() => onOpenInspector(turn.id)}
                        type="button"
                      >
                        Search full trace
                      </button>
                    </div>
                  ) : null}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      ) : null}

      {/* 3. Verbatim Kokonut AILoadingState for multi-step execution */}
      {steps.length > 0 ? (
        <AILoadingState
          className="justify-start [&>div]:max-w-none"
          collapseWhenDone
          steps={steps}
        />
      ) : null}

      {/* 4. Verbatim Kokonut AIToolCalls for live & completed tool invocations */}
      {toolCalls.length > 0 ? (
        <AIToolCalls
          calls={toolCalls}
          className="max-w-none [&_button]:max-w-full [&_button]:whitespace-nowrap [&_button>*]:shrink-0 [&_button>span:first-child>span:nth-child(n+6)]:hidden"
        />
      ) : null}

      {/* 5. Verbatim Kokonut AIConnect when provider key is missing or local runtime is offline */}
      {connectModel ? (
        <div className="flex flex-col gap-2">
          <AIConnect
            agent="WebForge"
            agentLogo={<span className="font-semibold text-sm">W</span>}
            app={connectModel.app}
            appColor="rgb(39 39 42)"
            appLogo={
              connectModel.isLocal ? (
                <Server className="size-[18px]" />
              ) : (
                <Cpu className="size-[18px]" />
              )
            }
            className="max-w-md"
            done={connectModel.done}
            onConnect={handleConnect}
            onSkip={onSkipConnect ? () => onSkipConnect(turn.id) : undefined}
            reason={connectModel.reason}
            running={connectModel.running}
            scopes={connectScopes}
            skipped="Skipped for now. Connect a provider in Settings whenever you are ready."
            status={connectStatus}
            target={connectModel.target}
          />
          {connectStatus === "needs-access" && onEnableSimulation ? (
            <div className="flex items-center">
              <button
                className="inline-flex h-7 items-center gap-1.5 rounded-full bg-black/[0.04] px-3 text-xs text-zinc-600 ring-1 ring-black/[0.06] transition-colors hover:bg-black/[0.08] hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50 disabled:opacity-50 dark:bg-white/[0.05] dark:text-zinc-300 dark:ring-white/10 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                disabled={simulating}
                onClick={handleSimulate}
                type="button"
              >
                <Sparkles aria-hidden="true" className="size-3" />
                {simulating
                  ? "Enabling simulated provider..."
                  : "Use simulated local provider"}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
