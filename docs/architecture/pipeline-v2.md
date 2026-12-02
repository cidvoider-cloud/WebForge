# WebForge v2 — Codebase Audit & Stack-Agnostic Generation Pipeline Architecture

**Phase:** 1 — Audit + Architecture Plan (Docs Only)  
**Status:** Proposed — awaiting user approval (`go`) before Phase 2 implementation  
**Companion Research:** `/docs/research/pipeline-research.md` (Phase 0)

---

## 1. Codebase Audit: Hypotheses `H1–H8` & Recorded Failure Evidence

Every claim below was verified directly against the current repository files on `2026-11-25`.

### 1.1 Hypothesis Verification Matrix

| ID | Hypothesis | Verdict | Exact Codebase Evidence |
| :--- | :--- | :--- | :--- |
| **H1** | Copy-verbatim is a task weak models fail at | **CONFIRMED** (partial v1 mitigation only) | `js/modules/section-swap.mjs:127-132` (`AI_FREEDOM_LEVELS[0]` instructs *"You MUST copy-paste the selected UI components and preset structure verbatim"*); `js/modules/section-swap.mjs:395-418` (`formatSlotSelectionsForPrompt` pastes up to `1900` chars/slot of raw `.tsx` into the prompt); `js/modules/section-swap.mjs:452-468` (`buildSectionSwapPrompt` pastes up to `2600` chars of `.tsx`); `js/modules/ui-library.mjs:1021-1044` (`fetchRemoteAiMatches`) & `js/modules/studio.mjs:3220-3223` inject up to `2 × 2200` chars of raw `.tsx` from `/api/catalogs/:id/ai-match` into `systemPrompt`. While `js/modules/component-injector.mjs` added verbatim VFS file injection for *explicitly attached/swapped* components, fresh builds and Prompt Builder flows still ask models to author full JSX/TSX instead of emitting compact typed slot payloads. |
| **H2** | Nothing validates a file before it is saved | **CONFIRMED** | `js/modules/studio.mjs:3555-3557` calls `parseStreamedVFS` → `Object.assign(this.VFS, updatedVFS)` → `this._saveVFS()` **on every streamed chunk** with zero parse, import, or stack-boundary check. At turn end (`js/modules/studio.mjs:3654-3700`), `this._saveVFS()` and `createCheckpoint(...)` persist to `localStorage` *before* `this.preview.update(this.VFS)` (line `3741`) or `collectStaticProjectIssues` (line `3832`, 1.5s later) execute. Broken files are saved as both the live project and a checkpoint. |
| **H3** | Preview compiler (`babel-standalone` from CDN) has no TS support and needs network | **PARTIALLY CONFIRMED** (structural flaw remains) | `@babel/standalone@7.26.10` is now vendored at `vendor/preview-kit/babel.min.js` (`js/modules/ui-library-schema.mjs:46-56`) and `js/modules/preview.mjs:580-587` passes the `typescript` preset. **However:** (1) standalone/new-tab previews (`js/modules/preview.mjs:435-454`) still load `unpkg.com`, `cdnjs.cloudflare.com`, and `cdn.jsdelivr.net`; (2) Babel compiles *only inside the iframe after save*—there is **no shared offline pre-commit compiler** (`collectStaticProjectIssues` in `js/modules/context-budget.mjs:152-207` only runs a regex import scan); (3) Babel error messages dump raw stack frames (`preview.mjs:590`) and do not normalize diagnostics. |
| **H4** | Repair loop is unbounded, blind, and does not detect non-convergence | **PARTIALLY CONFIRMED** (capped at 2 in v1, still blind) | `js/modules/component-injector.mjs:12,375-402` caps automatic retries at `MAX_AUTO_FIX_ATTEMPTS = 2` (resetting to `0` on manual click at `studio.mjs:3892`). **Still broken:** (1) `preview.mjs:217-229` (`getDebugContext`) forwards raw `err.stack` (40+ lines of Babel/sandbox frames) + 14 raw console lines verbatim into the prompt (`studio.mjs:3912-3923`); (2) `context-budget.mjs:84-122` sends full files instead of tight excerpts around the error line; (3) **zero deterministic autofixers** run before calling the model; (4) **zero error-signature hashing or `doom_loop` / non-convergence detection**; (5) no escalating ladder (autofix → targeted patch → single-section regenerate → fallback to library/last green checkpoint). |
| **H5** | Parallel agents share no contract | **CONFIRMED** | `js/modules/sub-agents.mjs:66-117` passes only a prose string (`sharedContract`) to 3 concurrent `provider.generate()` calls. At `sub-agents.mjs:233,277`, `Object.assign(mergedFiles, res.value.files)` blindly merges *any* path any agent outputs—zero file-ownership enforcement (`design-agent` can emit `script.js` or `index.html`), zero one-stack enforcement (HTML + React files can coexist), zero export-symbol verification between `ShowcaseSections.jsx` and `App.jsx`, and `studio.mjs:3488-3491` writes merged files straight into `this.VFS` with no merge gate. |
| **H6** | Web grounding is injected into blueprint builds | **CONFIRMED** (leaks when enabled) | Although `webSearch` now defaults `false` (`studio.mjs:225`) and skips `hasComponentAttachments || isSectionSwap` (`studio.mjs:3339-3347`), **when enabled on a Prompt Builder / blueprint build**, `shouldAutoRunWebSearch` (`js/modules/web-search.mjs:70-121`) does not detect blueprint prompts and matches `factualNeedPattern` (`pricing`, `plans`, `company`, `product`, `benchmark`, `model`) or `hasProperNounEntity` (line `119`, e.g., `"Kinetix Cloud"`). Results prepend directly onto `userTextPrompt` (`studio.mjs:3367`) and are copied into *all* parallel sub-agents (`sub-agents.mjs:129`). |
| **H7** | Nothing checks library fidelity or contrast | **CONFIRMED** | `context-budget.mjs:152-207` only validates entry presence and regex-matched relative imports. `preview.mjs:662-669,809-834` only runs `hasVisibleRootContent()`. There are **zero checks** for library component DOM markers, semantic token usage, computed text/background WCAG contrast (`>= 4.5:1`), or mobile `375px` horizontal overflow (`scrollWidth <= clientWidth`). |
| **H8** | Aborts and timeouts have no cause and no recovery | **CONFIRMED** | `js/modules/providers.mjs:1608-1616,1775-1781` calls bare `controller.abort()` with no typed cause (producing browser `"signal is aborted without reason"`). `AIProvider.generate` and `_readStream` (`providers.mjs:1605-1773`) have **zero per-stage wall-clock timeout and zero idle-stream watchdog**. In `studio.mjs:3748-3795`, `catch (e)` **never rolls back** partial edits already written into `this.VFS` and `localStorage` during streaming (`studio.mjs:3555-3557`). |

### 1.2 Additional Root Causes Confirmed From Attached Project 6 Screenshots

Four additional concrete defects were identified directly from the Project 6 screenshots (`540.7s–555.2s`, `DEBUG`, `51,841 chars` Reasoning Trace, `Writing src` / `Writing src/App` / `Writing src/App.jsx`, `Model response did not contain complete ### FILE: or <wf-write> blocks`):

1. **`DEBUG` Mode Hijack on Fresh Builds (`js/modules/context-budget.mjs:55-64`):** `classifyRequestMode` tests `if (activeErrors.length || /\b(error|bug|broken|fix|not working|crash|compile|babel|runtime)\b/i.test(message)) return 'DEBUG';` *before* checking `!hasUserAskedBefore`. Any fresh build prompt containing `"error"`, `"fix"`, or `"bug"` (or a stale error banner) is forced into `DEBUG` mode (`"Fix the root cause using the smallest targeted patch"`), contradicting the build prompt and sending the model into a reasoning loop.
2. **Unbounded Reasoning-Trace Starvation (`js/modules/providers.mjs:1520-1603,1737-1773`):** `buildChatRequest` has no thinking/reasoning budget controls (`reasoning_effort`, `thinking.budget_tokens`, `enable_thinking`), and `_readStream` places no cap on reasoning trace length or duration. Weak/reasoning local models spend 50,000+ chars reasoning until hitting `max_tokens` or aborting before emitting file blocks.
3. **Progressive Partial-Filename Step Spam (`js/modules/stream-parser.mjs:310-325` + `js/modules/studio.mjs:3561-3577`):** `detectActiveWritingFile` matches the incomplete trailing line while streaming (`### FILE: src` → `### FILE: src/App` → `### FILE: src/App.jsx`), and `studio.mjs:3567` logs each prefix as a distinct permanent step.
4. **Zero Model/Config Attribution & Fixed `32768` Context Default (`js/modules/agent-activity.mjs:45-84`, `js/modules/providers.mjs:922,1421,1463`):** Activity turns do not record `providerId`, `modelId`, `temperature`, `maxTokens`, `contextBudget`, `thinkingBudget`, or `abortCause`. Meanwhile, `providers.mjs` hardcodes `contextWindow = 32768` whenever a model endpoint omits `context_length` (common on Ollama/Strata), instead of defaulting to provider-reported context → `auto` + presets/custom override.

### 1.3 Current v1 Pipeline Map (What Exists Today)

```
User Input / PromptBuilder / SectionSwap
   │
   ▼
studio.mjs:sendChatMessage()  [5,676-line god controller]
   ├─ context-budget.mjs:classifyRequestMode()    [brittle regex → misroutes to DEBUG]
   ├─ ui-library.mjs:applyLibraryToVfs()          [writes ui.jsx + ui-tokens.css directly to VFS]
   ├─ component-injector.mjs:injectLibrary...()   [writes attached components directly to VFS]
   ├─ web-search.mjs:shouldAutoRunWebSearch()     [leaks into blueprint builds if enabled]
   ├─ sub-agents.mjs:runSubAgents()               [prose contract, blind Object.assign merge]
   ├─ providers.mjs:generate()                    [no timeout, no thinking budget, bare abort()]
   │     └─ onChunk → parseStreamedVFS() → Object.assign(this.VFS) → _saveVFS()  [UNVALIDATED SAVE!]
   ├─ stream-parser.mjs:reconcileUpdatedVfs()     [post-hoc starter cleanup]
   ├─ _saveVFS() + checkpoints.mjs:createCheckpoint()  [SAVES BEFORE COMPILE/PREVIEW!]
   ├─ preview.mjs:update()                        [iframe Babel transform + Blank-Screen Guard]
   └─ _schedulePostGenVerify() [1.5s timer]
         └─ triggerAutoFix() → raw stack trace + full files → loops back to sendChatMessage()
```

---

## 2. WebForge v2 Architecture — Stack-Agnostic Core + Stack Profile Plugins

### 2.1 Hard Architectural Boundary (`core/` vs `stacks/<id>/` vs `storage/`)

```
core/                           # 100% STACK-AGNOSTIC (CI-enforced forbidden-term guard)
  types.mjs                     # Normalized diagnostic, stage, plan, slot, checkpoint, log schemas
  diagnostics.mjs               # Diagnostic normalization, signature hashing, excerpt extraction
  model-profiles.mjs            # low | medium | high profiles, thinking & context budget resolution
  session-log.mjs               # Append-only JSONL event writer, shadow compaction projections
  checkpoint-store.mjs          # Atomic candidate buffer + last-green-checkpoint invariant (R4)
  stage-runner.mjs              # Explicit state machine (Plan → Assemble → Fill → Gate → Repair → Verify → Commit)
  watchdog.mjs                  # Per-stage wall-clock + idle-stream timeout & typed AbortCause
  gate-runner.mjs               # Runs active StackProfile.gate + one-stack + file-lock checks (R2)
  repair-ladder.mjs             # 4-level bounded repair + doom_loop & non-convergence detector (R3)
  qa-runner.mjs                 # Stack-agnostic QA contract runner (DOM markers, contrast, overflow, tokens) (R7)
  sub-agent-coordinator.mjs     # Written file-ownership contract, filtered context, merge gate (R5)
  observability.mjs             # Per-turn metrics, stage timings, clean "Copy Diagnostics" exporter (R9)
  pipeline-v2.mjs               # Top-level v2 orchestrator behind feature flag `pipelineV2`

storage/                        # Plugged into core/ via StorageAdapter interface ONLY
  adapter.mjs                   # StorageAdapter contract (sessionLog, checkpoints, projects, blobs)
  disk-adapter.mjs              # Disk-first via tools/serve.mjs (/api/v2/storage/*) → .webforge-data/
  indexeddb-adapter.mjs         # Browser IndexedDB fallback for static/offline mode
  migration.mjs                 # Non-destructive migration from v1 localStorage keys

stacks/                         # ALL stack-specific code lives here — zero core/ edits to add a stack
  registry.mjs                  # Profile loader, detect(project), compatibility filtering
  conformance.mjs               # Reusable conformance test harness every Stack Profile MUST pass
  react-sandbox/                # Phase 2–3: Offline React + TS/JSX via esbuild (native + wasm fallback)
    profile.mjs                 # Implements full StackProfile interface
    compiler.mjs                # Shared esbuild transform (exact same options for gate & preview)
    autofixers.mjs              # Deterministic code-keyed autofixers (TS casts, comments, exports, CSS)
    library-adapter.mjs         # Maps verified React library components + slot schemas + theme presets
    preview-driver.mjs          # Offline iframe preview + console capture + DOM QA probe hook
    prompt-pack.mjs             # Compact stack syntax rules for model stages
    export-layout.mjs           # Vite/React ZIP export layout + run instructions
    fixtures/                   # Good & bad-output conformance fixtures
  bun-fullstack/                # Phase 10 proof profile: Bun.serve + HTML/TSX + API routes (local-process)
    profile.mjs                 # Implements full StackProfile interface with ZERO core/ edits
    process-driver.mjs          # Localhost-only (127.0.0.1), random free port, health check, clean shutdown
    autofixers.mjs              # Deterministic Bun/TS autofixers
    library-adapter.mjs         # Compatible Bun/HTML/TSX library mapping
    prompt-pack.mjs             # Bun full-stack syntax rules
    export-layout.mjs           # Bun ZIP export + `bun install && bun run dev` instructions
    fixtures/                   # Conformance fixtures

docs/
  research/pipeline-research.md # Phase 0 deliverable
  architecture/pipeline-v2.md   # Phase 1 deliverable (this document)
  adding-a-stack.md             # Phase 10 guide for adding a new stack folder + conformance tests
```

#### CI Stack-Agnostic Guard (Enforced from Phase 2 Onward)
A dedicated unit/CI check (`tests/core-stack-agnostic.test.mjs`, wired into `npm run lint` and `npm run build`) scans every file under `core/` (stripping comments or checking full source) and **fails immediately** if any forbidden framework, bundler, CSS tool, or package-manager identifier appears:

- Forbidden terms list (case-insensitive word-boundary regex): `react`, `jsx`, `tsx`, `babel`, `tailwind`, `tailwindcss`, `npm`, `pnpm`, `yarn`, `vite`, `esbuild`, `sucrase`, `webpack`, `nextjs`, `next\.js`, `vue`, `svelte`, `astro`, `bun`, `deno`, `lucide`, `shadcn`, `radix`, `framer-motion`.
- **Rule:** If Phase 10 (`stacks/bun-fullstack/`) requires *any* change in `core/`, we must generalize the abstraction in `core/` (without naming Bun or any stack) and record why in `docs/adding-a-stack.md`.

---

### 2.2 Stack Profile Plugin Interface (`stacks/<id>/profile.mjs`)

Every Stack Profile exports an immutable descriptor implementing the following contract:

```ts
export interface StackProfile {
  id: string;                          // e.g. 'react-sandbox' | 'bun-fullstack'
  label: string;                       // Human-readable name
  version: string;                     // Pinned profile semver, e.g. '1.0.0'
  pinnedVersions: Record<string, string>; // Profile-owned tool/runtime pins (core pins none)

  detect(project: ProjectFiles): {
    match: boolean;
    confidence: number;                // 0..1
    reasons: string[];
  };

  scaffold(plan: BuildPlan): Promise<{
    files: Record<string, string>;     // Starter + locked runtime/library files
    deps: Record<string, string>;      // Pinned dependencies
    lockedPaths: string[];             // Read-only paths models cannot overwrite
  }>;

  runtime: {
    kind: 'browser-transform' | 'local-process' | 'static';
    engine: 'node' | 'bun' | 'deno' | 'none';
  };

  packageManager: {
    id: 'npm' | 'pnpm' | 'yarn' | 'bun' | 'none';
    installCmd: string[];              // e.g. ['bun', 'install']
    addCmd: (pkg: string) => string[]; // e.g. (p) => ['bun', 'add', p]
    removeCmd: (pkg: string) => string[];
  };

  commands: {
    dev: string[] | null;
    build: string[] | null;
    test: string[] | null;
    typecheck?: string[] | null;
  };

  gate: {
    parse(filePath: string, content: string): Promise<NormalizedDiagnostic[]>;
    resolveImports(
      filePath: string,
      content: string,
      allFiles: Record<string, string>
    ): Promise<NormalizedDiagnostic[]>;
    allowedPackages: ReadonlySet<string> | ((pkg: string) => boolean);
    fileConventions: {
      allowedExtensions: string[];     // e.g. ['.jsx', '.tsx', '.js', '.ts', '.css', '.json']
      forbiddenPaths: RegExp[];        // One-stack rule (e.g. forbid standalone index.html+script.js in SPA profile)
      entryPoints: string[];           // Required entry candidates
      oneStackCheck(files: Record<string, string>): NormalizedDiagnostic[];
    };
  };

  // Deterministic, zero-LLM autofixers keyed by NormalizedDiagnostic.code
  autofixers: Record<string, (ctx: {
    file: string;
    content: string;
    diagnostic: NormalizedDiagnostic;
    files: Record<string, string>;
  }) => { fixed: boolean; files?: Record<string, string>; content?: string; note: string }>;

  preview: {
    start(session: PreviewSessionInput): Promise<PreviewHandle>;
    stop(handle: PreviewHandle): Promise<void>;
    reload(handle: PreviewHandle, files: Record<string, string>): Promise<PreviewReloadResult>;
    health(handle: PreviewHandle): Promise<{ ok: boolean; statusText: string; url?: string }>;
    captureConsoleErrors(handle: PreviewHandle): Promise<NormalizedDiagnostic[]>;
    runDomProbe(handle: PreviewHandle, probeSpec: QaProbeSpec): Promise<QaProbeResult>;
    screenshot?(handle: PreviewHandle): Promise<string | null>; // Optional data URL
  };

  libraryAdapter: {
    isCompatible(componentManifest: LibraryComponentManifest): boolean;
    listSlotCatalog(libraryId: string): LibrarySlotDescriptor[];
    assembleFromPlan(
      plan: BuildPlan,
      slotPayloads: Record<string, unknown>,
      themePresetId: string
    ): Promise<{
      files: Record<string, string>;
      lockedPaths: string[];
      expectedMarkers: string[];       // data-wf-component IDs for Phase 7 QA
    }>;
  };

  promptPack: {
    syntaxRules: string;               // Compact (<400 tok) allowed/forbidden syntax rules
    outputFormat: string;              // Exact expected output format per stage
    slotFillRules: string;             // Strict JSON slot schema instructions
  };

  exportLayout: {
    buildZipEntries(files: Record<string, string>, meta: ProjectMeta): Record<string, string>;
    runInstructions: string;
  };
}
```

### 2.3 Normalized Diagnostic Schema (Shared Across All Stacks)

Every compiler, import checker, one-stack validator, runtime error trap, and QA probe emits this single schema:

```ts
export interface NormalizedDiagnostic {
  file: string;           // Relative project path (or '<runtime>' / '<qa>')
  line: number;           // 1-indexed line number (0 if file-level)
  col: number;            // 1-indexed column number (0 if unavailable)
  code: string;           // Stable machine code, e.g. 'SYNTAX_TS_IN_JS', 'IMPORT_NOT_FOUND', 'CONTRAST_FAIL'
  message: string;        // Clean 1-line human message — NEVER raw 40-line stack traces
  severity: 'error' | 'warning';
  excerpt: string;        // Narrow +/- 5-line code window with caret marker (max 600 chars)
  source?: 'gate' | 'preview' | 'qa' | 'merge';
}
```

- **Diagnostic Signature:** `signature(d) = sha256_short(\`${d.file}|${d.code}|${normalizeMsg(d.message)}\`)`. Used by `repair-ladder.mjs` to detect repeated errors (`doom_loop`) and non-convergence.
- **Anti-"Diagnostic Trap" Rule (from OpenCode research):** Stage outputs always return `{ applied: boolean, filesChanged: string[], diagnostics: NormalizedDiagnostic[] }` as separate fields, and filter out unrelated warnings so weak models never panic-rewrite valid files.

---

## 3. Pipeline Stages & State Machine (`core/stage-runner.mjs`)

V2 replaces v1's brittle regex `classifyRequestMode()` (`DEBUG` hijacking!) with an explicit, deterministic harness state machine. User actions enter a known intent (`build`, `edit`, `swap-section`, `manual-fix`, `discuss`) and transition through strict stages:

```
  ┌──────────┐    ┌───────────┐    ┌──────────┐    ┌──────────┐    ┌──────────────────┐    ┌──────────┐    ┌──────────┐
  │ 1. PLAN  │───▶│2. ASSEMBLE│───▶│ 3. FILL  │───▶│ 4. GATE  │───▶│ 5. REPAIR LADDER │───▶│6. VERIFY │───▶│ 7. COMMIT│
  └──────────┘    └───────────┘    └──────────┘    └──────────┘    │  (if gate/verify │    │ (Preview │    │  (Green  │
                                                        │          │   failed, bounded)│    │  + QA)   │    │Checkpoint│
                                                        │ (pass)   └─────────┬────────┘    └────┬─────┘    │  + Log)  │
                                                        └────────────────────┼──────────────────┘          └──────────┘
                                                                             │ (cap hit / abort)
                                                                             ▼
                                                                   ┌──────────────────┐
                                                                   │ ROLLBACK TO LAST │
                                                                   │ GREEN CHECKPOINT │
                                                                   └──────────────────┘
```

### Stage Definitions & Typed Schemas

1. **Stage 1 — `PLAN` (Model or Deterministic Blueprint):**
   - Inputs: User prompt, active `StackProfile` capability summary, compatible library component catalog (IDs + slot schemas only—**never raw component source**), selected theme presets, and optional capped web facts (`R6`, strictly OFF for blueprint builds).
   - Output (`BuildPlan` JSON):
     ```json
     {
       "stackId": "react-sandbox",
       "mode": "slot-assembled",
       "themePresetId": "obsidian-emerald",
       "brand": { "name": "Kinetix Cloud", "tagline": "Deploy edge workflows in under 200ms" },
       "sections": [
         { "slot": "navbar", "componentId": "wm-navbar-01", "marker": "wf-sec-navbar" },
         { "slot": "hero", "componentId": "wm-hero-split", "marker": "wf-sec-hero" },
         { "slot": "features", "componentId": "wm-bento-3col", "marker": "wf-sec-features" },
         { "slot": "pricing", "componentId": "wm-pricing-3tier", "marker": "wf-sec-pricing" },
         { "slot": "footer", "componentId": "wm-footer-clean", "marker": "wf-sec-footer" }
       ],
       "customSections": []
     }
     ```
   - Validation: Harness validates JSON schema, confirms every `componentId` passes `profile.libraryAdapter.isCompatible(manifest)`, and rejects `customSections` on `low` reliability profiles (`R1`, `R8`).

2. **Stage 2 — `ASSEMBLE` (100% Deterministic Harness — Zero LLM Calls):**
   - Harness runs `profile.scaffold(plan)` + `profile.libraryAdapter.assembleFromPlan(plan, defaultSlots, plan.themePresetId)`.
   - Copies **verified library component files verbatim** into the candidate buffer (`CandidateVfs`), injects scoped CSS tokens (`ui-tokens.css`), wires imports and `data-wf-component` markers, and marks all copied library + runtime entry files as **`lockedPaths`**.
   - Even before Stage 3 runs, the candidate project is already guaranteed structurally valid.

3. **Stage 3 — `FILL` (Model Emits Compact Slot Payloads — or Scoped Custom Sections on `medium`/`high`):**
   - **`low` profile (Strict Slot Mode):** Model outputs **strict JSON slot content payloads ONLY** (headlines, subcopy, CTA labels, nav links, feature cards, pricing tiers, FAQ items, theme preset selection). **Zero model-written JSX/TSX.** Harness deterministically merges validated slot JSON into the assembled section data module (`src/data/site-content.json` or stack equivalent).
   - **`medium` / `high` profiles:** May additionally author freeform custom sections or targeted edits into unlocked files (`customSections` / follow-up edit files), still bounded by `lockedPaths` and passed through Stage 4 Gate.
   - **Reasoning Stripping:** `<think>` / `<reasoning>` / SSE `reasoning_content` is stripped before parsing and logged separately (see Section 5).

4. **Stage 4 — `GATE` (Pre-Commit Offline Validation — `R2`, `R10`):**
   - Operates strictly on the **Candidate Buffer** (never touches live project or checkpoints until green).
   - Runs in order:
     1. Lock check: Reject/restore any unauthorized modification to `lockedPaths`.
     2. One-stack check (`profile.gate.fileConventions.oneStackCheck`).
     3. Allowed-package & import-resolution check (`profile.gate.resolveImports`).
     4. Full offline parse/compile (`profile.gate.parse`) using the **exact same compiler and options** as Preview (`esbuild` for `react-sandbox`).
   - Any `error`-severity diagnostic routes to Stage 5 (`REPAIR`).

5. **Stage 5 — `REPAIR` (4-Level Bounded Repair Ladder — `R3`):**
   - **Level 1 — Deterministic Autofixers (Zero LLM Calls, max 2 passes):**
     - Dispatches `profile.autofixers[diag.code]` for known errors (e.g., TS type casts/annotations in `.jsx` → strip or rename to `.tsx` & update imports; broken JSX comments `<!-- -->` → `{/* */}`; missing default export → synthesize alias; illegal `@tailwind` / `@import "tailwindcss"` CSS directives → strip; malformed trailing fence/truncation cleanup).
     - Re-runs Gate immediately. Many weak-model failures heal here in `< 50ms` with zero extra tokens.
   - **Level 2 — Targeted Exact/Fuzzy Patch (Narrow Window LLM Call, max 1 attempt per error signature, max 2 total):**
     - Sends **ONLY**: (a) normalized 1-line diagnostic `{file, line, col, code, message}`, (b) narrow `±15`-line excerpt around `line` with line numbers, and (c) strict SEARCH/REPLACE patch request. **Never sends raw stack traces or whole files.**
     - Applies patch via strict-to-trimmed replacer cascade (exact → line-trimmed → indentation-normalized; rejects ambiguous matches).
     - Re-runs Gate.
   - **Level 3 — Regenerate One Section / Slot (Scoped LLM Call, max 1 attempt):**
     - If Level 2 fails, fails to match, or error count does not decrease (non-convergence), isolates the single broken section/file (or invalid JSON slot) and regenerates **only that section/slot** cleanly.
     - Re-runs Gate.
   - **Level 4 — Deterministic Fallback (Zero LLM Calls — Always Terminates Green):**
     - If Level 3 fails, hits per-signature cap (`2`), hits per-episode cap (`3` total LLM repair calls), or triggers `doom_loop` (same signature repeated or error count `>=` previous attempt):
       - For a broken section/slot: falls back to the **verified library component default** for that section (recording a clear notice in the turn log).
       - For an unrecoverable structural failure or abort: **rolls back to the last green checkpoint** (`R4`). Never saves a broken project.

6. **Stage 6 — `VERIFY` (Offline Preview Health + Deterministic Quality Gates — `R7`, `R10`):**
   - Boots/reloads the candidate build in `profile.preview` (using the **exact same compiled artifacts/options** as Gate).
   - Runs fast deterministic runtime & DOM QA probes (`qa-runner.mjs`):
     1. **Non-empty mount & health check:** Root renders visible DOM nodes (`health().ok === true`).
     2. **Zero console/runtime errors:** `captureConsoleErrors()` returns `[]`.
     3. **Library fidelity check:** Every planned section's `data-wf-component` marker exists in the live DOM (target `100%` in slot-mode).
     4. **Token-only color discipline:** Scans generated custom CSS/inline styles for disallowed hardcoded hex/rgb values outside approved token sheets (warns/flags violations).
     5. **Contrast gate (`>= 4.5:1`):** Computes WCAG 2.1 contrast ratio across rendered text nodes against their effective resolved ancestor background color (catches white-on-white / dark-on-dark immediately).
     6. **Mobile overflow gate (`375px`):** Checks `document.documentElement.scrollWidth <= 375` at a `375px` viewport width.
   - Runtime or critical QA failures route back through the bounded Repair Ladder (sharing the same per-episode cap so total repairs stay strictly bounded).

7. **Stage 7 — `COMMIT` (Atomic Green Checkpoint + Session Log — `R4`, `R9`):**
   - Only after Gate **and** Verify pass does `checkpoint-store.mjs` atomically promote the Candidate Buffer to:
     - Active project files (`currentProject = lastGreenCheckpoint`).
     - New immutable green checkpoint snapshot via `StorageAdapter`.
     - Append-only JSONL turn completion record (`turn/end` with timings, model ID, params, gate/QA results, repair level reached).

---

## 4. Offline Transform Engine (`stacks/react-sandbox/`) — esbuild Architecture (`R10`)

Per user decision #1: **esbuild** is used for **both** the pre-commit gate and the live preview, with **identical transform options** in both modes (**no Sucrase**, **no CDN Babel**).

### 4.1 Dual-Mode Execution With Identical Options

```js
// Shared constant in stacks/react-sandbox/compiler.mjs
export const SHARED_ESBUILD_OPTIONS = Object.freeze({
  format: 'cjs',              // Matches CommonJS module runner in offline preview
  jsx: 'transform',
  jsxFactory: 'React.createElement',
  jsxFragment: 'React.Fragment',
  target: 'es2020',
  sourcemap: false,
  logLevel: 'silent',
});
```

1. **Primary Mode (Local Node Server running `tools/serve.mjs`):**
   - Native pinned `esbuild` package runs server-side behind `POST /api/v2/compile/esbuild` (accepts `{ files, optionsVersion }`, returns `{ compiled, diagnostics }` in `< 15ms` for typical projects).
   - Zero WASM startup overhead, instant syntax & TS/JSX checking, exact `file:line:col` + line text from esbuild's native parser.
2. **Fallback Mode (Static / No Local Server):**
   - Vendored local `vendor/preview-kit/esbuild-wasm/` (`esbuild-wasm` JS + pinned `.wasm` binary served from app origin—zero CDN fetches) initialized lazily once per browser session using the exact same `SHARED_ESBUILD_OPTIONS`.
3. **Loader Selection Rule:**
   - `.tsx` → `loader: 'tsx'`
   - `.ts` → `loader: 'ts'`
   - `.jsx` → `loader: 'jsx'` (strictly catches stray TS casts like `as string` in `.jsx` so Gate detects `SYNTAX_TS_IN_JSX` with exact line/col, allowing Level 1 autofixer to cleanly promote `.jsx` → `.tsx` or strip the cast!)
   - `.js` / `.mjs` → `loader: 'js'`
4. **Preview Alignment:**
   - Gate compiles every source file via `compileProjectWithEsbuild(files)` and caches the compiled CommonJS outputs by content hash.
   - Preview (`stacks/react-sandbox/preview-driver.mjs`) injects those **exact pre-compiled CJS modules** into the offline iframe alongside vendored `react.production.min.js`, `react-dom.production.min.js`, `tailwind-browser.js`, and shared shims—**eliminating `@babel/standalone` from v2 completely**.
5. **Phase 3 Real-Failure Verification Requirement:**
   - Phase 3 will run dedicated unit tests against our recorded real failures—(a) TS casts (`as string`, `: React.FC`) inside `.jsx`, (b) broken HTML comments (`<!-- ... -->`) inside JSX, (c) truncated/unclosed files—and explicitly verify & report exact `line` and `col` accuracy in both native `esbuild` and `esbuild-wasm`.

---

## 5. Model Reliability Profiles, Thinking Budget & Context Budget (`R8`)

Per user decisions #2, #5, and the thinking/context length requirements:

### 5.1 Reliability Profiles (`low` | `medium` | `high`)

| Setting | `low` (Default for Local / Unknown / <=32B / Slow Models) | `medium` (70B Local / Mid-Tier Cloud) | `high` (Frontier Cloud Models) |
| :--- | :--- | :--- | :--- |
| **Build Mode** | **Strict Slot Mode** (JSON plan + typed slot payloads ONLY; **0 lines of model-written JSX**; variation limited to theme presets) | Slot-assembled default + optional freeform custom sections (gated) | Slot-assembled or full freeform (gated) |
| **Execution Mode** | Strictly sequential (1 call at a time) | Sequential default; opt-in contracted sub-agents | Contracted parallel sub-agents allowed when enabled |
| **Default Thinking Budget (Plan)** | `low` (small cap, e.g. `1024` tokens) | `medium` (`4096` tokens) | Unrestricted / model default (`high`) |
| **Default Thinking Budget (Fill / Repair)** | `off` (`none` — disabled where supported) | `low` (`1024` tokens) | Unrestricted (timeout-bounded only) |
| **Per-Stage Timeout Watchdog** | Plan: `90s`, Fill: `120s`, Repair: `60s`, Idle: `30s` | Plan: `120s`, Fill: `180s`, Repair: `90s`, Idle: `45s` | Plan: `180s`, Fill: `300s`, Repair: `120s`, Idle: `60s` |
| **Prompt Overhead Target** | Lean (`< 1,800` tokens system + manifest) | Standard (`< 3,500` tokens) | Full (`< 6,000` tokens) |

- Users can override the auto-inferred reliability tier per model in Settings (and can adjust thinking & context budgets directly).

### 5.2 Industry Thinking Budget Levels & Slider Control

Support an industry-standard **Thinking Budget** selector + slider in Settings (and quick popover) with explicit levels mapped across provider wire protocols:

| Level | Label | OpenAI Chat / Responses (`reasoning_effort`) | Anthropic Messages (`thinking`) | Local / Open-Weights (`Strata`, `Ollama`, `vLLM`, `LM Studio`, `Qwen`, `DeepSeek`) | Harness Stream Cap (Safety Backstop) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `off` | **Off** | Omit or `none` (when supported) | Disabled (omit `thinking`) | `chat_template_kwargs: { enable_thinking: false }` / `think: false` (only if model/server supports it; never send unsupported params that crash Ollama per Dyad findings) | Abort/strip reasoning if > `512` chars in non-thinking stage |
| `low` | **Low** | `low` | `{ type: 'enabled', budget_tokens: 1024 }` | `reasoning_effort: 'low'` / cap `1024` tok | `~6,000` chars soft cap |
| `medium` | **Medium** | `medium` | `{ type: 'enabled', budget_tokens: 4096 }` | `reasoning_effort: 'medium'` / cap `4096` tok | `~20,000` chars soft cap |
| `high` | **High** | `high` | `{ type: 'enabled', budget_tokens: 12000 }` | `reasoning_effort: 'high'` / cap `12000` tok | `~60,000` chars soft cap |
| `xhigh` | **Extra High** | `xhigh` (fallback `high` if rejected) | `{ type: 'enabled', budget_tokens: 24576 }` | `reasoning_effort: 'xhigh'` / cap `24576` tok | Timeout-bounded only |
| `auto` | **Auto (Stage Default)** | Uses active Reliability Profile per-stage default | Uses active Reliability Profile per-stage default | Uses active Reliability Profile per-stage default | Per-profile backstop |

- **Capability Safety (Dyad Lesson):** Provider adapter inspects `model.capabilities.reasoning` and remembers per-endpoint parameter rejections (if a local server returns HTTP 400 `"does not support reasoning_effort"`, automatically retries once without that field and caches `supportsThinkingParam: false` for that model/endpoint).
- **Reasoning Handling:** All reasoning tokens (`<think>`, `<reasoning>`, SSE `reasoning_content` / `thinking_delta`) are **always stripped** before JSON/code parsing, measured (`reasoningChars`, `reasoningTokensEst`), logged in the turn event metadata, and stored separately/truncated if `> 8 KB` so they never bloat session logs or starve parsers.

### 5.3 Context Budget Controls (Provider-Reported → `Auto` + Presets + Custom)

Per user requirement:
- **Resolution Priority:**
  1. **User Custom Override** (if user explicitly picked a preset or typed a custom token limit).
  2. **Provider-Reported Context Length** (read from synced model metadata: `context_length`, `max_context_length`, `max_model_len`, or `input_token_limit`).
  3. **`auto` (Default Fallback when provider does not report a limit):** Displays `Auto` in UI and does **not** impose an arbitrary `32768` ceiling—lets the model/provider use its full native context window while still displaying live prompt token counts and warning only if input approaches a known limit.
- **UI Controls (Settings → Generation):**
  - Mode selector / preset pills: **`Auto`** (Provider / Unlimited), **`8K`**, **`16K`**, **`32K`**, **`64K`**, **`128K`**, **`200K`**, **`Custom`**.
  - Custom numeric input (`min: 2048`, `max: 2097152`) when `Custom` is selected.
  - Persisted cleanly inside `wf_provider` as `contextBudgetMode: 'auto' | 'preset' | 'custom'` and `customContextWindow: number | null` (fully backwards-compatible with v1's `contextWindow`).

### 5.4 Hard Timeout Watchdog & Typed Abort Causes (`core/watchdog.mjs`)

Every LLM stage call runs under a dedicated `StageWatchdog` wrapping `AbortController`:
- **Typed `AbortCause` enum:**
  - `user_abort` — user clicked Stop.
  - `stage_timeout` — stage exceeded wall-clock budget (e.g. `120s` in Fill).
  - `idle_stream_timeout` — zero bytes/tokens received for `N` seconds (stalled tunnel or hung local server).
  - `thinking_budget_exceeded` — reasoning trace exceeded stage safety cap with zero output tokens emitted.
  - `provider_http_error` — upstream 4xx/5xx error.
  - `network_error` — connection refused / tunnel drop.
- Always calls `controller.abort(new StageAbortError(cause, detail))` — **never bare `controller.abort()`** (eliminates `"signal is aborted without reason"`).
- On any abort: immediately logs `{ event: 'stage/abort', cause, elapsedMs, reasoningChars, outputChars }`, discards the Candidate Buffer, and leaves the **last green checkpoint** untouched (`R4`).

---

## 6. Storage Adapter, Append-Only Session Log & Data Migration (`R4`, `R9`)

Per user decision #3: **Disk-first via `tools/serve.mjs`** behind a strict `StorageAdapter` interface, with **IndexedDB fallback** for static mode. `core/` ONLY imports `StorageAdapter` (never touches `fs`, `fetch`, `localStorage`, or `indexedDB` directly).

### 6.1 `StorageAdapter` Interface (`storage/adapter.mjs`)

```ts
export interface StorageAdapter {
  kind: 'disk' | 'indexeddb' | 'memory';
  appendLogEvent(projectId: string, event: SessionLogEvent): Promise<void>;
  readLogEvents(projectId: string, opts?: { limit?: number; afterSeq?: number }): Promise<SessionLogEvent[]>;
  putReasoningBlob(projectId: string, turnId: string, text: string): Promise<{ blobId: string; chars: number; truncated: boolean }>;
  getReasoningBlob(projectId: string, blobId: string): Promise<string | null>;
  saveGreenCheckpoint(projectId: string, checkpoint: GreenCheckpoint): Promise<void>;
  listGreenCheckpoints(projectId: string): Promise<GreenCheckpointMeta[]>;
  getGreenCheckpoint(projectId: string, checkpointId: string): Promise<GreenCheckpoint | null>;
  getLatestGreenCheckpoint(projectId: string): Promise<GreenCheckpoint | null>;
  saveProjectMeta(project: ProjectMeta): Promise<void>;
  listProjects(): Promise<ProjectMeta[]>;
}
```

### 6.2 Disk Layout (Local Node Server via `tools/serve.mjs`)

Stored under `.webforge-data/` (added to `.gitignore`, strictly localhost/same-origin API under `/api/v2/storage/*` with path-traversal validation):

```
.webforge-data/
  meta.json                                 # Schema version & migration watermark
  projects/
    <projectId>/
      project.json                          # Project metadata + active stackId + latestGreenCheckpointId
      session.jsonl                         # Append-only event log (1 JSON object per line)
      checkpoints/
        <checkpointId>.json                 # Atomic immutable green snapshot (files + plan + qaReport)
      blobs/
        reasoning-<turnId>.txt              # Externalized reasoning traces (> 4KB; truncated at 128KB max)
```

- **Atomic Writes:** Write to `<file>.tmp` then `fs.renameSync` so crashes or power loss never corrupt a checkpoint.
- **Static Mode Fallback (`storage/indexeddb-adapter.mjs`):** When `/api/health` is unreachable (pure static hosting), automatically activates IndexedDB (`webforge_v2` database with object stores `logs`, `checkpoints`, `blobs`, `projects`) so static deployments never hit `localStorage`'s 5MB quota wall.

### 6.3 Non-Destructive Migration Plan (Existing v1 Projects & Settings)

- **Zero Breaking Changes:** All existing v1 `localStorage` keys (`wf_projects`, `wf_vfs_<id>`, `wf_checkpoints_<id>`, `wf_provider`, `wf_agent_prefs`, `wf_skills`, `wf_active_ui_library`, `wf_chat_llm_<id>`, `wf_chat_ui_<id>`) remain intact and readable throughout Phases 2–10.
- **Lazy Idempotent Migration (`storage/migration.mjs`):**
  1. On first v2 load (when `pipelineV2` flag is enabled), reads `wf_projects` and `wf_vfs_<id>`.
  2. For each existing project not yet present in `StorageAdapter`:
     - Runs `stackRegistry.detect(vfs)` to assign `stackId` (defaulting to `'react-sandbox'` for existing React projects).
     - Creates an initial baseline green checkpoint (`type: 'v1-migrated'`) from the existing `wf_vfs_<id>` without modifying or deleting the v1 `localStorage` entry.
     - Imports existing `wf_checkpoints_<id>` as historical checkpoints.
  3. Migrates `wf_provider` additively: preserves all provider configs, keys, models, and `roleModels`; adds `thinkingBudget: 'auto'`, `contextBudgetMode: 'auto'`, `customContextWindow: null`, and `modelProfiles: {}` without overwriting existing values.
  4. Mirrors the latest committed green files back to `wf_vfs_<id>` while v1 and v2 coexist so toggling the `pipelineV2` feature flag OFF immediately restores full v1 compatibility.

---

## 7. Feature Flag & Rollout Strategy

- **Feature Flag:** `agentPrefs.pipelineV2` (default `false` in Phases 2–9, toggleable in **Settings → Agent & Pipeline** and via URL/query `?pipeline=v2` or `localStorage.wf_pipeline_v2=1` for testing).
- **Zero Disruption:** While `pipelineV2 === false`, the existing v1 studio pipeline runs untouched. All v2 unit tests, conformance suites, and Phase 11 evals run against `core/pipeline-v2.mjs` directly.
- **Cutover (Phase 11):** Only after the `>= 20`-prompt eval suite meets all target metrics on both mock bad-output models and real local/cloud models does `pipelineV2` become the default, followed by removal of dead v1 generation/auto-fix paths.

---

## 8. Phase-by-Phase Implementation Plan (Phases 0–11, 12 Phases Total)

Every phase follows: **Short plan → implement → test → report → STOP (wait for `"go"`)**.

| Phase | Goal | In Scope | Out of Scope | Key Risks & Mitigations | Automated Tests | Rollback |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **0** *(Done)* | Research 10 platforms & patterns | `/docs/research/pipeline-research.md`, live URL verification, Adopt/Adapt/Reject | Any code edits | Stale/hallucinated URLs → live `HTTP 200` verification | URL check completed | Delete research doc |
| **1** *(Current)* | Audit `H1–H8` & write v2 architecture | Codebase audit, `/docs/architecture/pipeline-v2.md`, 12-phase plan, `>= 20`-prompt eval spec | Any app source code edits | Over-engineering `core/` → keep interfaces minimal & typed | Doc review by user | Delete architecture doc |
| **2** | Core foundations & plugin boundary | `core/` contracts (`types`, `diagnostics`, `session-log`, `checkpoint-store`, `stage-runner`, `watchdog`), `storage/` (disk + IndexedDB + migration), `stacks/registry.mjs`, `stacks/react-sandbox/profile.mjs` skeleton, `pipelineV2` feature flag, **CI stack-agnostic check** | Replacing preview compiler; repair LLM calls; UI overhaul | Accidental React/Babel leak into `core/` → CI test blocks PR/build immediately | `core-stack-agnostic.test.mjs`, `session-log.test.mjs`, `checkpoint-store.test.mjs`, `storage-adapter.test.mjs`, `migration.test.mjs` | Toggle `pipelineV2 = false`; remove `core/`, `storage/`, `stacks/` |
| **3** | Offline esbuild Gate + Preview (`react-sandbox`) | Native `esbuild` `/api/v2/compile/esbuild` in `tools/serve.mjs`, vendored `esbuild-wasm` static fallback, shared `SHARED_ESBUILD_OPTIONS`, `gate-runner.mjs`, `react-sandbox` parse + import + one-stack gate + offline preview driver | Repair LLM loop; Bun profile | Native vs WASM output divergence → shared option constant + parity test on identical fixtures | Real-failure tests (TS casts in `.jsx`, broken JSX comments, truncated files) asserting exact `line`/`col` accuracy in both native & WASM | Keep v1 `preview.mjs` active under `pipelineV2 = false` |
| **4** | 4-level bounded Repair Ladder & abort handling | `core/repair-ladder.mjs`, deterministic autofixers in `stacks/react-sandbox/autofixers.mjs`, strict-to-fuzzy patcher, error signature hashing, `doom_loop` / non-convergence stop, typed `AbortCause` + rollback-on-abort | Multi-section slot assembly; UI library planning | Patcher misapplying ambiguous diffs → require unique match or escalate cleanly to Level 3 | `repair-ladder.test.mjs` with mock bad outputs (repeat error stops, non-convergence stops, abort rolls back to green) | Feature-flagged behind `pipelineV2` |
| **5** | Assemble stage + verified library component slots | `stacks/react-sandbox/library-adapter.mjs`, typed slot schemas for core sections (Navbar, Hero, Features, Pricing, Proof, FAQ, CTA, Footer), theme presets, `lockedPaths` enforcement, `data-wf-component` markers, section-swap via Assemble | Freeform LLM planner UI | Breaking existing UI Library modal/catalogs → read from existing catalog records without mutating schema | `library-assemble.test.mjs` verifying zero-LLM assembly passes Gate & renders markers | Feature-flagged behind `pipelineV2` |
| **6** | Plan + Fill stages, Model Profiles, Thinking & Context Budgets | `core/model-profiles.mjs`, strict JSON Plan & Slot Fill stages (`low` = zero JSX), industry Thinking Budget slider/levels (`off`/`low`/`medium`/`high`/`xhigh`/`auto`), Context Budget (`provider` → `auto` + presets + custom), web-search gating (`R6`: off for blueprints), fix `DEBUG` hijack & partial-filename logging | Full QA contrast probes; sub-agents | Local endpoint rejecting `reasoning_effort` → auto-retry once without param + cache capability | `model-profiles.test.mjs`, `plan-fill.test.mjs`, `thinking-context-budget.test.mjs` | Feature-flagged behind `pipelineV2`; settings fields additive |
| **7** | Preview Verification & Deterministic QA Gates | `core/qa-runner.mjs`, DOM probe in `react-sandbox/preview-driver.mjs` checking non-empty mount, console errors, library `data-wf-component` markers, token-only color rule, computed WCAG contrast `>= 4.5:1`, and `375px` mobile overflow | Sub-agent parallel execution | False-positive contrast checks on transparent/hidden nodes → walk effective ancestor backgrounds & skip `display:none`/`opacity:0` | `qa-runner.test.mjs` + Playwright browser test catching white-on-white & `375px` overflow fixtures | Feature-flagged behind `pipelineV2` |
| **8** | Contracted Sub-Agents & Merge Gate | `core/sub-agent-coordinator.mjs`, written file-ownership manifest, filtered per-agent context, one-stack + symbol merge gate, sequential default on `low` profile | UI polish; Bun profile | Sub-agent emitting file outside ownership → Merge Gate rejects unauthorized file & runs single-agent fallback | `sub-agent-contract.test.mjs` (rejects dual-stack `index.html + script.js` alongside React, rejects ownership violation) | Sub-agents remain opt-in (`false` by default) |
| **9** | Observability & Minimal UX | `core/observability.mjs`, per-turn activity drawer showing model ID, params, stage timings, gate/QA status, repair level, abort cause, clean **Copy Diagnostics** (zero stack-frame noise), clean Retry & Checkpoint restore UI, Settings controls for Thinking & Context budgets | Bun profile; v1 deletion | UI clutter → keep minimal additions inside existing Activity Drawer & Settings Generation card | `observability.test.mjs` + Playwright UI check verifying clean diagnostics & zero console errors | Additive UI behind `pipelineV2` |
| **10** | Second Stack Profile (`stacks/bun-fullstack/`) + Conformance Suite | `stacks/conformance.mjs`, `stacks/bun-fullstack/` (`Bun.serve` + HTML/TSX + API routes, `local-process`, `127.0.0.1`, random free port, health check, clean shutdown, friendly error if `bun` missing), `docs/adding-a-stack.md` | Deleting v1 code | Needing a `core/` hack for `local-process` → refactor abstraction cleanly in `core/` (still stack-agnostic) and document why | Both `react-sandbox` and `bun-fullstack` pass `stacks/conformance.mjs`; CI stack-agnostic check stays green | Remove `stacks/bun-fullstack/` if unused; `core/` untouched |
| **11** | Full Eval Suite, Cutover & v1 Cleanup | Run `>= 20`-prompt eval harness (mock bad-output model + real local/cloud smoke test), verify all target metrics, flip `pipelineV2` default ON, remove dead v1 generation/Babel-preview/blind-autofix code | New feature additions | Regression on existing saved v1 projects → run migration + demo project smoke tests before deleting v1 code | Full `node --test`, `eval-suite.test.mjs`, `compile_applet`, `lint_applet`, Playwright verification | Keep final pre-cutover git commit / v1 backup tag |

---

## 9. Evaluation Suite Specification (`>= 20` Prompts + Mock Bad-Output Model)

Built and automated in Phase 11 (with fixture scaffolding starting in Phases 3–6) under `tests/eval/`.

### 9.1 Prompt Corpus (24 Deterministic Eval Prompts)

| # | Category | Prompt Summary | Active Stack / Profile | Key Assertions |
| :--- | :--- | :--- | :--- | :--- |
| 1 | SaaS Landing (Project 6 Repro) | *"Build a SaaS landing page for Kinetix Cloud — deploy edge workflows in under 200ms, error-free monitoring, pricing & FAQ"* (contains word `"error"`) | `react-sandbox` / `low` | Must NOT enter `DEBUG` mode; slot-assembled; 100% library markers; contrast `>= 4.5:1` |
| 2 | Developer Tooling | *"Create a CLI observability tool landing page for TracePulse with terminal preview, metrics, and 3-tier pricing"* | `react-sandbox` / `low` | Zero model-written JSX; valid gate; zero horizontal scroll at `375px` |
| 3 | AI Product Studio | *"Build an AI audio mastering web app landing page called EchoForge"* | `react-sandbox` / `low` | Valid JSON plan + slot fill; all sections present |
| 4 | Portfolio | *"Design a minimalist industrial designer portfolio for Kenji Sato with project showcase and contact CTA"* | `react-sandbox` / `low` | Theme preset applied; contrast pass; clean mobile layout |
| 5 | E-Commerce Storefront | *"Build a specialty coffee roaster storefront for RoastLab with featured bags, brew guide FAQ, and newsletter CTA"* | `react-sandbox` / `low` | Interactive filter/accordion works; zero runtime errors |
| 6 | Analytics Dashboard | *"Build a SaaS revenue dashboard for Ledgerly with KPI tiles, filterable table, and tabs"* | `react-sandbox` / `low` | Library `MetricTile`/`DataTable`/`Tabs` present |
| 7 | Agency Editorial | *"Create a boutique architecture studio site for Atelier Nord with case studies and studio philosophy"* | `react-sandbox` / `low` | Token-only colors; clean typography hierarchy |
| 8 | Fintech Landing | *"Build a treasury automation landing page for VaultLine with security FAQ and pricing"* | `react-sandbox` / `low` | Zero web-search leakage on blueprint build |
| 9 | Section Swap — Hero | Follow-up: attach library Hero component + *"Replace the hero section with this component"* | `react-sandbox` / `low` | Exact library component copied & mounted; other sections preserved |
| 10 | Section Swap — Pricing | Follow-up: attach library Pricing block + *"Swap the pricing section to this one"* | `react-sandbox` / `low` | Exact library component preserved; zero rewrite from scratch |
| 11 | Follow-up Copy Edit | Follow-up: *"Change the headline to 'Ship Faster at the Edge' and make the Pro tier $49/mo"* | `react-sandbox` / `low` | Targeted slot update; locked library files untouched |
| 12 | Follow-up Theme Switch | Follow-up: *"Switch to a light editorial theme preset"* | `react-sandbox` / `low` | Theme tokens swapped; contrast `>= 4.5:1` maintained |
| 13 | Freeform Custom Section | *"Build a SaaS landing page with a custom interactive ROI savings calculator section"* | `react-sandbox` / `medium` | Passes esbuild gate + QA gates |
| 14 | Local Model Prompt With `"fix"` Keyword | *"Build a home appliance repair & fix booking website called FixRight"* | `react-sandbox` / `low` | Must classify as `BUILD`, never hijacked into `DEBUG` |
| 15 | Blueprint + Web Search Enabled | Blueprint build with `webSearch: true` enabled globally | `react-sandbox` / `low` | Web search skipped for blueprint (`R6`), zero 11k-char injection |
| 16 | Factual Non-Blueprint + Web Search | `"/search latest Bun 1.2 features"` + build summary page | `react-sandbox` / `medium` | Capped factual copy snippet (`<= 1,500` chars) only |
| 17 | Sub-Agent Contracted Build | Multi-section build with `subAgents: true` on `medium` profile | `react-sandbox` / `medium` | Written file-ownership contract + merge gate pass; one stack only |
| 18 | Sub-Agent Disabled on Weak Model | Multi-section build with `subAgents: true` requested on `low` profile | `react-sandbox` / `low` | Enforces sequential default (or guarded fallback); ends green |
| 19 | Long Follow-Up Context Compaction | 10-turn edit session under tight `8K` context budget preset | `react-sandbox` / `low` | Shadow compaction keeps prompt within budget; full log replayable |
| 20 | Discuss-Only Question | *"How does the pricing section state work in this project?"* | `react-sandbox` / `low` | Answers concisely without mutating files or checkpoints |
| 21 | Bun Full-Stack Todo API | *"Build a full-stack task manager with Bun.serve REST API and interactive web UI"* | `bun-fullstack` / `medium` | Passes Bun conformance gate, local-process health check, clean shutdown |
| 22 | Bun Full-Stack Health & Notes App | *"Create a local markdown notes app backed by Bun API routes"* | `bun-fullstack` / `low` | Slot/template scaffold + API routes boot on random `127.0.0.1` port |
| 23 | Recovery From Broken Candidate | Follow-up edit where mock model returns unfixable garbage | `react-sandbox` / `low` | Stops at cap; **last green checkpoint preserved intact** (`R4`) |
| 24 | Offline Zero-Network Verification | Full build + compile + preview with external network requests blocked | `react-sandbox` / `low` | Zero external CDN calls; 100% offline green preview (`R10`) |

### 9.2 Mock Bad-Output Model Fixtures (Deterministic Adversarial Harness)

Every CI run executes a deterministic `MockBadOutputProvider` that injects our exact recorded real-world failures to prove the harness handles them automatically:

1. **`ts-cast-in-jsx`**: Emits `(value as string)` and `const x: number = 1` inside `src/App.jsx` → verifies esbuild exact `line`/`col` detection + Level 1 deterministic autofix → green without LLM retry.
2. **`broken-jsx-comment`**: Emits `<!-- hero section -->` inside JSX return → verifies exact esbuild diagnostic + Level 1 autofix to `{/* hero section */}` → green.
3. **`truncated-file-output`**: Cuts off mid-JSX without closing fence or tags → verifies Gate rejects before save + Level 3/4 recovery → never saves truncated file.
4. **`reasoning-starvation`**: Streams `60,000` chars inside `<think>...</think>` with zero code output → verifies watchdog triggers `AbortCause: 'thinking_budget_exceeded'`, logs size separately, rolls back cleanly.
5. **`doom-loop-repeat`**: Returns the exact same syntax error 5 times in a row → verifies signature detector halts after repeat (`<= 2` attempts) and falls back cleanly (zero infinite loop).
6. **`dual-stack-subagent`**: Design sub-agent illegally emits `index.html` + `script.js` alongside React files → verifies Merge Gate rejects unauthorized/second-stack files.
7. **`white-on-white-contrast`**: Emits `bg-white text-white` / `#ffffff` on `#fafafa` → verifies Phase 7 QA contrast gate (`< 4.5:1`) flags it before commit.
8. **`mobile-overflow-375`**: Emits `w-[900px]` fixed-width container → verifies `375px` overflow QA check catches `scrollWidth > 375`.
9. **`locked-file-overwrite`**: Model attempts to overwrite `src/components/ui.jsx` or `src/styles/ui-tokens.css` → verifies Gate rejects/restores locked files.
10. **`bare-abort-timeout`**: Stream stalls indefinitely → verifies `idle_stream_timeout` typed abort cause + clean rollback to last green checkpoint.

### 9.3 Target Acceptance Metrics (Required Before Phase 11 Cutover)

| Metric | Target | Measurement |
| :--- | :--- | :--- |
| **Zero-Broken-Project Invariant (`R4`)** | **100%** (`0` broken projects saved) | Across all 24 prompts + all 10 adversarial mock fixtures |
| **Slot-Mode Green Build Rate (`low` profile)** | **`>= 95%`** | Prompts #1–#12, #14–#15, #18–#19 on mock & local model |
| **Level 1 Autofix Resolution (known syntax bugs)** | **100%** (`0` LLM calls needed) | Fixtures `ts-cast-in-jsx`, `broken-jsx-comment`, illegal `@tailwind` |
| **Repair Loop Termination & Cap Adherence (`R3`)** | **100%** (`<= 3` LLM repair calls max; `0` loops) | Fixture `doom-loop-repeat` + non-convergence tests |
| **Library Component Fidelity (`R1`, `R7`)** | **100%** planned DOM markers present | Verified by `qa-runner` DOM probe on slot-assembled builds |
| **Contrast & Mobile Layout QA Pass (`R7`)** | **100%** committed builds `>= 4.5:1` & `<= 375px` | Verified by Playwright / DOM QA probe |
| **Offline Preview Zero External Network (`R10`)** | **0** external CDN requests | Verified via network interception during build + preview |
| **Stack-Agnostic Core Purity** | **0** forbidden framework mentions in `core/` | Enforced by CI test `tests/core-stack-agnostic.test.mjs` |
| **Stack Extensibility Proof (Phase 10)** | **0 lines** of Bun-specific code in `core/` | `stacks/bun-fullstack/` passes `stacks/conformance.mjs` |

---

*Phase 1 complete. Zero application source files were modified. Awaiting your approval and `"go"` to start Phase 2 (Core Foundations, Storage Adapter, Stack Profile Interface, CI Stack-Agnostic Check, and `pipelineV2` Feature Flag).*
