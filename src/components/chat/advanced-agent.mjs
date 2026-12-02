/**
 * WebForge Workspace Chat — Phase 8 Advanced Agent UX Pure Logic Engine
 *
 * Pure, DOM-free state machines & formatters for:
 *  - AI-22: Sub-Agent Lanes (parallel / sequential multi-lane contract tracking)
 *  - AI-21: Conversation Branches (checkpoint-anchored branch fork / switch / delete)
 *  - AI-17: Inline Citations (web-grounded source indexing, safe URLs, [n] marker linking)
 *  - AI-26: Project Memory (editable brand, palette, tone, and locked constraints)
 *  - AI-06 + BT-05: Hold-to-Confirm Tool Approval (risk gating + progress math)
 *
 * Architecture rule: Pure & DOM-free. NEVER imports from `vendor/kokonut/` directly.
 */

import { detectStructuredBrief, formatDurationMs, nextEventId } from './event-model.mjs';

export const DEFAULT_BRANCH_ID = 'main';
export const MAX_BRANCHES_PER_PROJECT = 12;
export const HOLD_CONFIRM_DURATION_MS = 1200;

export const MEMORY_CATEGORIES = Object.freeze([
  { id: 'brand', label: 'Brand', placeholder: 'e.g., Sola Ceramics — Kyoto stoneware studio' },
  { id: 'palette', label: 'Palette', placeholder: 'e.g., Warm stone canvas (#F8F7F4) with deep ink (#141312)' },
  { id: 'tone', label: 'Tone', placeholder: 'e.g., Quiet editorial copy; no marketing buzzwords' },
  { id: 'locked', label: 'Locked', placeholder: 'e.g., Zero horizontal overflow at 375px; no pill badges' },
]);

const VALID_MEMORY_CATEGORY_IDS = new Set(MEMORY_CATEGORIES.map((c) => c.id));

/* ═══════════════════════════════════════════════════════════════════
   AI-22: SUB-AGENT LANES
   ═══════════════════════════════════════════════════════════════════ */

export function normalizeSubAgentLanes(rawLanes = []) {
  if (!Array.isArray(rawLanes)) return [];
  return rawLanes
    .filter((lane) => lane && (lane.role || lane.id))
    .map((lane, index) => {
      const rawStatus = String(lane.status || 'done').trim().toLowerCase();
      const status =
        rawStatus === 'running' || rawStatus === 'active' || rawStatus === 'retrying'
          ? 'running'
          : rawStatus === 'failed' || rawStatus === 'error'
            ? 'failed'
            : rawStatus === 'queued' || rawStatus === 'pending'
              ? 'queued'
              : 'done';

      const targetPaths = Array.isArray(lane.targetPaths)
        ? lane.targetPaths.map((p) => String(p || '').trim()).filter(Boolean)
        : typeof lane.targetFiles === 'string' && lane.targetFiles.trim()
          ? lane.targetFiles
              .split(',')
              .map((p) => p.trim())
              .filter(Boolean)
          : [];

      const durationMs = Number.isFinite(Number(lane.durationMs)) && Number(lane.durationMs) > 0
        ? Math.round(Number(lane.durationMs))
        : 0;

      return {
        id: String(lane.id || `lane-${index + 1}`),
        role: String(lane.role || `Lane ${index + 1}`).trim(),
        status,
        targetPaths,
        durationMs,
        detail: String(lane.detail || lane.meta || '').trim(),
        mode: String(lane.mode || '').trim(),
      };
    });
}

export function summarizeSubAgentLanes(lanes = [], { executionMode = '' } = {}) {
  const normalized = normalizeSubAgentLanes(lanes);
  const total = normalized.length;
  const doneCount = normalized.filter((l) => l.status === 'done').length;
  const runningCount = normalized.filter((l) => l.status === 'running').length;
  const failedCount = normalized.filter((l) => l.status === 'failed').length;
  const maxDurationMs = normalized.reduce((max, l) => Math.max(max, l.durationMs || 0), 0);

  const modeLabel =
    String(executionMode || '').trim() ||
    normalized.find((l) => l.mode)?.mode ||
    (runningCount > 1 ? 'Parallel' : total > 1 ? 'Parallel lanes' : 'Sub-agent');

  const statusText =
    runningCount > 0
      ? `${doneCount}/${total} done · ${runningCount} active`
      : failedCount > 0
        ? `${doneCount}/${total} done · ${failedCount} failed`
        : `${doneCount}/${total} lanes done`;

  return {
    total,
    doneCount,
    runningCount,
    failedCount,
    maxDurationMs,
    maxDurationLabel: maxDurationMs > 0 ? formatDurationMs(maxDurationMs) : '',
    modeLabel,
    statusText,
  };
}

/* ═══════════════════════════════════════════════════════════════════
   AI-17: INLINE CITATIONS
   ═══════════════════════════════════════════════════════════════════ */

export function sanitizeCitationUrl(rawUrl = '') {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {}
  return '';
}

export function extractCitationHostname(rawUrl = '') {
  const safe = sanitizeCitationUrl(rawUrl);
  if (!safe) return '';
  try {
    return new URL(safe).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function normalizeWebCitations(webSources = []) {
  if (!Array.isArray(webSources)) return [];
  const seen = new Set();
  const list = [];
  for (const raw of webSources) {
    const url = sanitizeCitationUrl(raw?.url || '');
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const index = list.length + 1;
    const host = extractCitationHostname(url);
    list.push({
      id: String(raw?.id || `cite-${index}`),
      index,
      title: String(raw?.title || host || url).trim(),
      url,
      hostname: host,
      snippet: String(raw?.snippet || '').trim().slice(0, 260),
      engine: String(raw?.engine || 'Web').trim(),
    });
  }
  return list;
}

/**
 * Replaces plain numeric markers like `[1]`, `[2]` inside already-sanitized prose HTML
 * with interactive citation buttons referencing the corresponding web source.
 * Leaves text inside HTML tags untouched.
 */
export function linkInlineCitationsInHtml(proseHtml = '', webSources = [], { turnId = '', activeIndex = null } = {}) {
  const html = String(proseHtml || '');
  const citations = normalizeWebCitations(webSources);
  if (!html || !citations.length) {
    return { html, linkedIndices: [] };
  }

  const byIndex = new Map(citations.map((c) => [c.index, c]));
  const linked = new Set();

  // Split around HTML tags so we only rewrite text nodes
  const parts = html.split(/(<[^>]+>)/g);
  const rewritten = parts
    .map((segment) => {
      if (!segment || segment.startsWith('<')) return segment;
      return segment.replace(/\[(\d{1,2})\]/g, (full, numStr) => {
        const idx = Number(numStr);
        const cite = byIndex.get(idx);
        if (!cite) return full;
        linked.add(idx);
        const isActive = Number(activeIndex) === idx;
        const safeTurn = String(turnId || '').replace(/"/g, '&quot;');
        const safeTitle = cite.title.replace(/"/g, '&quot;');
        return `<button type="button" class="wf-cite-marker ${isActive ? 'is-active' : ''}" data-chat-action="toggle-citation" data-turn-id="${safeTurn}" data-cite-index="${idx}" aria-expanded="${isActive ? 'true' : 'false'}" aria-label="Source ${idx}: ${safeTitle}" title="${safeTitle}">[${idx}]</button>`;
      });
    })
    .join('');

  return {
    html: rewritten,
    linkedIndices: Array.from(linked).sort((a, b) => a - b),
  };
}

/* ═══════════════════════════════════════════════════════════════════
   AI-21: CONVERSATION BRANCHES (CHECKPOINT-ANCHORED)
   ═══════════════════════════════════════════════════════════════════ */

function cloneJson(val, fallback) {
  try {
    return JSON.parse(JSON.stringify(val));
  } catch {
    return fallback;
  }
}

export function createInitialBranchState({
  vfs = {},
  conversationHistory = [],
  chatUiHtml = '',
  checkpointId = '',
  now = Date.now(),
} = {}) {
  return {
    activeBranchId: DEFAULT_BRANCH_ID,
    branches: [
      {
        id: DEFAULT_BRANCH_ID,
        name: 'main',
        parentBranchId: null,
        checkpointId: String(checkpointId || ''),
        checkpointLabel: checkpointId ? 'Initial checkpoint' : '',
        createdAt: now,
        updatedAt: now,
        vfsSnapshot: cloneJson(vfs, {}),
        conversationHistory: cloneJson(conversationHistory, []),
        chatUiHtml: String(chatUiHtml || ''),
      },
    ],
  };
}

export function normalizeBranchState(rawState, fallbackSnapshot = {}) {
  if (!rawState || !Array.isArray(rawState.branches) || !rawState.branches.length) {
    return createInitialBranchState(fallbackSnapshot);
  }
  const branches = rawState.branches
    .filter((b) => b && b.id && b.name)
    .slice(0, MAX_BRANCHES_PER_PROJECT)
    .map((b) => ({
      id: String(b.id),
      name: String(b.name).trim().slice(0, 40) || 'branch',
      parentBranchId: b.parentBranchId ? String(b.parentBranchId) : null,
      checkpointId: String(b.checkpointId || ''),
      checkpointLabel: String(b.checkpointLabel || ''),
      createdAt: Number(b.createdAt) || Date.now(),
      updatedAt: Number(b.updatedAt) || Date.now(),
      vfsSnapshot: cloneJson(b.vfsSnapshot || {}, {}),
      conversationHistory: Array.isArray(b.conversationHistory) ? cloneJson(b.conversationHistory, []) : [],
      chatUiHtml: String(b.chatUiHtml || ''),
    }));

  if (!branches.length) {
    return createInitialBranchState(fallbackSnapshot);
  }

  const activeExists = branches.some((b) => b.id === rawState.activeBranchId);
  return {
    activeBranchId: activeExists ? rawState.activeBranchId : branches[0].id,
    branches,
  };
}

export function saveActiveBranchSnapshot(state, { vfs, conversationHistory, chatUiHtml, now = Date.now() } = {}) {
  const safe = normalizeBranchState(state);
  const branches = safe.branches.map((b) =>
    b.id === safe.activeBranchId
      ? {
          ...b,
          updatedAt: now,
          ...(vfs !== undefined ? { vfsSnapshot: cloneJson(vfs, b.vfsSnapshot) } : {}),
          ...(conversationHistory !== undefined
            ? { conversationHistory: cloneJson(conversationHistory, b.conversationHistory) }
            : {}),
          ...(chatUiHtml !== undefined ? { chatUiHtml: String(chatUiHtml) } : {}),
        }
      : b
  );
  return { ...safe, branches };
}

export function forkConversationBranch(
  state,
  {
    name = '',
    checkpointId = '',
    checkpointLabel = '',
    vfs = null,
    conversationHistory = null,
    chatUiHtml = null,
    currentLiveVfs = null,
    currentLiveHistory = null,
    currentLiveChatHtml = null,
    now = Date.now(),
  } = {}
) {
  let working = normalizeBranchState(state);
  if (currentLiveVfs !== null || currentLiveHistory !== null || currentLiveChatHtml !== null) {
    working = saveActiveBranchSnapshot(working, {
      vfs: currentLiveVfs ?? undefined,
      conversationHistory: currentLiveHistory ?? undefined,
      chatUiHtml: currentLiveChatHtml ?? undefined,
      now,
    });
  }

  const parent = working.branches.find((b) => b.id === working.activeBranchId) || working.branches[0];
  const existingNames = new Set(working.branches.map((b) => b.name.toLowerCase()));
  let resolvedName = String(name || '').trim().slice(0, 40);
  if (!resolvedName) {
    let n = working.branches.length;
    do {
      resolvedName = `explore-${n}`;
      n += 1;
    } while (existingNames.has(resolvedName.toLowerCase()));
  }

  const id = nextEventId('br');
  const forked = {
    id,
    name: resolvedName,
    parentBranchId: parent.id,
    checkpointId: String(checkpointId || ''),
    checkpointLabel: String(checkpointLabel || ''),
    createdAt: now,
    updatedAt: now,
    vfsSnapshot: cloneJson(vfs ?? parent.vfsSnapshot, {}),
    conversationHistory: cloneJson(conversationHistory ?? parent.conversationHistory, []),
    chatUiHtml: String(chatUiHtml ?? parent.chatUiHtml ?? ''),
  };

  const nextBranches = [...working.branches, forked].slice(0, MAX_BRANCHES_PER_PROJECT);
  return {
    state: {
      activeBranchId: forked.id,
      branches: nextBranches,
    },
    branch: forked,
    previousBranchId: parent.id,
  };
}

export function switchConversationBranch(
  state,
  targetBranchId,
  { currentLiveVfs, currentLiveHistory, currentLiveChatHtml, now = Date.now() } = {}
) {
  let working = normalizeBranchState(state);
  const previousBranchId = working.activeBranchId;
  if (previousBranchId === targetBranchId) {
    const cur = working.branches.find((b) => b.id === previousBranchId) || null;
    return { ok: false, state: working, branch: cur, previousBranchId };
  }

  const targetExists = working.branches.some((b) => b.id === targetBranchId);
  if (!targetExists) {
    return { ok: false, state: working, branch: null, previousBranchId };
  }

  working = saveActiveBranchSnapshot(working, {
    vfs: currentLiveVfs,
    conversationHistory: currentLiveHistory,
    chatUiHtml: currentLiveChatHtml,
    now,
  });

  const target = working.branches.find((b) => b.id === targetBranchId);
  return {
    ok: true,
    state: {
      ...working,
      activeBranchId: target.id,
    },
    branch: target,
    previousBranchId,
  };
}

export function renameConversationBranch(state, branchId, nextName) {
  const clean = String(nextName || '').trim().slice(0, 40);
  if (!clean) return { ok: false, state: normalizeBranchState(state) };
  const working = normalizeBranchState(state);
  let found = false;
  const branches = working.branches.map((b) => {
    if (b.id === branchId) {
      found = true;
      return { ...b, name: clean };
    }
    return b;
  });
  return { ok: found, state: { ...working, branches } };
}

export function deleteConversationBranch(state, branchId) {
  const working = normalizeBranchState(state);
  if (branchId === DEFAULT_BRANCH_ID || working.branches.length <= 1) {
    return { ok: false, reason: 'Cannot delete the main branch.', state: working, removed: null };
  }
  const removed = working.branches.find((b) => b.id === branchId) || null;
  if (!removed) {
    return { ok: false, reason: 'Branch not found.', state: working, removed: null };
  }
  const remaining = working.branches.filter((b) => b.id !== branchId);
  const nextActive =
    working.activeBranchId === branchId
      ? remaining.find((b) => b.id === removed.parentBranchId)?.id || remaining[0].id
      : working.activeBranchId;
  return {
    ok: true,
    state: {
      activeBranchId: nextActive,
      branches: remaining,
    },
    removed,
  };
}

export function listConversationBranches(state) {
  const working = normalizeBranchState(state);
  return working.branches.map((b) => ({
    id: b.id,
    name: b.name,
    isActive: b.id === working.activeBranchId,
    isMain: b.id === DEFAULT_BRANCH_ID,
    parentBranchId: b.parentBranchId,
    checkpointId: b.checkpointId,
    checkpointLabel: b.checkpointLabel,
    fileCount: Object.keys(b.vfsSnapshot || {}).length,
    messageCount: Array.isArray(b.conversationHistory) ? b.conversationHistory.length : 0,
    updatedAt: b.updatedAt,
  }));
}

/* ═══════════════════════════════════════════════════════════════════
   AI-26: EDITABLE PROJECT MEMORY
   ═══════════════════════════════════════════════════════════════════ */

export function normalizeMemoryItems(rawItems = []) {
  if (!Array.isArray(rawItems)) return [];
  return rawItems
    .filter((item) => item && String(item.text || '').trim())
    .map((item, idx) => {
      const cat = String(item.category || 'locked').trim().toLowerCase();
      return {
        id: String(item.id || `mem-${idx + 1}`),
        category: VALID_MEMORY_CATEGORY_IDS.has(cat) ? cat : 'locked',
        text: String(item.text).trim().slice(0, 280),
        enabled: item.enabled !== false,
        updatedAt: Number(item.updatedAt) || Date.now(),
      };
    });
}

export function addMemoryItem(items = [], { category = 'locked', text = '', now = Date.now() } = {}) {
  const cleanText = String(text || '').trim().slice(0, 280);
  if (!cleanText) return { ok: false, items: normalizeMemoryItems(items), added: null };
  const cat = String(category || 'locked').trim().toLowerCase();
  const safeCat = VALID_MEMORY_CATEGORY_IDS.has(cat) ? cat : 'locked';
  const current = normalizeMemoryItems(items);
  const added = {
    id: nextEventId('mem'),
    category: safeCat,
    text: cleanText,
    enabled: true,
    updatedAt: now,
  };
  return {
    ok: true,
    items: [added, ...current],
    added,
  };
}

export function updateMemoryItem(items = [], id, { category, text, now = Date.now() } = {}) {
  const current = normalizeMemoryItems(items);
  const cleanText = text !== undefined ? String(text).trim().slice(0, 280) : undefined;
  if (cleanText !== undefined && !cleanText) {
    return { ok: false, items: current, updated: null };
  }
  let updated = null;
  const next = current.map((item) => {
    if (item.id !== id) return item;
    const nextCat =
      category !== undefined && VALID_MEMORY_CATEGORY_IDS.has(String(category).toLowerCase())
        ? String(category).toLowerCase()
        : item.category;
    updated = {
      ...item,
      category: nextCat,
      text: cleanText !== undefined ? cleanText : item.text,
      updatedAt: now,
    };
    return updated;
  });
  return { ok: Boolean(updated), items: next, updated };
}

export function toggleMemoryItem(items = [], id, forceEnabled = null) {
  const current = normalizeMemoryItems(items);
  let target = null;
  const next = current.map((item) => {
    if (item.id !== id) return item;
    const enabled = typeof forceEnabled === 'boolean' ? forceEnabled : !item.enabled;
    target = { ...item, enabled };
    return target;
  });
  return { ok: Boolean(target), items: next, item: target };
}

export function removeMemoryItem(items = [], id) {
  const current = normalizeMemoryItems(items);
  const idx = current.findIndex((i) => i.id === id);
  if (idx === -1) return { ok: false, items: current, removed: null, index: -1 };
  const removed = current[idx];
  const next = [...current.slice(0, idx), ...current.slice(idx + 1)];
  return { ok: true, items: next, removed, index: idx };
}

export function extractMemoryFromBrief(briefText = '', { now = Date.now() } = {}) {
  const raw = String(briefText || '').trim();
  if (!raw) return [];
  const brief = detectStructuredBrief(raw);
  const extracted = [];
  if (brief?.brand) {
    extracted.push({
      id: nextEventId('mem'),
      category: 'brand',
      text: `${brief.brand} (${brief.appType})`,
      enabled: true,
      updatedAt: now,
    });
  } else {
    const brandMatch = raw.match(/(?:^|\n)\s*(?:[-*]\s*)?(?:\*\*)?brand(?:\*\*)?\s*[:—-]\s*([^\n]+)/i);
    if (brandMatch && brandMatch[1]) {
      extracted.push({
        id: nextEventId('mem'),
        category: 'brand',
        text: brandMatch[1].replace(/\*+/g, '').trim().slice(0, 180),
        enabled: true,
        updatedAt: now,
      });
    }
  }
  if (brief?.library && brief.library !== 'Default tokens') {
    extracted.push({
      id: nextEventId('mem'),
      category: 'locked',
      text: `Use ${brief.library} component conventions`,
      enabled: true,
      updatedAt: now,
    });
  }
  if (brief?.freedomLevel) {
    extracted.push({
      id: nextEventId('mem'),
      category: 'tone',
      text: `Creative adherence: ${brief.freedomLevel}`,
      enabled: true,
      updatedAt: now,
    });
  } else {
    const toneMatch = raw.match(/(?:^|\n)\s*(?:[-*]\s*)?(?:\*\*)?(?:tone|voice|style)\s*[:—-]\s*([^\n]+)/i);
    if (toneMatch && toneMatch[1]) {
      extracted.push({
        id: nextEventId('mem'),
        category: 'tone',
        text: toneMatch[1].replace(/\*+/g, '').trim().slice(0, 180),
        enabled: true,
        updatedAt: now,
      });
    }
  }
  const paletteMatch = raw.match(/(?:^|\n)\s*(?:[-*]\s*)?(?:\*\*)?(?:palette|colors?|theme)\s*[:—-]\s*([^\n]+)/i);
  if (paletteMatch && paletteMatch[1]) {
    extracted.push({
      id: nextEventId('mem'),
      category: 'palette',
      text: paletteMatch[1].replace(/\*+/g, '').trim().slice(0, 180),
      enabled: true,
      updatedAt: now,
    });
  }
  return extracted;
}

export function formatMemoryForSystemPrompt(items = []) {
  const active = normalizeMemoryItems(items).filter((i) => i.enabled);
  if (!active.length) return '';
  const labels = Object.fromEntries(MEMORY_CATEGORIES.map((c) => [c.id, c.label]));
  const lines = ['[PROJECT MEMORY — ALWAYS HONOR THESE CONSTRAINTS]'];
  for (const item of active) {
    lines.push(`- ${labels[item.category] || 'Locked'}: ${item.text}`);
  }
  return lines.join('\n');
}

/* ═══════════════════════════════════════════════════════════════════
   AI-06 + BT-05: HOLD-TO-CONFIRM TOOL APPROVAL
   ═══════════════════════════════════════════════════════════════════ */

export function createToolApprovalSpec({
  id = '',
  title = 'Confirm high-risk action',
  summary = '',
  toolName = 'Workspace action',
  riskLevel = 'high',
  impactItems = [],
  confirmLabel = 'Hold to confirm',
  cancelLabel = 'Cancel',
  holdDurationMs = HOLD_CONFIRM_DURATION_MS,
} = {}) {
  const safeRisk = ['medium', 'high', 'destructive'].includes(String(riskLevel).toLowerCase())
    ? String(riskLevel).toLowerCase()
    : 'high';
  return {
    id: id || nextEventId('approval'),
    title: String(title || 'Confirm high-risk action').trim(),
    summary: String(summary || '').trim(),
    toolName: String(toolName || 'Workspace action').trim(),
    riskLevel: safeRisk,
    impactItems: Array.isArray(impactItems)
      ? impactItems.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 5)
      : [],
    confirmLabel: String(confirmLabel || 'Hold to confirm').trim(),
    cancelLabel: String(cancelLabel || 'Cancel').trim(),
    holdDurationMs: Math.max(400, Math.min(3000, Number(holdDurationMs) || HOLD_CONFIRM_DURATION_MS)),
  };
}

export function computeHoldProgress(elapsedMs = 0, durationMs = HOLD_CONFIRM_DURATION_MS) {
  const dur = Math.max(100, Number(durationMs) || HOLD_CONFIRM_DURATION_MS);
  const elapsed = Math.max(0, Number(elapsedMs) || 0);
  const ratio = Math.min(1, elapsed / dur);
  return {
    ratio,
    percent: Math.round(ratio * 100),
    completed: ratio >= 1,
    remainingMs: Math.max(0, Math.round(dur - elapsed)),
  };
}
