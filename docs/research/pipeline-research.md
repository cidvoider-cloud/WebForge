# Phase 0 — Generation Pipeline & Agent Harness Research

**Project:** WebForge v2 (Stack-Agnostic Local AI App Builder)  
**Scope:** Docs-only comparative research across 10 production AI app builders and coding harnesses to inform WebForge v2's `core/` pipeline and `stacks/<id>/` Stack Profile plugin architecture.  
**Epistemic Labels:** Every substantive claim is tagged `[documented]` (official docs, engineering blogs, or open-source repo code/docs), `[seen in public prompt]` (structure/principles observed in public system-prompt archives without copying prompt text), or `[inferred]` (engineering deduction where primary sources do not publish implementation internals). All cited URLs were live-checked (`HTTP 200`) on 2026-11-25.

---

## 1. Platform-by-Platform Analysis

### 1.1 Lovable (`lovable.dev`)

**Verified Sources:**
- Official Docs: <https://docs.lovable.dev/introduction/welcome>
- Plan Mode & Chat Debugging Docs: <https://docs.lovable.dev/features/plan-mode>
- Chat / Troubleshooting Docs: <https://docs.lovable.dev/features/projects/chat>
- Public Prompt Archive (structure only): <https://github.com/x1xhlol/system-prompts-and-models-of-ai-tools/tree/main/Lovable> and <https://github.com/x1xhlol/system-prompts-and-models-of-ai-tools/blob/main/Lovable/Agent%20Prompt.txt>

1. **Model Emission:** Structured tool calls combining targeted line-range replacement (`lov-line-replace`) for existing files and full-file creation/overwrite (`lov-write`) only for new files or major rewrites `[seen in public prompt]`. Independent tool calls are batched in parallel `[seen in public prompt]`.
2. **Edit Application & Pre-Write Validation:** File edits execute via backend workspace tools against a managed project tree; Lovable does not publish a pre-disk AST rejection gate and instead relies on Vite's bundler and TypeScript build diagnostics immediately after writes `[inferred]`.
3. **Error Detection, Feedback, Caps & Escalation:** Captures Vite compile errors, TypeScript errors, and browser console/runtime exceptions `[documented]`. Provides a native **"Try to fix"** button that feeds diagnostics back into the agent without forcing a manual user prompt `[documented]`. Community/official guidance advises capping automated fix retries at ~2 attempts and escalating to **Plan Mode** (read-only diagnosis) or manual **Dev Mode** edits when errors cascade `[documented]`.
4. **Preview Runtime & Stack Definition:** Remote/sandboxed **Vite + React + TypeScript + Tailwind CSS + shadcn/ui** preview rendered inside an iframe `[documented]`. The stack is hard-locked to React/Vite on the frontend with Supabase for backend/DB/edge functions—arbitrary server runtimes or alternative frontend frameworks are not pluggable `[documented]`.
5. **Context Management:** Injects current workspace context selectively and instructs the agent to inspect already-provided snippets before calling file-read or search tools `[seen in public prompt]`. Supports project-level knowledge/instructions alongside chat history `[documented]`.
6. **Staying On-Design:** Enforces a strict **semantic design-token discipline** centered on `index.css` CSS variables and `tailwind.config.ts` paired with pre-installed `shadcn/ui` primitives `[seen in public prompt]`. Instructs the model to avoid raw hardcoded utility colors (`text-white`, `bg-black`) in components and instead theme via root tokens `[seen in public prompt]`.
7. **Planning, Sub-Agents, Checkpoints & Rollback:** Dedicated **Plan Mode** lets users align on architecture or diagnose recurring bugs before mutating files `[documented]`. Maintains granular per-turn version history allowing one-click revert to the last known working state `[documented]`. No user-visible parallel sub-agent authoring loop `[inferred]`.
8. **Weaker Models & Cost Control:** Runs on curated frontier cloud models (primarily Anthropic Claude Sonnet variants) rather than user-supplied weak local models `[inferred]`. Cost is controlled via surgical line-replacement tools (`lov-line-replace`), parallel tool batching, and credit/usage caps `[documented]` `[seen in public prompt]`.
9. **Admitted Failure Modes:** "File rewrite fatigue" (rewriting whole files introduces regressions), cascading error loops that drain credits if users click "Try to fix" repeatedly instead of reverting or using Plan Mode, and inability to run non-web/arbitrary backend stacks `[documented]`.

---

### 1.2 Replit Agent (`replit.com`)

**Verified Sources:**
- Agent Overview Docs: <https://docs.replit.com/features/agent/overview>
- Checkpoints & Rollbacks Docs: <https://docs.replit.com/features/version-control/checkpoints-and-rollbacks>
- Automated App Testing Docs: <https://docs.replit.com/features/agent/app-testing>
- Agent v2 & Agent 3 Engineering Blogs: <https://replit.com/blog/agent-v2> and <https://replit.com/blog/introducing-agent-3-our-most-autonomous-agent-yet>
- Public Tool Schema Archive (structure only): <https://github.com/x1xhlol/system-prompts-and-models-of-ai-tools/blob/main/Replit/Tools.json>

1. **Model Emission:** Typed JSON function/tool calls covering file writes, surgical edits, semantic code search, package installation, database operations, and shell commands `[documented]` `[seen in public prompt]`.
2. **Edit Application & Pre-Write Validation:** Edits apply directly inside the Repl's isolated Linux container, followed by execution verification (server boot checks, LSP/compiler checks, and browser tests) rather than a single static pre-write gate `[documented]`.
3. **Error Detection, Feedback, Caps & Escalation:** Replit Agent 3 pairs **REPL-based execution verification** with an autonomous **browser-driving Verifier / App Testing loop** that opens the running preview, clicks buttons, submits forms, inspects console/network errors, and self-corrects failures `[documented]`. When autonomous verification cannot resolve an issue or drifts, users roll back to a checkpoint `[documented]`.
4. **Preview Runtime & Stack Definition:** Remote Linux container (Nix-backed Replit workspace) running real local dev processes (`npm`, `python`, Postgres, etc.) exposed via live preview proxy `[documented]`. Multi-stack support is native via container/Nix environment definitions and project templates `[documented]`.
5. **Context Management:** Moved away from a single monolithic ReAct agent (which suffered from context bloat and compounding errors) to a **Manager + scoped Editor + Verifier multi-agent hierarchy** where each sub-agent receives only the tools and context needed for its subtask `[documented]`.
6. **Staying On-Design:** Uses curated full-stack starter templates, visual/screenshot inspection during browser testing, and explicit plan confirmation before scaffolding `[documented]`.
7. **Planning, Sub-Agents, Checkpoints & Rollback:** Mandatory upfront **Plan** step with user approval `[documented]`. Specialized Manager / Editor / Verifier sub-agents `[documented]`. **Full-state Checkpoints** snapshot files, dependencies, runtime config, database state, *and* AI conversation memory together—rollback restores all four atomically like a game save point `[documented]`.
8. **Weaker Models & Cost Control:** Uses frontier cloud models internally; does not target weak user-hosted local models `[inferred]`. Controls cost and reliability by scoping sub-agent toolsets and context windows `[documented]`.
9. **Admitted Failure Modes:** Explicitly coined **"Potemkin interfaces"**—apps that compile and look visually finished but contain dead buttons, unwired forms, or mock placeholders `[documented]`. Also documented monolithic-agent context bloat and compounding error rates prior to multi-agent isolation `[documented]`.

---

### 1.3 Emergent (`emergent.sh`)

**Verified Sources:**
- Platform Overview: <https://emergent.sh/>
- Official Help Center: <https://help.emergent.sh/>
- Engineering Blog: <https://emergent.sh/blog>
- Temporal Infrastructure Case Study: <https://temporal.io/resources/case-studies/emergent>

1. **Model Emission:** Structured multi-step tool executions (hundreds of tool calls per full-stack build) orchestrated across specialized agents `[documented]`.
2. **Edit Application & Pre-Write Validation:** Code is written into isolated Kubernetes cloud sandboxes and validated by automated build/test agents across frontend routes and backend API endpoints before deployment `[documented]`.
3. **Error Detection, Feedback, Caps & Escalation:** Captures build logs, TypeScript/lint errors, database migration logs, and API/route test failures `[documented]`. Supports pasting stack traces and dropping UI screenshots into chat for targeted layout/CSS fixes `[documented]`. Long-running orchestration runs on **Temporal Cloud**, decoupling workflow state from sandbox pods so OOM crashes recover cleanly without losing agent state `[documented]`.
4. **Preview Runtime & Stack Definition:** Isolated remote Kubernetes cloud sandboxes serving live preview URLs (`*.preview.emergentagent.com`) plus Expo builds for React Native mobile `[documented]`. Opinionated full-stack defaults (React / FastAPI or Node / MongoDB) `[documented]`.
5. **Context Management:** Isolates memory across role-specific agents and provides explicit **project forking** to reset an overgrown conversation context window while preserving the working codebase `[documented]`.
6. **Staying On-Design:** Dedicated UI/UX design role in the multi-agent pipeline plus screenshot-based visual bug-fix iterations `[documented]`.
7. **Planning, Sub-Agents, Checkpoints & Rollback:** Coordinated multi-agent pipeline (planning, UI/UX, frontend, backend, DB schema, QA/testing, deployment) `[documented]`. Supports **rollback** to prior stable states and **forking** to start clean sessions `[documented]`.
8. **Weaker Models & Cost Control:** Cloud-hosted frontier models billed via credits; no user-hosted weak local model mode `[inferred]`.
9. **Admitted Failure Modes:** Early tightly coupled sandbox pods suffered OOM kills during `npm install` or heavy test suites (prompting the move to Temporal orchestration) `[documented]`. Also notes recurring package/peer-dependency error loops burning credits and extended sessions hitting context-window degradation requiring a manual fork `[documented]`.

---

### 1.4 Aura (`aura.build`)

**Verified Sources:**
- Official Site: <https://www.aura.build/>
- Templates Catalog: <https://www.aura.build/templates>
- Components Catalog: <https://www.aura.build/components>
- Changelog: <https://www.aura.build/changelog>
- Pricing / Capabilities: <https://www.aura.build/pricing>

1. **Model Emission:** Primarily emits clean, self-contained **HTML + Tailwind CSS + minimal vanilla JS** (with optional React/Next.js export), plus section-level edits driven by visual/prompt controls `[documented]`.
2. **Edit Application & Pre-Write Validation:** Lightweight no-build-step rendering directly in the browser preview; avoids complex bundler/TypeScript failure modes altogether by targeting plain HTML/Tailwind by default `[documented]` `[inferred]`.
3. **Error Detection, Feedback, Caps & Escalation:** Minimal compile-error surface because default output is plain HTML/Tailwind with zero package build step; visual layout issues are corrected via direct section controls or follow-up visual prompts `[documented]` `[inferred]`.
4. **Preview Runtime & Stack Definition:** In-browser static HTML + Tailwind preview (zero build step) with clean export to HTML/CSS/JS, React/Next.js, and Figma `[documented]`. Stack is design-first static web rather than arbitrary full-stack runtimes `[documented]`.
5. **Context Management:** Structured **Prompt Builder** (layout, typography, palette, animation parameters) plus `@`-mentioning specific curated templates or reusable sections directly into the generation thread `[documented]`.
6. **Staying On-Design:** Core strength of Aura: **800–1,300+ curated templates and modular section blocks**, remix-first workflow (start from a proven design instead of a blank canvas), strict Tailwind design-token consistency, and direct visual section/typography overrides `[documented]`.
7. **Planning, Sub-Agents, Checkpoints & Rollback:** Upfront structured Prompt Builder acts as a deterministic design plan before generation `[documented]`. No multi-agent code orchestration; relies on section-by-section visual remixing `[documented]` `[inferred]`.
8. **Weaker Models & Cost Control:** Uses hosted commercial frontier design models (credits/tier-based); keeps output reliable by constraining the target format (HTML/Tailwind + curated templates) `[documented]` `[inferred]`.
9. **Admitted Failure Modes:** Plain HTML/Tailwind output cannot natively model complex multi-page client state trees or full-stack backends without manual conversion into React/Next.js components; vague prompts still yield generic layouts unless users pick templates or use structured prompt parameters `[documented]` `[inferred]`.

*Note on primary sources:* Aura does not publish an open-source codebase or deep engineering blog; internal parser/validator implementation details remain unpublished `[inferred]`.

---

### 1.5 Bolt.new / `bolt.diy` (StackBlitz)

**Verified Sources:**
- Bolt.new Open Source Repo: <https://github.com/stackblitz/bolt.new>
- `bolt.diy` Open Source Repo: <https://github.com/stackblitz-labs/bolt.diy>
- `bolt.diy` Official Docs: <https://stackblitz-labs.github.io/bolt.diy/>
- Bolt Support Portal: <https://support.bolt.new/>
- Public Prompt Archive (structure only): <https://github.com/x1xhlol/system-prompts-and-models-of-ai-tools/tree/main/Open%20Source%20prompts/Bolt>

1. **Model Emission:** Streams custom XML-style tagged blocks inside markdown—`<boltArtifact>` containers holding `<boltAction type="file">` (full file writes) and `<boltAction type="shell">` (terminal commands such as `npm install` or `npm run dev`) `[documented]` `[seen in public prompt]`. `bolt.diy` also introduced diff/patch modes for incremental updates `[documented]`.
2. **Edit Application & Pre-Write Validation:** A streaming parser extracts `<boltAction>` blocks live and writes them directly into the **WebContainer** virtual filesystem, then runs queued shell actions `[documented]`. There is no pre-write static AST gate rejecting malformed files before touching the WebContainer FS `[inferred]`.
3. **Error Detection, Feedback, Caps & Escalation:** Captures terminal/dev-server errors and preview runtime errors, surfacing an error banner with a **"Fix with AI"** trigger that feeds the captured alert back into chat `[documented]`. Uncapped repeated fixing on complex errors can loop and burn tokens `[documented]`.
4. **Preview Runtime & Stack Definition:** **StackBlitz WebContainers**—an in-browser WebAssembly Node.js runtime + Service Worker dev server `[documented]`. Supports any JS/TS framework that runs on Node inside WebContainers (Vite/React, Astro, Vue, Svelte, Next.js, etc.), defined via starter templates and `package.json`, but cannot run native C/C++ binaries, Docker, or standard Python `pip` packages `[documented]`.
5. **Context Management:** `bolt.diy` added **Context Optimization** (`selectContext`) and summary generation to select only relevant files per turn instead of sending the entire project, plus **file locking** to stop the LLM from accidentally modifying protected files `[documented]`.
6. **Staying On-Design:** Relies primarily on system prompt rules and starter templates (Vite + Tailwind + Lucide) rather than a strict harness-enforced component slot engine `[documented]` `[seen in public prompt]`.
7. **Planning, Sub-Agents, Checkpoints & Rollback:** Supports version snapshots / Git revert and GitHub sync `[documented]`. Operates primarily as a single-agent streaming loop without multi-agent contract verification `[documented]`.
8. **Weaker Models & Cost Control:** `bolt.diy` explicitly supports local models (Ollama, LM Studio, OpenAI-compatible, DeepSeek, etc. via Vercel AI SDK) `[documented]`. However, docs and community reports emphasize that small local models (7B–8B) frequently fail XML artifact formatting or claim *"I cannot directly modify files"*, and Ollama's default 2048-token `num_ctx` silently truncates multi-file prompts unless users raise `num_ctx` to `>= 32k` `[documented]`.
9. **Admitted Failure Modes:** WebContainer limitations (no native binaries, browser memory ceilings), small/weak local models failing `<boltArtifact>` emission, silent truncation on low `num_ctx`, and token-burning fix loops on recurring bundler errors `[documented]`.

---

### 1.6 Vercel v0 (`v0.app` / `v0.dev`)

**Verified Sources:**
- Composite Model Engineering Blog: <https://vercel.com/blog/v0-composite-model-family>
- Effective Coding Agent Blog: <https://vercel.com/blog/how-we-made-v0-an-effective-coding-agent>
- Official Docs: <https://v0.app/docs>
- Public Prompt Archive (structure only): <https://github.com/x1xhlol/system-prompts-and-models-of-ai-tools/blob/main/v0%20Prompts%20and%20Tools/Prompt.txt>

1. **Model Emission:** Structured code project blocks (`CodeProject` / file blocks) and targeted QuickEdit patches emitted through a **composite model pipeline** (frontier reasoning base model + specialized fine-tuned streaming post-processing / autofix models) `[documented]` `[seen in public prompt]`.
2. **Edit Application & Pre-Write Validation:** Uniquely uses a **streaming post-processing & deterministic + model-driven autofix pipeline** (*"LLM Suspense"*) that intercepts and repairs common framework syntax errors, hallucinated imports, or deprecated APIs *during* streaming and in a **final-pass validation layer** before the preview breaks `[documented]`.
3. **Error Detection, Feedback, Caps & Escalation:** Vercel notes that raw LLMs writing web code exhibit error rates up to ~10%; v0 traps errors across streaming post-processing, final-pass static/runtime validation, and Next.js preview error capture with automated/one-click fix recovery `[documented]`.
4. **Preview Runtime & Stack Definition:** Managed Next.js / React runtime sandbox optimized specifically for Next.js App Router, React, Tailwind CSS, and `shadcn/ui` `[documented]`. Deeply opinionated toward the Vercel/Next.js stack rather than arbitrary pluggable backend runtimes `[documented]`.
5. **Context Management:** Uses **intent-based dynamic context injection** (embeddings + keyword matching) to inject exact, version-accurate framework docs and curated read-only filesystem examples on demand—preserving prompt-cache efficiency and avoiding "telephone game" loss from extra summarizer hops `[documented]`.
6. **Staying On-Design:** First-class built-in `shadcn/ui` component library + Tailwind CSS design system guidelines baked directly into both fine-tuning (Reinforcement Fine-Tuning) and system prompts `[documented]` `[seen in public prompt]`.
7. **Planning, Sub-Agents, Checkpoints & Rollback:** Supports versioned generations (v1, v2, v3...) with instant rollback and diff inspection; relies on its composite pipeline (planner/frontier model + specialized autofix/QuickEdit models) rather than unmanaged parallel writer agents `[documented]`.
8. **Weaker Models & Cost Control:** Solves weak-spot reliability and latency through **model specialization (composite architecture)**: frontier model for reasoning/architecture + fast fine-tuned specialist models for streaming fixes and QuickEdits `[documented]`.
9. **Admitted Failure Modes:** Static training cutoffs causing stale Next.js / AI SDK API usage (~10% baseline LLM error rate without autofixers), and lossy summarization ("telephone game") when relying on naive intermediate summarizers `[documented]`.

---

### 1.7 Dyad (`dyad-sh/dyad`) — Closest Open-Source Analog to WebForge

**Verified Sources:**
- GitHub Repo: <https://github.com/dyad-sh/dyad>
- Official Architecture Doc: <https://github.com/dyad-sh/dyad/blob/main/docs/architecture.md>
- Official Docs Hub: <https://www.dyad.sh/docs>
- Local Models Guide: <https://www.dyad.sh/docs/guides/ai-models/local-models>
- Templates Guide: <https://www.dyad.sh/docs/templates>
- Large Apps / Smart Context Guide: <https://www.dyad.sh/docs/guides/large-apps>

1. **Model Emission:** Custom XML-style tagged blocks (`<dyad-write path="...">`, `<dyad-search-replace path="...">`, `<dyad-delete>`, `<dyad-rename>`, `<dyad-add-dependency>`) in streaming text, plus **Turbo Edits / Fuzzy Turbo Edits** and native tool-calling modes `[documented]`.
2. **Edit Application & Pre-Write Validation:** Electron Main Process (Node.js) receives parsed file operations from the Renderer via IPC and commits them to the local project directory (in-place on disk) `[documented]`. TypeScript typechecking runs locally via the **Problems tab / Auto-fix TypeScript** pipeline after edits `[documented]`.
3. **Error Detection, Feedback, Caps & Escalation:** Runs local TypeScript compiler (`tsc`) checks to detect broken imports, type mismatches, and syntax errors, plus captures local dev server / preview runtime errors, surfacing them in a Problems tab with an Auto-Fix loop `[documented]`.
4. **Preview Runtime & Stack Definition:** **Local native process** (`npm run dev` spawned by Electron Main Process directly on the user's machine—full local disk/CPU, no WebContainer memory limits) rendered inside an iframe/webview `[documented]`. Stacks are extensible via **Templates** (React/Vite, Next.js, community GitHub templates), where each template bundles its own `AI_RULES.md` stack rules and optional UI component tagger for click-to-edit `[documented]`.
5. **Context Management:** By default injects the full small codebase; for larger projects, **Smart Context** (and Deep Smart Context) uses a lightweight pre-filter model or user-specified glob paths (`src/**`) to select only relevant files `[documented]`.
6. **Staying On-Design:** Templates ship with `AI_RULES.md` + pre-configured styling/component kits (Tailwind + shadcn/ui) and optional React/Next.js component taggers enabling *Select UI to Edit* `[documented]`.
7. **Planning, Sub-Agents, Checkpoints & Rollback:** Supports **Build, Ask, Agent, and Plan** modes `[documented]`. Tracks local version history / Git commits per turn so users can revert bad edits cleanly `[documented]`.
8. **Weaker Models & Cost Control:** Explicitly supports local models (Ollama, LM Studio, custom OpenAI-compatible endpoints) `[documented]`. Uses small/cheap models for Smart Context file selection and faster Turbo Edits `[documented]`.
9. **Admitted Failure Modes:** Explicitly documents three critical local-model failures: (a) **"does not support thinking" crashes** when default reasoning `effort: medium` is sent to non-reasoning local models; (b) **smaller local models failing tool-call formatting** and replying with plain chat text instead of file edits; and (c) **context exhaustion** because Build-mode system prompts consume thousands of tokens before project files are even loaded `[documented]`.

---

### 1.8 OpenCode (`anomalyco/opencode`)

**Verified Sources:**
- GitHub Repo: <https://github.com/anomalyco/opencode>
- Official Docs: <https://opencode.ai/docs/>
- Tools Docs: <https://opencode.ai/docs/tools/>
- Permissions & `doom_loop` Docs: <https://opencode.ai/docs/permissions/>
- Agents Docs: <https://opencode.ai/docs/agents/>
- LSP Integration Docs: <https://opencode.ai/v1/docs/lsp/>

1. **Model Emission:** Native structured tool calls (`read`, `write`, `edit`, `bash`, `glob`, `grep`, etc.) `[documented]`.
2. **Edit Application & Pre-Write Validation:** The `edit` tool (`tool/edit.ts`) applies search-and-replace through a **multi-tier strict-to-fuzzy replacer cascade** (`SimpleReplacer` → `LineTrimmedReplacer` → `BlockAnchorReplacer` → `WhitespaceNormalizedReplacer` → `IndentationFlexibleReplacer`, ~9 tiers total) so minor LLM whitespace drift does not break edits `[documented]`. Immediately queries attached **LSP servers** after writes to return file diagnostics `[documented]`.
3. **Error Detection, Feedback, Caps & Escalation:** Integrates real **LSP diagnostics** across languages directly into tool outputs `[documented]`. Enforces an explicit **`doom_loop` guardrail**: if the agent invokes the same tool with identical inputs 3 consecutive times, OpenCode intercepts and defaults to `"ask"` (pausing for human intervention rather than spinning forever) `[documented]`.
4. **Preview Runtime & Stack Definition:** Terminal/desktop/web general-purpose coding agent operating directly on local files via PTY shell; language/stack agnostic via pluggable **LSP server configs** `[documented]`.
5. **Context Management:** Implements progressive tool-output pruning and automated **context compaction** (summarizing older turns while keeping a recent protection window) `[documented]`.
6. **Staying On-Design:** General coding agent—relies on repo-local rules (`AGENTS.md`) rather than a built-in UI component kit `[documented]`.
7. **Planning, Sub-Agents, Checkpoints & Rollback:** Splits primary modes into **`build`** (full write access) and **`plan`** (read-only exploration) plus custom scoped sub-agents `[documented]`. Captures lightweight **Git worktree snapshots** before/after every step, enabling instant `/undo` (restores files + pulls prompt back into composer) and `/redo` `[documented]`.
8. **Weaker Models & Cost Control:** Provider-agnostic (supports local OpenAI-compatible / vLLM / Ollama models via AI SDK) `[documented]`.
9. **Admitted Failure Modes:** Public GitHub issues highlight two vital failure modes: (a) **"Diagnostic Trap"**—when a file edit succeeds but the LSP returns pre-existing warnings/errors, weak models misread the tool output as a failed edit and loop retrying the same patch; and (b) **Compaction-induced doom loops** on local models (e.g., Qwen-Coder via vLLM) where pruned tool outputs (`[Old tool result content cleared]`) or read-size truncation cause the agent to repeatedly re-read or recursively compact `[documented]`.

---

### 1.9 DeepSeek Harness (`deepseek-ai/deepseek-harness`)

**Verified Sources:**
- Official GitHub Repo: <https://github.com/deepseek-ai/deepseek-harness>
- Architecture Specification: <https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/architecture.md>
- GitHub API Docs Directory (`docs/agent-lifecycle.md`, `docs/api-gateway.md`, `docs/architecture.md`): <https://api.github.com/repos/deepseek-ai/deepseek-harness/contents/docs>

1. **Model Emission:** Pluggable loop supporting standard tool calls (`tool/call` → `tool/result`) as well as **Programmatic Tool Calling (PTC)** where the model emits code against generated tool SDKs inside a sandbox `[documented]`.
2. **Edit Application & Pre-Write Validation:** Tool calls pass through an explicit 4-stage lifecycle gate: **`pre-execute` → `guard` → `execute` → `post-execute`** `[documented]`. Execution runs inside isolated local/container sandboxes (Landlock/Seatbelt/Docker/E2B) `[documented]`.
3. **Error Detection, Feedback, Caps & Escalation:** In coding/SWE-bench repair workflows, test/compiler failures inside isolated sandboxes (`--network none`) emit structured `tool/result` events back into the append-only session stream; turn state machines (`idle`, `running`, `maintenance`) and plugin guards bound retries `[documented]`.
4. **Preview Runtime & Stack Definition:** Built on **Cordis (`@deepseek-ai/cordis`)**, an *"everything-is-a-plugin"* composition kernel with zero hardcoded stack assumptions `[documented]`. Profiles (`web`, `headless`, `sdk`, `acp`), tool registries, sandboxes, and agent loops are mounted as reversible plugins with dependency injection (`inject`) and automatic effect unwinding on unload `[documented]`.
5. **Context Management:** **Event-sourced, append-only session log** (`"Model-visible means recorded"`) persisted in JSONL/SQLite `[documented]`. Every context window sent to the model is a **derived projection** over the immutable log `[documented]`. **Shadow compaction** (`dsh-compaction`) never deletes history—it appends `compaction/start`, `compaction/summary`, and `compaction/end` log events and attaches a `surfaceOp: { op: 'replace', startSeq, endSeq }` projection so full replay and auditability remain intact `[documented]`.
6. **Staying On-Design:** General agent runtime/harness (not a UI builder); stack/domain rules are supplied via plugins and `AGENTS.md` `[documented]`.
7. **Planning, Sub-Agents, Checkpoints & Rollback:** Pluggable agent loops (`ReactLoopAgent` or external sub-agent runners) with deterministic **session replay and forking** directly from the immutable event log `[documented]`.
8. **Weaker Models & Cost Control:** Model-adapter plugin layer tracks exact token spend, prompt-cache hits, and reasoning trajectories per turn in the append-only session log `[documented]`.
9. **Admitted Failure Modes:** Architecture specifically designed to eliminate mutable-state bugs, opaque "black-box" chat histories that cannot be replayed or debugged, and destructive compaction that loses ground truth `[documented]`.

---

### 1.10 Cline (`cline/cline`) — Optional Reference for Local/Weak Models

**Verified Sources:**
- GitHub Repo: <https://github.com/cline/cline>
- Official Docs: <https://docs.cline.bot/cline-overview>
- Shadow Git Checkpoints Docs: <https://docs.cline.bot/core-workflows/checkpoints>
- Auto-Compact Context Docs: <https://docs.cline.bot/features/auto-compact>

1. **Model Emission:** Dual edit tools: `replace_in_file` (SEARCH/REPLACE blocks) for surgical patches and `write_to_file` for new files or full rewrites; supports **toggling Native Tool Calling OFF** in favor of XML tool parsing for weaker/local models `[documented]`.
2. **Edit Application & Pre-Write Validation:** Order-invariant multi-diff search-and-replace matching with model-specific prompt formatting tweaks; falls back cleanly to `write_to_file` when search blocks mismatch `[documented]`.
3. **Error Detection, Feedback, Caps & Escalation:** Reads VS Code diagnostics (Problems/LSP) and terminal output after every edit/command `[documented]`.
4. **Preview Runtime & Stack Definition:** IDE-native local execution + built-in headless browser tool for inspecting localhost web previews; fully stack-agnostic `[documented]`.
5. **Context Management:** Automated context compaction (`agentic` / `basic` / `off`) summarizing older transcript and tool outputs before hitting context ceilings `[documented]`.
6. **Staying On-Design:** Uses workspace rules files (`.clinerules`) rather than a built-in component catalog `[documented]`.
7. **Planning, Sub-Agents, Checkpoints & Rollback:** Dedicated **Plan vs Act** modes `[documented]`. Invisible **Shadow Git repository** snapshots workspace files before every edit/command without touching the user's real `.git`, enabling one-click diff & restore `[documented]`.
8. **Weaker Models & Cost Control:** Explicitly documents that weak/open-weights models break on native tool-calling schemas and strict SEARCH/REPLACE whitespace—mitigated by disabling native tool calling (XML fallback), order-invariant diffing, and Plan/Act separation `[documented]`.
9. **Admitted Failure Modes:** `"SEARCH block does not match anything in the file"` loops on stale context, truncation on full-file `write_to_file`, and summarizer hooks occasionally dropping vital working context during compaction `[documented]`.

---

## 2. Cross-Platform Comparison Matrix

| Platform | 1. Emission Format | 2. Pre-Write / Post-Write Validation | 3. Error Detection & Loop Caps | 4. Preview & Stack Model | 5. Context Management | 6. Design / Library Fidelity | 7. Plan / Sub-Agents / Rollback | 8. Weak Models & Cost | 9. Top Admitted Failure Modes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Lovable** | Tool calls: `lov-line-replace` + `lov-write` | Post-write Vite + TS build checks | Vite/TS/console + "Try to fix" (advised cap: 2 → Plan Mode) | Remote Vite+React sandbox (hard-locked stack) | Selective file snippets + project knowledge | Strict `index.css` semantic tokens + `shadcn/ui` | Plan Mode; per-turn version history rollback | Frontier cloud only; surgical line edits save tokens | Whole-file rewrite regressions; credit-draining fix loops |
| **Replit Agent** | Typed JSON tool calls | Post-write server boot + browser Verifier | REPL execution + autonomous Browser App Testing | Remote Nix Linux container (multi-stack) | Manager → scoped Editor & Verifier sub-agents | Templates + visual browser verification | Upfront Plan; Manager/Editor/Verifier; atomic File+DB+Memory checkpoints | Frontier cloud; scoped sub-agent toolsets | "Potemkin interfaces" (pretty UI, dead logic); monolithic context bloat |
| **Emergent** | Multi-step tool calls across agents | K8s sandbox build + automated QA test agent | Build/migration/API logs + screenshot bug drops; Temporal crash recovery | Remote K8s cloud sandboxes + Expo (opinionated full-stack) | Role-isolated memory + project forking to reset context | Dedicated UI/UX agent + screenshot review | Multi-agent roles; rollback + project forking | Cloud frontier models (credit-billed) | Sandbox OOM kills (fixed via Temporal); dependency loops; context decay |
| **Aura** | Plain HTML + Tailwind + minimal JS (React export) | No-build-step browser render (tiny error surface) | Visual section controls + follow-up prompts | In-browser static HTML/Tailwind (design-first) | Structured Prompt Builder + `@` template/section injection | 800–1,300+ curated templates & blocks; remix-first | Prompt Builder plan; no multi-agent writes | Cloud hosted; narrow HTML/Tailwind target boosts reliability | Weak for complex client state trees / full-stack without manual conversion |
| **Bolt.new / `bolt.diy`** | `<boltArtifact>` / `<boltAction>` XML + diffs | Streaming write directly to WebContainer FS | Terminal + preview alerts + "Fix with AI" | In-browser WebContainers (JS/TS only; no native bins) | `selectContext` file picker + file locking | System prompt + starter templates | Snapshots + GitHub sync; single-agent loop | `bolt.diy` supports Ollama/local (`>=32k num_ctx` needed) | 7B–8B local models fail XML tags; low `num_ctx` truncation; fix loops |
| **v0 (Vercel)** | `CodeProject` blocks + QuickEdit patches | **Streaming autofix** (*LLM Suspense*) + final-pass gate | Deterministic + fine-tuned autofixers + Next.js preview | Managed Next.js sandbox (Vercel stack-locked) | Intent-based doc & example RAG (cache-friendly) | Built-in `shadcn/ui` + Tailwind RFT fine-tuning | Versioned generations + rollback; composite specialist models | Composite architecture: frontier + fast fine-tuned fixers | ~10% baseline raw LLM error rate; stale framework training cutoffs |
| **Dyad** | `<dyad-write>` / `<dyad-search-replace>` + Turbo Edits | Local disk IPC write + local `tsc` Problems check | Local `tsc` Problems tab + preview errors + Auto-Fix | Local native `npm run dev` (extensible via Templates + `AI_RULES.md`) | Full repo (small) / Smart Context pre-filter + globs | Template-bundled `AI_RULES.md`, UI kits & click-to-edit tagger | Build/Ask/Agent/Plan modes; local Git version history | Supports Ollama/local; cheap model for Smart Context | `effort: medium` crashes non-thinking local models; prompt bloat; weak-model tool failure |
| **OpenCode** | Native tool calls (`edit`, `write`, `bash`, etc.) | **9-tier fuzzy replacer cascade** + instant LSP check | Real LSP diagnostics + **`doom_loop`** (3 identical calls → pause/ask) | Local PTY + pluggable LSP configs (stack-agnostic) | Progressive tool pruning + context compaction | Repo-local `AGENTS.md` | `build` vs `plan` + custom sub-agents; Git snapshot `/undo` `/redo` | Provider-agnostic (local vLLM/Ollama supported) | **Diagnostic Trap** (LSP warnings misread as failed edit); compaction doom loops on local models |
| **DeepSeek Harness** | Tool calls + Programmatic Tool Calling (PTC) | **4-stage gate**: `pre-execute` → `guard` → `execute` → `post-execute` | Isolated sandbox test/compile events in append-only log | **Cordis plugin kernel** (zero hardcoded stacks) | **Event-sourced append-only log** + non-destructive shadow compaction | Plugin-supplied domain rules | Pluggable loops; deterministic replay & forking | Model-adapter plugin logs tokens, cache hits & trajectories per turn | Built specifically to avoid black-box mutable history & lossy compaction |
| **Cline** | `replace_in_file` + `write_to_file` (XML fallback) | Order-invariant multi-diff + VS Code Problems | IDE Problems + terminal + headless browser check | Local IDE + headless browser (stack-agnostic) | Auto-compact (`agentic`/`basic`/`off`) | `.clinerules` | Plan vs Act; **Shadow Git** checkpoints & restore | Toggle native tool calling OFF for weak/local models | SEARCH mismatch loops; full-file truncation; compaction losing working context |

---

## 3. Adopt / Adapt / Reject Decisions for WebForge v2

Every decision below maps directly to our stack-agnostic `core/` + `stacks/<id>/` design, requirements `R1–R10`, and the observed failure evidence (including the recorded Project 6 failure where a weak local model was misrouted into `DEBUG` mode and burned **51,841 chars of reasoning trace** over 540s before emitting zero complete file blocks).

### ADOPT (Use Directly)

1. **Cordis-Style Plugin Boundary (`core/` knows zero frameworks; everything stack-specific lives in `stacks/<id>/`)**
   - *Evidence:* DeepSeek Harness (`everything-is-a-plugin` architecture, reversible service mounting) + Dyad (Templates bundling their own `AI_RULES.md` + taggers) + OpenCode (pluggable LSP per stack) `[documented]`.
   - *Effect on WebForge:* `core/` implements stages, event-sourced session log, gate runner, repair ladder, checkpoints, QA, model profiles, and observability with a CI check forbidding any mention of React, JSX, Babel, Tailwind, npm, or Vite. React (Phase 2–3) and Bun (Phase 10) become clean `stacks/<id>/` plugins implementing one normalized diagnostic schema `{file, line, col, code, message, severity, excerpt}`.

2. **Append-Only Event-Sourced Session Log + Non-Destructive Shadow Compaction**
   - *Evidence:* DeepSeek Harness (`"Model-visible means recorded"`, append-only log, `surfaceOp` projection for compaction) `[documented]`.
   - *Effect on WebForge:* Satisfies `R9` (Observability) and eliminates the recorded blind spot where the user couldn't even tell which model ran. Every turn records exact `modelId`, parameters (`temperature`, `maxTokens`, `thinking/effort`), stage timings, gate diagnostics, repair level reached, and exact `abortReason`. "Copy diagnostics" exports a clean structured summary without 40-line stack-frame noise.

3. **Explicit `doom_loop` Detection + Hard Per-Signature & Per-Episode Caps**
   - *Evidence:* OpenCode (`doom_loop` triggers after 3 repeated identical calls and pauses) + Lovable (2-attempt cap before escalating to Plan Mode or reverting) `[documented]`.
   - *Effect on WebForge:* Satisfies `R3`. Our repair ladder hashes normalized error signatures (`file + code + message`) and halts immediately on repeat signatures, non-convergence (error count not decreasing), or cap exhaustion—falling back to the verified library section or last green checkpoint instead of looping for 10 minutes.

4. **Atomic Last-Green-Checkpoint Invariant ("Current Project" = Last Green State)**
   - *Evidence:* Replit Agent (atomic game-save Checkpoints/Rollbacks) + Cline (Shadow Git snapshots) + OpenCode (Git worktree `/undo`) `[documented]`.
   - *Effect on WebForge:* Satisfies `R4`. Edits stage in a candidate transaction buffer and MUST pass the Stack Profile's parse + import-resolution gate (`R2`) and preview health check before committing as a green checkpoint. Aborts, timeouts, or cap hits roll back automatically so a failed build is *never* saved as a broken project.

5. **Deterministic Autofixers Before Any Model Call + Same Transform in Gate and Preview**
   - *Evidence:* Vercel v0 (deterministic + streaming autofixers catching ~10% baseline LLM error rates before preview) `[documented]`.
   - *Effect on WebForge:* Satisfies `R2`, `R3`, `R10`. Every Stack Profile bundles offline deterministic autofixers keyed by diagnostic code (e.g., stripping stray TS annotations in `.jsx` or switching extension to `.tsx`, fixing missing default exports, stripping illegal `@tailwind` CSS directives) and runs the **exact same offline compiler/transform** in both the pre-commit gate and the offline preview—making gate/preview disagreement impossible.

6. **Separate Tool Execution Status from Diagnostic Output (Avoid OpenCode's "Diagnostic Trap")**
   - *Evidence:* OpenCode GitHub issue on models misinterpreting post-edit LSP warnings as failed writes `[documented]`.
   - *Effect on WebForge:* Gate responses cleanly separate `applied: true/false` from `diagnostics: [...]` and strip unrelated pre-existing warnings so weak models never panic-rewrite valid files.

7. **Explicit Non-Thinking / Reasoning-Budget Controls Per Model Profile**
   - *Evidence:* Dyad (`effort: medium` crashing local Ollama models; massive prompt overhead choking small context windows) + our own Project 6 evidence (51,841 chars of reasoning trace starving output tokens) `[documented]` `[inferred from WebForge run]`.
   - *Effect on WebForge:* Satisfies `R8`. Model profiles (`low` / `medium` / `high`) control reasoning/thinking token caps, disable unsupported `reasoning_effort` params on local models, enforce lean prompts, and prevent reasoning traces from starving file output.

---

### ADAPT (Modify Specifically for Weak Local Models + Stack-Agnostic Harness)

1. **Harness-Assembled Verified Component Slots Instead of Verbatim Copying (Adapting Aura + Lovable + v0)**
   - *Evidence:* Aura (remixing curated modular sections via `@` blocks) + Lovable (`index.css` semantic tokens) + v0 (`shadcn/ui` primitives) `[documented]` `[seen in public prompt]`. However, Lovable/v0 still ask frontier models to emit full JSX/TSX code.
   - *Effect on WebForge:* Satisfies `R1` & `H1`. Weak local models fail verbatim TSX copying. WebForge adapts this into **Plan → Assemble → Fill**: the model picks compatible library components (filtered by Stack Profile) and emits compact typed JSON/slot content (copy, links, metrics, pricing tiers, token theme choice), while the **harness copies the verified component source files deterministically** and wires them together. High-reliability models may opt into freeform mode (`R8`), while `low`-reliability models default to slot-mode.

2. **Strict-to-Fuzzy Targeted Patching (Adapting OpenCode's Replacer Cascade + Lovable's `lov-line-replace` + Cline's XML Fallback)**
   - *Evidence:* OpenCode (9-tier strict-to-fuzzy replacer cascade) + Lovable (`lov-line-replace`) + Cline (XML fallback when weak models fail native tool calling) `[documented]`.
   - *Effect on WebForge:* Satisfies `R3`. At Repair Level 2, instead of re-sending whole files or requiring fragile byte-exact diffs, WebForge sends only a narrow ±15-line excerpt around the diagnostic line and applies patches through a strict-to-trimmed matcher (rejecting ambiguous matches cleanly and escalating to Level 3 section regeneration). For `low` model profiles, avoid forcing native JSON tool-calling schemas when models perform better on strict tagged/JSON slot schemas.

3. **Lightweight Preview Verification & Quality Gates (Adapting Replit's Browser Verifier)**
   - *Evidence:* Replit Agent 3 (browser verification catching "Potemkin interfaces") `[documented]`. Full autonomous browser-clicking agents are too slow/expensive for 30 tok/s local models.
   - *Effect on WebForge:* Satisfies `R7`. Instead of an LLM-driven browser loop, WebForge runs **fast, deterministic DOM/CSS QA checks** inside the preview sandbox after every build: (a) non-empty mount check, (b) zero runtime console errors, (c) library `data-wf-component` markers present for planned sections, (d) WCAG contrast `>= 4.5:1` computed across rendered text/background pairs (preventing white-on-white), and (e) `scrollWidth <= clientWidth` at `375px` mobile width.

4. **Scoped Sub-Agents Only with Written Contract & Merge Gate (Adapting Replit + Emergent)**
   - *Evidence:* Replit (Manager → Editor → Verifier with restricted tools) + Emergent (isolated role memory) `[documented]`.
   - *Effect on WebForge:* Satisfies `R5`. Weak/low-reliability models run **sequentially by default**. Parallel sub-agents only activate on capable profiles with an explicit written file-ownership contract (no two agents may write the same file or introduce a second stack), filtered per-agent context, and a deterministic merge gate before preview.

5. **File Locking & Stack-Scoped Context Selection (Adapting `bolt.diy` + Dyad Smart Context + v0 Intent Injection)**
   - *Evidence:* `bolt.diy` (locked files + `selectContext`) + Dyad (Smart Context globs) + v0 (intent-based doc injection without extra summarizer "telephone game") `[documented]`.
   - *Effect on WebForge:* Satisfies `R1` & `R6`. Harness-copied library files (`src/components/library/*`, `ui-tokens.css`, entry mount) are **locked read-only** during Fill/Repair so models cannot corrupt them. Web search stays OFF for blueprint builds (or strictly capped to short factual copy snippets when explicitly toggled on).

---

### REJECT (Explicitly Avoid in WebForge v2)

1. **Pasting Full Library Component TSX Source Into Prompts and Asking Models to Copy Verbatim**
   - *Evidence:* Directly caused our ~395s Babel `as string` failure (`H1`); even frontier platforms (v0, Lovable, Dyad) pre-install components in the workspace rather than asking models to transcribe them `[documented]`.
   - *Effect on WebForge:* Permanently banned in v2 (`R1`). Models only see concise component manifests (ID, compatible stack, typed slot schema), never raw TSX to re-emit.

2. **Unbounded "Fix With AI" Loops Feeding Raw Stack Traces & Whole Files Back to the Same Model**
   - *Evidence:* Admitted credit-burner / failure mode across Lovable, Bolt, Emergent, and OpenCode, and directly reproduced in WebForge's recorded run `[documented]`.
   - *Effect on WebForge:* Replaced by the bounded 4-level Repair Ladder (`R3`) using normalized single-line diagnostics + tight code excerpts.

3. **CDN-Dependent In-Browser Compilers (e.g., Remote `babel-standalone` / Unpinned Runtime Scripts)**
   - *Evidence:* Violates offline reliability and causes gate-vs-preview drift (`H3`, `R10`). Dyad and Bolt avoid CDN compilers via local processes or bundled runtimes `[documented]`.
   - *Effect on WebForge:* Rejected. Every Stack Profile pins and bundles its own offline transform/runtime (`R10`).

4. **Hard-Locking the Core Pipeline to One Framework (Lovable's React/Vite Lock, v0's Next.js Lock, Aura's HTML-Only Lock)**
   - *Evidence:* Makes adding Bun, Vue, Svelte, Astro, or backend stacks require core rewrites `[documented]`.
   - *Effect on WebForge:* Rejected by hard architecture rule—`core/` is strictly stack-agnostic and verified by CI.

5. **Blind Mode Auto-Classification That Forces `DEBUG` Mode on Fresh Build Prompts**
   - *Evidence:* Directly observed in the attached Project 6 screenshots: a fresh `"Build a saas / landing page"` prompt triggered `DEBUG` mode because prior starter/error state existed, causing the model to spiral through 51,841 chars of confused reasoning before failing `[inferred from WebForge run]`.
   - *Effect on WebForge:* Rejected. In v2, stage transitions (`Plan → Assemble → Fill → Gate → Repair → Verify`) are explicit state-machine phases owned by the harness—never a brittle keyword/error heuristic that hijacks a user's build turn into `DEBUG` mode.

6. **Heavy Cloud Orchestration / Remote K8s Infrastructure (Emergent's Temporal+K8s, Replit's Cloud Nix VMs) as a Mandatory Dependency**
   - *Evidence:* Emergent and Replit require hosted cloud clusters `[documented]`, whereas WebForge is a **local-first** AI app builder (like Dyad).
   - *Effect on WebForge:* Rejected as a core requirement; WebForge uses lightweight local in-process state machines + persistent local JSONL/storage logs, with Stack Profiles choosing `browser-transform`, `local-process`, or `static` runtimes locally.

---

## 4. Open Questions for You (Before Phase 1)

Before I begin **Phase 1 (Codebase Audit + `docs/architecture/pipeline-v2.md`)**, please confirm your preferences on these 5 scoping decisions:

1. **Offline Transform Engine for the React Stack Profile (`R10`):** Should the Phase 3 React Stack Profile use **Sucrase** or **esbuild-wasm** (or Node-side **esbuild** via `/api/*` + browser bundle) so the pre-commit gate and offline preview share one fast TypeScript+JSX transform with zero CDN dependencies? (Note: `esbuild` handles full TypeScript + JSX + import analysis cleanly and aligns naturally with Phase 10's Bun profile.)
2. **Project 6 Reasoning-Trace Starvation (`51k chars`):** In your attached screenshots, the local model spent >51,000 characters inside `<think>` / reasoning tokens before timing out or running out of output tokens. Should v2's `low`/`medium` Model Profiles enforce a **thinking/reasoning token budget or optional disable-thinking toggle** (like Dyad's `effort: none` for local endpoints) AND a hard per-stage wall-clock/token watchdog with explicit abort reason?
3. **Storage Format for the Append-Only Session Log (`R9`):** WebForge currently stores state in browser `localStorage` while also running a local Node server (`tools/serve.mjs`). Should v2 persist append-only JSONL session logs & green checkpoints **on disk via the local Node server** (with `localStorage` fallback when static), or strictly in browser `IndexedDB`/`localStorage`?
4. **Bun Stack Profile Scope (Phase 10):** For the Phase 10 proof profile (`stacks/bun-*`), which concrete Bun template should we prove first: **(a) Bun full-stack (`Bun.serve` + HTML/TSX frontend + SQLite/API routes)** via `runtime.kind = "local-process"`, or **(b) Bun + Vite static/SPA frontend**? Option (a) exercises `local-process` lifecycle (`dev`, `build`, `test`, health checks, package manager `bun add`) and proves `core/` truly handles non-browser runtimes without core edits.
5. **Library Slot Strictness for `low` vs `medium` Models (`R1`, `R8`):** In slot-mode (`low` reliability default), should the model ONLY output a strict JSON plan + slot content payload (zero raw JSX/TSX authored by the model, 100% harness-assembled from verified library components + theme tokens), reserving custom JSX/code authoring strictly for `medium`/`high` profiles or targeted section edits?

---

*Phase 0 complete. Zero application code was modified. Ready for your answers and `"go"` to start Phase 1 (Audit + Architecture Plan).*
