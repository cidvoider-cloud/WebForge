import type { ContextSegment } from "@/components/kokonut/ai-context-meter";
import type { ConnectBannerReadiness } from "@/editor/lib/shell-state";

export interface ComposerAttachmentItem {
  id: string;
  name: string;
  dataUrl?: string;
  status?: "reading" | "ready" | "error";
}

export interface ComposerComponentAttachment {
  id: string;
  name: string;
  libraryName?: string;
  category?: string;
}

export interface ComposerSkillItem {
  id: string;
  name: string;
  description?: string;
  enabled: boolean;
}

export interface ComposerQueueItem {
  id: string;
  text: string;
  mode?: "build" | "plan";
}

export interface ComposerModelOption {
  id: string;
  name?: string;
  contextLength?: number;
}

export interface ComposerContextSnapshot {
  total: number;
  limit: number;
  breakdown: {
    system: number;
    history: number;
    files: number;
    prompt: number;
    images: number;
  };
}

export interface ComposerSlashCommand {
  id: "plan" | "fix" | "library" | "skill" | "clear" | "checkpoint";
  command: string;
  label: string;
  description: string;
}

export const COMPOSER_SLASH_COMMANDS: ComposerSlashCommand[] = [
  {
    id: "plan",
    command: "/plan",
    label: "Toggle Plan mode",
    description: "Draft an editable plan before applying code edits",
  },
  {
    id: "fix",
    command: "/fix",
    label: "Verify & auto-fix",
    description: "Inspect preview errors and run an automated fix pass",
  },
  {
    id: "library",
    command: "/library",
    label: "Attach UI component",
    description: "Pick a component or section from the UI Library",
  },
  {
    id: "skill",
    command: "/skill",
    label: "Manage AI skills",
    description: "Enable or disable workspace instruction skills",
  },
  {
    id: "checkpoint",
    command: "/checkpoint",
    label: "Save checkpoint",
    description: "Snapshot current workspace files for instant rollback",
  },
  {
    id: "clear",
    command: "/clear",
    label: "Clear chat history",
    description: "Start a fresh conversation thread (with Undo)",
  },
];

export interface ComposerSnapshot {
  isGenerating: boolean;
  planMode: boolean;
  providerReady: boolean;
  connectReadiness: ConnectBannerReadiness | null;
  providerId: string;
  providerName: string;
  providerError: string;
  activeModelId: string;
  activeModelLabel: string;
  activeEffort: string;
  globalDefaultModelId: string;
  globalDefaultProviderId: string;
  isProjectOverride: boolean;
  recentModelKeys: string[];
  models: import("@/editor/lib/model-picker").ModelCatalogItem[];
  pinnedFiles: string[];
  vfsPaths: string[];
  selectedElementLabel: string;
  imageAttachments: ComposerAttachmentItem[];
  componentAttachments: ComposerComponentAttachment[];
  skills: ComposerSkillItem[];
  skillsEnabledCount: number;
  skillsTotalCount: number;
  activeLibraryName: string;
  webSearch: boolean;
  subAgents: boolean;
  context: ComposerContextSnapshot;
  queue: ComposerQueueItem[];
  canCompactHistory: boolean;
}

export function formatComposerModelLabel(
  modelId?: string,
  _providerName?: string
): string {
  const cleanId = String(modelId || "").trim();
  if (!cleanId) {
    return "Select model";
  }
  const short = cleanId.includes("/") ? cleanId.split("/").pop() || cleanId : cleanId;
  return short.length > 24 ? `${short.slice(0, 22)}…` : short;
}

export type EffortLevelKey = "off" | "auto" | "low" | "medium" | "high" | "xhigh";

export function deriveEffortDisplay(effort?: string): {
  visible: boolean;
  key: EffortLevelKey;
  label: string;
  activeBars: number;
} {
  const raw = String(effort || "auto").toLowerCase();
  if (raw === "off" || raw === "none" || raw === "0") {
    return { visible: false, key: "off", label: "Off", activeBars: 0 };
  }
  if (raw === "low") {
    return { visible: true, key: "low", label: "Low", activeBars: 1 };
  }
  if (raw === "medium" || raw === "med") {
    return { visible: true, key: "medium", label: "Medium", activeBars: 2 };
  }
  if (raw === "high") {
    return { visible: true, key: "high", label: "High", activeBars: 3 };
  }
  if (raw === "xhigh" || raw === "max") {
    return { visible: true, key: "xhigh", label: "Max", activeBars: 3 };
  }
  // "auto": hide extra button to keep footer calm until user explicitly sets an effort tier
  return { visible: false, key: "auto", label: "Auto", activeBars: 2 };
}

export function buildContextSegments(
  context: ComposerContextSnapshot
): ContextSegment[] {
  const b = context.breakdown;
  const messagesTokens = Math.max(0, (b.history || 0) + (b.prompt || 0));
  return [
    {
      id: "system",
      label: "System & skills",
      tokens: Math.max(0, b.system || 0),
      color: "bg-zinc-400 dark:bg-zinc-500",
    },
    {
      id: "files",
      label: "Workspace files",
      tokens: Math.max(0, b.files || 0),
      color: "bg-orange-400 dark:bg-orange-400",
    },
    {
      id: "messages",
      label: "Messages & draft",
      tokens: messagesTokens,
      color: "bg-sky-500 dark:bg-sky-400",
    },
    {
      id: "images",
      label: "Attachments",
      tokens: Math.max(0, b.images || 0),
      color: "bg-violet-400 dark:bg-violet-400",
    },
  ];
}

export function filterSlashCommands(inputValue: string): ComposerSlashCommand[] {
  const trimmed = String(inputValue || "").trimStart();
  if (!trimmed.startsWith("/") || trimmed.includes(" ")) {
    return [];
  }
  const query = trimmed.slice(1).toLowerCase();
  if (!query) return COMPOSER_SLASH_COMMANDS;
  return COMPOSER_SLASH_COMMANDS.filter(
    (cmd) =>
      cmd.id.includes(query) ||
      cmd.command.slice(1).includes(query) ||
      cmd.label.toLowerCase().includes(query)
  );
}
