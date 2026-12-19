export type TurnStatusLike =
  | "queued"
  | "thinking"
  | "working"
  | "done"
  | "failed"
  | "stopped"
  | string;

export interface TurnEventLike {
  id?: string;
  type: string;
  ts?: number;
  active?: boolean;
  summary?: string;
  durationMs?: number;
  charCount?: number;
  estTokens?: number;
  rawRef?: string;
  label?: string;
  status?: string;
  detail?: string | string[];
  tool?: string;
  name?: string;
  runningLabel?: string;
  doneLabel?: string;
  argsSummary?: string;
  resultSummary?: string;
  error?: string;
  code?: string;
  humanMessage?: string;
  providerName?: string;
  endpointUrl?: string;
  outTok?: number;
  tps?: number;
}

export interface TurnAttemptLike {
  index?: number;
  status?: TurnStatusLike;
  events?: TurnEventLike[];
}

export interface NormalizedTurnLike {
  id: string;
  mode?: "build" | "plan" | "fix" | string;
  status?: TurnStatusLike;
  startedAt?: number;
  endedAt?: number | null;
  model?: {
    id?: string;
    provider?: string;
    effort?: string;
  };
  attempts?: TurnAttemptLike[];
}

export interface ProviderMetaLike {
  type?: string;
  providerName?: string;
  endpointUrl?: string;
  modelId?: string;
  isLocal?: boolean;
  isSimulated?: boolean;
  needsKey?: boolean;
  hasApiKey?: boolean;
}

export interface ToolApprovalSpecLike {
  id?: string;
  title?: string;
  summary?: string;
  toolName?: string;
  tool?: string;
  riskLevel?: string;
  destructive?: boolean;
  impactItems?: string[];
  input?: string | Record<string, string | number | boolean>;
  reason?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  holdDurationMs?: number;
}

export interface KokonutAgentStep {
  id: string;
  label: string;
  status: "pending" | "running" | "done" | "error";
  detail?: string[];
}

export type KokonutToolCallState =
  | "input-streaming"
  | "input-available"
  | "approval-requested"
  | "approval-responded"
  | "output-available"
  | "output-error"
  | "output-denied";

export interface KokonutToolCallItem {
  id: string;
  tool: string;
  running?: string;
  done?: string;
  detail?: string;
  result?: string;
  state: KokonutToolCallState;
  error?: string;
}

export interface KokonutApprovalCall {
  id: string;
  tool: string;
  title: string;
  input: string | Record<string, string | number | boolean>;
  reason?: string;
  destructive?: boolean;
  state:
    | "approval-requested"
    | "approval-responded"
    | "output-available"
    | "output-denied"
    | "output-error";
  output?: string[];
}

export interface ChatActivityThinkingModel {
  active: boolean;
  showWaitingFallback: boolean;
  texts: string[];
  label: string;
  summary: string;
  durationMs: number;
  charCount: number;
  estTokens: number;
  rawRef: string;
  hasTrace: boolean;
  tps: number;
}

export interface ChatActivityConnectScope {
  label: string;
  denied?: boolean;
}

export interface ChatActivityConnectModel {
  errorCode: "NO_PROVIDER_KEY" | "LOCAL_RUNTIME_OFFLINE";
  providerId: string;
  app: string;
  isLocal: boolean;
  endpointUrl: string;
  reason: string;
  running: string;
  done: string;
  target: string;
  scopes: ChatActivityConnectScope[];
}

const CONNECT_ERROR_CODES = new Set(["NO_PROVIDER_KEY", "LOCAL_RUNTIME_OFFLINE"]);

export function isConnectErrorCode(code?: string | null): boolean {
  return Boolean(code && CONNECT_ERROR_CODES.has(String(code)));
}

function getLatestAttemptEvents(turn?: NormalizedTurnLike | null): TurnEventLike[] {
  if (!turn || !Array.isArray(turn.attempts) || turn.attempts.length === 0) {
    return [];
  }
  const latest = turn.attempts[turn.attempts.length - 1];
  return Array.isArray(latest?.events) ? latest.events : [];
}

export function getActiveErrorEvent(
  turn?: NormalizedTurnLike | null
): TurnEventLike | null {
  if (!turn || turn.status !== "failed") return null;
  const events = getLatestAttemptEvents(turn);
  for (let i = events.length - 1; i >= 0; i -= 1) {
    if (events[i]?.type === "error") return events[i];
  }
  return null;
}

export function isTurnRunning(turn?: NormalizedTurnLike | null): boolean {
  return turn?.status === "thinking" || turn?.status === "working";
}

function modeThinkingTexts(mode?: string): string[] {
  const m = String(mode || "build").toLowerCase();
  if (m === "plan") {
    return [
      "Planning...",
      "Structuring architecture...",
      "Mapping files...",
      "Checking dependencies...",
    ];
  }
  if (m === "fix") {
    return [
      "Diagnosing...",
      "Tracing root cause...",
      "Checking imports...",
      "Preparing patch...",
    ];
  }
  return [
    "Thinking...",
    "Analyzing workspace...",
    "Designing components...",
    "Preparing changes...",
  ];
}

export function mapTurnToThinkingProps(
  turn?: NormalizedTurnLike | null
): ChatActivityThinkingModel {
  const events = getLatestAttemptEvents(turn);
  const thinking = events.find((e) => e.type === "thinking") || null;
  const steps = events.filter((e) => e.type === "step");
  const toolCalls = events.filter((e) => e.type === "tool_call");
  const usage = events.find((e) => e.type === "usage") || null;

  const running = isTurnRunning(turn);
  const thinkingActive = Boolean(running && thinking?.active);
  const showWaitingFallback = Boolean(
    running && !thinking && steps.length === 0 && toolCalls.length === 0
  );

  const charCount = Math.max(0, Number(thinking?.charCount || 0));
  const estTokens = Math.max(0, Number(thinking?.estTokens || 0));
  const durationMs = Math.max(0, Number(thinking?.durationMs || 0));
  const rawRef = String(thinking?.rawRef || "");
  const summary = String(thinking?.summary || "").trim();
  const hasTrace = Boolean(thinking && (rawRef || charCount > 0 || summary));

  return {
    active: thinkingActive || showWaitingFallback,
    showWaitingFallback,
    texts: modeThinkingTexts(turn?.mode),
    label: thinkingActive
      ? "Model is thinking"
      : showWaitingFallback
        ? "Preparing response"
        : "Reasoning complete",
    summary,
    durationMs,
    charCount,
    estTokens,
    rawRef,
    hasTrace,
    tps: Number(usage?.tps || 0),
  };
}

function normalizeStepStatus(
  rawStatus: string | undefined,
  turnStatus: TurnStatusLike | undefined
): KokonutAgentStep["status"] {
  const s = String(rawStatus || "").toLowerCase();
  if (s === "done" || s === "complete" || s === "completed") return "done";
  if (s === "failed" || s === "error") return "error";
  if (s === "pending" || s === "queued") return "pending";
  if (s === "running" || s === "active") {
    if (turnStatus === "done") return "done";
    if (turnStatus === "failed") return "error";
    return "running";
  }
  return turnStatus === "done" ? "done" : "pending";
}

function normalizeStepDetail(detail: string | string[] | undefined): string[] | undefined {
  if (Array.isArray(detail)) {
    const cleaned = detail.map((line) => String(line || "").trim()).filter(Boolean);
    return cleaned.length > 0 ? cleaned : undefined;
  }
  if (typeof detail === "string") {
    const cleaned = detail
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    return cleaned.length > 0 ? cleaned : undefined;
  }
  return undefined;
}

export function mapTurnStepsToKokonut(
  turn?: NormalizedTurnLike | null
): KokonutAgentStep[] {
  const events = getLatestAttemptEvents(turn);
  const steps = events.filter((e) => e.type === "step");
  return steps.map((step, index) => {
    const label = String(step.label || `Step ${index + 1}`).trim();
    const status = normalizeStepStatus(step.status, turn?.status);
    const detail = normalizeStepDetail(step.detail);
    return {
      id: String(step.id || `step-${index}`),
      label,
      status,
      ...(detail ? { detail } : {}),
    };
  });
}

function normalizeToolCallState(
  rawStatus: string | undefined,
  turnStatus: TurnStatusLike | undefined
): KokonutToolCallState {
  const s = String(rawStatus || "").toLowerCase();
  if (
    s === "input-streaming" ||
    s === "input-available" ||
    s === "approval-requested" ||
    s === "approval-responded" ||
    s === "output-available" ||
    s === "output-error" ||
    s === "output-denied"
  ) {
    return s;
  }
  if (s === "done" || s === "complete" || s === "completed" || s === "ok") {
    return "output-available";
  }
  if (s === "denied" || s === "rejected" || s === "cancelled") {
    return "output-denied";
  }
  if (s === "failed" || s === "error") {
    return "output-error";
  }
  if (s === "running" || s === "active" || s === "pending") {
    if (turnStatus === "done") return "output-available";
    if (turnStatus === "failed") return "output-error";
    if (turnStatus === "stopped") return "output-denied";
    return "input-available";
  }
  return turnStatus === "done" ? "output-available" : "input-available";
}

function humanizeToolVerbs(toolName: string): { running: string; done: string } {
  const clean = String(toolName || "tool").trim();
  const lower = clean.toLowerCase();
  if (/search_?images?/.test(lower)) {
    return { running: "Searching images", done: "Searched images" };
  }
  if (/search_?ui_?library/.test(lower)) {
    return { running: "Searching UI library", done: "Searched UI library" };
  }
  if (/install_?ui_?component/.test(lower)) {
    return { running: "Installing UI component", done: "Installed UI component" };
  }
  if (/inspect_?preview/.test(lower)) {
    return { running: "Inspecting preview", done: "Inspected preview" };
  }
  if (/ask_?user|clarif/.test(lower)) {
    return { running: "Asking for your input", done: "Confirmed preferences" };
  }
  if (/delegate_?task/.test(lower)) {
    return { running: "Running sub-agent", done: "Completed sub-agent" };
  }
  if (/web_?search|search/.test(lower)) {
    return { running: "Searching the web", done: "Searched the web" };
  }
  if (/read|inspect|fetch|view/.test(lower)) {
    return { running: "Reading", done: "Read" };
  }
  if (/write|edit|patch|create|update/.test(lower)) {
    return { running: "Editing", done: "Edited" };
  }
  if (/verify|compile|lint|check|test|build/.test(lower)) {
    return { running: "Checking", done: "Checked" };
  }
  const readable = clean.replace(/[_-]+/g, " ");
  return { running: readable, done: readable };
}

export function mapTurnToolCallsToKokonut(
  turn?: NormalizedTurnLike | null
): KokonutToolCallItem[] {
  const events = getLatestAttemptEvents(turn);
  const calls = events.filter((e) => e.type === "tool_call");
  return calls.map((call, index) => {
    const tool = String(call.tool || call.name || "workspace_tool").trim();
    const verbs = humanizeToolVerbs(tool);
    const state = normalizeToolCallState(call.status, turn?.status);
    const detail = String(call.argsSummary || call.detail || "").trim();
    const result = String(call.resultSummary || "").trim();
    const error = String(call.error || "").trim();
    return {
      id: String(call.id || `tool-${index}`),
      tool,
      running: String(call.runningLabel || call.label || verbs.running).trim(),
      done: String(call.doneLabel || call.label || verbs.done).trim(),
      ...(detail ? { detail } : {}),
      ...(result ? { result } : {}),
      ...(state === "output-error"
        ? { error: error || result || "Failed" }
        : {}),
      state,
    };
  });
}

function normalizeToolSlug(rawName: string): string {
  const trimmed = String(rawName || "workspace_action").trim();
  if (!trimmed) return "workspace_action";
  return trimmed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || "workspace_action";
}

export function mapApprovalSpecToKokonut(
  spec?: ToolApprovalSpecLike | null
): KokonutApprovalCall {
  const safe = spec || {};
  const toolSlug = normalizeToolSlug(safe.tool || safe.toolName || "workspace_action");
  const risk = String(safe.riskLevel || "").toLowerCase();
  const destructive =
    typeof safe.destructive === "boolean"
      ? safe.destructive
      : risk === "destructive" || risk === "high";

  let input: string | Record<string, string | number | boolean>;
  if (safe.input !== undefined) {
    input = safe.input;
  } else if (Array.isArray(safe.impactItems) && safe.impactItems.length > 0) {
    const keys = ["impact", "safety", "detail", "scope"];
    const fields: Record<string, string> = {};
    safe.impactItems.slice(0, 4).forEach((item, idx) => {
      fields[keys[idx] || `detail ${idx + 1}`] = String(item);
    });
    input = fields;
  } else {
    input = String(safe.toolName || safe.title || toolSlug);
  }

  return {
    id: String(safe.id || `approval-${toolSlug}`),
    tool: toolSlug,
    title: String(safe.title || "Confirm workspace action").trim(),
    input,
    reason: String(safe.reason || safe.summary || "").trim() || undefined,
    destructive,
    state: "approval-requested",
  };
}

export function mapConnectErrorToKokonut(
  turn?: NormalizedTurnLike | null,
  providerMeta?: ProviderMetaLike | null
): ChatActivityConnectModel | null {
  const err = getActiveErrorEvent(turn);
  if (!err || !isConnectErrorCode(err.code)) return null;

  const errorCode = err.code as "NO_PROVIDER_KEY" | "LOCAL_RUNTIME_OFFLINE";
  const isLocal =
    errorCode === "LOCAL_RUNTIME_OFFLINE" || Boolean(providerMeta?.isLocal);
  const app = String(
    err.providerName ||
      providerMeta?.providerName ||
      turn?.model?.provider ||
      "AI Provider"
  ).trim();
  const endpointUrl = String(
    err.endpointUrl || providerMeta?.endpointUrl || ""
  ).trim();
  const providerId = String(providerMeta?.type || turn?.model?.provider || "provider")
    .trim()
    .toLowerCase();

  if (isLocal) {
    return {
      errorCode,
      providerId,
      app,
      isLocal: true,
      endpointUrl,
      reason: endpointUrl
        ? `at ${endpointUrl} to run local generations`
        : "to reach your local model runtime",
      running: "Connecting to local runtime",
      done: "Connected to local runtime",
      target: endpointUrl || app,
      scopes: [
        { label: `Query available models from ${app}` },
        { label: "Stream code generations locally on your device" },
        { label: "Send your workspace files to external servers", denied: true },
      ],
    };
  }

  return {
    errorCode,
    providerId,
    app,
    isLocal: false,
    endpointUrl,
    reason: `with an API key to generate and edit workspace code`,
    running: "Preparing model request",
    done: "Model request ready",
    target: (turn?.model?.name || (turn?.model?.id && turn.model.id !== "unconfigured" ? turn.model.id : "")) || app,
    scopes: [
      { label: `Store your ${app} API key locally in this browser` },
      { label: "Stream chat and code edits directly to your workspace" },
      { label: "Share keys or billing access outside this device", denied: true },
    ],
  };
}

export function formatThinkingDuration(ms: number): string {
  const safe = Math.max(0, Number(ms) || 0);
  if (safe < 1000) return `${Math.round(safe)}ms`;
  const sec = safe / 1000;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}
