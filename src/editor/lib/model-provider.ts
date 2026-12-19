export type ProviderFilterMode = "all" | "enabled" | "local" | "cloud";
export type ModelCapabilityFilter = "all" | "free" | "vision" | "reasoning";
export type ProviderProtocolId =
  | "openai-chat"
  | "anthropic-messages"
  | "openai-responses"
  | "ollama";
export type ProxyMode = "auto" | "always" | "direct";
export type ProviderGroupId = "local" | "cloud" | "gateway";

export interface ProviderCheckResult {
  ok?: boolean;
  ms?: number;
  models?: number;
  error?: string;
}

export interface ProviderModelCapabilities {
  vision?: boolean;
  reasoning?: boolean;
  tools?: boolean;
}

export interface ProviderModelItem {
  id: string;
  name: string;
  contextLength?: number;
  free?: boolean;
  manual?: boolean;
  simulated?: boolean;
  capabilities?: ProviderModelCapabilities;
}

export interface ProviderEndpointPreset {
  label: string;
  url: string;
}

export interface ProviderConfigItem {
  id: string;
  name: string;
  group: ProviderGroupId;
  enabled: boolean;
  configured: boolean;
  custom: boolean;
  isLocal: boolean;
  requiresKey: boolean;
  apiKey: string;
  isSimulation: boolean;
  baseUrl: string;
  defaultBaseUrl: string;
  effectiveBaseUrl: string;
  resolvedChatUrl: string;
  resolvedModelsUrl: string;
  protocol: ProviderProtocolId;
  supportedProtocols: ProviderProtocolId[];
  useProxy: ProxyMode;
  placeholder: string;
  apiKeyUrl: string;
  docsUrl: string;
  logoCode: string;
  logoUrl?: string;
  logoDarkUrl?: string;
  logoPadded?: boolean;
  hint: string;
  endpointPresets: ProviderEndpointPreset[];
  lastCheck: ProviderCheckResult | null;
  models: ProviderModelItem[];
  showCloudPreviewHint: boolean;
}

export interface ProviderGroupSection {
  id: ProviderGroupId;
  label: string;
  providers: ProviderConfigItem[];
}

export interface ModelFamilyGroup {
  key: string;
  label: string;
  models: ProviderModelItem[];
}

export const PROVIDER_GROUP_DEFS: ReadonlyArray<{
  id: ProviderGroupId;
  label: string;
}> = [
  { id: "local", label: "Local Runtimes" },
  { id: "cloud", label: "Global Cloud & Coding" },
  { id: "gateway", label: "Gateways & Regional" },
];

export const PROVIDER_PROTOCOL_META: Record<
  ProviderProtocolId,
  { id: ProviderProtocolId; label: string; shortLabel: string; description: string }
> = {
  "openai-chat": {
    id: "openai-chat",
    label: "OpenAI /v1",
    shortLabel: "OpenAI Chat",
    description: "Standard OpenAI Chat Completions API (/v1/chat/completions).",
  },
  "anthropic-messages": {
    id: "anthropic-messages",
    label: "Anthropic /messages",
    shortLabel: "Anthropic",
    description: "Anthropic Messages API (/v1/messages) with x-api-key & thinking blocks.",
  },
  "openai-responses": {
    id: "openai-responses",
    label: "Responses /responses",
    shortLabel: "Responses API",
    description: "OpenAI Responses API (/v1/responses) used by Codex CLI & Strata.",
  },
  ollama: {
    id: "ollama",
    label: "Ollama Native",
    shortLabel: "Ollama",
    description: "Ollama /api/tags discovery with OpenAI-compatible streaming chat.",
  },
};

export const PROXY_MODE_OPTIONS: ReadonlyArray<{ value: ProxyMode; label: string }> = [
  { value: "auto", label: "Auto — Direct first, relay on CORS" },
  { value: "always", label: "Always relay via /api/provider-proxy" },
  { value: "direct", label: "Direct browser fetch only" },
];

export const SIMULATION_SCENARIO_OPTIONS: ReadonlyArray<{
  id: string;
  label: string;
  description: string;
}> = [
  {
    id: "clean",
    label: "Clean",
    description: "Happy-path local coder: prose replies, UI Library builds, and surgical edits.",
  },
  {
    id: "prose-only",
    label: "Prose Only",
    description: "Omits file blocks on attempt 1 to exercise format-repair recovery.",
  },
  {
    id: "truncated",
    label: "Truncated",
    description: "Cuts off mid-file on attempt 1 to test focused continuation recovery.",
  },
  {
    id: "broken-import",
    label: "Broken Import",
    description: "Emits a nonexistent relative import to test static/preview auto-fix.",
  },
  {
    id: "long-think",
    label: "Long Think",
    description: "Streams an extended reasoning trace before emitting valid file blocks.",
  },
  {
    id: "fail-once-then-recover",
    label: "Auto-Fail Once",
    description: "Injects a realistic failure on attempt 1, then recovers on retry.",
  },
];

const FAMILY_MATCHERS: ReadonlyArray<{ key: string; label: string; re: RegExp }> = [
  { key: "anthropic", label: "Anthropic", re: /anthropic\/|claude/i },
  { key: "openai", label: "OpenAI", re: /openai\/|gpt-|o1|o3|o4|chatgpt/i },
  { key: "google", label: "Google", re: /google\/|gemini|gemma/i },
  { key: "deepseek", label: "DeepSeek", re: /deepseek/i },
  { key: "meta", label: "Meta", re: /meta-llama|llama/i },
  { key: "qwen", label: "Qwen", re: /qwen|qwq/i },
  { key: "mistral", label: "Mistral", re: /mistral|mixtral|codestral|pixtral/i },
  { key: "xai", label: "xAI", re: /x-ai\/|grok/i },
  { key: "strata-sim", label: "Simulation", re: /^strata-sim/i },
];

export function filterAndGroupProviders(
  providers: ReadonlyArray<ProviderConfigItem>,
  opts: { query?: string; filter?: ProviderFilterMode } = {}
): ProviderGroupSection[] {
  const q = String(opts.query || "").trim().toLowerCase();
  const filter = opts.filter || "all";

  const filtered = providers.filter((p) => {
    if (filter === "enabled" && !p.enabled) return false;
    if (filter === "local" && !p.isLocal) return false;
    if (filter === "cloud" && p.isLocal) return false;
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q) ||
      p.effectiveBaseUrl.toLowerCase().includes(q) ||
      p.hint.toLowerCase().includes(q)
    );
  });

  const sections: ProviderGroupSection[] = [];
  for (const def of PROVIDER_GROUP_DEFS) {
    const items = filtered.filter((p) => p.group === def.id);
    if (items.length > 0) {
      sections.push({ id: def.id, label: def.label, providers: items });
    }
  }
  return sections;
}

export function detectProviderModelFamily(model: { id?: string; name?: string }): {
  key: string;
  label: string;
} {
  const id = String(model.id || model.name || "");
  for (const matcher of FAMILY_MATCHERS) {
    if (matcher.re.test(id)) {
      return { key: matcher.key, label: matcher.label };
    }
  }
  const slashIdx = id.indexOf("/");
  if (slashIdx > 0) {
    const prefix = id.slice(0, slashIdx);
    const label = prefix
      .split(/[-_]+/)
      .filter(Boolean)
      .map((part) => part[0].toUpperCase() + part.slice(1))
      .join(" ");
    if (label) {
      return { key: prefix.toLowerCase(), label };
    }
  }
  return { key: "other", label: "Other models" };
}

export function filterAndGroupProviderModels(
  models: ReadonlyArray<ProviderModelItem>,
  opts: { query?: string; filter?: ModelCapabilityFilter } = {}
): { groups: ModelFamilyGroup[]; totalMatched: number } {
  const q = String(opts.query || "").trim().toLowerCase();
  const filter = opts.filter || "all";

  const matched = models.filter((m) => {
    const caps = m.capabilities || {};
    if (filter === "free" && !m.free) return false;
    if (filter === "vision" && !caps.vision) return false;
    if (filter === "reasoning" && !caps.reasoning) return false;
    if (!q) return true;
    return (
      m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q)
    );
  });

  const map = new Map<string, ModelFamilyGroup>();
  for (const m of matched) {
    const fam = detectProviderModelFamily(m);
    let grp = map.get(fam.key);
    if (!grp) {
      grp = { key: fam.key, label: fam.label, models: [] };
      map.set(fam.key, grp);
    }
    grp.models.push(m);
  }

  return {
    groups: Array.from(map.values()),
    totalMatched: matched.length,
  };
}

export function formatProviderCheckStatus(
  lastCheck: ProviderCheckResult | null | undefined,
  isChecking = false
): { tone: "idle" | "checking" | "ok" | "error"; label: string } {
  if (isChecking) {
    return { tone: "checking", label: "Checking connection…" };
  }
  if (!lastCheck) {
    return { tone: "idle", label: "" };
  }
  if (lastCheck.ok) {
    const parts: string[] = ["Connected"];
    if (typeof lastCheck.ms === "number" && lastCheck.ms >= 0) {
      parts.push(`${Math.round(lastCheck.ms)} ms`);
    }
    if (typeof lastCheck.models === "number") {
      parts.push(`${lastCheck.models} model${lastCheck.models === 1 ? "" : "s"}`);
    }
    return { tone: "ok", label: parts.join(" · ") };
  }
  return {
    tone: "error",
    label: lastCheck.error ? `Failed: ${lastCheck.error}` : "Connection failed",
  };
}

export function formatContextWindowShort(tokens?: number): string {
  if (!tokens || !Number.isFinite(tokens) || tokens <= 0) return "";
  if (tokens >= 1_000_000) {
    const m = tokens / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  return `${Math.round(tokens / 1000)}K`;
}

export function validateNewProviderInput(input: {
  name?: string;
  baseUrl?: string;
  protocol?: string;
  apiKey?: string;
}):
  | {
      ok: true;
      normalized: {
        name: string;
        baseUrl: string;
        protocol: ProviderProtocolId;
        apiKey: string;
      };
    }
  | { ok: false; error: string } {
  const name = String(input.name || "").trim();
  const baseUrl = String(input.baseUrl || "").trim();
  const apiKey = String(input.apiKey || "").trim();
  const rawProto = String(input.protocol || "openai-chat");
  const protocol: ProviderProtocolId =
    rawProto in PROVIDER_PROTOCOL_META
      ? (rawProto as ProviderProtocolId)
      : "openai-chat";

  if (!name) {
    return { ok: false, error: "Provider name is required." };
  }
  if (!baseUrl) {
    return { ok: false, error: "API host URL is required." };
  }
  if (!/^https?:\/\/\S+/i.test(baseUrl)) {
    return {
      ok: false,
      error: "API host must start with http:// or https://.",
    };
  }
  return {
    ok: true,
    normalized: { name, baseUrl, protocol, apiKey },
  };
}

export function validateManualModelInput(input: {
  id?: string;
  name?: string;
  contextLength?: string | number;
}):
  | {
      ok: true;
      normalized: { id: string; name: string; contextLength: number };
    }
  | { ok: false; error: string } {
  const id = String(input.id || "").trim();
  const name = String(input.name || "").trim() || id;
  const parsedCtx =
    typeof input.contextLength === "number"
      ? input.contextLength
      : Number.parseInt(String(input.contextLength || "32768"), 10);

  if (!id) {
    return { ok: false, error: "Model ID is required." };
  }
  if (!Number.isFinite(parsedCtx) || parsedCtx < 2048) {
    return {
      ok: false,
      error: "Context window must be at least 2,048 tokens.",
    };
  }
  return {
    ok: true,
    normalized: { id, name, contextLength: Math.round(parsedCtx) },
  };
}
