/**
 * WebForge Workspace Shell — Phase 7 Pure Logic Engine
 * (FB-03 Save Status, AI-23 Inline Edit Word-Level Diff, NV-02 Tool Dock, NV-05 Command Palette)
 *
 * Pure, DOM-free module suitable for deterministic node:test verification.
 * Architecture rule: Never imports from `vendor/kokonut/` directly.
 */

export const SAVE_STATES = Object.freeze({
  SAVED: 'saved',
  SAVING: 'saving',
  UNSAVED: 'unsaved',
  ERROR: 'error',
});

export const PREVIEW_DEVICES = Object.freeze(['desktop', 'tablet', 'mobile']);

export const MOBILE_PANE_VIEWS = Object.freeze(['chat', 'preview', 'files', 'inspector']);

export function normalizePreviewDevice(device) {
  const clean = String(device || '').trim().toLowerCase();
  return PREVIEW_DEVICES.includes(clean) ? clean : 'desktop';
}

export function getWorkspaceBreakpoint(viewportWidth) {
  const w = Number(viewportWidth) || 1440;
  if (w < 700) return 'mobile';
  if (w < 900) return 'tablet';
  return 'desktop';
}

/**
 * FB-03: Derive quiet, unboxed save-status descriptor beside the workspace project title.
 */
export function deriveSaveStatus({
  dirtyCount = 0,
  isSaving = false,
  saveError = '',
  lastSavedAt = 0,
} = {}) {
  const err = String(saveError || '').trim();
  if (err) {
    return {
      state: SAVE_STATES.ERROR,
      label: 'Save failed',
      detail: err,
    };
  }
  if (isSaving) {
    return {
      state: SAVE_STATES.SAVING,
      label: 'Saving…',
      detail: 'Persisting workspace changes locally',
    };
  }
  const dirty = Math.max(0, Number(dirtyCount) || 0);
  if (dirty > 0) {
    return {
      state: SAVE_STATES.UNSAVED,
      label: dirty === 1 ? 'Unsaved · 1 file' : `Unsaved · ${dirty} files`,
      detail: 'Unsaved edits in Code editor (Ctrl+S to save)',
    };
  }
  const timeText = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '';
  return {
    state: SAVE_STATES.SAVED,
    label: 'Saved',
    detail: timeText ? `All changes saved locally at ${timeText}` : 'All changes saved locally',
  };
}

/**
 * AI-23: Tokenize prose preserving whitespace so word-level inline diffs read naturally.
 */
function tokenizeWords(text = '') {
  const raw = String(text ?? '');
  if (!raw) return [];
  return raw.match(/\S+|\s+/g) || [];
}

/**
 * AI-23: Compute a word-level inline diff between original and edited copy.
 * Returns merged tokens: Array<{ kind: 'eq' | 'del' | 'add', text: string }>
 * plus summary stats (`changed`, `addedWords`, `removedWords`).
 */
export function computeWordDiff(beforeText = '', afterText = '') {
  const a = tokenizeWords(beforeText);
  const b = tokenizeWords(afterText);

  if (String(beforeText ?? '') === String(afterText ?? '')) {
    return {
      changed: false,
      addedWords: 0,
      removedWords: 0,
      tokens: a.length ? [{ kind: 'eq', text: String(beforeText ?? '') }] : [],
    };
  }

  const m = a.length;
  const n = b.length;

  // Guard against extreme pathological copy (> 400 tokens -> clean replace fallback)
  if (m * n > 160000) {
    const tokens = [];
    if (beforeText) tokens.push({ kind: 'del', text: String(beforeText) });
    if (afterText) tokens.push({ kind: 'add', text: String(afterText) });
    return {
      changed: true,
      addedWords: b.filter((t) => /\S/.test(t)).length,
      removedWords: a.filter((t) => /\S/.test(t)).length,
      tokens,
    };
  }

  // Standard LCS DP table
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const rawOps = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      rawOps.push({ kind: 'eq', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rawOps.push({ kind: 'del', text: a[i] });
      i++;
    } else {
      rawOps.push({ kind: 'add', text: b[j] });
      j++;
    }
  }
  while (i < m) rawOps.push({ kind: 'del', text: a[i++] });
  while (j < n) rawOps.push({ kind: 'add', text: b[j++] });

  // Merge adjacent tokens of the same kind for clean DOM spans
  const tokens = [];
  for (const op of rawOps) {
    const prev = tokens[tokens.length - 1];
    if (prev && prev.kind === op.kind) {
      prev.text += op.text;
    } else {
      tokens.push({ ...op });
    }
  }

  let addedWords = 0;
  let removedWords = 0;
  for (const op of rawOps) {
    if (!/\S/.test(op.text)) continue;
    if (op.kind === 'add') addedWords++;
    else if (op.kind === 'del') removedWords++;
  }

  return {
    changed: true,
    addedWords,
    removedWords,
    tokens,
  };
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const INLINE_EDIT_FILE_EXT_RE = /\.(jsx|tsx|js|ts|html|htm)$/i;

/**
 * AI-23: Locate candidate VFS files containing the selected preview element's text literal.
 * Prefers exact matches first, then whitespace-collapsed matches.
 */
export function findTextMatchesInVfs(vfs = {}, rawOriginalText = '') {
  const needle = String(rawOriginalText || '').trim();
  if (!needle || needle.length < 2) {
    return { matched: false, filePath: null, mode: 'none', count: 0, candidates: [] };
  }

  const paths = Object.keys(vfs || {})
    .filter((p) => INLINE_EDIT_FILE_EXT_RE.test(p))
    .sort((a, b) => {
      // Prioritize src/App.* and src/components/* over peripheral files
      const score = (p) => (p === 'src/App.jsx' || p === 'src/App.tsx' ? 0 : p.startsWith('src/') ? 1 : 2);
      return score(a) - score(b) || a.localeCompare(b);
    });

  const exactCandidates = [];
  const flexCandidates = [];
  const flexPattern = new RegExp(
    needle
      .split(/\s+/)
      .filter(Boolean)
      .map(escapeRegExp)
      .join('\\s+'),
    'g'
  );

  for (const filePath of paths) {
    const src = String(vfs[filePath] ?? '');
    if (!src) continue;
    let count = 0;
    let pos = src.indexOf(needle);
    while (pos !== -1) {
      count++;
      pos = src.indexOf(needle, pos + needle.length);
    }
    if (count > 0) {
      exactCandidates.push({ filePath, mode: 'exact', count });
      continue;
    }
    const flexMatches = src.match(flexPattern);
    if (flexMatches && flexMatches.length > 0) {
      flexCandidates.push({ filePath, mode: 'whitespace', count: flexMatches.length });
    }
  }

  const all = exactCandidates.length ? exactCandidates : flexCandidates;
  if (!all.length) {
    return { matched: false, filePath: null, mode: 'none', count: 0, candidates: [] };
  }

  // Prefer a unique single occurrence when available
  const best = all.find((c) => c.count === 1) || all[0];
  return {
    matched: true,
    filePath: best.filePath,
    mode: best.mode,
    count: best.count,
    candidates: all,
  };
}

/**
 * AI-23: Purely apply an inline text edit to a matched VFS file.
 * Returns a fresh shallow-cloned VFS object without mutating the input VFS.
 */
export function applyInlineTextEditToVfs(vfs = {}, { filePath = '', originalText = '', nextText = '' } = {}) {
  const from = String(originalText ?? '').trim();
  const to = String(nextText ?? '').trim();
  if (!from) {
    return { ok: false, reason: 'Original element text is empty.', nextVfs: { ...vfs }, filePath: null };
  }
  if (from === to) {
    return { ok: false, reason: 'No wording changes to apply.', nextVfs: { ...vfs }, filePath: filePath || null };
  }

  let targetPath = filePath && vfs[filePath] !== undefined ? filePath : null;
  let matchMode = 'exact';
  if (!targetPath) {
    const found = findTextMatchesInVfs(vfs, from);
    if (!found.matched || !found.filePath) {
      return {
        ok: false,
        reason: 'Could not locate a static text match in workspace files. Use "Edit with AI" instead.',
        nextVfs: { ...vfs },
        filePath: null,
      };
    }
    targetPath = found.filePath;
    matchMode = found.mode;
  }

  const source = String(vfs[targetPath] ?? '');
  let updated = source;
  if (source.includes(from)) {
    updated = source.replace(from, to);
  } else if (matchMode === 'whitespace' || from.includes(' ')) {
    const flexRe = new RegExp(
      from
        .split(/\s+/)
        .filter(Boolean)
        .map(escapeRegExp)
        .join('\\s+')
    );
    if (!flexRe.test(source)) {
      return {
        ok: false,
        reason: `Text not found in ${targetPath}.`,
        nextVfs: { ...vfs },
        filePath: targetPath,
      };
    }
    updated = source.replace(flexRe, () => to);
  } else {
    return {
      ok: false,
      reason: `Text not found in ${targetPath}.`,
      nextVfs: { ...vfs },
      filePath: targetPath,
    };
  }

  if (updated === source) {
    return { ok: false, reason: 'File content did not change.', nextVfs: { ...vfs }, filePath: targetPath };
  }

  return {
    ok: true,
    filePath: targetPath,
    nextVfs: {
      ...vfs,
      [targetPath]: updated,
    },
    beforeContent: source,
    afterContent: updated,
  };
}

/**
 * NV-05: Build normalized, categorized command catalog for the upgraded Ctrl+K Command Palette.
 */
export function buildCommandPaletteCatalog({
  hasActiveProject = false,
  theme = 'dark',
  mode = 'build',
  effort = 'auto',
  webSearch = false,
  subAgents = false,
  chatCollapsed = false,
  previewDevice = 'desktop',
  files = [],
  checkpoints = [],
  projects = [],
  handlers = {},
} = {}) {
  const items = [];
  const noop = () => {};

  if (hasActiveProject) {
    items.push(
      {
        id: 'ws-preview',
        group: 'Workspace',
        label: 'Switch to Live Preview',
        hint: 'Stage tab',
        icon: 'monitor',
        shortcut: '',
        keywords: 'preview stage view',
        run: handlers.switchPreview || noop,
      },
      {
        id: 'ws-code',
        group: 'Workspace',
        label: 'Switch to Code Editor',
        hint: 'Stage tab',
        icon: 'code-2',
        shortcut: '',
        keywords: 'code editor files vfs',
        run: handlers.switchFiles || noop,
      },
      {
        id: 'ws-diff',
        group: 'Workspace',
        label: 'Switch to Diff Viewer',
        hint: 'Stage tab',
        icon: 'git-compare',
        shortcut: '',
        keywords: 'diff changes compare',
        run: handlers.switchDiff || noop,
      },
      {
        id: 'ws-inspector',
        group: 'Workspace',
        label: 'Open Docked Turn Inspector',
        hint: 'Stage tab',
        icon: 'activity',
        shortcut: '',
        keywords: 'inspector activity trace reasoning',
        run: handlers.switchInspector || noop,
      },
      {
        id: 'ws-toggle-chat',
        group: 'Workspace',
        label: chatCollapsed ? 'Expand Chat Panel' : 'Collapse Chat Panel',
        hint: 'Layout',
        icon: chatCollapsed ? 'panel-left-open' : 'panel-left-close',
        shortcut: 'Ctrl+\\',
        keywords: 'sidebar chat pane collapse hide show',
        run: handlers.toggleChatPane || noop,
      },
      {
        id: 'ws-inspect-el',
        group: 'Workspace',
        label: 'Inspect & Inline Edit Preview Element',
        hint: 'Tool Dock',
        icon: 'mouse-pointer-click',
        shortcut: '',
        keywords: 'inspect select element inline edit click',
        run: handlers.toggleInspect || noop,
      },
      {
        id: 'ws-device-desktop',
        group: 'Workspace',
        label: `Viewport: Desktop${previewDevice === 'desktop' ? ' (Active)' : ''}`,
        hint: '100% width',
        icon: 'monitor',
        shortcut: '',
        keywords: 'viewport desktop responsive size',
        run: () => (handlers.setDevice || noop)('desktop'),
      },
      {
        id: 'ws-device-tablet',
        group: 'Workspace',
        label: `Viewport: Tablet${previewDevice === 'tablet' ? ' (Active)' : ''}`,
        hint: '768px',
        icon: 'tablet',
        shortcut: '',
        keywords: 'viewport tablet ipad responsive size',
        run: () => (handlers.setDevice || noop)('tablet'),
      },
      {
        id: 'ws-device-mobile',
        group: 'Workspace',
        label: `Viewport: Mobile${previewDevice === 'mobile' ? ' (Active)' : ''}`,
        hint: '390px',
        icon: 'smartphone',
        shortcut: '',
        keywords: 'viewport mobile phone responsive size',
        run: () => (handlers.setDevice || noop)('mobile'),
      },
      {
        id: 'ws-refresh-preview',
        group: 'Workspace',
        label: 'Refresh Live Preview',
        hint: 'Reload sandbox',
        icon: 'refresh-cw',
        shortcut: '',
        keywords: 'reload refresh preview iframe',
        run: handlers.refreshPreview || noop,
      },
      {
        id: 'ws-devtools',
        group: 'Workspace',
        label: 'Toggle DevTools Drawer',
        hint: 'Console · Problems · Network',
        icon: 'terminal',
        shortcut: '',
        keywords: 'devtools console network problems debug',
        run: handlers.toggleDevtools || noop,
      },
      {
        id: 'ws-export-zip',
        group: 'Workspace',
        label: 'Export Project ZIP',
        hint: 'Vite bundle',
        icon: 'archive',
        shortcut: '',
        keywords: 'export zip download vite',
        run: handlers.exportZip || noop,
      },
      {
        id: 'ws-home',
        group: 'Workspace',
        label: 'Back to Dashboard',
        hint: 'Projects home',
        icon: 'layout-dashboard',
        shortcut: '',
        keywords: 'home dashboard exit',
        run: handlers.showHome || noop,
      }
    );

    // Mode & Model group
    items.push(
      {
        id: 'mode-build',
        group: 'Mode & Model',
        label: `Mode: Build${mode === 'build' ? ' (Active)' : ''}`,
        hint: 'Apply edits directly',
        icon: 'hammer',
        shortcut: '',
        keywords: 'mode build code write',
        run: () => (handlers.setMode || noop)('build'),
      },
      {
        id: 'mode-plan',
        group: 'Mode & Model',
        label: `Mode: Plan${mode === 'plan' ? ' (Active)' : ''}`,
        hint: 'Draft plan before coding',
        icon: 'clipboard-list',
        shortcut: '',
        keywords: 'mode plan architect spec',
        run: () => (handlers.setMode || noop)('plan'),
      },
      {
        id: 'effort-cycle',
        group: 'Mode & Model',
        label: `Thinking Effort: ${String(effort || 'auto').toUpperCase()} (Switch)`,
        hint: 'Open Model & Effort picker',
        icon: 'cpu',
        shortcut: '',
        keywords: 'model effort thinking budget low medium high auto',
        run: handlers.openModelEffort || noop,
      },
      {
        id: 'ctx-compact',
        group: 'Mode & Model',
        label: 'Compact Conversation History',
        hint: 'Free context window (8s Undo)',
        icon: 'minimize-2',
        shortcut: '',
        keywords: 'compact context tokens history shrink',
        run: handlers.compactHistory || noop,
      }
    );

    // Checkpoints & Branches group
    items.push(
      {
        id: 'ws-memory',
        group: 'Workspace',
        label: 'Edit Project Memory',
        hint: 'Brand · Palette · Tone · Locked',
        icon: 'brain',
        shortcut: '',
        keywords: 'memory brand palette tone locked constraints rules',
        run: handlers.openProjectMemory || noop,
      },
      {
        id: 'ws-fork-branch',
        group: 'Checkpoints',
        label: 'Fork Conversation Branch',
        hint: 'Anchored to current checkpoint',
        icon: 'git-branch',
        shortcut: '',
        keywords: 'branch fork explore conversation checkpoint',
        run: handlers.forkBranch || noop,
      },
      {
        id: 'ws-reset-hold',
        group: 'Workspace',
        label: 'Reset Workspace Files (Hold to Confirm)',
        hint: 'High-risk · creates snapshot first',
        icon: 'rotate-ccw',
        shortcut: '',
        keywords: 'reset boilerplate wipe clear files hold confirm',
        run: handlers.resetWorkspace || noop,
      },
      {
        id: 'cp-manage',
        group: 'Checkpoints',
        label: 'Manage Checkpoints',
        hint: `${checkpoints.length} saved`,
        icon: 'history',
        shortcut: '',
        keywords: 'checkpoints snapshots restore history',
        run: handlers.openCheckpoints || noop,
      },
      {
        id: 'cp-create',
        group: 'Checkpoints',
        label: 'Save New Checkpoint Now',
        hint: 'Snapshot current files',
        icon: 'bookmark-plus',
        shortcut: '',
        keywords: 'checkpoint save snapshot bookmark',
        run: handlers.saveCheckpointNow || noop,
      }
    );

    (checkpoints || []).slice(0, 6).forEach((cp) => {
      items.push({
        id: `cp-restore-${cp.id}`,
        group: 'Checkpoints',
        label: `Restore: ${cp.label || 'Checkpoint'}`,
        hint: 'Instant restore · 8s Undo',
        icon: 'rotate-ccw',
        shortcut: '',
        keywords: `checkpoint restore undo ${cp.label || ''}`,
        run: () => (handlers.restoreCheckpoint || noop)(cp.id),
      });
    });
  }

  // Global Actions
  items.push(
    {
      id: 'act-theme',
      group: 'Actions',
      label: `Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Theme`,
      hint: 'Appearance',
      icon: 'sun-moon',
      shortcut: '',
      keywords: 'theme dark light appearance color',
      run: handlers.toggleTheme || noop,
    },
    {
      id: 'act-web-search',
      group: 'Actions',
      label: `Web Search: ${webSearch ? 'On' : 'Off'} (Toggle)`,
      hint: 'Grounding',
      icon: 'globe',
      shortcut: '',
      keywords: 'web search grounding internet',
      run: handlers.toggleWebSearch || noop,
    },
    {
      id: 'act-sub-agents',
      group: 'Actions',
      label: `Parallel Sub-Agents: ${subAgents ? 'Auto' : 'Off'} (Toggle)`,
      hint: 'Multi-agent',
      icon: 'git-fork',
      shortcut: '',
      keywords: 'subagents parallel multi agent',
      run: handlers.toggleSubAgents || noop,
    },
    {
      id: 'act-ui-library',
      group: 'Actions',
      label: 'Open UI Component Library',
      hint: 'Components & templates',
      icon: 'blocks',
      shortcut: '',
      keywords: 'ui library components design',
      run: handlers.openUiLibrary || noop,
    },
    {
      id: 'act-prompt-builder',
      group: 'Actions',
      label: 'Open Prompt Studio',
      hint: '7-step brief builder',
      icon: 'wand-sparkles',
      shortcut: '',
      keywords: 'prompt studio builder brief',
      run: handlers.openPromptBuilder || noop,
    },
    {
      id: 'act-provider',
      group: 'Actions',
      label: 'Model Provider Settings',
      hint: 'API keys & local runtimes',
      icon: 'cpu',
      shortcut: '',
      keywords: 'provider model api key lm studio ollama openrouter',
      run: handlers.openProviderSettings || noop,
    },
    {
      id: 'act-settings',
      group: 'Actions',
      label: 'Open Settings',
      hint: 'Preferences',
      icon: 'settings',
      shortcut: 'Ctrl+,',
      keywords: 'settings preferences config',
      run: handlers.openSettings || noop,
    }
  );

  // Workspace Files
  if (hasActiveProject) {
    [...(files || [])].sort().forEach((filePath) => {
      items.push({
        id: `file-${filePath}`,
        group: 'Files',
        label: filePath,
        hint: 'Open in Code',
        icon: 'file-code',
        shortcut: '',
        keywords: `file code ${filePath}`,
        run: () => (handlers.openFile || noop)(filePath),
      });
    });
  }

  // Projects
  (projects || []).forEach((p) => {
    items.push({
      id: `proj-${p.id}`,
      group: 'Projects',
      label: `Open "${p.name}"`,
      hint: p.tagline || 'Project',
      icon: p.icon || 'folder',
      shortcut: '',
      keywords: `project switch open ${p.name}`,
      run: () => (handlers.openProject || noop)(p.id),
    });
  });

  return items;
}

/**
 * NV-05: Filter and rank command palette items with prefix scopes (`file:`, `cp:`, `mode:`) and category tab filter.
 */
export function filterCommandPalette(catalog = [], rawQuery = '', { category = 'all', limit = 30 } = {}) {
  const input = String(rawQuery || '').trim().toLowerCase();
  let scope = String(category || 'all').toLowerCase();
  let q = input;

  if (input.startsWith('file:')) {
    scope = 'files';
    q = input.slice(5).trim();
  } else if (input.startsWith('cp:')) {
    scope = 'checkpoints';
    q = input.slice(3).trim();
  } else if (input.startsWith('mode:')) {
    scope = 'mode';
    q = input.slice(5).trim();
  }

  const matchesScope = (item) => {
    if (scope === 'all') return true;
    const g = String(item.group || '').toLowerCase();
    if (scope === 'files') return g === 'files';
    if (scope === 'checkpoints') return g === 'checkpoints';
    if (scope === 'mode') return g === 'mode & model';
    if (scope === 'workspace') return g === 'workspace';
    if (scope === 'actions') return g === 'actions' || g === 'workspace' || g === 'mode & model';
    return true;
  };

  const scored = [];
  for (const item of catalog) {
    if (!matchesScope(item)) continue;
    if (!q) {
      scored.push({ item, score: 1 });
      continue;
    }
    const label = String(item.label || '').toLowerCase();
    const haystack = `${label} ${item.group || ''} ${item.hint || ''} ${item.keywords || ''}`.toLowerCase();
    if (!haystack.includes(q)) continue;

    let score = 10;
    if (label.startsWith(q)) score = 100;
    else if (label.split(/[\s/._-]+/).some((w) => w.startsWith(q))) score = 70;
    else if (label.includes(q)) score = 40;
    scored.push({ item, score });
  }

  if (q) {
    scored.sort((a, b) => b.score - a.score);
  }

  return scored.slice(0, Math.max(1, limit)).map((entry) => entry.item);
}

/**
 * NV-05: Group flat filtered items by `item.group` while preserving flat index ordering for keyboard navigation.
 */
export function groupPaletteItems(items = []) {
  const groups = [];
  const byName = new Map();
  items.forEach((item, flatIndex) => {
    const name = item.group || 'Actions';
    let grp = byName.get(name);
    if (!grp) {
      grp = { name, items: [] };
      byName.set(name, grp);
      groups.push(grp);
    }
    grp.items.push({ ...item, flatIndex });
  });
  return groups;
}
