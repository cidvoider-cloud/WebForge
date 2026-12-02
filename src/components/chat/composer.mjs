/**
 * WebForge Workspace Chat — Phase 5 Composer Module
 *
 * Implements token-wrapped patterns for:
 *  - AI-01 Input Selector (auto-grow composer, left `+` menu, `/` commands)
 *  - AI-19 Model Selector (Model + Thinking Effort picker)
 *  - AI-16 Context Meter (ring + % label, source breakdown, Compact action)
 *  - AI-24 Message Queue (queue while running, reorder, inline edit, Send now, remove)
 *  - AI-12 Attachment (screenshot/mockup reading state + UI component chips)
 *  - BT-06 Command Button (shortcut keycaps)
 *
 * Architecture rule: Pure & DOM-free. NEVER imports from `vendor/kokonut/` directly.
 */

import { escapeHtml } from './wrappers.mjs';

export const THINKING_EFFORT_OPTIONS = Object.freeze([
  { id: 'auto', label: 'Auto', hint: 'Balanced thinking budget chosen automatically' },
  { id: 'off', label: 'Off', hint: 'Fastest replies with minimal reasoning' },
  { id: 'low', label: 'Low', hint: 'Light reasoning for quick edits and small local models' },
  { id: 'medium', label: 'Medium', hint: 'Standard reasoning for multi-file features' },
  { id: 'high', label: 'High', hint: 'Deep reasoning for architecture and debugging' },
  { id: 'xhigh', label: 'XHigh', hint: 'Maximum reasoning budget for complex tasks' },
]);

export const SLASH_COMMANDS = Object.freeze([
  {
    id: 'plan',
    command: '/plan',
    label: 'Plan mode',
    description: 'Toggle Plan mode to draft an editable plan before building',
    shortcut: 'Mode',
  },
  {
    id: 'fix',
    command: '/fix',
    label: 'Verify & fix',
    description: 'Inspect the preview for errors and run a targeted fix pass',
    shortcut: 'Fix',
  },
  {
    id: 'library',
    command: '/library',
    label: 'UI library',
    description: 'Browse and attach a component from the UI Component Library',
    shortcut: 'Attach',
  },
  {
    id: 'skill',
    command: '/skill',
    label: 'Skills',
    description: 'Open the Skills popover to enable or disable AI skills',
    shortcut: 'Skills',
  },
  {
    id: 'clear',
    command: '/clear',
    label: 'Clear chat',
    description: 'Clear chat history for this project (reversible via Undo toast)',
    shortcut: 'Reset',
  },
  {
    id: 'checkpoint',
    command: '/checkpoint',
    label: 'Save checkpoint',
    description: 'Create a named restore point of the current files',
    shortcut: 'Save',
  },
]);

export function formatEffortLabel(effort = 'auto') {
  const norm = String(effort || 'auto').trim().toLowerCase();
  const match = THINKING_EFFORT_OPTIONS.find((o) => o.id === norm);
  return match ? match.label : 'Auto';
}

export function formatCompactModelLabel(modelId = '', effort = 'auto', providerName = '') {
  const cleanModel = String(modelId || '').trim();
  const effortLabel = formatEffortLabel(effort);
  if (!cleanModel) {
    return providerName ? `${providerName} · No model` : 'Select model';
  }
  const short = cleanModel.split('/').pop() || cleanModel;
  const trimmed = short.length > 22 ? `${short.slice(0, 21)}…` : short;
  return `${trimmed} · ${effortLabel}`;
}

/**
 * Matches `/` commands when the input starts with `/` (single token prefix).
 */
export function matchSlashCommands(rawInput = '') {
  const text = String(rawInput || '');
  if (!text.startsWith('/')) return [];
  // Only show menu while typing the command token itself (before whitespace)
  if (/\s/.test(text)) return [];
  const query = text.slice(1).toLowerCase();
  if (!query) return [...SLASH_COMMANDS];
  return SLASH_COMMANDS.filter(
    (item) =>
      item.id.startsWith(query) ||
      item.command.slice(1).startsWith(query) ||
      item.label.toLowerCase().startsWith(query)
  );
}

/**
 * Single source of truth for Skills count across composer, `+` menu, and Settings.
 */
export function getUnifiedSkillsSummary(skillManager) {
  const skills = Array.isArray(skillManager?.skills) ? skillManager.skills : [];
  const total = skills.length;
  const enabled = typeof skillManager?.getActiveCount === 'function'
    ? Number(skillManager.getActiveCount())
    : skills.filter((s) => Boolean(s?.enabled)).length;
  return {
    enabled,
    total,
    label: `${enabled}/${total}`,
    title: `${enabled} of ${total} AI skills enabled — click to toggle`,
  };
}

/**
 * AI-24: Pure, deterministic Message Queue store for slow local-model workflows.
 */
export class MessageQueueStore {
  constructor(initialItems = []) {
    this._items = [];
    this._seq = 0;
    if (Array.isArray(initialItems)) {
      initialItems.forEach((it) => {
        if (it && String(it.text || '').trim()) {
          this.enqueue(it.text, { mode: it.mode || 'build', id: it.id });
        }
      });
    }
  }

  get size() {
    return this._items.length;
  }

  list() {
    return this._items.map((item) => ({ ...item }));
  }

  enqueue(text, { mode = 'build', id = '', now = Date.now() } = {}) {
    const clean = String(text || '').trim();
    if (!clean) return null;
    this._seq += 1;
    const item = {
      id: id || `q-${now}-${this._seq}`,
      text: clean,
      mode: mode === 'plan' ? 'plan' : 'build',
      createdAt: now,
    };
    this._items.push(item);
    return { ...item };
  }

  update(id, nextText) {
    const clean = String(nextText || '').trim();
    if (!clean) return false;
    const item = this._items.find((x) => x.id === id);
    if (!item) return false;
    item.text = clean;
    return true;
  }

  move(id, delta) {
    const idx = this._items.findIndex((x) => x.id === id);
    if (idx < 0) return false;
    const nextIdx = idx + (Number(delta) < 0 ? -1 : 1);
    if (nextIdx < 0 || nextIdx >= this._items.length) return false;
    const [item] = this._items.splice(idx, 1);
    this._items.splice(nextIdx, 0, item);
    return true;
  }

  reorder(orderedIds = []) {
    if (!Array.isArray(orderedIds) || !orderedIds.length) return false;
    const byId = new Map(this._items.map((item) => [item.id, item]));
    const next = [];
    for (const id of orderedIds) {
      const found = byId.get(id);
      if (found) {
        next.push(found);
        byId.delete(id);
      }
    }
    for (const leftover of byId.values()) {
      next.push(leftover);
    }
    this._items = next;
    return true;
  }

  remove(id) {
    const idx = this._items.findIndex((x) => x.id === id);
    if (idx < 0) return null;
    const [removed] = this._items.splice(idx, 1);
    return { item: { ...removed }, index: idx };
  }

  restore(item, index = this._items.length) {
    if (!item || !String(item.text || '').trim()) return false;
    const safeIdx = Math.max(0, Math.min(this._items.length, Number(index) || 0));
    this._items.splice(safeIdx, 0, { ...item });
    return true;
  }

  takeById(id) {
    const res = this.remove(id);
    return res ? res.item : null;
  }

  shift() {
    if (!this._items.length) return null;
    return { ...this._items.shift() };
  }

  clear() {
    const snapshot = this.list();
    this._items = [];
    return snapshot;
  }
}

/**
 * Renders the `/` command popover anchored above the composer textarea.
 */
export function renderSlashCommandMenu(matches = [], activeIndex = 0) {
  if (!Array.isArray(matches) || !matches.length) return '';
  const safeIdx = Math.max(0, Math.min(matches.length - 1, Number(activeIndex) || 0));
  return `
    <div class="wf-slash-head">
      <span>Commands</span>
      <span class="wf-tabular">↑↓ · ↵ select · Esc close</span>
    </div>
    <div class="wf-slash-list" role="listbox" aria-label="Slash commands">
      ${matches
        .map(
          (item, idx) => `
        <button
          type="button"
          class="wf-slash-item ${idx === safeIdx ? 'is-active' : ''}"
          role="option"
          aria-selected="${idx === safeIdx ? 'true' : 'false'}"
          data-slash-cmd="${escapeHtml(item.id)}"
        >
          <span class="wf-slash-cmd wf-mono">${escapeHtml(item.command)}</span>
          <span class="wf-slash-desc">${escapeHtml(item.description)}</span>
          <span class="wf-slash-tag">${escapeHtml(item.shortcut)}</span>
        </button>`
        )
        .join('')}
    </div>
  `;
}

/**
 * AI-24: Interactive Message Queue stack rendered above the composer.
 */
export function renderMessageQueueInteractive(items = [], { editingId = '' } = {}) {
  if (!Array.isArray(items) || !items.length) return '';
  return `
    <div class="wf-queue-stack" data-pattern="AI-24" aria-label="Queued messages">
      <div class="wf-queue-head wf-tabular">
        <span>Queued (${items.length}) · runs next when current turn finishes</span>
        <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-queue-action="clear-all" title="Clear all queued messages">Clear</button>
      </div>
      ${items
        .map((item, idx) => {
          const isEditing = editingId === item.id;
          const modeBadge = item.mode === 'plan' ? '<span class="wf-queue-mode">Plan</span>' : '';
          if (isEditing) {
            return `
              <div class="wf-queue-item is-editing" data-queue-id="${escapeHtml(item.id)}">
                <input
                  type="text"
                  class="wf-queue-edit-input"
                  data-queue-edit-input="${escapeHtml(item.id)}"
                  value="${escapeHtml(item.text)}"
                  aria-label="Edit queued message"
                />
                <div class="wf-actions-row">
                  <button type="button" class="wf-btn wf-btn-xs wf-btn-primary" data-queue-action="save-edit" data-queue-id="${escapeHtml(item.id)}">Save</button>
                  <button type="button" class="wf-btn wf-btn-xs wf-btn-ghost" data-queue-action="cancel-edit" data-queue-id="${escapeHtml(item.id)}">Cancel</button>
                </div>
              </div>
            `;
          }
          const isFirst = idx === 0;
          const isLast = idx === items.length - 1;
          return `
            <div class="wf-queue-item" data-queue-id="${escapeHtml(item.id)}">
              <button
                type="button"
                class="wf-queue-text-btn"
                data-queue-action="edit"
                data-queue-id="${escapeHtml(item.id)}"
                title="Click to edit queued message"
              >
                ${modeBadge}
                <span class="wf-disclosure-label">${escapeHtml(item.text)}</span>
              </button>
              <div class="wf-actions-row">
                <button
                  type="button"
                  class="wf-btn wf-btn-xs wf-btn-ghost wf-queue-icon-btn"
                  data-queue-action="up"
                  data-queue-id="${escapeHtml(item.id)}"
                  ${isFirst ? 'disabled title="Already first in queue"' : 'title="Move up in queue"'}
                  aria-label="Move queued message up"
                >↑</button>
                <button
                  type="button"
                  class="wf-btn wf-btn-xs wf-btn-ghost wf-queue-icon-btn"
                  data-queue-action="down"
                  data-queue-id="${escapeHtml(item.id)}"
                  ${isLast ? 'disabled title="Already last in queue"' : 'title="Move down in queue"'}
                  aria-label="Move queued message down"
                >↓</button>
                <button
                  type="button"
                  class="wf-btn wf-btn-xs"
                  data-queue-action="send-now"
                  data-queue-id="${escapeHtml(item.id)}"
                  title="Stop current run (if active) and send this message immediately"
                >Send now</button>
                <button
                  type="button"
                  class="wf-btn wf-btn-xs wf-btn-ghost wf-queue-icon-btn"
                  data-queue-action="remove"
                  data-queue-id="${escapeHtml(item.id)}"
                  title="Remove from queue"
                  aria-label="Remove queued message"
                >×</button>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

/**
 * AI-19: Model + Thinking Effort Popover content.
 */
export function renderModelEffortPopover({
  providerName = 'Provider',
  activeModel = '',
  activeEffort = 'auto',
  models = [],
} = {}) {
  const normEffort = String(activeEffort || 'auto').toLowerCase();
  const normalizedModels = Array.isArray(models)
    ? models
        .map((m) => (typeof m === 'string' ? { id: m, name: m } : { id: m?.id || '', name: m?.name || m?.id || '' }))
        .filter((m) => m.id)
        .slice(0, 12)
    : [];

  return `
    <div class="wf-pop-section">
      <div class="wf-pop-head">
        <span>Thinking effort</span>
        <span class="wf-tabular wf-pop-meta">${escapeHtml(formatEffortLabel(normEffort))}</span>
      </div>
      <div class="wf-effort-grid" role="group" aria-label="Thinking effort">
        ${THINKING_EFFORT_OPTIONS.map(
          (opt) => `
          <button
            type="button"
            class="wf-effort-btn ${opt.id === normEffort ? 'is-active' : ''}"
            data-composer-effort="${escapeHtml(opt.id)}"
            aria-pressed="${opt.id === normEffort ? 'true' : 'false'}"
            title="${escapeHtml(opt.hint)}"
          >${escapeHtml(opt.label)}</button>`
        ).join('')}
      </div>
    </div>
    <div class="wf-pop-divider"></div>
    <div class="wf-pop-section">
      <div class="wf-pop-head">
        <span>Active model</span>
        <span class="wf-pop-meta">${escapeHtml(providerName)}</span>
      </div>
      ${
        normalizedModels.length
          ? `<div class="wf-pop-list" role="listbox" aria-label="Available models">
              ${normalizedModels
                .map((m) => {
                  const selected = m.id === activeModel;
                  const shortName = String(m.name || m.id).split('/').pop() || m.id;
                  return `
                    <button
                      type="button"
                      class="wf-pop-item ${selected ? 'is-selected' : ''}"
                      role="option"
                      aria-selected="${selected ? 'true' : 'false'}"
                      data-composer-model="${escapeHtml(m.id)}"
                      title="${escapeHtml(m.id)}"
                    >
                      <span class="wf-pop-item-title truncate">${escapeHtml(shortName)}</span>
                      ${selected ? '<span class="wf-pop-check" aria-hidden="true">✓</span>' : ''}
                    </button>
                  `;
                })
                .join('')}
            </div>`
          : `<div class="wf-pop-empty">${
              activeModel
                ? `Current: <span class="wf-mono">${escapeHtml(activeModel)}</span>. Load models in Settings to switch.`
                : 'No models loaded yet. Connect a provider to load models.'
            }</div>`
      }
      <button type="button" class="wf-pop-action-link" data-composer-action="open-providers">
        <span>Manage providers &amp; API keys…</span>
        <span aria-hidden="true">→</span>
      </button>
    </div>
  `;
}

/**
 * Single-source-of-truth Skills popover content.
 */
export function renderSkillsPopover({ skills = [], enabled = 0, total = 0 } = {}) {
  const list = Array.isArray(skills) ? skills : [];
  return `
    <div class="wf-pop-head wf-pop-head-pad">
      <div>
        <strong>AI Skills</strong>
        <small class="wf-tabular">${enabled} of ${total} enabled</small>
      </div>
      <button
        type="button"
        class="wf-btn wf-btn-xs wf-btn-ghost"
        data-composer-action="open-system-instructions"
        title="Edit project system instructions"
      >System prompt</button>
    </div>
    <div class="wf-pop-divider"></div>
    <div class="wf-pop-scroll">
      ${list
        .map(
          (s) => `
        <label class="wf-skill-row ${s.enabled ? 'is-enabled' : ''}">
          <span class="wf-skill-copy">
            <strong>${escapeHtml(s.name)}</strong>
            <small>${escapeHtml(s.description || '')}</small>
          </span>
          <input
            type="checkbox"
            class="m3-switch m3-switch-sm"
            data-ws-skill-toggle="${escapeHtml(s.id)}"
            ${s.enabled ? 'checked' : ''}
            aria-label="Toggle ${escapeHtml(s.name)}"
          />
        </label>`
        )
        .join('')}
    </div>
  `;
}

/**
 * AI-16: Context Meter breakdown popover with source breakdown and Compact history action.
 */
export function renderContextBreakdownPopover({
  budget,
  ring,
  pinnedCount = 0,
  attachmentCount = 0,
  historyCount = 0,
} = {}) {
  const pct = Number(ring?.percent ?? budget?.percent ?? 0);
  const clampedPct = Math.max(0, Math.min(100, pct));
  const detailLabel = ring?.detailLabel || `${(budget?.total || 0).toLocaleString()} / ${(budget?.limit || 32768).toLocaleString()} tok`;
  const level = ring?.level || budget?.level || 'ok';
  const b = budget?.breakdown || { system: 0, files: 0, history: 0, prompt: 0, images: 0 };
  const canCompact = historyCount > 4;
  const compactTooltip = canCompact
    ? `Keep the 4 most recent turns and trim ${historyCount - 4} older turns (Undo available)`
    : 'History is already compact (4 or fewer messages)';

  return `
    <div class="wf-ctx-pop-head">
      <span>Context window</span>
      <strong class="wf-tabular" data-level="${escapeHtml(level)}">${pct}%</strong>
    </div>
    <div class="wf-ctx-pop-total wf-tabular">${escapeHtml(detailLabel)}</div>
    <div class="wf-ctx-bar" aria-hidden="true">
      <div class="wf-ctx-bar-fill" data-level="${escapeHtml(level)}" style="width:${clampedPct}%"></div>
    </div>
    <div class="wf-pop-divider"></div>
    <div class="wf-ctx-pop-rows">
      <div class="wf-ctx-pop-row"><span>System &amp; Skills</span><span class="wf-tabular">${Number(b.system || 0).toLocaleString()}</span></div>
      <div class="wf-ctx-pop-row"><span>Codebase (${pinnedCount} pinned)</span><span class="wf-tabular">${Number(b.files || 0).toLocaleString()}</span></div>
      <div class="wf-ctx-pop-row"><span>Chat history (${historyCount})</span><span class="wf-tabular">${Number(b.history || 0).toLocaleString()}</span></div>
      <div class="wf-ctx-pop-row"><span>Current prompt</span><span class="wf-tabular">${Number(b.prompt || 0).toLocaleString()}</span></div>
      ${b.images ? `<div class="wf-ctx-pop-row"><span>Images (${attachmentCount})</span><span class="wf-tabular">${Number(b.images || 0).toLocaleString()}</span></div>` : ''}
    </div>
    <div class="wf-pop-divider"></div>
    <div class="wf-ctx-pop-foot">
      <button
        type="button"
        class="wf-btn wf-btn-xs ${canCompact ? 'wf-btn-primary' : ''}"
        id="btnCompactContext"
        data-composer-action="compact-history"
        ${canCompact ? '' : 'disabled'}
        title="${escapeHtml(compactTooltip)}"
      >Compact history</button>
      <span class="wf-ctx-pop-hint">${canCompact ? 'Frees tokens safely' : 'Already compact'}</span>
    </div>
  `;
}

/**
 * Left `+` Add Menu popover: Attach image, Pin files, UI Library, Prompt Builder, Skills, Agent toggles.
 */
export function renderComposerAddMenu({
  vfsPaths = [],
  pinnedSet = new Set(),
  activeLibraryName = 'Off',
  skillsSummary = { enabled: 0, total: 0, label: '0/0' },
  webSearch = false,
  subAgents = false,
} = {}) {
  const paths = Array.isArray(vfsPaths) ? vfsPaths.slice(0, 8) : [];
  const pinnedCount = Array.from(pinnedSet || []).filter((p) => vfsPaths.includes(p)).length;

  return `
    <div class="wf-pop-head wf-pop-head-pad">
      <strong>Add to prompt</strong>
      <span class="wf-pop-meta">or type /</span>
    </div>
    <div class="wf-pop-list">
      <button type="button" class="wf-pop-item" data-composer-action="attach-image" role="menuitem">
        <span class="wf-pop-item-copy">
          <strong>Attach screenshot</strong>
          <small>PNG, JPG, WebP, GIF · or paste / drop</small>
        </span>
      </button>
      <button type="button" class="wf-pop-item" data-composer-action="open-ui-library" role="menuitem">
        <span class="wf-pop-item-copy">
          <strong>UI Component Library</strong>
          <small>Active: ${escapeHtml(activeLibraryName || 'Off')}</small>
        </span>
      </button>
      <button type="button" class="wf-pop-item" data-composer-action="open-prompt-builder" role="menuitem">
        <span class="wf-pop-item-copy">
          <strong>Prompt Builder</strong>
          <small>Guided brief &amp; style wizard</small>
        </span>
      </button>
      <button type="button" class="wf-pop-item" data-composer-action="open-skills" role="menuitem">
        <span class="wf-pop-item-copy">
          <strong>AI Skills</strong>
          <small class="wf-tabular">${escapeHtml(skillsSummary.label)} enabled</small>
        </span>
      </button>
    </div>
    ${
      paths.length
        ? `
      <div class="wf-pop-divider"></div>
      <div class="wf-pop-section">
        <div class="wf-pop-head">
          <span>Pin files to context</span>
          <span class="wf-pop-meta wf-tabular">${pinnedCount} pinned</span>
        </div>
        <div class="wf-pin-quick-list">
          ${paths
            .map((p) => {
              const isPinned = pinnedSet.has(p);
              return `
                <button
                  type="button"
                  class="wf-pin-quick-item ${isPinned ? 'is-pinned' : ''}"
                  data-composer-pin="${escapeHtml(p)}"
                  aria-pressed="${isPinned ? 'true' : 'false'}"
                  title="${isPinned ? `Unpin ${p}` : `Pin ${p} to AI context`}"
                >
                  <span class="wf-mono truncate">${escapeHtml(p)}</span>
                  <span class="wf-pin-state">${isPinned ? 'Pinned' : 'Pin'}</span>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>`
        : ''
    }
    <div class="wf-pop-divider"></div>
    <div class="wf-pop-section">
      <label class="wf-pop-toggle">
        <span class="wf-pop-item-copy">
          <strong>Web Search</strong>
          <small>Live grounding when needed</small>
        </span>
        <input type="checkbox" class="m3-switch m3-switch-sm" id="toggleWsWebSearch" data-composer-toggle="web-search" ${webSearch ? 'checked' : ''} aria-label="Toggle Web Search" />
      </label>
      <label class="wf-pop-toggle">
        <span class="wf-pop-item-copy">
          <strong>Sub-Agents</strong>
          <small>Opt-in parallel file builds</small>
        </span>
        <input type="checkbox" class="m3-switch m3-switch-sm" id="toggleWsSubAgents" data-composer-toggle="sub-agents" ${subAgents ? 'checked' : ''} aria-label="Toggle Sub-Agents" />
      </label>
      <button type="button" class="wf-pop-item" data-composer-action="project-memory" role="menuitem">
        <span class="wf-pop-item-copy">
          <strong>Project memory</strong>
          <small>Brand, palette, tone &amp; locked constraints</small>
        </span>
      </button>
      <button type="button" class="wf-pop-item" id="btnAutoFix" data-composer-action="verify-fix" role="menuitem">
        <span class="wf-pop-item-copy">
          <strong>Verify &amp; fix</strong>
          <small>Check preview and repair errors</small>
        </span>
      </button>
    </div>
  `;
}

/**
 * AI-12: Renders image attachments (supporting `status: 'reading'` and `'ready'`) + UI component chips.
 */
export function renderAttachmentChips(imgArr = [], compArr = []) {
  const imgs = Array.isArray(imgArr) ? imgArr : [];
  const comps = Array.isArray(compArr) ? compArr : [];

  const imgChips = imgs
    .map((img) => {
      const isReading = img.status === 'reading' || !img.dataUrl;
      return `
        <div class="attachment-chip ${isReading ? 'is-reading' : ''}" data-pattern="AI-12" data-att-kind="image" data-att-id="${escapeHtml(img.id)}" data-att-status="${isReading ? 'reading' : 'ready'}">
          ${
            isReading
              ? `<span class="wf-att-reading-dot" aria-hidden="true"></span>`
              : `<img src="${escapeHtml(img.dataUrl)}" alt="${escapeHtml(img.name)}">`
          }
          <span class="wf-att-copy">
            <span class="truncate">${escapeHtml(img.name)}</span>
            ${isReading ? `<small class="wf-att-status">Reading image…</small>` : ''}
          </span>
          <button type="button" class="attachment-remove" aria-label="Remove ${escapeHtml(img.name)}" title="Remove attachment"><i data-lucide="x"></i></button>
        </div>
      `;
    })
    .join('');

  const compChips = comps
    .map(
      (comp) => `
      <div class="attachment-chip attachment-chip-ui" data-pattern="AI-12" data-att-kind="component" data-att-id="${escapeHtml(comp.id)}" title="${escapeHtml(comp.name)} · ${escapeHtml(comp.libraryName)}">
        <span class="att-ui-dot" style="background:${escapeHtml(comp.librarySwatch || '#F59E0B')}" aria-hidden="true"></span>
        <span class="att-ui-copy">
          <strong class="att-ui-name truncate">${escapeHtml(comp.name)}</strong>
          <small class="att-ui-lib truncate">${escapeHtml(comp.libraryName)}</small>
        </span>
        <button type="button" class="attachment-remove" aria-label="Remove ${escapeHtml(comp.name)}" title="Remove component attachment"><i data-lucide="x"></i></button>
      </div>
    `
    )
    .join('');

  return imgChips + compChips;
}
