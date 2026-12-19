/**
 * WebForge Studio — Native Tool-Calling Agent Harness
 *
 * Inspired by OpenCode, Qwen Code, and DeepSeek coding harnesses:
 *  - Explicit bounded tool loop (maxSteps, AbortSignal)
 *  - Deterministic guardrails:
 *      1. Read-before-edit enforcement on existing files before `patch_file`
 *      2. Doom-loop detection (3+ identical tool+args invocations inject a corrective break)
 *      3. Observation masking / compaction for bulky earlier tool outputs
 *      4. Path traversal & protected-entrypoint guards
 *      5. Dual compatibility: also harvests any `### FILE:` blocks if a model emits inline code
 *  - Context-isolated depth-1 sub-agents via `delegate_task` (`explore`, `visual-qa`, `module-builder`)
 */

import { parseStreamedVFS, getParsedFilePaths, sanitizeVfsPath, splitReasoningContent } from '../js/modules/stream-parser.mjs';

export const DEFAULT_MAX_STEPS = 12;
const COMPACTION_THRESHOLD_MESSAGES = 14;
const COMPACTION_KEEP_RECENT = 6;
const COMPACTION_MAX_RESULT_CHARS = 900;

/**
 * Curated high-resolution Unsplash photo library organized by domain keywords so
 * `search_images` always returns fast, verified, crisp photography even offline or
 * without third-party image API keys.
 */
const CURATED_IMAGE_COLLECTIONS = [
  {
    tags: ['coffee', 'roastery', 'espresso', 'pour-over', 'cafe', 'kyoto', 'barista', 'roast', 'beans', 'latte', 'matcha', 'tea'],
    images: [
      {
        url: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1400&q=80',
        alt: 'Artisanal pour-over coffee served on warm wooden counter',
        orientation: 'landscape',
      },
      {
        url: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=1200&q=80',
        alt: 'Minimalist ceramic cup of freshly brewed coffee',
        orientation: 'portrait',
      },
      {
        url: 'https://images.unsplash.com/photo-1447933601403-0c6688de566e?auto=format&fit=crop&w=1400&q=80',
        alt: 'Freshly roasted single-origin coffee beans close-up',
        orientation: 'landscape',
      },
      {
        url: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=1200&q=80',
        alt: 'Specialty latte art in stoneware mug',
        orientation: 'portrait',
      },
      {
        url: 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=1400&q=80',
        alt: 'Warm timber specialty coffee bar interior',
        orientation: 'landscape',
      },
      {
        url: 'https://images.unsplash.com/photo-1442512595331-e89e73853f31?auto=format&fit=crop&w=1200&q=80',
        alt: 'Hand-drip coffee brewing with gooseneck kettle',
        orientation: 'landscape',
      },
    ],
  },
  {
    tags: ['food', 'restaurant', 'bakery', 'pastry', 'dining', 'chef', 'kitchen', 'menu', 'wine', 'ramen', 'sushi', 'bread'],
    images: [
      {
        url: 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1400&q=80',
        alt: 'Seasonal plated artisanal meal on linen table',
        orientation: 'landscape',
      },
      {
        url: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=1200&q=80',
        alt: 'Freshly baked sourdough loaves on rustic board',
        orientation: 'landscape',
      },
      {
        url: 'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1400&q=80',
        alt: 'Warm restaurant dining room with soft evening lighting',
        orientation: 'landscape',
      },
      {
        url: 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=1200&q=80',
        alt: 'Chef plating fresh dish over warm hearth',
        orientation: 'portrait',
      },
    ],
  },
  {
    tags: ['architecture', 'interior', 'home', 'furniture', 'studio', 'minimal', 'ceramic', 'design', 'japan', 'wood', 'living'],
    images: [
      {
        url: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1400&q=80',
        alt: 'Sunlit minimalist timber and concrete architectural residence',
        orientation: 'landscape',
      },
      {
        url: 'https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&w=1400&q=80',
        alt: 'Calm warm living room interior with natural light',
        orientation: 'landscape',
      },
      {
        url: 'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=1200&q=80',
        alt: 'Curated studio gallery wall and sculptural objects',
        orientation: 'portrait',
      },
      {
        url: 'https://images.unsplash.com/photo-1493809842364-78817add7ffb?auto=format&fit=crop&w=1400&q=80',
        alt: 'Modern bright apartment with oak furniture',
        orientation: 'landscape',
      },
    ],
  },
  {
    tags: ['fashion', 'apparel', 'store', 'shop', 'product', 'watch', 'bag', 'minimalist', 'luxury', 'editorial', 'boutique'],
    images: [
      {
        url: 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1400&q=80',
        alt: 'Curated boutique showroom with minimalist display racks',
        orientation: 'landscape',
      },
      {
        url: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=1200&q=80',
        alt: 'Minimalist timepiece product photography on clean surface',
        orientation: 'landscape',
      },
      {
        url: 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1400&q=80',
        alt: 'Neutral linen and wool editorial garments',
        orientation: 'landscape',
      },
      {
        url: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=1200&q=80',
        alt: 'Studio sneaker product shot',
        orientation: 'landscape',
      },
    ],
  },
  {
    tags: ['nature', 'travel', 'mountain', 'ocean', 'forest', 'hotel', 'resort', 'wellness', 'spa', 'garden'],
    images: [
      {
        url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1400&q=80',
        alt: 'Misty mountain valley at sunrise',
        orientation: 'landscape',
      },
      {
        url: 'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=1400&q=80',
        alt: 'Atmospheric morning fog rolling over evergreen hills',
        orientation: 'landscape',
      },
      {
        url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1400&q=80',
        alt: 'Calm sunlit shoreline at golden hour',
        orientation: 'landscape',
      },
      {
        url: 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=1200&q=80',
        alt: 'Serene botanical spa sanctuary',
        orientation: 'landscape',
      },
    ],
  },
  {
    tags: ['tech', 'workspace', 'laptop', 'office', 'saas', 'developer', 'team', 'startup', 'code', 'portrait', 'creative'],
    images: [
      {
        url: 'https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1400&q=80',
        alt: 'Clean modern engineering desk with laptop',
        orientation: 'landscape',
      },
      {
        url: 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=1400&q=80',
        alt: 'Product design team collaborating around studio table',
        orientation: 'landscape',
      },
      {
        url: 'https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&w=1400&q=80',
        alt: 'Bright studio desks during workshop session',
        orientation: 'landscape',
      },
      {
        url: 'https://images.unsplash.com/photo-1531403009284-440f080d1e12?auto=format&fit=crop&w=1200&q=80',
        alt: 'Wireframes and product architecture diagrams on whiteboard',
        orientation: 'landscape',
      },
    ],
  },
];

export function searchCuratedImages(query = '', count = 4) {
  const q = String(query || '').toLowerCase();
  const limit = Math.max(1, Math.min(8, Number(count) || 4));
  const tokens = q.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);

  const scored = CURATED_IMAGE_COLLECTIONS.map((col) => {
    let score = 0;
    for (const tok of tokens) {
      if (col.tags.some((t) => t === tok)) score += 4;
      else if (col.tags.some((t) => t.includes(tok) || tok.includes(t))) score += 2;
    }
    return { col, score };
  }).sort((a, b) => b.score - a.score);

  const best = scored[0]?.score > 0 ? scored[0].col : CURATED_IMAGE_COLLECTIONS[2];
  const fallbackPool = scored.slice(1).flatMap((s) => s.col.images);
  const combined = [...best.images, ...fallbackPool];
  return combined.slice(0, limit).map((img, i) => ({
    index: i + 1,
    url: img.url,
    alt: img.alt,
    orientation: img.orientation,
  }));
}

export function buildAgentToolSchemas({
  allowWrite = true,
  allowPreview = true,
  allowWebSearch = false,
  allowDelegate = true,
  allowUiLibrary = false,
  allowAskUser = false,
  depth = 0,
} = {}) {
  const tools = [
    {
      type: 'function',
      function: {
        name: 'list_files',
        description: 'List all files currently in the project workspace along with their line counts and byte sizes.',
        parameters: {
          type: 'object',
          properties: {},
          required: [],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'read_file',
        description: 'Read a file from the workspace with 1-indexed line numbers. Call this before using patch_file on an existing file.',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Workspace relative path, e.g. src/app.js' },
            start_line: { type: 'integer', description: 'Optional 1-indexed start line' },
            end_line: { type: 'integer', description: 'Optional 1-indexed end line' },
          },
          required: ['path'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'search_images',
        description: 'Search for verified, high-resolution Unsplash photography URLs matching a topic (e.g. "kyoto coffee roastery", "minimalist architecture", "artisanal bakery"). Always use this when building visual websites so every hero and card has real photography.',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Descriptive search keywords for the subject/mood' },
            count: { type: 'integer', description: 'Number of images to return (1-6, default 4)' },
          },
          required: ['query'],
        },
      },
    },
  ];

  if (allowWrite) {
    tools.push(
      {
        type: 'function',
        function: {
          name: 'write_file',
          description: 'Create or completely replace a file in the project workspace with complete, runnable code (no placeholders).',
          parameters: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'Workspace relative path, e.g. src/app.js' },
              content: { type: 'string', description: 'Full file contents' },
            },
            required: ['path', 'content'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'patch_file',
          description: 'Apply an exact search-and-replace patch to an existing workspace file. You must read_file first on pre-existing files.',
          parameters: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'Workspace relative path to patch' },
              search: { type: 'string', description: 'Exact existing substring to replace' },
              replace: { type: 'string', description: 'Replacement text' },
            },
            required: ['path', 'search', 'replace'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'delete_file',
          description: 'Delete an unneeded file from the workspace (cannot delete protected entrypoint files).',
          parameters: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'Workspace relative path to delete' },
            },
            required: ['path'],
          },
        },
      }
    );
  }

  if (allowPreview) {
    tools.push({
      type: 'function',
      function: {
        name: 'inspect_preview',
        description: 'Compile and render the current workspace in the live preview sandbox, check console/runtime errors, verify image counts & broken images, test horizontal overflow, and probe interactive controls (buttons/drawers/tabs). Always call this after writing code to verify your work.',
        parameters: {
          type: 'object',
          properties: {
            check_interactions: {
              type: 'boolean',
              description: 'Test clicking primary interactive triggers (cart, menu, tabs, filters) to verify they respond cleanly',
            },
          },
          required: [],
        },
      },
    });
  }

  if (allowWebSearch) {
    tools.push({
      type: 'function',
      function: {
        name: 'web_search',
        description: 'Search the web for up-to-date facts, design references, or API documentation.',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Search query' },
          },
          required: ['query'],
        },
      },
    });
  }

  if (allowDelegate && depth === 0) {
    tools.push({
      type: 'function',
      function: {
        name: 'delegate_task',
        description: 'Delegate a focused sub-task to an isolated sub-agent with a clean context window: "explore" (read-only codebase search/summary), "visual-qa" (inspect rendered preview screenshot & DOM for visual/functional defects), or "module-builder" (author a self-contained helper/data module).',
        parameters: {
          type: 'object',
          properties: {
            role: {
              type: 'string',
              enum: ['explore', 'visual-qa', 'module-builder'],
              description: 'Sub-agent specialization',
            },
            prompt: { type: 'string', description: 'Clear scoped instructions for the sub-agent' },
            target_paths: {
              type: 'array',
              items: { type: 'string' },
              description: 'Optional list of workspace paths the sub-agent should focus on',
            },
          },
          required: ['role', 'prompt'],
        },
      },
    });
  }

  if (allowUiLibrary) {
    tools.push(
      {
        type: 'function',
        function: {
          name: 'search_ui_library',
          description: 'Search the active UI component library catalog (e.g. Watermelon UI with 849+ blocks, sections, and animated components) to discover real production blocks for Navbar, Hero, Features, Bento, Pricing, Testimonials, FAQ, CTA, and Footer.',
          parameters: {
            type: 'object',
            properties: {
              query: { type: 'string', description: 'Search keywords, e.g. "pricing", "navigation", "bento feature", "hero"' },
              collection: {
                type: 'string',
                enum: ['all', 'blocks', 'components', 'animated', 'dashboards', 'templates'],
                description: 'Optional collection filter (default "blocks" for page sections)',
              },
              block_category: {
                type: 'string',
                description: 'Optional block category filter: hero, navigation, feature, bento, pricing, testimonials, stats, faq, cta, footer, all',
              },
              limit: { type: 'integer', description: 'Max results to return (1-12, default 6)' },
            },
            required: ['query'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'install_ui_component',
          description: 'Fetch, import-normalize, and install a verified UI library component directly into src/components/library/ by its catalog id (returned by search_ui_library). Returns the installed file path and exact import statement to use in your app entry module.',
          parameters: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Exact component id returned by search_ui_library' },
              slot: { type: 'string', description: 'Optional target page slot label (e.g. navbar, hero, features, pricing, footer)' },
            },
            required: ['id'],
          },
        },
      }
    );
  }

  if (allowAskUser && depth === 0) {
    tools.push({
      type: 'function',
      function: {
        name: 'ask_user',
        description: 'Pause and ask the user 1-3 short clarifying questions when critical product workflows or business rules are missing or genuinely ambiguous (for example: how ordering, delivery vs pickup, menu layout, booking, or checkout should work). Always provide 2-4 concrete choices with your single best choice marked recommended: true; the UI automatically adds a Custom option so the user can type their own preference.',
        parameters: {
          type: 'object',
          properties: {
            title: {
              type: 'string',
              description: 'Short heading for the decision card (e.g. "Quick product decisions before I build")',
            },
            context: {
              type: 'string',
              description: 'Brief 1-sentence explanation of what is unclear or why you are asking',
            },
            questions: {
              type: 'array',
              description: '1 to 3 concise questions',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', description: 'Short identifier key, e.g. "fulfillment_mode"' },
                  question: { type: 'string', description: 'Plain-language question (1 short sentence)' },
                  options: {
                    type: 'array',
                    description: '2 to 4 concrete recommended options',
                    items: {
                      type: 'object',
                      properties: {
                        label: { type: 'string', description: 'Short choice label (3-8 words)' },
                        description: { type: 'string', description: 'Optional concise 1-line explanation' },
                        recommended: { type: 'boolean', description: 'True for your single recommended option' },
                      },
                      required: ['label'],
                    },
                  },
                  allow_custom: {
                    type: 'boolean',
                    description: 'Allow a custom write-in answer (defaults to true)',
                  },
                },
                required: ['question', 'options'],
              },
            },
          },
          required: ['questions'],
        },
      },
    });
  }

  return tools;
}

export function normalizeAskUserSpec(rawArgs = {}) {
  const title = String(rawArgs?.title || 'Quick decisions before I build').trim().slice(0, 90);
  const context = String(
    rawArgs?.context || 'A few product details were not specified. Pick your preference or type a custom choice.'
  ).trim().slice(0, 220);

  const rawQuestions = Array.isArray(rawArgs?.questions) ? rawArgs.questions : [];
  const questions = rawQuestions
    .slice(0, 3)
    .map((q, qIdx) => {
      const promptText = String(q?.question || q?.prompt || '').trim();
      if (!promptText) return null;
      const rawOpts = Array.isArray(q?.options) ? q.options : [];
      const options = rawOpts
        .slice(0, 5)
        .map((opt) => {
          if (typeof opt === 'string') {
            const label = opt.trim();
            return label ? { label, description: '', recommended: false } : null;
          }
          const label = String(opt?.label || opt?.title || '').trim();
          if (!label) return null;
          return {
            label: label.slice(0, 80),
            description: String(opt?.description || opt?.detail || '').trim().slice(0, 140),
            recommended: Boolean(opt?.recommended),
          };
        })
        .filter(Boolean);

      if (options.length < 2) return null;
      if (!options.some((o) => o.recommended)) {
        options[0].recommended = true;
      }

      const id = String(q?.id || `q_${qIdx + 1}`)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '_') || `q_${qIdx + 1}`;

      return {
        id,
        question: promptText.slice(0, 180),
        options,
        allowCustom: q?.allow_custom !== false && q?.allowCustom !== false,
      };
    })
    .filter(Boolean);

  return { title, context, questions };
}

export function buildAgentHarnessPromptAddon({
  hasDelegate = false,
  hasWebSearch = false,
  hasUiLibrary = false,
  hasAskUser = false,
} = {}) {
  return [
    '## AGENT TOOL WORKFLOW (USE TOOLS DIRECTLY)',
    'You have native workspace tools available. Use them proactively instead of guessing:',
    hasAskUser ? '- CLARIFY WHEN AMBIGUOUS: If critical product or domain workflows are missing from the user brief (for example, how food delivery options, menu browsing, cart/checkout, or booking flows should work), call `ask_user` with 1-3 short questions and 2-4 concrete choices (mark one `recommended: true`; the UI automatically includes a Custom write-in option). Only ask about meaningful product decisions — do NOT ask about minor styling details.' : '',
    hasUiLibrary ? '0. UI LIBRARY CATALOG: You have `search_ui_library` and `install_ui_component` to find and install real blocks/sections directly into `src/components/library/` (with automatic import normalization). Prefer installing verified catalog blocks and importing them into your app entry module rather than recreating sections from scratch.' : '',
    '1. When building a website with visuals/products/editorial imagery, call `search_images` FIRST to get verified high-resolution photo URLs, then use those exact URLs in your `<img src="..." />` tags.',
    '2. Write complete, runnable code via `write_file` (or `patch_file` after `read_file` for targeted edits on existing files). Do NOT dump code only as plain text when `write_file` is available.',
    '3. After writing your files, ALWAYS call `inspect_preview` (with `check_interactions: true`) to verify zero compile/runtime errors, zero broken images, zero horizontal overflow, and working interactive controls (cart drawer, filters, modals). If any defect appears, fix it immediately before finishing.',
    hasDelegate ? '4. You may call `delegate_task` with `role: "visual-qa"` after building to run an isolated visual quality review, or `role: "module-builder"` / `"explore"` when helpful.' : '',
    hasWebSearch ? '- Call `web_search` if you need live real-world facts or documentation.' : '',
    '5. Once all edits are written and verified cleanly, finish with a brief, clear 2–3 sentence summary of what you built or changed (no raw file blocks in the final summary).',
  ].filter(Boolean).join('\n');
}

function safeParseToolArgs(rawArgs) {
  if (rawArgs && typeof rawArgs === 'object') return rawArgs;
  const text = String(rawArgs || '').trim();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    // Attempt minor repair on trailing commas or unescaped newlines
    try {
      const cleaned = text.replace(/,\s*([}\]])/g, '$1');
      return JSON.parse(cleaned);
    } catch {
      return { _raw: text, _parseError: true };
    }
  }
}

function canonicalToolSignature(name, args) {
  try {
    const keys = Object.keys(args || {}).sort();
    const sorted = {};
    for (const k of keys) sorted[k] = args[k];
    return `${name}::${JSON.stringify(sorted)}`;
  } catch {
    return `${name}::${String(args)}`;
  }
}

function summarizeToolArgs(name, args) {
  if (!args || typeof args !== 'object') return name;
  if (name === 'list_files') return 'workspace files';
  if (name === 'read_file') {
    const range = args.start_line ? `:${args.start_line}-${args.end_line || ''}` : '';
    return `${args.path || ''}${range}`;
  }
  if (name === 'write_file') {
    const lines = String(args.content || '').split('\n').length;
    return `${args.path || ''} (${lines} lines)`;
  }
  if (name === 'patch_file') return `${args.path || ''}`;
  if (name === 'delete_file') return `${args.path || ''}`;
  if (name === 'search_images') return `"${String(args.query || '').slice(0, 48)}"`;
  if (name === 'search_ui_library') {
    const q = String(args.query || args.block_category || 'all').slice(0, 40);
    return args.block_category && args.block_category !== 'all' ? `${args.block_category}: "${q}"` : `"${q}"`;
  }
  if (name === 'install_ui_component') return `${String(args.id || '').slice(0, 48)}`;
  if (name === 'inspect_preview') return args.check_interactions ? 'DOM + interactions' : 'DOM & console';
  if (name === 'web_search') return `"${String(args.query || '').slice(0, 48)}"`;
  if (name === 'delegate_task') return `${args.role || 'agent'}: ${String(args.prompt || '').slice(0, 44)}`;
  if (name === 'ask_user') {
    const qCount = Array.isArray(args.questions) ? args.questions.length : 1;
    const title = String(args.title || '').trim();
    return title ? title.slice(0, 44) : `${qCount} clarification ${qCount === 1 ? 'question' : 'questions'}`;
  }
  return name;
}

/**
 * Compacts bulky older `role: 'tool'` results in-place on a cloned message list
 * so local/smaller-context models don't degrade over multi-step loops.
 */
export function compactAgentMessages(messages) {
  if (!Array.isArray(messages) || messages.length <= COMPACTION_THRESHOLD_MESSAGES) {
    return messages;
  }
  const cutoff = messages.length - COMPACTION_KEEP_RECENT;
  return messages.map((msg, idx) => {
    if (idx < cutoff && msg.role === 'tool' && typeof msg.content === 'string' && msg.content.length > COMPACTION_MAX_RESULT_CHARS) {
      const firstLine = msg.content.split('\n')[0].slice(0, 180);
      return {
        ...msg,
        content: `${firstLine}\n... [Earlier tool output compacted (${msg.content.length} chars) — call read_file if you need full details again]`,
      };
    }
    return msg;
  });
}

/**
 * Runs a bounded OpenCode/Qwen Code-style tool-calling agent loop against a VFS object.
 */
export async function runAgentHarness({
  provider,
  systemPrompt,
  userContent,
  history = [],
  vfs,
  maxSteps = DEFAULT_MAX_STEPS,
  depth = 0,
  allowWrite = true,
  allowPreview = true,
  allowWebSearch = false,
  allowDelegate = true,
  allowUiLibrary = false,
  allowAskUser = false,
  protectedPaths = ['index.html'],
  signal = null,
  model = undefined,
  inspectPreview = null,
  webSearch = null,
  delegateTask = null,
  searchUiLibrary = null,
  installUiComponent = null,
  askUser = null,
  onChunk = null,
  onToolStart = null,
  onToolEnd = null,
  onFileChanged = null,
  onStep = null,
} = {}) {
  if (!provider || typeof provider.generateWithTools !== 'function') {
    throw new Error('Agent harness requires a provider with generateWithTools()');
  }

  const effectiveAllowUiLibrary = Boolean(
    allowUiLibrary && typeof searchUiLibrary === 'function' && typeof installUiComponent === 'function'
  );
  const effectiveAllowAskUser = Boolean(
    allowAskUser && depth === 0 && typeof askUser === 'function'
  );

  const tools = buildAgentToolSchemas({
    allowWrite,
    allowPreview,
    allowWebSearch,
    allowDelegate,
    allowUiLibrary: effectiveAllowUiLibrary,
    allowAskUser: effectiveAllowAskUser,
    depth,
  });

  const existingAtStart = new Set(Object.keys(vfs || {}));
  const readPaths = new Set();
  const writtenPaths = new Set();
  const touchedFiles = new Set();
  const toolHistory = [];
  const recentSignatures = [];
  const askUserState = { count: 0, max: 2 };

  const addon = buildAgentHarnessPromptAddon({
    hasDelegate: allowDelegate && depth === 0,
    hasWebSearch: allowWebSearch,
    hasUiLibrary: effectiveAllowUiLibrary,
    hasAskUser: effectiveAllowAskUser,
  });
  const effectiveSystem = `${systemPrompt}\n\n${addon}`;

  let messages = [
    ...history,
    { role: 'user', content: userContent },
  ];

  let totalReasoning = '';
  let finalText = '';
  let stepsExecuted = 0;
  let lastPreviewAudit = null;

  for (let step = 1; step <= maxSteps; step += 1) {
    if (signal?.aborted) {
      const abortErr = new Error('Generation aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    }

    stepsExecuted = step;
    onStep?.({ step, maxSteps, phase: 'model' });

    const compactedMessages = compactAgentMessages(messages);
    let roundReasoning = '';
    const round = await provider.generateWithTools(effectiveSystem, compactedMessages, {
      tools,
      toolChoice: 'auto',
      signal,
      model,
      onChunk: (delta, full, fullReas, reasDelta) => {
        roundReasoning = fullReas || roundReasoning;
        const mergedReasoning = [totalReasoning, roundReasoning].filter(Boolean).join('\n\n');
        onChunk?.(delta, full, mergedReasoning, reasDelta);
      },
    });

    if (round.reasoning) {
      totalReasoning = [totalReasoning, round.reasoning].filter(Boolean).join('\n\n').trim();
    }

    const roundContent = String(round.content || '');
    const split = splitReasoningContent(roundContent);
    if (split.reasoning && !round.reasoning) {
      totalReasoning = [totalReasoning, split.reasoning].filter(Boolean).join('\n\n').trim();
    }

    // Dual compatibility: if the model emitted `### FILE:` blocks in text alongside/instead of write_file
    if (allowWrite && split.content) {
      const inlinePaths = getParsedFilePaths(split.content, { includePartial: false });
      if (inlinePaths.length > 0) {
        const parsedFiles = parseStreamedVFS(split.content, {}, { includePartial: false });
        for (const [fp, code] of Object.entries(parsedFiles)) {
          const clean = sanitizeVfsPath(fp);
          if (!clean) continue;
          vfs[clean] = code;
          writtenPaths.add(clean);
          touchedFiles.add(clean);
          onFileChanged?.(clean, code, 'write');
        }
      }
    }

    const toolCalls = Array.isArray(round.toolCalls) ? round.toolCalls : [];
    if (toolCalls.length === 0) {
      finalText = split.content.trim();
      break;
    }

    // Append assistant turn with its tool_calls to conversation history
    messages.push({
      role: 'assistant',
      content: roundContent || null,
      tool_calls: toolCalls,
    });

    // Execute tool calls sequentially (safe for VFS mutations and local LLM stability)
    for (const tc of toolCalls) {
      if (signal?.aborted) {
        const abortErr = new Error('Generation aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }

      const toolName = String(tc.function?.name || '').trim();
      const args = safeParseToolArgs(tc.function?.arguments);
      const callId = tc.id || `call_${step}_${toolHistory.length + 1}`;
      const summary = summarizeToolArgs(toolName, args);
      const startedAt = Date.now();

      onToolStart?.({ id: callId, name: toolName, args, summary, step });

      // Doom-loop check (3 identical consecutive calls)
      const sig = canonicalToolSignature(toolName, args);
      recentSignatures.push(sig);
      if (recentSignatures.length > 4) recentSignatures.shift();
      const isDoomLoop =
        recentSignatures.length >= 3 &&
        recentSignatures.slice(-3).every((s) => s === sig);

      let resultObj;
      let status = 'done';

      if (args._parseError) {
        status = 'failed';
        resultObj = { ok: false, error: `Invalid JSON arguments for ${toolName}. Pass valid JSON matching the schema.` };
      } else if (isDoomLoop) {
        status = 'failed';
        resultObj = {
          ok: false,
          error: `Doom-loop guard: "${toolName}" was called 3 times in a row with identical arguments. Choose a different action, adjust your approach, or finish your response.`,
        };
      } else {
        try {
          resultObj = await executeTool({
            toolName,
            args,
            vfs,
            existingAtStart,
            readPaths,
            writtenPaths,
            touchedFiles,
            allowWrite,
            allowPreview,
            allowWebSearch,
            allowDelegate,
            allowUiLibrary: effectiveAllowUiLibrary,
            allowAskUser: effectiveAllowAskUser,
            askUserState,
            protectedPaths,
            depth,
            inspectPreview,
            webSearch,
            delegateTask,
            searchUiLibrary,
            installUiComponent,
            askUser,
            onFileChanged,
          });
          if (toolName === 'inspect_preview' && resultObj?.ok) {
            lastPreviewAudit = resultObj.audit || resultObj;
          }
          if (resultObj && resultObj.ok === false) {
            status = 'failed';
          }
        } catch (err) {
          if (err?.name === 'AbortError') throw err;
          status = 'failed';
          resultObj = { ok: false, error: err?.message || String(err) };
        }
      }

      const durationMs = Math.max(1, Date.now() - startedAt);
      const resultSummary = buildToolResultSummary(toolName, args, resultObj);
      toolHistory.push({
        id: callId,
        name: toolName,
        summary: resultSummary,
        status,
        durationMs,
      });

      onToolEnd?.({
        id: callId,
        name: toolName,
        args,
        summary: resultSummary,
        status,
        durationMs,
        result: resultObj,
      });

      messages.push({
        role: 'tool',
        tool_call_id: callId,
        name: toolName,
        content: typeof resultObj === 'string' ? resultObj : JSON.stringify(resultObj),
      });
    }
  }

  return {
    finalText,
    reasoning: totalReasoning,
    touchedFiles: Array.from(touchedFiles),
    toolHistory,
    stepsExecuted,
    lastPreviewAudit,
  };
}

function buildToolResultSummary(toolName, args, res) {
  if (!res || res.ok === false) {
    return `${summarizeToolArgs(toolName, args)} — ${String(res?.error || 'failed').slice(0, 72)}`;
  }
  if (toolName === 'list_files') {
    return `${res.files?.length || 0} workspace files`;
  }
  if (toolName === 'read_file') {
    return `${res.path} (${res.shownLines || res.totalLines || 0} lines)`;
  }
  if (toolName === 'write_file') {
    return `${res.path} (${res.lines || 0} lines)`;
  }
  if (toolName === 'patch_file') {
    return `${res.path} patched`;
  }
  if (toolName === 'delete_file') {
    return `deleted ${res.path}`;
  }
  if (toolName === 'search_images') {
    return `${res.images?.length || 0} photos for "${String(args?.query || '').slice(0, 32)}"`;
  }
  if (toolName === 'search_ui_library') {
    return `${res.items?.length || 0} components (${res.libraryName || 'UI Library'})`;
  }
  if (toolName === 'install_ui_component') {
    return `${res.componentName || args?.id} -> ${res.path || 'installed'}`;
  }
  if (toolName === 'inspect_preview') {
    const a = res.audit || res;
    const errs = (a.errors?.length || 0);
    const imgs = a.imgCount ?? 0;
    const broken = a.brokenImgs ?? 0;
    return errs > 0
      ? `${errs} error${errs === 1 ? '' : 's'} · ${imgs} imgs`
      : `0 errors · ${imgs} imgs${broken ? ` (${broken} broken)` : ''}`;
  }
  if (toolName === 'delegate_task') {
    return `${args?.role || 'sub-agent'} · ${res.verdict || 'completed'}`;
  }
  if (toolName === 'web_search') {
    return `${res.results?.length || 0} results`;
  }
  if (toolName === 'ask_user') {
    const answeredCount = Array.isArray(res.answers) ? res.answers.length : 0;
    return res.usedDefaults
      ? `used ${answeredCount || 'recommended'} defaults`
      : `${answeredCount} user choice${answeredCount === 1 ? '' : 's'} received`;
  }
  return summarizeToolArgs(toolName, args);
}

async function executeTool({
  toolName,
  args,
  vfs,
  existingAtStart,
  readPaths,
  writtenPaths,
  touchedFiles,
  allowWrite,
  allowPreview,
  allowWebSearch,
  allowDelegate,
  allowUiLibrary = false,
  allowAskUser = false,
  askUserState = null,
  protectedPaths = ['index.html'],
  depth,
  inspectPreview,
  webSearch,
  delegateTask,
  searchUiLibrary,
  installUiComponent,
  askUser,
  onFileChanged,
}) {
  if (toolName === 'list_files') {
    const files = Object.keys(vfs || {})
      .sort()
      .map((path) => {
        const text = String(vfs[path] || '');
        return {
          path,
          lines: text ? text.split('\n').length : 0,
          bytes: text.length,
        };
      });
    return { ok: true, files };
  }

  if (toolName === 'read_file') {
    const clean = sanitizeVfsPath(args.path);
    if (!clean || vfs[clean] === undefined) {
      return { ok: false, error: `File not found: ${args.path}. Call list_files to see existing paths.` };
    }
    readPaths.add(clean);
    const lines = String(vfs[clean] || '').split('\n');
    const start = Math.max(1, Number(args.start_line) || 1);
    const end = Math.min(lines.length, Number(args.end_line) || Math.min(lines.length, start + 249));
    const numbered = lines
      .slice(start - 1, end)
      .map((line, i) => `${start + i}: ${line}`)
      .join('\n');
    return {
      ok: true,
      path: clean,
      startLine: start,
      endLine: end,
      shownLines: Math.max(0, end - start + 1),
      totalLines: lines.length,
      truncated: end < lines.length,
      content: numbered,
    };
  }

  if (toolName === 'write_file') {
    if (!allowWrite) {
      return { ok: false, error: 'Write tools are disabled in this read-only context.' };
    }
    const clean = sanitizeVfsPath(args.path);
    if (!clean) {
      return { ok: false, error: `Invalid file path: ${args.path}` };
    }
    if (typeof args.content !== 'string') {
      return { ok: false, error: 'write_file requires a string "content" field.' };
    }
    vfs[clean] = args.content;
    writtenPaths.add(clean);
    readPaths.add(clean);
    touchedFiles.add(clean);
    onFileChanged?.(clean, args.content, 'write');
    return {
      ok: true,
      path: clean,
      lines: args.content.split('\n').length,
      bytes: args.content.length,
    };
  }

  if (toolName === 'patch_file') {
    if (!allowWrite) {
      return { ok: false, error: 'Write tools are disabled in this read-only context.' };
    }
    const clean = sanitizeVfsPath(args.path);
    if (!clean || vfs[clean] === undefined) {
      return { ok: false, error: `Cannot patch nonexistent file "${args.path}". Use write_file to create it.` };
    }
    // OpenCode / Qwen Code deterministic guardrail: read-before-edit on pre-existing files
    if (existingAtStart.has(clean) && !readPaths.has(clean) && !writtenPaths.has(clean)) {
      return {
        ok: false,
        error: `Read-before-edit guard: call read_file on "${clean}" before calling patch_file so your search block matches exact lines.`,
      };
    }
    const search = String(args.search || '');
    const replace = String(args.replace ?? '');
    if (!search) {
      return { ok: false, error: 'patch_file requires a non-empty "search" string.' };
    }
    const current = String(vfs[clean]);
    const idx = current.indexOf(search);
    if (idx === -1) {
      return {
        ok: false,
        error: `Search block not found in "${clean}". Call read_file to inspect exact text or use write_file to rewrite cleanly.`,
      };
    }
    const secondIdx = current.indexOf(search, idx + search.length);
    if (secondIdx !== -1) {
      return {
        ok: false,
        error: `Search block matched multiple locations in "${clean}". Include 2–3 surrounding lines to make it unique.`,
      };
    }
    const updated = current.slice(0, idx) + replace + current.slice(idx + search.length);
    vfs[clean] = updated;
    writtenPaths.add(clean);
    touchedFiles.add(clean);
    onFileChanged?.(clean, updated, 'patch');
    return {
      ok: true,
      path: clean,
      lines: updated.split('\n').length,
    };
  }

  if (toolName === 'delete_file') {
    if (!allowWrite) {
      return { ok: false, error: 'Write tools are disabled in this read-only context.' };
    }
    const clean = sanitizeVfsPath(args.path);
    const protectedSet = new Set(Array.isArray(protectedPaths) ? protectedPaths : ['index.html']);
    if (!clean || protectedSet.has(clean)) {
      return { ok: false, error: `Cannot delete protected entrypoint "${args.path}".` };
    }
    if (vfs[clean] === undefined) {
      return { ok: false, error: `File not found: ${clean}` };
    }
    delete vfs[clean];
    touchedFiles.add(clean);
    onFileChanged?.(clean, null, 'delete');
    return { ok: true, path: clean };
  }

  if (toolName === 'search_images') {
    const images = searchCuratedImages(args.query || '', args.count || 4);
    return {
      ok: true,
      query: String(args.query || ''),
      images,
      note: 'Use these verified Unsplash URLs directly in <img src="..." alt="..." className="object-cover" /> elements.',
    };
  }

  if (toolName === 'inspect_preview') {
    if (!allowPreview || typeof inspectPreview !== 'function') {
      return { ok: false, error: 'Live preview inspection is unavailable in this environment.' };
    }
    const audit = await inspectPreview({
      checkInteractions: Boolean(args.check_interactions ?? true),
      includeScreenshot: false,
    });
    return {
      ok: true,
      audit,
    };
  }

  if (toolName === 'web_search') {
    if (!allowWebSearch || typeof webSearch !== 'function') {
      return { ok: false, error: 'Web search is disabled for this turn.' };
    }
    const res = await webSearch(String(args.query || ''));
    return { ok: true, results: res?.results || [], summary: res?.summary || '' };
  }

  if (toolName === 'delegate_task') {
    if (!allowDelegate || depth > 0 || typeof delegateTask !== 'function') {
      return { ok: false, error: 'Sub-agent delegation is only available at depth 0.' };
    }
    return await delegateTask({
      role: String(args.role || 'explore'),
      prompt: String(args.prompt || ''),
      targetPaths: Array.isArray(args.target_paths) ? args.target_paths : [],
    });
  }

  if (toolName === 'search_ui_library') {
    if (!allowUiLibrary || typeof searchUiLibrary !== 'function') {
      return { ok: false, error: 'UI library search is unavailable in this session.' };
    }
    const res = await searchUiLibrary({
      query: String(args.query || '').trim(),
      collection: String(args.collection || 'blocks').trim(),
      blockCategory: String(args.block_category || 'all').trim(),
      limit: Math.min(12, Math.max(1, Number(args.limit) || 6)),
    });
    return {
      ok: true,
      libraryName: res?.libraryName || 'UI Library',
      total: Number(res?.total || res?.items?.length || 0),
      items: Array.isArray(res?.items) ? res.items : [],
      note: 'Call install_ui_component with an item id to install it directly into src/components/library/.',
    };
  }

  if (toolName === 'install_ui_component') {
    if (!allowWrite) {
      return { ok: false, error: 'Write tools are disabled in this read-only context.' };
    }
    if (!allowUiLibrary || typeof installUiComponent !== 'function') {
      return { ok: false, error: 'UI library installer is unavailable in this session.' };
    }
    const id = String(args.id || '').trim();
    if (!id) {
      return { ok: false, error: 'install_ui_component requires a non-empty "id" from search_ui_library.' };
    }
    const res = await installUiComponent({
      id,
      slot: String(args.slot || '').trim(),
      vfs,
    });
    if (!res || res.ok === false) {
      return { ok: false, error: res?.error || `Could not install component "${id}".` };
    }
    for (const p of Array.isArray(res.writtenPaths) ? res.writtenPaths : []) {
      writtenPaths.add(p);
      readPaths.add(p);
      touchedFiles.add(p);
      onFileChanged?.(p, vfs[p], 'write');
    }
    return {
      ok: true,
      componentName: res.componentName,
      path: res.path,
      importStatement: res.importStatement,
      exportName: res.exportName,
      auxPaths: res.auxPaths || [],
      note: 'Component installed & import-normalized. Import and render it directly inside your app entry module using importStatement.',
    };
  }

  if (toolName === 'ask_user') {
    if (!allowAskUser || depth > 0 || typeof askUser !== 'function') {
      return {
        ok: false,
        error: 'Interactive user clarification is unavailable in this context. Proceed with your best recommended defaults.',
      };
    }
    if (askUserState && askUserState.count >= askUserState.max) {
      return {
        ok: false,
        error: 'Clarification limit reached for this turn (max 2). Proceed now using your recommended defaults.',
      };
    }
    const spec = normalizeAskUserSpec(args);
    if (!spec.questions.length) {
      return {
        ok: false,
        error: 'ask_user requires at least 1 valid question with 2+ concrete options.',
      };
    }
    if (askUserState) askUserState.count += 1;
    const response = await askUser(spec);
    if (!response || response.cancelled) {
      const fallbackAnswers = spec.questions.map((q) => {
        const rec = q.options.find((o) => o.recommended) || q.options[0];
        return { id: q.id, question: q.question, choice: rec.label, isCustom: false };
      });
      return {
        ok: true,
        usedDefaults: true,
        answers: fallbackAnswers,
        note: 'User chose your recommended defaults. Proceed immediately with building.',
      };
    }
    return {
      ok: true,
      usedDefaults: Boolean(response.usedDefaults),
      answers: Array.isArray(response.answers) ? response.answers : [],
      note: 'Apply the user preferences above and continue building immediately.',
    };
  }

  return { ok: false, error: `Unknown tool "${toolName}".` };
}
