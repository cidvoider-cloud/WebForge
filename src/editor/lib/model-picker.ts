export interface ModelCapabilities {
  vision: boolean;
  reasoning: boolean;
  tools: boolean;
}

export interface ModelCatalogItem {
  id: string;
  name: string;
  providerId: string;
  providerName: string;
  contextLength?: number;
  free?: boolean;
  capabilities: ModelCapabilities;
}

export type ModelPickerRow =
  | {
      kind: "header";
      id: string;
      label: string;
      count: number;
    }
  | {
      kind: "clear";
      id: string;
      label: string;
      description: string;
    }
  | {
      kind: "model";
      id: string;
      item: ModelCatalogItem;
      group: string;
      score: number;
    };

export interface EffortOption {
  id: "auto" | "low" | "medium" | "high" | "xhigh";
  label: string;
  hint: string;
}

export const EFFORT_OPTIONS: EffortOption[] = [
  {
    id: "auto",
    label: "Auto",
    hint: "Adapts thinking depth to each prompt automatically.",
  },
  {
    id: "low",
    label: "Low",
    hint: "Answers right away. Best for quick edits and lookups.",
  },
  {
    id: "medium",
    label: "Med",
    hint: "Thinks briefly first. Balanced default for most builds.",
  },
  {
    id: "high",
    label: "High",
    hint: "Thinks longer on harder layout and state tasks.",
  },
  {
    id: "xhigh",
    label: "Max",
    hint: "Deepest reasoning budget for complex multi-file work.",
  },
];

export const ROW_HEIGHTS = {
  header: 28,
  clear: 40,
  model: 46,
} as const;

const RECENT_MODELS_KEY = "wf_recent_models_v1";
const MAX_RECENT_MODELS = 5;

export function makeModelKey(providerId: string, modelId: string): string {
  return `${providerId || "default"}::${modelId}`;
}

export function formatContextLength(tokens?: number): string {
  const n = Number(tokens || 0);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  if (n >= 1000) {
    return `${Math.round(n / 1000)}k`;
  }
  return `${Math.round(n)}`;
}

export function supportsThinkingBudget(model?: ModelCatalogItem | null): boolean {
  if (!model) return false;
  return Boolean(model.capabilities?.reasoning);
}

/**
 * Deterministic fuzzy match across model name, id, provider name, and capability tags.
 * Higher scores rank higher; returns null when query does not match.
 */
export function fuzzyMatchModel(
  item: ModelCatalogItem,
  rawQuery: string
): number | null {
  const q = String(rawQuery || "").trim().toLowerCase();
  if (!q) return 0;

  const name = String(item.name || item.id).toLowerCase();
  const id = String(item.id || "").toLowerCase();
  const shortId = id.includes("/") ? id.split("/").pop() || id : id;
  const provider = String(item.providerName || item.providerId || "").toLowerCase();
  const tags = [
    item.capabilities?.vision ? "vision image multimodal" : "",
    item.capabilities?.reasoning ? "reasoning thinking think" : "",
    item.capabilities?.tools ? "tools function" : "",
    item.free ? "free" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const tokens = q.split(/\s+/).filter(Boolean);
  let totalScore = 0;

  for (const token of tokens) {
    let tokenScore = 0;
    if (shortId === token || name === token) {
      tokenScore = 120;
    } else if (shortId.startsWith(token) || name.startsWith(token)) {
      tokenScore = 95;
    } else if (id.startsWith(token) || provider.startsWith(token)) {
      tokenScore = 80;
    } else if (name.includes(token) || shortId.includes(token)) {
      tokenScore = 65;
    } else if (id.includes(token) || provider.includes(token)) {
      tokenScore = 50;
    } else if (tags.includes(token)) {
      tokenScore = 40;
    } else {
      // Ordered character subsequence match across name + id
      const hay = `${name} ${id}`;
      let hi = 0;
      let consecutive = 0;
      let bestRun = 0;
      let matched = 0;
      for (let ti = 0; ti < token.length; ti += 1) {
        const ch = token[ti];
        const found = hay.indexOf(ch, hi);
        if (found === -1) break;
        if (found === hi) {
          consecutive += 1;
          bestRun = Math.max(bestRun, consecutive);
        } else {
          consecutive = 1;
        }
        hi = found + 1;
        matched += 1;
      }
      if (matched === token.length) {
        tokenScore = 18 + Math.min(20, bestRun * 4);
      }
    }

    if (tokenScore === 0) return null;
    totalScore += tokenScore;
  }

  return totalScore;
}

export interface BuildModelPickerRowsInput {
  models: ModelCatalogItem[];
  query: string;
  recentKeys?: string[];
  activeProviderId?: string;
  allowClear?: boolean;
  clearLabel?: string;
  clearDescription?: string;
  prioritizeVision?: boolean;
}

export function buildModelPickerRows({
  models,
  query,
  recentKeys = [],
  activeProviderId = "",
  allowClear = false,
  clearLabel = "Follow Build model",
  clearDescription = "Inherit whichever model is assigned to Build",
  prioritizeVision = false,
}: BuildModelPickerRowsInput): ModelPickerRow[] {
  const deduped: ModelCatalogItem[] = [];
  const seen = new Set<string>();
  for (const m of models) {
    if (!m || !m.id) continue;
    const key = makeModelKey(m.providerId, m.id);
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(m);
  }

  const trimmedQuery = String(query || "").trim();
  const rows: ModelPickerRow[] = [];

  if (allowClear && !trimmedQuery) {
    rows.push({
      kind: "clear",
      id: "__clear__",
      label: clearLabel,
      description: clearDescription,
    });
  }

  if (trimmedQuery) {
    const scored: Array<{ item: ModelCatalogItem; score: number }> = [];
    for (const item of deduped) {
      const score = fuzzyMatchModel(item, trimmedQuery);
      if (score !== null) {
        const visionBonus = prioritizeVision && item.capabilities?.vision ? 8 : 0;
        const activeProviderBonus = item.providerId === activeProviderId ? 4 : 0;
        scored.push({ item, score: score + visionBonus + activeProviderBonus });
      }
    }
    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.item.name.localeCompare(b.item.name);
    });

    if (scored.length > 0) {
      rows.push({
        kind: "header",
        id: "hdr:results",
        label: "Matches",
        count: scored.length,
      });
      for (const { item, score } of scored) {
        rows.push({
          kind: "model",
          id: `search::${makeModelKey(item.providerId, item.id)}`,
          item,
          group: "Matches",
          score,
        });
      }
    }
    return rows;
  }

  // Empty search: Recent group first, then provider groups
  const byKey = new Map(deduped.map((item) => [makeModelKey(item.providerId, item.id), item]));
  const recentItems: ModelCatalogItem[] = [];
  const recentSet = new Set<string>();
  for (const rk of recentKeys) {
    const found = byKey.get(rk);
    if (found && !recentSet.has(rk)) {
      recentSet.add(rk);
      recentItems.push(found);
      if (recentItems.length >= MAX_RECENT_MODELS) break;
    }
  }

  if (recentItems.length > 0) {
    rows.push({
      kind: "header",
      id: "hdr:recent",
      label: "Recent",
      count: recentItems.length,
    });
    for (const item of recentItems) {
      rows.push({
        kind: "model",
        id: `recent::${makeModelKey(item.providerId, item.id)}`,
        item,
        group: "Recent",
        score: 0,
      });
    }
  }

  // Group remaining models by provider (keeping active provider first)
  const providerGroups = new Map<
    string,
    { providerId: string; providerName: string; items: ModelCatalogItem[] }
  >();
  for (const item of deduped) {
    const pid = item.providerId || "default";
    const pname = item.providerName || pid;
    let group = providerGroups.get(pid);
    if (!group) {
      group = { providerId: pid, providerName: pname, items: [] };
      providerGroups.set(pid, group);
    }
    group.items.push(item);
  }

  const orderedGroups = Array.from(providerGroups.values()).sort((a, b) => {
    if (a.providerId === activeProviderId && b.providerId !== activeProviderId) return -1;
    if (b.providerId === activeProviderId && a.providerId !== activeProviderId) return 1;
    return a.providerName.localeCompare(b.providerName);
  });

  for (const grp of orderedGroups) {
    const sortedItems = prioritizeVision
      ? [...grp.items].sort((a, b) => {
          const av = a.capabilities?.vision ? 1 : 0;
          const bv = b.capabilities?.vision ? 1 : 0;
          if (bv !== av) return bv - av;
          return a.name.localeCompare(b.name);
        })
      : grp.items;

    rows.push({
      kind: "header",
      id: `hdr:${grp.providerId}`,
      label: grp.providerName,
      count: sortedItems.length,
    });
    for (const item of sortedItems) {
      rows.push({
        kind: "model",
        id: `grp::${makeModelKey(item.providerId, item.id)}`,
        item,
        group: grp.providerName,
        score: 0,
      });
    }
  }

  return rows;
}

export interface VirtualRowSlice {
  row: ModelPickerRow;
  index: number;
  top: number;
  height: number;
}

export interface VirtualWindowResult {
  totalHeight: number;
  visibleRows: VirtualRowSlice[];
  stickyHeaderLabel: string | null;
  stickyHeaderCount: number;
  offsetByIndex: number[];
}

export function computeVirtualWindow({
  rows,
  scrollTop,
  viewportHeight,
  overscan = 6,
}: {
  rows: ModelPickerRow[];
  scrollTop: number;
  viewportHeight: number;
  overscan?: number;
}): VirtualWindowResult {
  const n = rows.length;
  const offsetByIndex = new Array<number>(n);
  let cursor = 0;

  for (let i = 0; i < n; i += 1) {
    offsetByIndex[i] = cursor;
    cursor += ROW_HEIGHTS[rows[i].kind];
  }
  const totalHeight = cursor;

  if (n === 0) {
    return {
      totalHeight: 0,
      visibleRows: [],
      stickyHeaderLabel: null,
      stickyHeaderCount: 0,
      offsetByIndex,
    };
  }

  const safeScroll = Math.max(0, scrollTop);
  const viewBottom = safeScroll + Math.max(1, viewportHeight);

  // Binary search first row whose bottom > safeScroll
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const midBottom = offsetByIndex[mid] + ROW_HEIGHTS[rows[mid].kind];
    if (midBottom <= safeScroll) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  const firstInView = lo;

  // Determine sticky header for current scrollTop
  let stickyHeaderLabel: string | null = null;
  let stickyHeaderCount = 0;
  if (safeScroll > 2) {
    for (let i = firstInView; i >= 0; i -= 1) {
      const r = rows[i];
      if (r.kind === "header") {
        stickyHeaderLabel = r.label;
        stickyHeaderCount = r.count;
        break;
      }
    }
  }

  const startIdx = Math.max(0, firstInView - overscan);
  const visibleRows: VirtualRowSlice[] = [];
  for (let i = startIdx; i < n; i += 1) {
    const top = offsetByIndex[i];
    const height = ROW_HEIGHTS[rows[i].kind];
    if (top > viewBottom && visibleRows.length > 0 && i > firstInView + overscan) {
      break;
    }
    visibleRows.push({ row: rows[i], index: i, top, height });
  }

  return {
    totalHeight,
    visibleRows,
    stickyHeaderLabel,
    stickyHeaderCount,
    offsetByIndex,
  };
}

export function loadRecentModelKeys(): string[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(RECENT_MODELS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string").slice(0, MAX_RECENT_MODELS)
      : [];
  } catch {
    return [];
  }
}

export function recordRecentModelKey(providerId: string, modelId: string): string[] {
  const key = makeModelKey(providerId, modelId);
  const current = loadRecentModelKeys().filter((k) => k !== key);
  const next = [key, ...current].slice(0, MAX_RECENT_MODELS);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(RECENT_MODELS_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage quota errors
  }
  return next;
}
