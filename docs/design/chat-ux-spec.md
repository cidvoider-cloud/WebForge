# WebForge Workspace Chat & Studio UX Specification (Phase 0)

> **Visual Spec Precedence Notice (Updated 2026-11-29):** For all **Editor** and **Model Settings** surfaces (top bar, tabs & preview toolbar, chat panel, composer, model picker, chat activity, Default models, and Model provider settings), **`docs/design/kokonut-look-spec.md` supersedes this document** on visual styling, radii, ring-vs-border elevation, zinc/alpha colors, motion, and verbatim React + Tailwind v4 + Motion vendoring of Kokonut UI components. The **normalized Turn/Event view-model** (Section 4 below) remains active, and the **Home Dashboard** remains unchanged.
>
> **Status:** Phase 0 Deliverable (Audit + Design Spec — Docs Only)
> **Scope:** WebForge's own workspace UI — project chat timeline, activity & inspector, composer, error states, preview toolbar, command palette, toasts, and empty states.
> **Out of Scope:** Home Dashboard (shared CSS tokens only), generation/pipeline internals (separate Pipeline v2 effort; UI reads normalized events only), and the generated-sites UI component library.

---

## 1. Codebase Audit: Current State & Root Causes of Prototype Defects

### 1.1 Architecture Snapshot (As-Is)
WebForge's host UI is a **zero-build static ES Module application** served directly by `node tools/serve.mjs 3000`:
- **Markup:** `index.html` (single HTML entry containing `#homeView`, `#workspaceView`, `#chatPane`, `#agentActivityDrawer`, `#previewFrameWrap`, `#viewport-files`, `#viewport-diff`, `#devtoolsDrawer`, modals).
- **Controller:** `js/modules/studio.mjs` (~6,000 lines, monolithic `WebForgeStudio` class directly mutating `innerHTML`, `localStorage`, and DOM listeners).
- **Supporting Chat/State Modules:**
  - `js/modules/agent-activity.mjs` — SVG token ring math, legacy `createActivityTurnState()`, `addOrUpdateActivityStep()`, `finalizeActivityTurn()`, `buildActivitySummary()`, and URL-encoded `data-activity-json` serialization.
  - `js/modules/stream-parser.mjs` — `splitReasoningContent()`, `parseStructuredFileOps()`, `extractMarkdownFileBlocks()`, `detectActiveWritingFile()`.
  - `js/modules/context-budget.mjs` — `estimateContextBudget()`, `classifyRequestMode()`, `buildModeInstructions()`, `buildFileContext()`.
  - `js/modules/skills.mjs` — `SkillManager` (14 built-in skills, `defaultsVersion: 3`, persisted under `wf_skills`).
  - `js/modules/checkpoints.mjs` & `js/modules/diff.mjs` — Checkpoint persistence (`wf_checkpoints_<projectId>`) and unified file diffs.
  - `core/v2-pipeline.mjs` & `core/observability.mjs` — Pipeline v2 opt-in orchestrator (`pipelineV2: false` default) with structured per-turn reports and stack-free diagnostics.
- **Styling:** `css/app.css` (10,329 lines) and `css/settings.css`, driven by `[data-theme="dark"]` and `[data-theme="light"]` CSS custom properties (`--md-*`, `--wf-accent-forge*`), with `Plus Jakarta Sans` (display), `DM Sans` (body), and `JetBrains Mono` (code/tabular telemetry).

### 1.2 Forensic Root-Cause Map (All 8 Prototype Defects + Forwarded Pipeline Bug)

| # | Prototype Symptom | Exact Codebase Root Cause | Target Fix (Phase) |
|---|---|---|---|
| **1** | Fresh workspace is one bot line and an empty column | `studio.mjs:1053` injects a single static greeting bubble (`Workspace <name> is ready…`) with no empty-state structure or starter actions. | Replace with Kokonut `empty-state` pattern + 3–4 clickable starter chips derived from project brief/type (**Phase 7**, fixture in **Phase 1**). |
| **2** | 500-word build spec dumped as one wall of text | `studio.mjs:3194` renders `escapeHtml(displayBubbleText)` verbatim inside a full-height user bubble with no line clamp or spec detection. | Clamp standard user messages to `<= 4` lines with `"Show more"`; detect structured Prompt Studio/build specs and render as a compact **Brief** card (type, brand, library, freedom level) with on-demand expand (**Phase 2**). |
| **3** | Assistant output has no structure; mismatched card/chip/Revert/Inspect styles | `studio.mjs:3951–4008` (`_renderLovableCardHtml`) stitches `.lovable-activity-card`, `.lovable-file-link`, `.turn-revert-btn`, and `.gen-error-card` as disconnected templates with different radii, typography, and borders. | Unify into one unboxed Assistant Turn container with fixed vertical block order: `Thinking (collapsed) → Steps → Tool Calls → Diff Review → Summary → Actions` (**Phases 2–4**). |
| **4** | Raw error strings, stacked duplicate error cards, Retry in multiple places, stale error stays above live run | `studio.mjs:3674` throws raw `'Model response did not contain complete ### FILE: or <wf-write> blocks.'`. `studio.mjs:3792` dumps raw `e.message` + inline Retry (`data-action="retry-gen"`), while `studio.mjs:3815` also unhides `#btnRetryGen` in the composer. Retrying calls `sendChatMessage({ resumeJob })` (`studio.mjs:3848`), which appends a *second* AI bubble below the old error card instead of folding into the same turn. | Map error codes to human guidance inside **one Inline Alert** per failed turn; fold retries into `turn.attempts[]` on the *same* turn; remove composer `#btnRetryGen`; expose **Retry** exactly once per failed turn (**Phases 2 & 6**). |
| **5** | Activity drawer opens over preview; partial path fragments (`Writing src`, `Writing src/App`, `Writing src/App.jsx`); fake percentages (`33%`, `50%`); raw 51k-char reasoning dump | `index.html:404` places `#agentActivityDrawer` inside `section.workspace` overlaying `#previewFrameWrap`. `studio.mjs:3584–3599` calls `detectActiveWritingFile(full)` on every streamed chunk, matching incomplete header prefixes before `\n` arrives (`stream-parser.mjs:133`). `studio.mjs:3959–3960` fabricates `progressPct = Math.min(94, Math.max(14, ...))`. `studio.mjs:4361–4367` renders full `<pre class="thinking-body">` inside an `open` `<details>` tag. | Eliminate overlay drawer; expand turn details inline with optional docked `Inspector` tab in the right-hand stage. Emit step events **only** on complete lines/events. Delete fabricated percentage formula; show real elapsed + `tok/s`. Collapse reasoning behind 1-line summary; virtualize raw trace in Details view (**Phases 1–3**). |
| **6** | Composer clutter: unlabeled icon row, unexplained spinner ring, `"3595t · 555.2s"`, conflicting `"Skills 0/7/14"` chip, Pinned chips, Plan | `index.html:295–394` stacks 3 separate chrome bars above/below the textarea (`#skillsIndicatorRow` + `#statusInfo` + `#pinnedFilesStrip` + unlabeled `+`/wand/`...` + `#contextBudgetMeter` + `#btnWsPlanToggle`). `studio.mjs:4634` writes `<loader-2> 3595t · 555.2s` into `#statusInfo`. Skills count disagrees because `SkillManager` ships `14` built-in skills (`0` enabled on v3 fresh install, `7` on legacy v2 storage), `studio.mjs:457` targets missing `wsPopoverSkillsCount` IDs, and Settings toggles don't always re-sync `#skillsIndicatorRow`. | Rebuild composer on Kokonut `ai-prompt` pattern with `<= 6` visible footer controls, clear labels/tooltips, unified single-source-of-truth Skills popover (`N active of 14`), labeled Context Meter with breakdown & Compact action, Message Queue above, and removal of `#statusInfo` spinner text (**Phase 5**). |
| **7** | Inconsistent status words (`DEBUG`, `Stopped`, `Live`, `Ready`); no mode or model shown per turn | `context-budget.mjs:55–64` emits `BUILD | EDIT | DEBUG | DISCUSS`; `agent-activity.mjs:56` emits `running | done | error | stopped`; `_renderActivityDrawer:4298` prints `Live | Completed | Stopped`; neither mode nor model is rendered in turn headers. | Enforce one status vocabulary (`Queued`, `Thinking`, `Working`, `Done`, `Failed`, `Stopped`) and one mode vocabulary (`Build`, `Plan`, `Fix`), always displaying `Mode · Model · Elapsed` in every turn header (**Phases 1–2**). |
| **8** | Slow local models (~6 tok/s) get no honest throughput feedback or message queuing | `studio.mjs:3609–3613` computes rough `full.length / 4` without throughput (`tok/s`), per-stage elapsed timers, or a composer queue (`sendChatMessage` immediately returns if `this.isGenerating` at `studio.mjs:3141`). | Track sliding-window output `tok/s` and per-stage elapsed ms in the event adapter; add `ai-message-queue` above composer so users can type, reorder, edit, or send-now while a local run streams (**Phases 1, 3, 5**). |

> **Forwarded Pipeline Audit Note (Do NOT alter generation logic in this UX track):**
> During audit of `js/modules/context-budget.mjs:55–58` and `js/modules/studio.mjs:3250–3255, 3328–3335, 3842–3848`, we confirmed the exact root cause of the reported `"Mode: DEBUG ... resume from partial output"` failure on a fresh build:
> 1. `classifyRequestMode()` checks `/\b(error|bug|broken|fix|not working|crash|compile|babel|runtime)\b/i` **before** checking `!hasUserAskedBefore`. Any fresh build specification mentioning words like `"error states"` or `"fix"` is misclassified as `DEBUG` instead of `BUILD`.
> 2. `retryLastGeneration()` blindly passes `{ resumeJob: job }` even when the failed turn produced zero complete files (`streamedCode` containing only `<think>` text), injecting `"IMPORTANT: Resume from partial output below..."` into the prompt and causing the model to burn 51k+ reasoning chars reconciling contradictory instructions.
> **UI mitigation (in-scope):** Every turn header will prominently surface the turn's exact **Mode** (`Build`, `Plan`, `Fix`) and **Model** so mode misrouting is immediately transparent, while the generation fix itself is logged for the Pipeline v2 / v1 generation audit.

---

## 2. Complete Inventory of Current Workspace Chat & Shell Elements

| Area | Current Element / ID / Class | Current Role & Issues | Phase Disposition |
|---|---|---|---|
| **Top Bar** | `.topbar`, `#workspaceProjectTitle`, `#btnCheckpointsModal`, `#btnTopbarMore`, `#btnExportZip` | Project title has no save status; no background build indicator. | Add `Save Status` indicator beside title & `Status Island` for active/background builds (**Phases 3, 7**). Keep `Export`, `Checkpoints`, `Ctrl+K`. |
| **Chat Pane** | `#chatPane`, `#chatPaneResizer` (`300–720px`, persisted in `STORAGE_KEYS.LAYOUT`) | Resizable but not collapsible; width clamps too wide (`720px`). | Clamp resizable range to `340–560px` (default `420px`), add collapse/expand toggle, persist both in `STORAGE_KEYS.LAYOUT` (**Phase 7**). |
| **Chat Timeline** | `#chatMessages` (HTML string saved directly to `wf_chat_ui_<projectId>`) | Directly stores raw innerHTML; no scroll-stick / "Jump to latest"; no virtualization for long threads. | Render declaratively from normalized `Turn[]` store (preserving `wf_chat_ui_*` / `wf_chat_llm_*` backwards compatibility); add sticky-bottom scroll with `"Jump to latest"` pill (**Phases 1–2**). |
| **User Bubble** | `.msg.user .message-content` | Unclamped wall of text for long specs. | Clamp `> 4` lines with `"Show more"`; structured specs become collapsible **Brief** card (**Phase 2**). |
| **Assistant Card** | `.lovable-activity-card`, `.lovable-status-ring`, `.lovable-island-pct`, `.lovable-quick-footer`, `.turn-revert-btn` | Fake percentage (`33%`/`50%`); fragmented chips; duplicate Revert/Inspect affordances. | Replace with unified unboxed **Assistant Turn** (header + fixed 6-block stack + inline Diff Review) (**Phases 2–4**). |
| **Error Card** | `.gen-error-card`, `[data-action="retry-gen"]` | Raw exception message; stacks duplicates across retries. | Replace with single deduplicated **Inline Alert** per failed turn; fold retries into `attempts[]` (**Phases 2, 6**). |
| **Activity Drawer** | `#agentActivityDrawer` (inside `section.workspace`), `#activityObservabilitySection`, `.thinking-body` | **Overlays the live preview**; renders raw 51k reasoning `<pre>` open by default. | **Retire overlay drawer.** Render details inline inside each turn + optional docked `Inspector` tab in right-hand workspace tabs (**Phases 2–3, 7**). |
| **Composer Dock** | `#skillsIndicatorRow`, `#statusInfo`, `#pinnedFilesStrip`, `#selectedElementChip`, `#wsAttachmentsRow`, `#chatInput`, `#wsAttachInput`, `#btnWsPromptBuilder`, `#btnWsToolsMenu`, `#btnRetryGen`, `#contextBudgetMeter`, `#btnWsPlanToggle`, `#chatSend`, `#btnStop` | 10+ scattered controls across 3 rows; unlabeled `+`/wand/`...`; unexplained token ring; `"3595t · 555.2s"` spinner text; redundant `#btnRetryGen`; inconsistent Skills count. | Consolidate to: Queue stack above + auto-grow textarea (`max 8 lines`, `/` commands) + left `+` menu (attach, pin files, skills, library) + single footer row (`<= 6` visible controls: Model+Effort, `Build \| Plan` switch, Skills chip+popover, Context Meter with breakdown & Compact, Send/Stop with keycaps). Remove `#btnRetryGen` and `#statusInfo` spinner text (**Phase 5**). |
| **Preview Toolbar** | `.ws-toolbar`, `.seg` (`Preview \| Code \| Diff`), `#btnInspectPreview`, `#btnSwapSection`, `#btnToggleDevtools`, `#wsToolbarMoreMenu` | Device buttons buried inside `...` menu; Swap pill competes with primary controls. | Refactor to Kokonut **Tool Dock** pattern (`Preview \| Code \| Diff \| Inspector` + inline select-element, device size, refresh, open-in-tab) (**Phase 7**). |
| **Global Overlays** | Command Palette (`Ctrl+K`), `#toast` (`showToast`) | Basic text toast with no async progress or Undo/Retry actions. | Upgrade to Kokonut **Command Palette** (`action-search-bar`) and **Promise Toast** (`promise-toast` with 8s Undo / Retry) (**Phases 3, 7**). |

---

## 3. Kokonut UI Compatibility Verification & Component Decisions

### 3.1 Compatibility Verdict
- **Upstream Source:** `https://kokonutui.com` (MIT License; custom shadcn registry `https://kokonutui.com/r/{name}.json`; documentation index `https://kokonutui.com/llms.txt`; setup `https://kokonutui.com/setup.md`).
- **Local Catalog Verification:** WebForge already ships an offline index at `data/kokonut-ui-index.json` listing **121** Kokonut UI components—including all 27 AI components and all 12 supporting feedback/navigation/button/input components.
- **Host Compatibility Finding:** Kokonut UI source files are authored in **React + TypeScript + Tailwind CSS + Motion (Framer Motion) + `lucide-react` + shadcn/ui**. WebForge's *own* host UI runs **zero-build native ES Modules (`js/main.mjs`, `src/components/*/*.mjs`) + vanilla CSS custom properties (`css/app.css`) + local Lucide icons** without a React/Tailwind/Motion host bundler (`package.json` contains only `esbuild` and `esbuild-wasm` for the generated-app compiler gate).
- **Confirmed Architectural Decision (Per Phase 0 Rule & User Clarification):**
  - **Port the interaction patterns, visual geometry, motion timings, and state machines natively** into zero-build ES modules + WebForge CSS tokens—do **not** introduce a React/Tailwind build pipeline for WebForge's host chrome.
  - **Vendoring & Wrapper Discipline (Phase 1):**
    - Pin pattern reference specs & provenance headers in `src/components/chat/vendor/kokonut/` (zero runtime network/CDN).
    - Feature code **never** imports from `vendor/kokonut/` directly; all workspace UI imports WebForge wrapper modules under `src/components/chat/` that consume WebForge's `--md-*` / `--chat-*` tokens and our normalized `Turn / Event` view-model.
    - Preserve MIT attribution in `THIRD_PARTY_NOTICES` (created in Phase 1).

### 3.2 Complete Component Map (All 27 AI Components + 12 Supporting Primitives)

#### AI Components — USE (Core, Phases 2–6)
| ID | Kokonut Component | Registry Slug | Target Phase | WebForge Wrapper Responsibility |
|---|---|---|---|---|
| **AI-01** | Input Selector | `kokonut/ai-prompt` | Phase 5 | Composer base: auto-grow textarea (`max 8 lines`), left `+` menu, `/` commands, attachment/file chips, Stop while running. |
| **AI-19** | Model Selector | `kokonut/ai-model-selector` | Phase 5 | Unified Model + Effort picker (Effort maps directly to Phase 6 thinking-budget profile: `auto / off / low / medium / high / xhigh`). |
| **AI-16** | Context Meter | `kokonut/ai-context-meter` | Phase 5 | Ring + percentage label in composer footer with breakdown popover (System & Skills, Files, History, Prompt, Images) and **Compact** action. |
| **AI-24** | Message Queue | `kokonut/ai-message-queue` | Phase 5 | Stacked queue strip above composer when a run is active: add, reorder (up/down), inline edit, remove, or **Send now**. |
| **AI-03** | State Loading | `kokonut/ai-loading` | Phase 3 | Live step list populated from complete `step` events only, with per-stage elapsed timer and single-line collapsed summary when `Done`. |
| **AI-04** | Text Loading | `kokonut/ai-text-loading` | Phase 2 | Calm single-element `"Thinking"` indicator with `150–250ms` shimmer (disabled under `prefers-reduced-motion`). |
| **AI-07** | Tool Calls | `kokonut/ai-tool-calls` | Phase 3 | Live streaming tool rows (web search, compile gate, QA probe, component inject) with real `durationMs`, folding to one line on completion. |
| **AI-18** | Diff Review | `kokonut/ai-diff-review` | Phase 4 | Per-file streaming edit rows + expandable unified hunks + instant Accept / Reject / Undo per file (backed by Undo Toast). Replaces file chips, `"Edited N files"`, and Revert buttons. |
| **AI-09** | Connect | `kokonut/ai-connect` | Phase 6 | Inline recovery card when provider key is missing or local runtime (LM Studio / Ollama / Strata) is offline; resumes pending prompt immediately on connect. |

#### AI Components — ADAPT (Phases 3, 5, 7)
| ID | Kokonut Component | Registry Slug | Target Phase | Adaptation Scope |
|---|---|---|---|---|
| **AI-02** | Input Search | `kokonut/ai-input-search` | Phase 3 | Live web-grounding source trace only (not a duplicate search bar). |
| **AI-12** | Attachment | `kokonut/ai-attachment` | Phase 5 | Screenshot/mockup attachment chips with `"Reading image…"` state and remove control. |
| **AI-23** | Inline Edit | `kokonut/ai-inline-edit` | Phase 7 | Word-level inline diff editor when selecting text/elements in the live preview. |

#### AI Components — LATER (Phase 8, After Pipeline v2 Emits Real Events)
| ID | Kokonut Component | Registry Slug | Target Integration |
|---|---|---|---|
| **AI-22** | Agent Lanes | `kokonut/ai-agent-lanes` | Pipeline v2 sub-agent contract lanes (Phase 8 core contract). |
| **AI-21** | Conversation Branches | `kokonut/ai-branches` | Fork/switch branches anchored to atomic green checkpoints. |
| **AI-17** | Inline Citations | `kokonut/ai-citations` | Clickable inline source markers for web-grounded turns. |
| **AI-26** | Memory | `kokonut/ai-memory` | Editable project memory (brand, palette, tone, locked constraints). |
| **AI-06** | Tool Approval | `kokonut/ai-tool-approval` | Hold-to-confirm approval gate for risky or destructive actions. |
| **AI-13** | Code Run | `kokonut/ai-code-run` | Streaming dev-server / terminal output card for `local-process` stacks (e.g., Bun full-stack). |
| **AI-25** | Redact | `kokonut/ai-redact` | Pre-send secret/PII redaction preview before cloud provider calls. |
| **AI-05** | Voice | `kokonut/ai-voice` | Optional push-to-talk prompt dictation in composer. |
| **AI-27** | Autocomplete | `kokonut/ai-autocomplete` | Optional inline prompt/path completion in composer. |

#### AI Components — SKIP (Remain in Generated-Sites Library Only)
`AI-08 Checkout` (`kokonut/ai-checkout`), `AI-10 Send` (`kokonut/ai-send`), `AI-11 Schedule` (`kokonut/ai-schedule`), `AI-14 Order Status` (`kokonut/ai-order-status`), `AI-15 Handoff` (`kokonut/ai-handoff`), `AI-20 Token Alternatives` (`kokonut/ai-token-alternatives`).

#### Supporting Components (Other Kokonut Categories)
| ID | Kokonut Component | Registry Slug | Target Phase | Role in WebForge Workspace |
|---|---|---|---|---|
| **FB-02** | Inline Alert | `kokonut/inline-alert` | Phase 6 | Single actionable alert per failed turn: lists failed checks, one primary Retry, secondary recovery actions, turns green when resolved. |
| **FB-01** | Promise Toast | `kokonut/promise-toast` | Phase 3 | Async lifecycle toasts (pending → success/error) with **8-second Undo** for instant file reverts & checkpoint restores, plus Retry for transient failures. |
| **FB-03** | Save Status | `kokonut/save-status` | Phase 7 | Quiet unboxed save-state indicator beside project title (`Saved`, `Saving…`, `Unsaved`). |
| **FB-04** | Empty State | `kokonut/empty-state` | Phase 7 | Structured empty workspace panel with 3–4 clickable starter suggestion chips derived from project brief. |
| **FB-05** | Helpful Rating | `kokonut/helpful-rating` | Phase 2 | Quiet per-turn thumbs up/down feedback row on completed turns (persisted locally for future evals). |
| **NV-05** | Command Palette | `kokonut/action-search-bar` | Phase 7 | Keyboard-first `Ctrl+K` / `Cmd+K` palette for workspace, checkpoint, file, mode, and model actions. |
| **NV-09** | Status Island | `kokonut/status-island` | Phase 3 | Compact top-bar pill showing background build progress (`Working · 1m 12s · 6.4 tok/s`) when user switches tabs or collapses chat. |
| **NV-02** | Tool Dock | `kokonut/toolbar` | Phase 7 | Unified preview toolbar: select element, device size (`Desktop / Tablet / Mobile`), refresh, open in new tab. |
| **BT-13** | Undo Button | `kokonut/undo-button` | Phase 4 | Instant revert/restore button paired with 8-second Undo Promise Toast (confirmed user preference). |
| **BT-05** | Hold Button | `kokonut/hold-button` | Phase 8 | Reserved for Phase 8 high-risk actions (e.g., `Tool Approval`, permanent workspace reset). |
| **BT-06** | Command Button | `kokonut/command-button` | Phase 5 | Crisp keyboard shortcut keycaps (`Enter`, `Esc`, `Ctrl+K`) on Send, Stop, and command items. |
| **IN-01** | File Upload | `kokonut/file-upload` | Phase 5 | Drag/drop & click attachment queue integrated into composer `+` menu and `AI-12`. |

---

## 4. Event View-Model & Legacy Stream Adapter Specification

The workspace UI renders **exclusively** from this normalized store. Neither v1 DOM strings nor raw model chunks may leak into UI components.

### 4.1 Core Data Types

```ts
export type TurnMode = 'build' | 'plan' | 'fix';

export type TurnStatus =
  | 'queued'
  | 'thinking'
  | 'working'
  | 'done'
  | 'failed'
  | 'stopped';

export interface TurnModelInfo {
  id: string;              // e.g. "qwen2.5-coder:7b" or "anthropic/claude-sonnet-4"
  provider: string;        // e.g. "lmstudio", "ollama", "openrouter"
  effort?: 'auto' | 'off' | 'low' | 'medium' | 'high' | 'xhigh';
}

export interface Turn {
  id: string;
  projectId: string;
  mode: TurnMode;
  model: TurnModelInfo;
  startedAt: number;
  endedAt: number | null;
  status: TurnStatus;
  attempts: Attempt[];     // Retries append a new Attempt to the SAME Turn (never stack duplicate turns)
  rating?: 'up' | 'down' | null;
}

export interface Attempt {
  index: number;           // 1-based attempt index
  startedAt: number;
  endedAt: number | null;
  status: Exclude<TurnStatus, 'queued'>;
  events: ChatEvent[];
}
```

### 4.2 Normalized Event Union (11 Event Types)

```ts
export type ChatEvent =
  | {
      type: 'user_message';
      id: string;
      ts: number;
      text: string;
      attachments?: Array<{ id: string; name: string; kind: 'image' | 'file'; status: 'reading' | 'ready' | 'error'; thumbUrl?: string }>;
      pinnedPaths?: string[];
    }
  | {
      type: 'brief';
      id: string;
      ts: number;
      title: string;
      appType: string;
      brand?: string;
      library?: string;
      freedomLevel?: string;
      rawText: string;     // Shown only on expand
    }
  | {
      type: 'thinking';
      id: string;
      ts: number;
      summary: string;     // 1-line distilled summary (never raw dump)
      charCount: number;
      estTokens: number;
      durationMs: number;
      active: boolean;
      rawRef: string;      // Reference key into bounded ReasoningStore (virtualized on demand)
    }
  | {
      type: 'step';
      id: string;
      ts: number;
      label: string;       // Complete, human-readable label ONLY (never partial path fragments)
      kind: 'plan' | 'assemble' | 'fill' | 'write' | 'gate' | 'repair' | 'verify' | 'commit' | 'search';
      status: 'running' | 'done' | 'failed' | 'skipped';
      durationMs?: number;
      detail?: string;
    }
  | {
      type: 'tool_call';
      id: string;
      ts: number;
      name: string;
      summary: string;
      status: 'running' | 'done' | 'failed';
      durationMs?: number;
    }
  | {
      type: 'file_edit';
      id: string;
      ts: number;
      path: string;
      status: 'streaming' | 'proposed' | 'accepted' | 'rejected' | 'reverted';
      added: number;
      removed: number;
      hunks: Array<{ header: string; lines: Array<{ kind: 'ctx' | 'add' | 'del'; oldNo?: number; newNo?: number; text: string }> }>;
      beforeContent?: string;
      afterContent?: string;
    }
  | {
      type: 'sub_agent';
      id: string;
      ts: number;
      role: string;
      status: 'queued' | 'running' | 'done' | 'failed';
      targetPaths?: string[];
      durationMs?: number;
    }
  | {
      type: 'web_source';
      id: string;
      ts: number;
      title: string;
      url: string;
      snippet?: string;
      engine?: string;
    }
  | {
      type: 'error';
      id: string;
      ts: number;
      code: ErrorCode;
      humanMessage: string;
      diagnostics: Array<{ file?: string; line?: number; code?: string; message: string }>; // Stack frames stripped
      recoverable: boolean;
      actions: Array<{ id: 'retry' | 'stronger_model' | 'restore_green' | 'connect_provider' | 'copy_diagnostics' | 'open_inspector'; label: string; primary?: boolean }>;
    }
  | {
      type: 'checkpoint';
      id: string;
      ts: number;
      checkpointId: string;
      label: string;
      restorable: boolean;
    }
  | {
      type: 'usage';
      id: string;
      ts: number;
      inTok: number;
      outTok: number;
      tps: number;         // Real sliding-window tokens/sec (0 until >= 2 samples)
      ctxUsed: number;
      ctxMax: number;
      breakdown?: { system: number; files: number; history: number; prompt: number; images: number };
    };
```

### 4.3 v1 Stream Adapter Contracts (No Pipeline Changes Required)
1. **Mode Mapping:** `BUILD → build`, `EDIT → build`, `PLAN → plan`, `DEBUG → fix`, `DISCUSS → plan` (when advisory) or `build`. Always captures the exact active `provider.model` and `provider.type`.
2. **Zero Partial-Path Steps:** The adapter buffers the active file header until a **newline `\n` or closing `>`** terminates the header (`### FILE: src/App.jsx\n` or `<wf-write path="src/App.jsx">`). It **never** emits `step` or `file_edit` events for incomplete prefixes (`src`, `src/App`).
3. **Honest Throughput (`tps`):** Tracks `(timestamp, deltaTokens)` over a rolling 3-second window so slow local models (~6 tok/s) show smooth, truthful tokens/second with zero fake progress percentages.
4. **Attempt Folding & Error Deduplication:** Clicking **Retry** on a failed turn opens `Attempt N+1` inside the *existing* `Turn` record (`turn.status = 'working'`). Prior failed attempt errors collapse into the turn's Details/Inspector history; the default timeline view displays **at most one active `Inline Alert`** (only if the latest attempt failed) and **zero stale error cards** above a live retry.
5. **Reasoning Isolation:** Incoming `<think>` / `onReasoning` chunks append to a bounded `ReasoningStore` keyed by `rawRef` (capped at 131,072 chars with truncation marker) and emit throttled `thinking` summary updates (`<= 4 Hz`), never inserting raw reasoning text into the main timeline DOM.
6. **Brief Detection:** If a user message exceeds 4 lines AND contains structured spec markers (`Brand:`, `Palette:`, `Target Audience:`, `## `, or Prompt Studio metadata), the adapter emits a `brief` event (extracting type, brand, library, freedom level) rather than a raw wall-of-text bubble.

---

## 5. Unified State Machine

```text
                    ┌──────────┐
        enqueue ───►│  Queued  │ (in Message Queue above composer)
                    └────┬─────┘
                         │ dispatch
                         ▼
                    ┌──────────┐
         start ────►│ Thinking │◄────────────────────┐
                    └────┬─────┘                     │ retry (Attempt N+1
                         │ first tool / file / step  │ on SAME Turn)
                         ▼                           │
                    ┌──────────┐                     │
                    │ Working  │──── user Stop ──► ┌─┴───────┐
                    └──┬────┬──┘                   │ Stopped │ (1 line: Resume / Retry)
                       │    │                      └─────────┘
        all gates ok ──┘    └── error / abort
             │                      │
             ▼                      ▼
        ┌──────────┐          ┌──────────┐
        │   Done   │          │  Failed  │ (1 Inline Alert; 1 Retry button)
        └──────────┘          └──────────┘
```

### Canonical Status Rules
- **Single Vocabulary:** Every surface (turn header, Status Island, Inspector, screen-reader `aria-live="polite"` region) uses ONLY: **`Queued`**, **`Thinking`**, **`Working`**, **`Done`**, **`Failed`**, **`Stopped`**. Legacy strings (`DEBUG`, `Live`, `Ready`, `Build interrupted`, `App ready`) are retired from workspace UI chrome.
- **Single Active Animation Budget:** While `status` is `Thinking` or `Working`, **at most one** subtle animated element runs per turn (the `Thinking` shimmer OR the single active step indicator—never simultaneous pulsing dots, spinning icons, and shimmering headers). When `Done`, `Failed`, or `Stopped`, active animations drop to **zero**.

---

## 6. Error Taxonomy & Actionable Recovery

Every error shown in the workspace passes through a deterministic classifier (`classifyChatError`) before rendering. Raw stack frames (`at fn (file:line:col)`) and raw internal parser jargon are **never** shown in the default card.

| Error Code | Trigger Example (v1 / v2) | Plain-Language Human Message | Recoverable | Inline Alert Actions (Max 1 Primary) |
|---|---|---|---|---|
| `NO_PROVIDER_KEY` | Missing API key for cloud provider | `"Add an API key for <Provider> to run builds."` | Yes | Renders **Connect Card (`AI-09`)** inline; resumes turn after save. |
| `LOCAL_RUNTIME_OFFLINE` | `ECONNREFUSED` / fetch fail to LM Studio, Ollama, Strata | `"Cannot reach <Runtime> at <URL>. Start the local server and try again."` | Yes | Renders **Connect Card (`AI-09`)** with endpoint test + resume. |
| `NO_FILE_BLOCKS` | `"Model response did not contain complete ### FILE: or <wf-write> blocks."` | `"The model replied with notes instead of complete code files. Retry or switch to a stronger coding model."` | Yes | **Retry** (Primary), `Try stronger model`, `Copy diagnostics` |
| `TRUNCATED_OUTPUT` | Hit `max_tokens` mid-file | `"The response stopped before finishing <file>. Increase output tokens or retry."` | Yes | **Retry** (Primary), `Copy diagnostics` |
| `COMPILE_GATE_FAILED` | Offline `esbuild` syntax/import error after bounded repair | `"Build did not compile cleanly (<N> issue(s) in <file>). Your last working preview is untouched."` | Yes | **Retry** (Primary), `Restore last green`, `Inspect details`, `Copy diagnostics` |
| `QA_GATE_FAILED` | Contrast `< 4.5:1`, `375px` overflow, runtime crash | `"Preview checks failed (<summary>). Rolled back to your last working version."` | Yes | **Retry** (Primary), `Restore last green`, `Copy diagnostics` |
| `STAGE_TIMEOUT` | Wall-clock or idle stream stall | `"The model stopped responding after <Ns>. Local models may need a smaller prompt or shorter thinking budget."` | Yes | **Retry** (Primary), `Compact context`, `Copy diagnostics` |
| `THINKING_BUDGET_EXCEEDED` | Model spent entire budget in `<think>` with 0 code | `"The model spent its budget thinking without writing code. Try lowering thinking effort or retrying."` | Yes | **Retry with lower effort** (Primary), `Copy diagnostics` |
| `CONTEXT_OVERFLOW` | HTTP 400 context length exceeded | `"This conversation exceeds <Model>'s context window (<used>/<max>). Compact history to continue."` | Yes | **Compact & retry** (Primary), `Copy diagnostics` |
| `RATE_LIMITED` | HTTP 429 | `"<Provider> rate limit reached. Wait a moment and retry, or switch models."` | Yes | **Retry** (Primary), `Switch model` |
| `INTERNAL_ERROR` | Unexpected client/runtime exception | `"Something went wrong while running this turn. Your previous files are safe."` | Yes | **Retry** (Primary), `Copy diagnostics` |

---

## 7. Anatomy & Visual Design Grammar

### 7.1 Typography, Spacing & Token Alignment
All workspace chat components consume WebForge's existing dual-theme tokens (`css/app.css` `:root` / `[data-theme="dark"]` & `[data-theme="light"]`) plus scoped `--chat-*` aliases added in Phase 1:
- **Spatial Grid:** `8px` base unit (`4 / 8 / 12 / 16 / 24px` increments; `16px` horizontal pane padding; `24px` vertical separation between turns).
- **Type Scale & Weights:**
  - `20px` (600) — Empty-state title
  - `16px` (600) — Inspector / Modal section titles
  - `14px` (400, line-height `1.6`) — Assistant prose & user message body
  - `13px` (500) — Turn controls, file paths, Brief card fields, buttons
  - `12px` (400 / 500) — Unboxed metadata (`Mode · Model · Elapsed · tok/s`) with `·` separators and `tabular-nums`
  - **Weights restricted strictly to `400`, `500`, `600`.** No all-caps shouting labels; no thick left accent bars (`border-l-4`); no nested bordered cards inside bordered cards; no static pill enclosures on passive metadata.
- **Motion:** `150–250ms cubic-bezier(0.16, 1, 0.3, 1)` on `transform` and `opacity` only. Complete `@media (prefers-reduced-motion: reduce)` disablement.

### 7.2 Fixed Surface Anatomy

1. **User Message / Brief Card:**
   - Standard prompt: Right-aligned subtle surface container (`max-width: 86%`), clamped to **4 lines** with an inline `"Show more"` / `"Show less"` toggle.
   - Structured spec (`brief` event): Compact hairline card showing **Brief** header + single-line unboxed metadata (`App Type · Brand · Library · Freedom`) + `"Expand brief"` toggle.
2. **Assistant Turn (Unboxed, Fixed Block Order):**
   - **Header:** Compact WebForge avatar + `"WebForge"` + unboxed inline metadata: `Build · qwen2.5-coder:7b · 1m 42s · 6.2 tok/s` (tabular numerals; mode always visible).
   - **Block 1 — Thinking (Collapsed by default):** Single row (`Thought for 18s · 1-line summary · Details`). Clicking `Details` opens the virtualized reasoning viewer (with search + Copy) inline or in the docked `Inspector` tab.
   - **Block 2 — Steps (`AI-03`):** Live complete-only steps with per-step elapsed ms while `Working`; collapses into one summary line on `Done` (`Built in 2m 14s · 4 files · Checkpoint saved`).
   - **Block 3 — Tool Calls (`AI-07`):** Live rows with real `durationMs` (e.g., Web search, Compile gate, QA probe); folds into one line on `Done` (`3 checks passed · 410ms`).
   - **Block 4 — Diff Review (`AI-18`):** Per-file rows (`src/App.jsx +42 -8`) with expand-to-hunk diff, link to Code/Diff tab, and instant per-file **Accept / Reject / Undo** (triggers 8-second Undo Promise Toast).
   - **Block 5 — Summary or Single Inline Alert:** Streaming-safe markdown prose (with filename + Copy on code blocks) when `Done`, OR exactly one **Inline Alert (`FB-02`)** when `Failed`, OR one-line `Stopped · Resume / Retry` when `Stopped`.
   - **Block 6 — Quiet Footer Actions:** Checkpoint restore chip (instant restore + 8s Undo Toast), `Open Inspector`, and quiet `Helpful Rating` (`FB-05`).
3. **Composer (Max 6 Visible Footer Controls):**
   - Above box: **Message Queue (`AI-24`)** (visible only when queued items exist) + selected element/attachment strip (`AI-12`).
   - Inside box: Auto-grow textarea (`1–8 lines`, `/` command palette trigger for `/plan`, `/fix`, `/library`, `/skill`, `/clear`, `/checkpoint`).
   - Single footer row (`<= 6` controls):
     1. **`+` Menu** (Attach image/file, Pin files, UI Library, Prompt Builder)
     2. **Model + Effort Selector (`AI-19`)**
     3. **`Build | Plan` Segmented Switch**
     4. **Skills Chip (`N`)** with unified popover synced with Settings
     5. **Context Meter (`AI-16`)** (ring + `%` + breakdown popover with **Compact** button)
     6. **Send / Stop Button (`BT-06`)** with shortcut keycap (`Enter` / `Esc`)
   - Every disabled control has an explicit tooltip explaining *why* it is disabled. When no provider/model is configured, an inline **Connect (`AI-09`)** card sits cleanly inside the dock.

---

## 8. Layout Proposals & Wireframes

### 8.1 Recommended Layout (Option A — Selected)
**Resizable Collapsible Chat Pane (`340–560px`, default `420px`) + Unobstructed Right Stage with Docked `Inspector` Tab**

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ WebForge / Orbital Cloud  Saved          [● Working · 48s · 6.4 tok/s] Export│
├────────────────────────────────────┬─────────────────────────────────────────┤
│ Chat (420px, 340–560, collapsible) │ [Preview | Code | Diff | Inspector]     │
│                                    │ [Select][Desk|Tab|Mob][Refresh][NewTab] │
│  ┌──────────────────────────────┐  ├─────────────────────────────────────────┤
│  │ Brief · SaaS · Orbital Cloud │  │                                         │
│  │ React · Strict   [Expand ▾]  │  │                                         │
│  └──────────────────────────────┘  │                                         │
│                                    │                                         │
│  WebForge · Build · qwen-7b · 48s  │         UNOBSTRUCTED LIVE PREVIEW       │
│  ▸ Thought for 12s · Planning...   │                                         │
│  ✓ Verified 6 slots · 14ms         │    (Never covered by an overlay drawer; │
│  ○ Writing src/App.jsx · 6.4 tok/s │     clicking "Open Inspector" switches  │
│  ▸ 2 tool calls · 190ms            │     right stage to docked Inspector     │
│                                    │     tab—or details expand inline in     │
│  ┌──────────────────────────────┐  │     the chat column.)                   │
│  │ Queued (1): "Add dark mode"  │  │                                         │
│  ├──────────────────────────────┤  │                                         │
│  │ Ask a follow-up or type /... │  │                                         │
│  │ [+][qwen-7b·Low][Build|Plan] │  │                                         │
│  │ [Skills 2][34%][Stop Esc]    │  │                                         │
│  └──────────────────────────────┘  │                                         │
└────────────────────────────────────┴─────────────────────────────────────────┘
```
- **Why Option A Wins:** Preserves maximum horizontal area (`~1020px` on a `1440px` desktop) for the live preview while guaranteeing zero preview occlusion. Routine inspection (steps, diffs, short reasoning summary) happens inline without losing visual context of the app; deep inspection (51k-char virtualized reasoning search, full clean diagnostics, multi-attempt history) opens cleanly in the docked `Inspector` tab on demand.

### 8.2 Alternative Layout (Option B — Evaluated & Not Chosen)
**Three-Column Workspace (Chat `360px` + Persistent Middle Inspector `320px` + Preview `760px`)**

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ WebForge / Orbital Cloud  Saved                                       Export │
├───────────────────────┬──────────────────────┬───────────────────────────────┤
│ Chat (360px)          │ Inspector (320px)    │ Preview (760px)               │
│ • Brief card          │ • Steps & timings    │                               │
│ • Assistant summary   │ • 51k Reasoning      │  (Squeezed to tablet width    │
│ • Inline Alert        │ • Diagnostics        │   on 1280–1440px laptops!)    │
│ • Composer            │ • Diff hunks         │                               │
└───────────────────────┴──────────────────────┴───────────────────────────────┘
```
- **Trade-Off Analysis:** Option B keeps deep logs permanently visible side-by-side with the preview, which benefits ultra-wide (`>= 1920px`) monitors, but on standard `1280–1440px` laptops it squeezes the preview to `<= 760px` (triggering tablet breakpoints unexpectedly) and creates visual noise during normal building. Option A delivers the same non-occluding access while keeping the preview full desktop width.

### 8.3 Responsive Breakpoints (Phase 7)
- **`>= 900px` (Desktop):** Two-pane split (`Chat` resizable `340–560px` + `Stage`), collapsible chat toggle in toolbar, width & collapsed state remembered in `STORAGE_KEYS.LAYOUT`.
- **`700px–899px` (Compact Tablet):** Chat clamps to `340px` or toggles cleanly between `Chat` and `Stage` segmented tabs with zero horizontal overflow.
- **`< 700px` (Mobile):** Single-pane segmented view (`Chat | Preview | Code | Inspector`) with sticky composer height capped cleanly and `>= 44px` touch targets.

---

## 9. Acceptance Criteria & `/dev/chat` Verification Matrix

### 9.1 Global Definition of Done
1. **Zero Prototype Artifacts in Default View:** No raw stack traces, no raw reasoning dumps, no fake percentages (`33%`, `50%`), no partial-path step fragments (`Writing src`, `Writing src/App`).
2. **Error Hygiene:** A failed turn renders **exactly one** `Inline Alert`, **Retry** appears **once**, and retrying folds into `attempts[]` on the same turn without leaving a stale error card above a live run.
3. **Readability & Transparency:** Long user messages collapse to `<= 4` lines; structured specs render as a Brief card; every assistant turn displays `Mode`, `Model`, and `Elapsed` time (plus live `tok/s` while running).
4. **Performance Budget:** Streaming `50,000+` characters of reasoning/output produces **zero main-thread frames `> 50ms`** (batched updates + virtualized reasoning/history).
5. **Accessibility & Keyboard:** Full keyboard operation for send (`Enter`), stop (`Esc`), queue navigation, opening/closing details, restoring checkpoints, and `Ctrl+K`; polite `aria-live` status updates; WCAG AA contrast `>= 4.5:1` across both Dark and Light themes.
6. **Motion & Restraint:** `prefers-reduced-motion` fully honored; at most **one** running animation per active turn; composer footer has `<= 6` visible controls.
7. **Zero Pipeline Regression:** Generation behavior, existing `localStorage` keys (`wf_provider`, `wf_projects`, `wf_vfs_*`, `wf_chat_*`, `wf_skills`, `wf_checkpoints_*`), and all existing `node --test` suites remain 100% intact.

### 9.2 Phase-by-Phase Acceptance Gates (Phases 1–9)
- **Phase 1 (Foundation & `/dev/chat` Gallery):** Normalized event store + v1 stream adapter unit-tested (proving zero partial-path steps, attempt folding, `tok/s` math); `--chat-*` dark/light tokens; Kokonut vendor specs + `THIRD_PARTY_NOTICES`; `/dev/chat` route renders all **8 mandatory fixtures** (`empty`, `long-brief`, `working-local-6tps`, `3-attempts-with-errors`, `20-file-diff`, `51k-char-reasoning`, `sub-agents`, `offline-model`) switchable across Dark/Light and `360 / 420 / 560px` widths.
- **Phase 2 (Messages & Turns):** User message 4-line clamp + Brief card, unboxed assistant turn, streaming-safe markdown + code block copy, Thinking shimmer, collapsed reasoning with virtualized Details viewer, folded attempts, error deduplication. Verified in `/dev/chat` + live workspace.
- **Phase 3 (Progress & Activity):** Complete-only `State Loading` steps, folded `Tool Calls` rows, honest `elapsed` + `tok/s`, Stop flow, top-bar `Status Island`, `Promise Toast`. Overlay drawer retired.
- **Phase 4 (File Edits):** Inline `Diff Review` per file with expandable hunks + instant Accept/Reject/Undo + 8s Undo Toast, Code/Diff tab links, checkpoint restore chip replacing legacy Revert chips.
- **Phase 5 (Composer):** `Input Selector` base, `Model + Effort` selector, `Context Meter` with breakdown & Compact action, `Message Queue`, `/` commands, `Attachment` reading state, `Command Button` keycaps, single-source-of-truth `Skills` chip/popover (`<= 6` visible footer controls). Unlabeled icons & spinner ring removed.
- **Phase 6 (Errors & Recovery):** Actionable `Inline Alert` for every error taxonomy code, `Connect` card for missing/offline providers with auto-resume, stack-free `Copy diagnostics`.
- **Phase 7 (Workspace Shell):** Preview `Tool Dock`, `Inline Edit` word-level diff, `Save Status`, `Ctrl+K` `Command Palette`, `Empty State` + brief starters, collapsible `340–560px` chat pane, `<900px` & `<700px` responsive verification.
- **Phase 8 (Advanced Agent UX):** `Agent Lanes`, `Branches` tied to checkpoints, `Inline Citations`, `Project Memory`, `Tool Approval` (Hold Button), `Code Run`, `Redact` (plus optional `Voice` / `Autocomplete`).
- **Phase 9 (Polish & QA):** Motion timing audit (`150–250ms`), WCAG AA & keyboard-only walkthrough, 50k-char streaming performance profiling (`<= 50ms` frames), Dark + Light visual regression captures, and final side-by-side sign-off against all 8 prototype defects.
