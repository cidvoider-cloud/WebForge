# WebForge Editor — Kokonut UI Look Spec & Phase 0 Audit

> **Status:** Phase 0 Deliverable (Audit + Upstream Source Verification — Docs Only)
> **Scope:** WebForge Editor screen (top bar, tabs & preview toolbar, chat panel, composer, model picker, top-bar provider status, chat activity) + **Default models** and **Model provider** settings pages.
> **Out of Scope:** Home Dashboard (stays as-is), other settings pages, generation/pipeline logic (UI reads existing state and events only).
> **Upstream License:** MIT License — Kokonut UI (`https://kokonutui.com`, Copyright (c) Kokonut Labs / Dorian Baffier). Keep MIT header in every vendored file under `src/components/kokonut/` and update `THIRD_PARTY_NOTICES` in Phase 1.

---

## 1. UI Rules Precedence (Supersedes Older WebForge Editor UI Rules)

Where Kokonut UI's visual language conflicts with earlier WebForge UI rules (`docs/design/chat-ux-spec.md`, `css/app.css` `--md-radius-*`, outer `1px solid` borders, or forge-amber/copper chrome accents):

1. **Kokonut wins on all Editor and Model Settings surfaces** (top bar, workspace stage toolbar, chat panel, composer, model picker, provider status popover, chat activity components, Default models settings, and Model provider settings).
2. **Verbatim first:** Upstream Kokonut component sources are copied unchanged into `src/components/kokonut/` (only import paths and the `cn` helper may be adapted). WebForge behavior is added exclusively via props, children, and composition—never by rewriting Kokonut markup or remapping its Tailwind `zinc` / `black` / `white` alpha classes to WebForge `--md-*` tokens.
3. **Dashboard stays untouched:** `#homeView` and all non-model settings pages retain their existing styling and layout.

---

## 2. Stack & Frontend Runtime Audit

### 2.1 Current Host Stack (As-Is)
| Layer | Current State in Repo | Finding / Action for Phase 1 |
|---|---|---|
| **Runtime & Server** | Static Node HTTP server (`tools/serve.mjs`, port `3000`), zero-build vanilla HTML (`index.html`) + ESM (`js/main.mjs`, `js/modules/*.mjs`, `src/components/chat/*.mjs`, `src/components/settings/*.mjs`). | Keep `tools/serve.mjs` and existing state/pipeline modules untouched. Mount a pre-compiled local editor UI bundle into WebForge's editor mount roots and serve `/dev/editor` statically. |
| **Bundler** | `esbuild@0.25.0` and `esbuild-wasm@0.25.0` already installed in `package.json`. | Use pinned `esbuild` + `@tailwindcss/cli` (`tailwindcss@4`) via an `npm run build:editor` script producing local static assets under `dist/editor/` (zero runtime CDN or network fetch). |
| **React** | Not installed in root `package.json` (only cached inside `vendor/preview-kit/` for user preview iframes). | Install pinned `react` & `react-dom` (plus `@types/react`, `@types/react-dom` if needed for TS check) in Phase 1 so verbatim Kokonut `.tsx` components run natively. |
| **Tailwind CSS** | Not configured for WebForge's host UI (`css/app.css`, `css/chat-ux.css`, `css/settings.css` are hand-written CSS). | Install pinned `tailwindcss@4` + `@tailwindcss/cli` in Phase 1. Scope preflight/utilities cleanly or configure `@layer` so Dashboard (`#homeView`) is unaffected while all Editor + Model Settings islands render authentic Tailwind v4 classes. |
| **Dark Mode Switch** | `index.html:2` toggles `<html data-theme="dark">` / `<html data-theme="light">` (not `.dark`). | Configure Tailwind v4 dark variant directly in the editor stylesheet: `@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *, .dark, .dark *));` so every verbatim `dark:*` class tracks WebForge's theme switch automatically. |
| **Motion** | Not installed (`motion` / Framer Motion absent from `package.json`). | Install pinned `motion` (imported as `motion/react` by every Kokonut component). Wrap all mounted editor roots in `<MotionConfig reducedMotion="user">`. |
| **Icons** | `index.html:18` loads `lucide@0.460.0` from `unpkg.com` with fallback to `vendor/preview-kit/lucide.min.js`, plus custom inline SVGs in `js/modules/kubai-icons.mjs` (used for provider logos). | Install pinned `lucide-react` for all Kokonut & editor React components (14–16px, stroke 2, zero CDN). Reuse `kubai-icons` provider SVGs as lightweight React brand marks (16px) inside the Model Picker and Provider Status popover. |
| **Prior Kokonut Attempt** | `src/components/chat/vendor/kokonut/patterns.mjs` (vanilla spec stub) + `dev/chat.html` + `src/components/chat/*.mjs` string-template renderers. | Superseded by verbatim TSX files in `src/components/kokonut/` and the new `/dev/editor` side-by-side reference gallery in Phase 1. |
| **Shadcn Primitives Needed** | Only `ai-prompt` (and `ai-input-search`) declare `registryDependencies: ["textarea", "dropdown-menu"]`. All other 10 Kokonut AI components have `registryDependencies: []`. | Add minimal local `@/lib/utils` (`cn` via `clsx` + `tailwind-merge`), `@/components/ui/textarea`, and `@/components/ui/dropdown-menu` (Radix `@radix-ui/react-dropdown-menu`) in Phase 1 so `ai-prompt.tsx` compiles verbatim unchanged. |

### 2.2 Native `<select>` Inventory (Full Codebase Audit)
| File & Line | Element ID / Selector | Scope | Phase Disposition |
|---|---|---|---|
| `src/components/settings/primitives.mjs:289` | `#stRoleBuild`, `#stRoleQuick`, `#stRolePlanning`, `#stRoleVision` (`ModelSelect`) | **In scope (Default models)** | **Replace in Phase 4** with inline `ModelPicker` component. Zero native `<select>` for models. |
| `src/components/settings/index.mjs:1092` | `#stGenReliabilityTier` | **In scope (Default models)** | **Replace in Phase 4** with Kokonut ring-popover / pill selector. |
| `src/components/settings/index.mjs:473, 537, 602, 959` | `#stProviderMobileSelect`, `#stNewProviderProtocol`, `#stProviderProxyMode`, `#stModelFilterSelect` | **In scope (Model provider)** | **Replace in Phase 6** with Look Spec pill/popover controls. |
| `index.html:634, 671` | `#diffBaselineSelect`, `#devtoolsConsoleLevel` | **In scope (Editor)** | **Replace in Phase 2/7** with Kokonut trigger + ring-popover menus so `scripts/check-look.mjs` passes cleanly across all editor surfaces. |
| `src/components/chat/inspector.mjs:397`, `wrappers.mjs:1263` | `data-inspector-select="turn"`, `#wfMemoryCategory` | **In scope (Editor Inspector)** | **Replace in Phase 5/7** with Kokonut trigger + ring-popover menus. |
| `src/components/settings/index.mjs:1273, 1412, 1737`, `ui-library-modal.mjs` | Search/Skills/Theme/UI-Lib modal selects | Out of scope (other settings & modals) | Leave untouched (outside editor scope). |

---

## 3. Verified Kokonut Look Spec (Source-Verified Against Upstream Registry)

All tokens below were fetched directly from `https://kokonutui.com/r/registry.json` and `https://kokonutui.com/r/<slug>.json` on 2026-11-29 (HTTP 200 for all 13 slugs).

### 3.1 Upstream Registry Inventory & Dependencies
| Slug | Upstream File(s) | Bytes | npm Dependencies | Registry Deps |
|---|---|---:|---|---|
| `ai-prompt` | `components/kokonutui/ai-prompt.tsx`, `hooks/use-auto-resize-textarea.ts` | 39,424 + 1,387 | `lucide-react`, `motion` | `textarea`, `dropdown-menu` |
| `ai-model-selector` | `components/kokonutui/ai-model-selector.tsx` | 19,998 | `lucide-react`, `motion` | none |
| `ai-context-meter` | `components/kokonutui/ai-context-meter.tsx` | 17,628 | `motion` | none |
| `ai-loading` | `components/kokonutui/ai-loading.tsx` | 17,439 | `lucide-react`, `motion` | none |
| `ai-text-loading` | `components/kokonutui/ai-text-loading.tsx` | 4,826 | `motion` | none |
| `ai-tool-calls` | `components/kokonutui/ai-tool-calls.tsx` | 18,192 | `lucide-react`, `motion` | none |
| `ai-tool-approval` | `components/kokonutui/ai-tool-approval.tsx` | 25,510 | `lucide-react`, `motion` | none |
| `ai-connect` | `components/kokonutui/ai-connect.tsx` | 23,175 | `lucide-react`, `motion` | none |
| `ai-message-queue` | `components/kokonutui/ai-message-queue.tsx` | 32,258 | `lucide-react`, `motion` | none |
| `ai-attachment` | `components/kokonutui/ai-attachment.tsx` | 17,569 | `motion` | none |
| `ai-diff-review` | `components/kokonutui/ai-diff-review.tsx` | 25,681 | `lucide-react`, `motion` | none |
| `ai-voice` | `components/kokonutui/ai-voice.tsx` | 20,743 | `lucide-react`, `motion` | none |
| `ai-input-search` | `components/kokonutui/ai-input-search.tsx`, `hooks/use-auto-resize-textarea.ts` | 46,475 + 1,387 | `lucide-react`, `motion` | `textarea`, `dropdown-menu` |

### 3.2 Verified Shape System
- **Core Editor Chrome Radii (enforced by `scripts/check-look.mjs` on all WebForge-authored editor components):**
  - `rounded-full` — bars, triggers, buttons, chips, segmented controls, search inputs, circular icon buttons (`+`, Send/Stop)
  - `rounded-2xl` — panels, popovers, cards, composer container
  - `rounded-lg` — rows and inputs inside panels
  - `rounded-[3px]` — color swatches
- **Additional Radii Observed Inside Verbatim Upstream Kokonut Components** *(preserved untouched inside `src/components/kokonut/` only; reported for transparency)*:
  - `rounded-[22px]` outer shell + `rounded-[18px]` inner card (`m-1 mt-0`) in `ai-prompt` and `ai-connect` (exact concentric radius geometry for top banner + nested card).
  - `rounded-xl` on inner option cards/logo tiles (`ai-model-selector`, `ai-tool-approval`, `ai-connect`, `ai-prompt` file chips).
  - `rounded-md` on chat bubble tail (`rounded-br-md`), collapsible row triggers (`ai-tool-calls`, `ai-loading`), and thumbnail wells.
  - `rounded-[5px]` checkbox (`ai-tool-approval`), `rounded-[2px]` Stop square (`ai-prompt`), `rounded-[1px]` signal effort bars (`ai-model-selector`).

### 3.3 Verified Surface, Ring, Shadow & Divider Recipes
- **Footer Bar / Pill Track:**
  `flex h-11 items-center rounded-full bg-black/5 px-1.5 dark:bg-white/5`
- **Pill Trigger (Ghost / Interactive):**
  `flex h-8 items-center gap-2 rounded-full px-2.5 text-xs text-zinc-700 dark:text-zinc-300 outline-hidden transition-colors duration-150 hover:bg-black/5 dark:hover:bg-white/10`
  *(Open/active state: `bg-black/5 dark:bg-white/10 text-zinc-900 dark:text-zinc-100`)*
- **Popover Surface (Rings, NOT outer borders):**
  `rounded-2xl bg-white dark:bg-zinc-900 ring-1 ring-black/10 dark:ring-white/10 shadow-[0_8px_24px_-8px_rgb(0_0_0/0.18)]`
  *(Context Meter width `w-72 p-3`; Model Picker width `w-80 max-w-[calc(100vw-2rem)] p-1`)*
- **Concentric Card Shell (Observed in `ai-prompt` banner + `ai-connect`):**
  - Outer shell: `rounded-[22px] bg-black/[0.04] dark:bg-white/[0.06]` (for WebForge-authored non-vendored shells, use `rounded-2xl bg-black/[0.04] dark:bg-white/[0.06]` unless concentric `22/18` is approved)
  - Inner surface: `rounded-2xl bg-white dark:bg-zinc-900 ring-1 ring-black/[0.06] dark:ring-white/10 shadow-[0_1px_2px_rgb(0_0_0/0.04)]`
- **Panel Row (Hover / Active):**
  `flex items-center gap-2 rounded-lg px-1.5 py-1 text-xs transition-colors duration-150 hover:bg-zinc-100 dark:hover:bg-white/5`
- **Internal Divider (hairline only — never outer card borders):**
  `border-t border-zinc-100 dark:border-white/10` (and `border-l border-zinc-200 dark:border-zinc-700/80` strictly for `ai-tool-calls` timeline rail).
- **Primary Pill Button:**
  `h-7 rounded-full px-3 text-xs font-medium bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(0_0_0/0.16)] hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:bg-zinc-200 disabled:text-zinc-400 dark:disabled:bg-white/10 dark:disabled:text-zinc-500 transition-colors duration-150`
  *(Modal/Card CTA height variant verified in `ai-tool-approval`: `h-8 rounded-full px-4 text-sm font-medium`)*
- **Ghost Pill Button:**
  `h-7 rounded-full px-3 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-zinc-100 transition-colors duration-150`
- **Circular Icon Action Button (`+`, Send / Stop):**
  `size-8 shrink-0 rounded-full` (Send active = primary pill fill with `<ArrowUp className="size-4" strokeWidth={2.25} />`; Stop = `<span className="size-2.5 rounded-[2px] bg-current" />`).
- **Detent Segmented Pill Track (Verified in `ai-model-selector` Effort Control):**
  - Track: `h-8 rounded-full bg-zinc-100 dark:bg-white/5 p-0.5`
  - Active sliding thumb: `rounded-full bg-white dark:bg-zinc-800 shadow-[0_1px_2px_rgb(0_0_0/0.08)] ring-1 ring-black/5 dark:ring-white/10 transition-[translate,width] duration-250 ease-[cubic-bezier(0.23,1,0.32,1)]`
- **Focus Ring (Everywhere):**
  `outline-hidden focus-visible:ring-2 focus-visible:ring-zinc-400/50`

### 3.4 Verified Typography, Color & Icon Discipline
- **Sizes:** `text-xs` (12px default UI), `text-sm font-medium` (14px panel titles/card headings), `text-[11px]` (footnotes, sticky group headers, shortcut hints). All counters, timers, percentages, and token counts strictly carry `tabular-nums`.
- **Neutral Zinc Palette (Zero hex colors in editor components):**
  - Primary ink: `text-zinc-900 dark:text-zinc-100`
  - Secondary ink: `text-zinc-600 dark:text-zinc-300`
  - Muted ink: `text-zinc-500 dark:text-zinc-400`
  - Faint ink: `text-zinc-400 dark:text-zinc-500`
- **Sparing Semantic Colors (Verified in source):**
  - Success / Connected: `emerald-600 dark:emerald-400`, `bg-emerald-500`
  - Warning / Context threshold / High effort: `orange-700 dark:orange-400`, `bg-orange-500`
  - Danger / Destructive / Error: `red-600 dark:red-400`, `bg-red-500/10`
  - Category accents (context meter segments & tool call rings only): `sky`, `violet`, `orange`, `blue`, `emerald`.
- **Icons:** `lucide-react`, `size-3.5` (14px) or `size-4` (16px), `strokeWidth={2}` (`1.75`–`2.25` only inside verbatim vendored files).

### 3.5 Verified Motion & Popover Behavior
- **Standard Easing:** `EASE_OUT = [0.23, 1, 0.32, 1]` / `ease-[cubic-bezier(0.23,1,0.32,1)]` (plus `EASE_DRAWER = [0.32, 0.72, 0, 1]` inside verbatim `ai-connect`).
- **Durations:**
  - Popover enter: `160ms` from `{ opacity: 0, scale: 0.97, y: 4 }`, `origin-bottom-left` / `origin-bottom-right` at the trigger; exit `120ms`.
  - Color / hover transitions: `150ms` (`duration-150`).
  - Sliding detent thumb: `250ms` (`duration-250`).
  - Context bar width fill: `500ms` (`duration-500`).
  - Number tweening (Context Meter): `450ms`.
- **Accessibility & Reduced Motion:** Every interactive root wrapped in `<MotionConfig reducedMotion="user">` with `motion-reduce:transition-none`. Popovers open upward above the composer footer, close on `Escape` and outside pointer press, restore focus to the trigger element, and expose `aria-expanded` + `aria-controls`.

### 3.6 Verified Component Patterns (Confirmed Across Sources + 8 Attached Screenshots)
- **Input Selector (`ai-prompt`):** Slim top banner tucked inside concentric outer shell above textarea, file chips (`rounded-xl`, thumbnail + name + size + remove circle), `/` command menu (`bottom-full`), circular `+` button, model trigger with provider logo + chevron, separate Effort bars glyph (`3`–`4` vertical `w-[3px]` bars), circular Send button morphing into Stop square while streaming.
- **Context Meter (`ai-context-meter`):** Circular SVG ring + `%` in footer trigger; opens `w-72 p-3` ring popover showing `120k of 200k`, segmented horizontal bar with `Compacts at 80%` dashed threshold, per-source rows with `rounded-[3px]` swatches and `tabular-nums`, footer `"Summarize older turns"` + primary pill `"Compact now"`.
- **Tool Calls (`ai-tool-calls`):** Collapsible header (`Working 1.2s` with spinning glyph -> folded stacked icon badges on done), borderless rows (`h-8`, icon, label, `font-mono text-[11.5px]` detail, right-aligned `tabular-nums` duration) indented along a thin left rail (`border-l border-zinc-200 dark:border-zinc-700/80`).
- **State Loading (`ai-loading`):** Collapsible header with chevron + live elapsed seconds, vertical dot/spinner/check steps joined by a vertical 1px connector rail, sliding mono log line underneath the active step, wave animation (`kokonut-ai-wave`).
- **Text Loading (`ai-text-loading`):** Soft opacity wave across letters (`kokonut-ai-wave`) swapping thinking verbs cleanly with screen-reader `label` + optional elapsed seconds.
- **Tool Approval (`ai-tool-approval`):** Ring-elevated card (`ring-1 ring-black/5 dark:ring-white/10`), icon + title + mono tool tag (`bash`) + optional red risk pill, dark code well (`$ command`), description, `Don't ask again for <tool>` checkbox (`rounded-[5px]`), ghost `Deny` pill + primary `Allow` pill (with hold-to-confirm for destructive calls).
- **Connect (`ai-connect`):** Concentric outer status header (`Opening a pull request` / `Needs <Provider>`) + inner ring card with two `size-10 rounded-xl` logos joined by a dashed connector + lock icon, title + subtitle, nested scope/permission list (allowed + dimmed `Not asked` rows), full-width pill CTA (`Continue with ...`), and muted `"Not now"` text action below.
- **Voice (`ai-voice`):** *(Reference reviewed; optional future composer dictation—not enabled in initial Phases 2–5 unless requested.)*

---

## 4. Element Mapping Table (`WebForge Element → Kokonut Component or Look Spec Recipe → Gap`)

| WebForge Element | Target Kokonut Component or Look Spec Recipe | Current Gap | Target Phase |
|---|---|---|---|
| **Top Bar Shell** | Look Spec Bar (`h-12`, hairline bottom divider, neutral zinc canvas, zero outer box borders) | Uses legacy `--md-surface` & boxy controls | Phase 2 |
| **Brand + Project Switcher + Saved** | Look Spec Trigger Pill (`h-8 rounded-full bg-black/5 dark:bg-white/5`) + unboxed `text-xs text-zinc-500` Saved text | Project switcher is boxy `rounded-md` with hard `1px` border | Phase 2 |
| **Top-Bar Provider Status Pill** *(New)* | **Custom from Look Spec:** Trigger pill (`h-8 rounded-full`) with live status dot + `"Strata · Connected"` opening `w-72` ring popover (`status`, `Retry`, `Manage providers`) | Does not exist today; provider state is hidden inside composer or boxy error card | Phase 2 & 4 |
| **Top-Bar Right Actions (`UI library`, `Checkpoints`, `...`, `Export`)** | Look Spec Ghost Pills (`h-8 rounded-full`) + single **Primary Pill** (`Export`) | Currently boxy `rounded-lg` buttons; `Export` lacks Kokonut pill shape & shadow | Phase 2 |
| **Stage Tabs (`Preview / Code / Diff / Inspector`)** | Look Spec **Detent Segmented Pill** (`rounded-full bg-black/5 dark:bg-white/5 p-0.5`, active `rounded-full` pill thumb) | Boxy `rounded-lg` bordered container with rectangular active tab | Phase 2 |
| **Preview Toolbar (`Select`, Device Toggles, Refresh, Open) + `Swap`** | Look Spec compact `rounded-full` pill group + `Swap` as single labeled secondary `rounded-full` pill | Boxy `rounded-lg` bordered dock; inconsistent icon/button radii | Phase 2 |
| **Chat Empty State** | **Custom from Look Spec:** Unboxed heading + clickable `rounded-full` suggestion pill rows with small muted `Build / Plan / Fix` tags | Currently 4 tall bordered rectangular cards (`rounded-lg border`) | Phase 2 |
| **Missing Provider Banner** | **`ai-prompt` slim top banner** tucked into composer's concentric top slot (`"Connect OpenRouter to build"` + `Connect` pill + optional `Simulation Key`) | Separate heavy bordered box card above composer with 3 stacked controls | Phase 2 & 3 |
| **Pinned Files & Attachments** | **`ai-prompt` / `ai-attachment` inline chips** inside the composer surface above textarea | Pinned files currently sit in a detached strip outside the composer | Phase 2 & 3 |
| **Composer Container & Textarea** | **Verbatim `ai-prompt`** (`rounded-2xl` / concentric shell, auto-resize textarea, `/` command popover) | Vanilla `1px` bordered box with custom CSS classes | Phase 3 |
| **Composer Footer (`<= 6` visible controls)** | Verbatim `ai-prompt` footer: (1) circular `+` button (attach, pin files, **Skills with count**, UI library), (2) Model chip, (3) conditional Effort bars glyph, (4) `Build \| Plan` segmented pill, (5) `AIContextMeter`, (6) circular Send/Stop button | Currently wraps to 2 rows with 7 controls; `Skills 0/14` clutters footer; boxy square buttons | Phase 3 |
| **Context Usage & Compact** | **Verbatim `ai-context-meter`** (`AIContextMeter`: ring + `%`, `w-72` ring popover, segmented bar, source breakdown, `Compact now` primary pill) | Vanilla SVG ring + custom bordered tooltip/popover | Phase 3 |
| **Queued Follow-Up Messages** | **Verbatim `ai-message-queue`** stacked above composer when typing during an active run | Vanilla HTML strip styled with WebForge borders/tokens | Phase 3 |
| **Composer Model Picker + Effort** | **Composed on verbatim `ai-model-selector` + Look Spec:** `w-80` ring popover, `rounded-full h-8` search input, `Recent` + sticky provider groups, virtualized 500+ list, fuzzy highlight, context length + capability icons, `"Make default"` row menu, all 4 states, conditional Kokonut detent effort track | Currently opens basic non-searchable dropdown with truncated label and no virtualization | Phase 4 |
| **Default Models Settings Page** | **Inline variant of `ModelPicker`** + Look Spec ring cards & row anatomy | Currently uses **4 native `<select>` dropdowns** (`#stRoleBuild/Quick/Planning/Vision`) + 1 native `<select>` for reliability tier | Phase 4 |
| **Chat Thinking Indicator** | **Verbatim `ai-text-loading`** (`AITextLoading`) wired to active thinking state | Custom CSS shimmer bar / raw text | Phase 5 |
| **Chat Execution Steps** | **Verbatim `ai-loading`** (`AILoadingState`) wired to normalized `step` events | Custom bordered expandable card | Phase 5 |
| **Chat Tool Calls** | **Verbatim `ai-tool-calls`** (`AIToolCalls`) wired to `tool_call` events | Custom bordered list inside turn card | Phase 5 |
| **Chat Risky Action Gate** | **Verbatim `ai-tool-approval`** (`AIToolApproval`) wired to approval events | Vanilla hold button without Kokonut ring card/code well | Phase 5 |
| **Chat Inline Missing-Provider Recovery** | **Verbatim `ai-connect`** (`AIConnect`) wired to provider-missing / offline runtime errors | Legacy boxed `.wf-alert-card` | Phase 5 |
| **Chat Diff Review** | **Verbatim `ai-diff-review`** (`AIDiffReview`) wired to `file_edit` events | Vanilla `.wf-diff-card` with outer border & boxy buttons | Phase 5 |
| **Model Provider Settings Page** | **Custom Master-Detail in Look Spec** (pending user's marked screenshot before Phase 6) | Currently uses hard borders, boxy buttons, and orange `Sync models` CTA | Phase 6 |

### 4.1 Non-Kokonut Elements Built Strictly From Look Spec Recipes
These elements have no 1:1 upstream Kokonut component and will be composed exclusively from verified Section 3 Look Spec primitives (zero custom radii/colors/shadows):
1. **Top-Bar Provider Status Pill & Status Popover** (`h-8 rounded-full` trigger + `w-72 rounded-2xl ring-1` popover)
2. **Workspace Top Bar & Stage Segmented Pill Toolbar** (`rounded-full` pill track + compact preview tool pill group + `Swap` secondary pill)
3. **Chat Empty-State Starter Pill Rows** (`rounded-full` interactive rows with faint `Build / Plan / Fix` text tags)
4. **Build | Plan Segmented Pill** (reusing the exact `ai-model-selector` detent segmented pill track recipe)
5. **Composer `+` Ring Popover Menu** (attach image, pin workspace files, toggle **Skills** with live count, attach UI library block)
6. **Virtualized Searchable Model List & Sticky Provider Headers** (inside the `ai-model-selector` `w-80 rounded-2xl ring-1` popover shell, paired with its verbatim detent effort track)
7. **Master-Detail Model Provider Page** (Phase 6, built strictly from Look Spec ring cards, rows, switches, pills, and dividers)

---

## 5. Current-Editor Baseline Screenshot vs. Kokonut Look Spec Audit

Live baseline screenshots captured from `http://localhost:3000` at `1440×900`:
- `docs/assets/phase0-baseline-editor-dark.png` (Dark theme workspace)
- `docs/assets/phase0-baseline-editor-light.png` (Light theme workspace)
- `docs/assets/phase0-baseline-default-models.png` (Default models settings showing native `<select>` elements)
- `docs/assets/phase0-baseline-model-provider.png` (Model provider settings baseline)

### Itemized Visual & Structural Gaps Found in Live Baseline
1. **Radii drift everywhere:** Project switcher (`8px`), `Export` button (`8px`), stage tabs (`10px`), preview tool dock (`10px`), `Swap` (`8px`), empty-state cards (`10px`), connect banner (`12px`), composer box (`12px`), `+` button (`8px`), `Build|Plan` (`6px`), and `Send` (`8px`) all fall outside Kokonut's pill (`rounded-full`) and panel (`rounded-2xl`) geometry.
2. **Outer borders instead of rings:** Every card, button group, empty-state suggestion, connect card, and composer uses hard `1px solid` CSS borders (`--md-outline-variant`) instead of Kokonut's subtle `ring-1 ring-black/10 dark:ring-white/10` + soft shadow depth.
3. **Composer footer overflows to 2 rows & violates `<= 6` control rule:** At `420px` chat pane width, the footer currently wraps onto two stacked lines because `Skills 0/14` sits as a standalone pill alongside `+`, `OpenRouter ·...`, `Build | Plan`, `6%`, and `Send ↵`. Moving Skills into `+` and adopting compact circular `+` / Send buttons restores a single clean row.
4. **Pinned files & Connect banner are detached clutter:** `Pinned App.jsx x` sits in an extra bar outside the composer, and `Connect OpenRouter` sits in a large boxed card with three separate buttons instead of a slim top banner seamlessly hugging the composer shell.
5. **Truncated, non-searchable model trigger:** `OpenRouter ·...` clips mid-word without a provider logo, has no search or provider grouping, and provides no way to navigate hundreds of local LM Studio / Strata models.
6. **Missing Top-Bar Provider Status:** The top bar has no provider status pill (`LM Studio · Connected` / `Strata · Connected`), forcing connection feedback down into the chat pane.
7. **Native `<select>` controls on Default models & Editor:** `phase0-baseline-default-models.png` confirms 5 native `<select>` elements (`Build model`, `Quick model`, `Planning model`, `Vision model`, and `Model reliability profile`); the editor also still contains native `<select>` elements in Diff baseline, DevTools console filter, and Inspector turn switcher.
8. **Light-mode contrast & border harshness (`phase0-baseline-editor-light.png`):** Hard gray borders around every starter card, connect box, and composer make the light theme feel wireframe-like compared to Kokonut's soft `bg-black/5` + `ring-black/10` + crisp white elevation.
9. **Model Provider orange accent CTA (`phase0-baseline-model-provider.png`):** `Sync models` uses a bright orange button (`#C2410C` / `#EA580C`) instead of Kokonut's neutral monochrome Primary Pill (`bg-zinc-900 text-white dark:bg-white dark:text-zinc-900`).

---

## 6. Model Picker Specification & Confirmed Semantics

### 6.1 Confirmed Persistence Semantics
- **Per-Project Override:** Picking a model in the composer `ModelPicker` saves `{ providerId, modelId, effort }` on the **active project** (`project.modelOverride`), while automatically falling back to the global default model when a project has no override.
- **Make Default Action:** Whenever the active project's selected model differs from the global default, the model row's secondary menu exposes **"Make default"**, updating the global default Build model cleanly.
- **Recent Group:** Persists the most recently used models (`recentModels[]`, deduplicated, max 5) at the top of the popover above per-provider sticky groups.

### 6.2 Scale, Search, Keyboard & States
- **Popover Geometry:** `w-80 max-w-[calc(100vw-2rem)] rounded-2xl bg-white dark:bg-zinc-900 ring-1 ring-black/10 dark:ring-white/10 shadow-[0_8px_24px_-8px_rgb(0_0_0/0.18)]`, opening above the composer footer (`origin-bottom-left`).
- **Search:** Top input (`rounded-full h-8 bg-black/5 dark:bg-white/5`, placeholder `"Search models"`), auto-focused on open; fuzzy matches across model name + provider name with highlighted matched substrings.
- **Virtualization (500+ Models):** Windowed virtual list rendering only visible rows + overscan (`rowHeight = 36px`, sticky group header `24px`) so 500+ LM Studio / OpenRouter models scroll at 60fps with instant key navigation (`ArrowUp`, `ArrowDown`, `Home`, `End`, `Enter`, `Escape`).
- **Row Anatomy:** Provider logo (`16px`), model name (`text-xs`), muted context length (`tabular-nums`, e.g. `32k`, `128k`), tiny capability icons with tooltips (`Eye` vision, `Brain` reasoning, `Wrench` tools), and `Check` on the active model.
- **Conditional Effort Track:** Renders Kokonut's detent effort track (`ai-model-selector`) below a hairline `border-t` **only** when the selected model supports thinking/effort control, mapped directly to WebForge's thinking-budget profile (`auto / off / low / medium / high / xhigh`). Hidden for non-reasoning models.
- **All 4 Required States:**
  1. **Syncing:** Skeleton rows matching exact row geometry (`h-9`).
  2. **Empty search:** `"No models match"` + `Sync models` ghost/primary pill.
  3. **Unreachable local provider:** `"LM Studio isn't responding at <host>"` + `Retry` pill.
  4. **No providers configured:** Inline `AIConnect` mini-prompt directing to provider setup (or Simulation Key).
- **Footer:** `"Manage providers"` link (opens Settings → Model provider) + circular `Sync` icon button.
- **Inline Variant:** Reuses the exact same `ModelPicker` component in inline trigger mode to replace all 4 native `<select>` dropdowns on **Settings → Default models**.

---

## 7. Automated Look Guard (`scripts/check-look.mjs` — Added in Phase 1)

`scripts/check-look.mjs` will run in CI (`npm run lint`) and fail on:
1. Any `<select` element inside editor or model-settings components.
2. Any outer `border` / `border-*` class on popovers or cards (allowing only internal hairline dividers `border-t` / `border-b` / `border-l` and verbatim files under `src/components/kokonut/`).
3. Any raw hex color (`#[0-9a-fA-F]{3,8}`) inside WebForge-authored editor components.
4. Any Tailwind radius class outside `{rounded-full, rounded-2xl, rounded-lg, rounded-[3px]}` inside WebForge-authored editor components (verbatim vendored files in `src/components/kokonut/` are validated by upstream source hash instead).
5. Any vendored file in `src/components/kokonut/` whose content differs from the pinned upstream Kokonut snapshot beyond allowed import-path and `cn` helper adaptations.
