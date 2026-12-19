/**
 * WebForge Studio — Multi-Provider & Multi-Protocol AI Engine
 * Full Cherry Studio + Local Coding Developer provider parity:
 *  - Local Runtimes pinned first (Strata, LM Studio, Ollama, Unsloth Studio, LiteLLM, oMLX, Rapid-MLX, GPUStack, ComfyUI)
 *  - Global Cloud & Coding Agents (OpenRouter, Anthropic, OpenAI, Gemini, DeepSeek, Grok, Mistral, Perplexity, Claude Code, OpenAI Codex, Grok CLI, OpenCode Go, GitHub Copilot, Azure OpenAI, Vertex AI, AWS Bedrock, NVIDIA, Cerebras, Hugging Face, Vercel AI Gateway, AMD GPU Cloud, Voyage AI, Jina, Poe)
 *  - Gateways & Regional Cloud (SiliconFlow, AiHubMix, BigModel, Moonshot CN, Qwen Cloud, Qianwen AI, Doubao, MiniMax CN, StepFun, Baichuan, Baidu Cloud, ModelScope, DMXAPI, 302.AI, New API, CherryIN, ocoolAI, Alaya NeW, AiOnly, BurnCloud, LANYUN, PH8, SophNet, PPIO, Qiniu AI, TokenDance, TokenHub, State Cloud Xirang, LongCat AI, Xiaomi MiMo)
 *  - Unlimited custom providers via `+ Add Provider`
 *
 * Wire Protocols:
 *  - `openai-chat`         -> POST /chat/completions  (OpenAI, OpenRouter, Strata, LM Studio, etc.)
 *  - `anthropic-messages`  -> POST /messages          (Strata Anthropic mode, Anthropic API, Claude Code)
 *  - `openai-responses`    -> POST /responses         (Strata Responses mode, OpenAI Responses / Codex)
 *  - `ollama`              -> GET /api/tags + POST /v1/chat/completions
 *
 * Includes automatic local `/api/provider-proxy` fallback when browser CORS blocks direct requests.
 * Storage key `wf_provider` is preserved for full backwards compatibility.
 */

import { safeStorageJsonGet, safeStorageSet, STORAGE_KEYS } from './storage.mjs';
import { MODEL_TIERS, CONTEXT_BUDGET_MODES } from '../../core/types.mjs';
import {
  inferModelReliabilityTier,
  normalizeThinkingLevel,
  resolveContextBudget,
  clampContextTokens,
} from '../../core/model-profiles.mjs';
import {
  SIMULATION_KEY,
  SIMULATION_SCENARIOS,
  SIMULATION_MODELS,
  isSimulationKey,
  normalizeSimulationScenario,
  generateSimulatedLocalResponse,
  streamSimulatedResponse,
} from './local-llm-simulator.mjs';

export { SIMULATION_KEY, SIMULATION_SCENARIOS, SIMULATION_MODELS, isSimulationKey };

export const PROVIDER_PROTOCOLS = Object.freeze({
  'openai-chat': {
    id: 'openai-chat',
    label: 'OpenAI /v1',
    shortLabel: 'OpenAI Chat',
    chatPath: '/chat/completions',
    modelsPath: '/models',
    description: 'Standard OpenAI Chat Completions API (/v1/chat/completions).',
  },
  'anthropic-messages': {
    id: 'anthropic-messages',
    label: 'Anthropic /messages',
    shortLabel: 'Anthropic',
    chatPath: '/messages',
    modelsPath: '/models',
    description: 'Anthropic Messages API (/v1/messages) with x-api-key & thinking blocks.',
  },
  'openai-responses': {
    id: 'openai-responses',
    label: 'Responses /responses',
    shortLabel: 'Responses API',
    chatPath: '/responses',
    modelsPath: '/models',
    description: 'OpenAI Responses API (/v1/responses) used by Codex CLI & Strata.',
  },
  ollama: {
    id: 'ollama',
    label: 'Ollama Native',
    shortLabel: 'Ollama',
    chatPath: '/v1/chat/completions',
    modelsPath: '/api/tags',
    description: 'Ollama /api/tags discovery with OpenAI-compatible streaming chat.',
  },
});

export const PROVIDER_GROUPS = Object.freeze([
  { id: 'local', label: 'Local Runtimes' },
  { id: 'cloud', label: 'Global Cloud & Coding' },
  { id: 'gateway', label: 'Gateways & Regional' },
]);

const PROVIDER_DARK_LOGO_IDS = new Set([
  'amd-gpu-cloud',
  'anthropic',
  'baichuan',
  'bigmodel',
  'cerebras',
  'doubao',
  'github-copilot',
  'grok-cli',
  'grok',
  'huggingface',
  'litellm',
  'longcat-ai',
  'minimax',
  'mistral',
  'moonshot',
  'ocoolai',
  'ollama',
  'openai',
  'opencode-go',
  'openrouter',
  'poe',
  'qianwen',
  'qwen-cloud',
  'siliconflow',
  'stepfun',
  'vercel-ai-gateway',
  'voyageai',
  'xiaomi-mimo',
]);

const PROVIDER_PNG_LOGO_IDS = new Set(['tokenhub']);

const PROVIDER_PADDED_LOGO_IDS = new Set([
  'comfyui',
  'gemini',
  'grok-cli',
  'openai-codex',
  'opencode-go',
  'unsloth-studio',
]);

export function resolveProviderLogoMeta(id) {
  const key = String(id || '').trim();
  if (!key || key === 'custom' || key.startsWith('custom-')) {
    return { logoUrl: '', logoDarkUrl: '', logoPadded: false };
  }
  const ext = PROVIDER_PNG_LOGO_IDS.has(key) ? 'png' : 'svg';
  return {
    logoUrl: `/assets/providers/${key}.${ext}`,
    logoDarkUrl: PROVIDER_DARK_LOGO_IDS.has(key) ? `/assets/providers/${key}-dark.svg` : '',
    logoPadded: PROVIDER_PADDED_LOGO_IDS.has(key),
  };
}

function defPreset(id, cfg) {
  const protocol = cfg.protocol || 'openai-chat';
  const protoMeta = PROVIDER_PROTOCOLS[protocol] || PROVIDER_PROTOCOLS['openai-chat'];
  const logoMeta = resolveProviderLogoMeta(id);
  return {
    id,
    name: cfg.name,
    group: cfg.group || 'cloud',
    baseUrl: cfg.baseUrl ?? '',
    requiresKey: cfg.requiresKey !== undefined ? cfg.requiresKey : cfg.group !== 'local',
    isLocal: cfg.group === 'local',
    protocol,
    supportedProtocols: cfg.supportedProtocols || [protocol],
    modelsEndpoint: cfg.modelsEndpoint || protoMeta.modelsPath,
    chatEndpoint: cfg.chatEndpoint || protoMeta.chatPath,
    placeholder: cfg.placeholder ?? (cfg.group === 'local' ? 'Optional local token' : 'sk-...'),
    apiKeyUrl: cfg.apiKeyUrl || '',
    docsUrl: cfg.docsUrl || '',
    logoCode: cfg.logoCode || cfg.name.slice(0, 2).toUpperCase(),
    logoUrl: cfg.logoUrl ?? logoMeta.logoUrl,
    logoDarkUrl: cfg.logoDarkUrl ?? logoMeta.logoDarkUrl,
    logoPadded: cfg.logoPadded ?? logoMeta.logoPadded,
    brandTone: cfg.brandTone || (cfg.group === 'local' ? 'emerald' : cfg.group === 'cloud' ? 'sky' : 'violet'),
    endpointPresets: cfg.endpointPresets || [],
    fallbackModels: cfg.fallbackModels || [],
    defaultProxyMode: cfg.defaultProxyMode || 'auto', // auto | always | direct
    hint: cfg.hint || '',
  };
}

export function isSafeExternalUrl(urlStr) {
  const raw = String(urlStr || '').trim();
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function detectPlaceholderBaseUrl(urlStr) {
  const raw = String(urlStr || '').trim();
  if (!raw) return null;
  const match = raw.match(/\b(YOUR_RESOURCE|PROJECT_ID|YOUR_ACCOUNT_ID|YOUR_ENDPOINT)\b|<[^>]+>|\{[^}]+\}/i);
  return match ? match[0] : null;
}

export const PROVIDER_PRESETS = {
  // ═══════════════════════════════════════════════════════════════
  // 1. LOCAL RUNTIMES (PINNED FIRST)
  // ═══════════════════════════════════════════════════════════════
  strata: defPreset('strata', {
    name: 'Strata',
    group: 'local',
    baseUrl: 'http://127.0.0.1:9880/v1',
    requiresKey: false,
    protocol: 'openai-chat',
    supportedProtocols: ['openai-chat', 'anthropic-messages', 'openai-responses'],
    placeholder: 'Strata API key (required when shared or tunneled)',
    docsUrl: 'https://stratallm.org',
    logoCode: 'ST',
    brandTone: 'amber',
    endpointPresets: [
      { label: '127.0.0.1:9880/v1', url: 'http://127.0.0.1:9880/v1' },
      { label: 'localhost:9880/v1', url: 'http://localhost:9880/v1' },
      { label: '127.0.0.1:8080/v1', url: 'http://127.0.0.1:8080/v1' },
    ],
    hint: 'Local MoE engine on port 9880 (or Cloudflare Tunnel URL for cloud preview) with OpenAI Chat, Anthropic, and Responses APIs.',
  }),
  lmstudio: defPreset('lmstudio', {
    name: 'LM Studio',
    group: 'local',
    baseUrl: 'http://localhost:1234/v1',
    requiresKey: false,
    protocol: 'openai-chat',
    supportedProtocols: ['openai-chat', 'openai-responses'],
    placeholder: '',
    docsUrl: 'https://lmstudio.ai/docs/app/api',
    logoCode: 'LM',
    brandTone: 'violet',
    endpointPresets: [
      { label: 'localhost:1234/v1', url: 'http://localhost:1234/v1' },
      { label: '127.0.0.1:1234/v1', url: 'http://127.0.0.1:1234/v1' },
    ],
    hint: 'Start Local Server in LM Studio on port 1234.',
  }),
  ollama: defPreset('ollama', {
    name: 'Ollama',
    group: 'local',
    baseUrl: 'http://localhost:11434',
    requiresKey: false,
    protocol: 'ollama',
    supportedProtocols: ['ollama', 'openai-chat'],
    modelsEndpoint: '/api/tags',
    chatEndpoint: '/v1/chat/completions',
    placeholder: '',
    docsUrl: 'https://ollama.com/library',
    logoCode: 'OL',
    brandTone: 'slate',
    endpointPresets: [
      { label: 'localhost:11434', url: 'http://localhost:11434' },
      { label: '127.0.0.1:11434', url: 'http://127.0.0.1:11434' },
    ],
    hint: 'Local Ollama daemon on port 11434 (auto-relays via local proxy if CORS is unset).',
  }),
  'unsloth-studio': defPreset('unsloth-studio', {
    name: 'Unsloth Studio',
    group: 'local',
    baseUrl: 'http://127.0.0.1:8888/v1',
    requiresKey: false,
    protocol: 'openai-chat',
    supportedProtocols: ['openai-chat'],
    docsUrl: 'https://docs.unsloth.ai',
    logoCode: 'US',
    brandTone: 'emerald',
    endpointPresets: [
      { label: '127.0.0.1:8888/v1', url: 'http://127.0.0.1:8888/v1' },
      { label: '127.0.0.1:8000/v1', url: 'http://127.0.0.1:8000/v1' },
    ],
    hint: 'Unsloth Studio local OpenAI-compatible serving endpoint.',
  }),
  litellm: defPreset('litellm', {
    name: 'LiteLLM',
    group: 'local',
    baseUrl: 'http://localhost:4000/v1',
    requiresKey: false,
    protocol: 'openai-chat',
    supportedProtocols: ['openai-chat', 'anthropic-messages', 'openai-responses'],
    placeholder: 'Optional LiteLLM master key (sk-...)',
    docsUrl: 'https://docs.litellm.ai/docs/simple_proxy',
    logoCode: 'LL',
    brandTone: 'sky',
    endpointPresets: [{ label: 'localhost:4000/v1', url: 'http://localhost:4000/v1' }],
    hint: 'LiteLLM unified gateway proxy on port 4000.',
  }),
  omlx: defPreset('omlx', {
    name: 'oMLX',
    group: 'local',
    baseUrl: 'http://127.0.0.1:8000/v1',
    requiresKey: false,
    protocol: 'openai-chat',
    docsUrl: 'https://github.com/ml-explore/mlx-lm',
    logoCode: 'MX',
    brandTone: 'teal',
    endpointPresets: [{ label: '127.0.0.1:8000/v1', url: 'http://127.0.0.1:8000/v1' }],
    hint: 'Local Apple Silicon MLX OpenAI-compatible server on port 8000.',
  }),
  'rapid-mlx': defPreset('rapid-mlx', {
    name: 'Rapid-MLX',
    group: 'local',
    baseUrl: 'http://127.0.0.1:8080/v1',
    requiresKey: false,
    protocol: 'openai-chat',
    docsUrl: 'https://github.com/ml-explore/mlx-lm',
    logoCode: 'RM',
    brandTone: 'amber',
    endpointPresets: [{ label: '127.0.0.1:8080/v1', url: 'http://127.0.0.1:8080/v1' }],
    hint: 'Local Apple Silicon MLX inference server on port 8080.',
  }),
  gpustack: defPreset('gpustack', {
    name: 'GPUStack',
    group: 'local',
    baseUrl: 'http://localhost:80/v1',
    requiresKey: false,
    protocol: 'openai-chat',
    docsUrl: 'https://docs.gpustack.ai/',
    logoCode: 'GS',
    brandTone: 'indigo',
    endpointPresets: [
      { label: 'localhost:80/v1', url: 'http://localhost:80/v1' },
      { label: 'localhost:8080/v1', url: 'http://localhost:8080/v1' },
    ],
    hint: 'GPUStack local GPU cluster OpenAI-compatible gateway.',
  }),
  comfyui: defPreset('comfyui', {
    name: 'ComfyUI',
    group: 'local',
    baseUrl: 'http://127.0.0.1:8188/v1',
    requiresKey: false,
    protocol: 'openai-chat',
    docsUrl: 'https://docs.comfy.org/',
    logoCode: 'CF',
    brandTone: 'emerald',
    endpointPresets: [{ label: '127.0.0.1:8188/v1', url: 'http://127.0.0.1:8188/v1' }],
    hint: 'ComfyUI is a media workflow server; enable an OpenAI-compatible chat bridge node to use /v1 chat.',
  }),

  // ═══════════════════════════════════════════════════════════════
  // 2. GLOBAL CLOUD & CODING DEVELOPER PROVIDERS
  // ═══════════════════════════════════════════════════════════════
  openrouter: defPreset('openrouter', {
    name: 'OpenRouter',
    group: 'cloud',
    baseUrl: 'https://openrouter.ai/api/v1',
    requiresKey: true,
    protocol: 'openai-chat',
    supportedProtocols: ['openai-chat', 'openai-responses'],
    placeholder: 'sk-or-v1-...',
    apiKeyUrl: 'https://openrouter.ai/keys',
    docsUrl: 'https://openrouter.ai/docs',
    logoCode: 'OR',
    brandTone: 'emerald',
  }),
  anthropic: defPreset('anthropic', {
    name: 'Anthropic',
    group: 'cloud',
    baseUrl: 'https://api.anthropic.com/v1',
    requiresKey: true,
    protocol: 'anthropic-messages',
    supportedProtocols: ['anthropic-messages', 'openai-chat'],
    placeholder: 'sk-ant-...',
    apiKeyUrl: 'https://console.anthropic.com/settings/keys',
    docsUrl: 'https://docs.anthropic.com/',
    logoCode: 'AN',
    brandTone: 'orange',
    defaultProxyMode: 'auto',
    fallbackModels: [
      { id: 'claude-sonnet-4-20250514', name: 'Claude Sonnet 4', contextLength: 200000 },
      { id: 'claude-opus-4-20250514', name: 'Claude Opus 4', contextLength: 200000 },
      { id: 'claude-3-7-sonnet-20250219', name: 'Claude 3.7 Sonnet', contextLength: 200000 },
      { id: 'claude-3-5-haiku-20241022', name: 'Claude 3.5 Haiku', contextLength: 200000 },
    ],
    hint: 'Uses Anthropic Messages API (/v1/messages) with automatic local proxy relay for browser CORS.',
  }),
  openai: defPreset('openai', {
    name: 'OpenAI',
    group: 'cloud',
    baseUrl: 'https://api.openai.com/v1',
    requiresKey: true,
    protocol: 'openai-chat',
    supportedProtocols: ['openai-chat', 'openai-responses'],
    placeholder: 'sk-proj-...',
    apiKeyUrl: 'https://platform.openai.com/api-keys',
    docsUrl: 'https://platform.openai.com/docs',
    logoCode: 'OA',
    brandTone: 'teal',
  }),
  gemini: defPreset('gemini', {
    name: 'Gemini',
    group: 'cloud',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    requiresKey: true,
    protocol: 'openai-chat',
    placeholder: 'AIza...',
    apiKeyUrl: 'https://aistudio.google.com/apikey',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/openai',
    logoCode: 'GM',
    brandTone: 'sky',
    hint: 'Google Gemini OpenAI-compatible endpoint. Create a key in Google AI Studio.',
  }),
  deepseek: defPreset('deepseek', {
    name: 'DeepSeek',
    group: 'cloud',
    baseUrl: 'https://api.deepseek.com/v1',
    requiresKey: true,
    protocol: 'openai-chat',
    placeholder: 'sk-...',
    apiKeyUrl: 'https://platform.deepseek.com/api_keys',
    docsUrl: 'https://api-docs.deepseek.com/',
    logoCode: 'DS',
    brandTone: 'indigo',
  }),
  grok: defPreset('grok', {
    name: 'Grok',
    group: 'cloud',
    baseUrl: 'https://api.x.ai/v1',
    requiresKey: true,
    protocol: 'openai-chat',
    supportedProtocols: ['openai-chat', 'openai-responses'],
    placeholder: 'xai-...',
    apiKeyUrl: 'https://console.x.ai/',
    docsUrl: 'https://docs.x.ai/',
    logoCode: 'X',
    brandTone: 'slate',
  }),
  mistral: defPreset('mistral', {
    name: 'Mistral',
    group: 'cloud',
    baseUrl: 'https://api.mistral.ai/v1',
    requiresKey: true,
    protocol: 'openai-chat',
    apiKeyUrl: 'https://console.mistral.ai/api-keys/',
    docsUrl: 'https://docs.mistral.ai/',
    logoCode: 'MI',
    brandTone: 'orange',
  }),
  perplexity: defPreset('perplexity', {
    name: 'Perplexity',
    group: 'cloud',
    baseUrl: 'https://api.perplexity.ai',
    requiresKey: true,
    protocol: 'openai-chat',
    placeholder: 'pplx-...',
    apiKeyUrl: 'https://www.perplexity.ai/settings/api',
    docsUrl: 'https://docs.perplexity.ai/',
    logoCode: 'PX',
    brandTone: 'cyan',
    fallbackModels: [
      { id: 'sonar-pro', name: 'Sonar Pro', contextLength: 200000 },
      { id: 'sonar', name: 'Sonar', contextLength: 128000 },
      { id: 'sonar-reasoning-pro', name: 'Sonar Reasoning Pro', contextLength: 128000 },
      { id: 'sonar-reasoning', name: 'Sonar Reasoning', contextLength: 128000 },
      { id: 'sonar-deep-research', name: 'Sonar Deep Research', contextLength: 128000 },
    ],
    hint: 'Perplexity Sonar API. Automatically loads curated Sonar models if /models is not exposed.',
  }),
  'claude-code': defPreset('claude-code', {
    name: 'Claude Code',
    group: 'cloud',
    baseUrl: 'https://api.anthropic.com/v1',
    requiresKey: true,
    protocol: 'anthropic-messages',
    supportedProtocols: ['anthropic-messages', 'openai-chat'],
    placeholder: 'sk-ant-...',
    apiKeyUrl: 'https://console.anthropic.com/settings/keys',
    docsUrl: 'https://docs.anthropic.com/en/docs/claude-code',
    logoCode: 'CC',
    brandTone: 'orange',
    fallbackModels: [
      { id: 'claude-sonnet-4-20250514', name: 'Claude Sonnet 4', contextLength: 200000 },
      { id: 'claude-opus-4-20250514', name: 'Claude Opus 4', contextLength: 200000 },
      { id: 'claude-3-7-sonnet-20250219', name: 'Claude 3.7 Sonnet', contextLength: 200000 },
    ],
    hint: 'Anthropic Messages compatible endpoint (also works with local Claude Code proxies or Strata).',
  }),
  'openai-codex': defPreset('openai-codex', {
    name: 'OpenAI Codex',
    group: 'cloud',
    baseUrl: 'https://api.openai.com/v1',
    requiresKey: true,
    protocol: 'openai-responses',
    supportedProtocols: ['openai-responses', 'openai-chat'],
    placeholder: 'sk-proj-...',
    apiKeyUrl: 'https://platform.openai.com/api-keys',
    docsUrl: 'https://platform.openai.com/docs/api-reference/responses',
    logoCode: 'CX',
    brandTone: 'teal',
    hint: 'OpenAI Responses API (/v1/responses) for Codex & reasoning models.',
  }),
  'grok-cli': defPreset('grok-cli', {
    name: 'Grok CLI',
    group: 'cloud',
    baseUrl: 'https://api.x.ai/v1',
    requiresKey: true,
    protocol: 'openai-chat',
    supportedProtocols: ['openai-chat', 'openai-responses'],
    placeholder: 'xai-...',
    apiKeyUrl: 'https://console.x.ai/',
    docsUrl: 'https://docs.x.ai/',
    logoCode: 'GC',
    brandTone: 'slate',
  }),
  'opencode-go': defPreset('opencode-go', {
    name: 'OpenCode Go',
    group: 'cloud',
    baseUrl: 'https://opencode.ai/zen/v1',
    requiresKey: true,
    protocol: 'openai-chat',
    supportedProtocols: ['openai-chat', 'anthropic-messages'],
    apiKeyUrl: 'https://opencode.ai/auth',
    docsUrl: 'https://opencode.ai/docs/zen/',
    logoCode: 'OC',
    brandTone: 'indigo',
    hint: 'OpenCode Zen multi-model coding gateway (OpenAI & Anthropic protocols).',
  }),
  'github-copilot': defPreset('github-copilot', {
    name: 'GitHub Copilot',
    group: 'cloud',
    baseUrl: 'https://api.githubcopilot.com',
    requiresKey: true,
    protocol: 'openai-chat',
    placeholder: 'ghp_... / github_pat_... or Copilot token',
    apiKeyUrl: 'https://github.com/settings/tokens',
    docsUrl: 'https://docs.github.com/en/github-models',
    logoCode: 'GH',
    brandTone: 'slate',
    endpointPresets: [
      { label: 'GitHub Models (PAT)', url: 'https://models.github.ai/inference' },
      { label: 'Copilot API', url: 'https://api.githubcopilot.com' },
    ],
    hint: 'For personal access tokens (ghp_ / github_pat_), switch to the GitHub Models preset; Copilot API requires a Copilot token.',
  }),
  'azure-openai': defPreset('azure-openai', {
    name: 'Azure OpenAI',
    group: 'cloud',
    baseUrl: 'https://YOUR_RESOURCE.openai.azure.com/openai/v1',
    requiresKey: true,
    protocol: 'openai-chat',
    supportedProtocols: ['openai-chat', 'openai-responses'],
    apiKeyUrl: 'https://ai.azure.com/',
    docsUrl: 'https://learn.microsoft.com/azure/ai-foundry/openai/how-to/switching-endpoints',
    logoCode: 'AZ',
    brandTone: 'sky',
    hint: 'Replace YOUR_RESOURCE with your Azure AI Foundry resource name. Sends both Bearer and api-key headers.',
  }),
  vertexai: defPreset('vertexai', {
    name: 'Vertex AI',
    group: 'cloud',
    baseUrl: 'https://us-central1-aiplatform.googleapis.com/v1beta1/projects/PROJECT_ID/locations/us-central1/endpoints/openapi',
    requiresKey: true,
    protocol: 'openai-chat',
    apiKeyUrl: 'https://console.cloud.google.com/vertex-ai/studio',
    docsUrl: 'https://cloud.google.com/vertex-ai/generative-ai/docs/multimodal/call-vertex-using-openai-library',
    logoCode: 'VX',
    brandTone: 'sky',
    hint: 'Replace PROJECT_ID with your Google Cloud project ID and supply a Vertex AI bearer token.',
  }),
  bedrock: defPreset('bedrock', {
    name: 'AWS Bedrock',
    group: 'cloud',
    baseUrl: 'https://bedrock-runtime.us-east-1.amazonaws.com/openai/v1',
    requiresKey: true,
    protocol: 'openai-chat',
    supportedProtocols: ['openai-chat', 'openai-responses'],
    apiKeyUrl: 'https://console.aws.amazon.com/bedrock/home#/api-keys',
    docsUrl: 'https://docs.aws.amazon.com/bedrock/latest/userguide/api-keys.html',
    logoCode: 'AW',
    brandTone: 'teal',
    endpointPresets: [
      { label: 'Runtime (us-east-1)', url: 'https://bedrock-runtime.us-east-1.amazonaws.com/openai/v1' },
      { label: 'Mantle (us-east-1)', url: 'https://bedrock-mantle.us-east-1.api.aws/openai/v1' },
      { label: 'Runtime (us-west-2)', url: 'https://bedrock-runtime.us-west-2.amazonaws.com/openai/v1' },
    ],
    hint: 'Use Amazon Bedrock API keys (Bearer token) with Bedrock Runtime or Mantle OpenAI-compatible endpoints.',
  }),
  nvidia: defPreset('nvidia', {
    name: 'Nvidia',
    group: 'cloud',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    requiresKey: true,
    protocol: 'openai-chat',
    placeholder: 'nvapi-...',
    apiKeyUrl: 'https://build.nvidia.com/settings/api-keys',
    docsUrl: 'https://docs.api.nvidia.com/nim/',
    logoCode: 'NV',
    brandTone: 'emerald',
  }),
  cerebras: defPreset('cerebras', {
    name: 'Cerebras AI',
    group: 'cloud',
    baseUrl: 'https://api.cerebras.ai/v1',
    requiresKey: true,
    protocol: 'openai-chat',
    placeholder: 'csk-...',
    apiKeyUrl: 'https://cloud.cerebras.ai/platform',
    docsUrl: 'https://inference-docs.cerebras.ai/',
    logoCode: 'CB',
    brandTone: 'orange',
  }),
  huggingface: defPreset('huggingface', {
    name: 'Hugging Face',
    group: 'cloud',
    baseUrl: 'https://router.huggingface.co/v1',
    requiresKey: true,
    protocol: 'openai-chat',
    placeholder: 'hf_...',
    apiKeyUrl: 'https://huggingface.co/settings/tokens',
    docsUrl: 'https://huggingface.co/docs/inference-providers/',
    logoCode: 'HF',
    brandTone: 'amber',
  }),
  'vercel-ai-gateway': defPreset('vercel-ai-gateway', {
    name: 'Vercel AI Gateway',
    group: 'cloud',
    baseUrl: 'https://ai-gateway.vercel.sh/v1',
    requiresKey: true,
    protocol: 'openai-chat',
    placeholder: 'vck_...',
    apiKeyUrl: 'https://vercel.com/dashboard',
    docsUrl: 'https://vercel.com/docs/ai-gateway',
    logoCode: 'VC',
    brandTone: 'slate',
  }),
  'amd-gpu-cloud': defPreset('amd-gpu-cloud', {
    name: 'AMD GPU Cloud',
    group: 'cloud',
    baseUrl: 'https://developer.amd.com.cn/radeon/api/v1',
    requiresKey: true,
    protocol: 'openai-chat',
    apiKeyUrl: 'https://devcloud.amd.com/',
    docsUrl: 'https://www.amd.com/en/developer/resources/cloud-access/amd-developer-cloud.html',
    logoCode: 'AM',
    brandTone: 'rose',
    hint: 'AMD Developer / Radeon Cloud OpenAI-compatible inference endpoint.',
  }),
  voyageai: defPreset('voyageai', {
    name: 'Voyage AI',
    group: 'cloud',
    baseUrl: 'https://api.voyageai.com/v1',
    requiresKey: true,
    protocol: 'openai-chat',
    placeholder: 'pa-...',
    apiKeyUrl: 'https://dash.voyageai.com/api-keys',
    docsUrl: 'https://docs.voyageai.com/',
    logoCode: 'VY',
    brandTone: 'slate',
    hint: 'Voyage AI focuses on embeddings & reranking APIs rather than chat completions; use a chat provider for site generation.',
  }),
  jina: defPreset('jina', {
    name: 'Jina',
    group: 'cloud',
    baseUrl: 'https://deepsearch.jina.ai/v1',
    requiresKey: true,
    protocol: 'openai-chat',
    placeholder: 'jina_...',
    apiKeyUrl: 'https://jina.ai/api-dashboard/key-manager',
    docsUrl: 'https://jina.ai/deepsearch',
    logoCode: 'JN',
    brandTone: 'teal',
    fallbackModels: [
      { id: 'jina-deepsearch-v1', name: 'Jina DeepSearch v1', contextLength: 128000 },
    ],
    hint: 'Jina DeepSearch OpenAI-compatible chat endpoint. Automatically registers jina-deepsearch-v1 when /models is omitted.',
  }),
  poe: defPreset('poe', {
    name: 'Poe',
    group: 'cloud',
    baseUrl: 'https://api.poe.com/v1',
    requiresKey: true,
    protocol: 'openai-chat',
    supportedProtocols: ['openai-chat', 'anthropic-messages'],
    apiKeyUrl: 'https://poe.com/api/keys',
    docsUrl: 'https://creator.poe.com/docs/external-applications/openai-compatible-api',
    logoCode: 'PO',
    brandTone: 'violet',
  }),

  // ═══════════════════════════════════════════════════════════════
  // 3. GATEWAYS & REGIONAL CLOUD (CHERRY STUDIO CATALOG)
  // ═══════════════════════════════════════════════════════════════
  siliconflow: defPreset('siliconflow', {
    name: 'SiliconFlow',
    group: 'gateway',
    baseUrl: 'https://api.siliconflow.cn/v1',
    apiKeyUrl: 'https://cloud.siliconflow.cn/account/ak',
    endpointPresets: [
      { label: 'China (siliconflow.cn)', url: 'https://api.siliconflow.cn/v1' },
      { label: 'Global (siliconflow.com)', url: 'https://api.siliconflow.com/v1' },
    ],
    logoCode: 'SF',
    brandTone: 'violet',
  }),
  aihubmix: defPreset('aihubmix', {
    name: 'AiHubMix',
    group: 'gateway',
    baseUrl: 'https://aihubmix.com/v1',
    supportedProtocols: ['openai-chat', 'anthropic-messages', 'openai-responses'],
    apiKeyUrl: 'https://aihubmix.com/token',
    logoCode: 'AH',
    brandTone: 'sky',
  }),
  bigmodel: defPreset('bigmodel', {
    name: 'BigModel',
    group: 'gateway',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    apiKeyUrl: 'https://open.bigmodel.cn/usercenter/apikeys',
    endpointPresets: [
      { label: 'BigModel CN', url: 'https://open.bigmodel.cn/api/paas/v4' },
      { label: 'Z.AI Global', url: 'https://api.z.ai/api/paas/v4' },
    ],
    logoCode: 'BM',
    brandTone: 'indigo',
  }),
  moonshot: defPreset('moonshot', {
    name: 'Moonshot CN',
    group: 'gateway',
    baseUrl: 'https://api.moonshot.cn/v1',
    apiKeyUrl: 'https://platform.moonshot.cn/console/api-keys',
    endpointPresets: [
      { label: 'Moonshot CN', url: 'https://api.moonshot.cn/v1' },
      { label: 'Moonshot Global', url: 'https://api.moonshot.ai/v1' },
    ],
    logoCode: 'MS',
    brandTone: 'slate',
  }),
  'qwen-cloud': defPreset('qwen-cloud', {
    name: 'Qwen Cloud',
    group: 'gateway',
    baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    apiKeyUrl: 'https://modelstudio.console.alibabacloud.com/?tab=playground#/api-key',
    docsUrl: 'https://www.alibabacloud.com/help/en/model-studio/',
    logoCode: 'QW',
    brandTone: 'violet',
  }),
  qianwen: defPreset('qianwen', {
    name: 'Qianwen AI Platform',
    group: 'gateway',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKeyUrl: 'https://dashscope.console.aliyun.com/apiKey',
    logoCode: 'QA',
    brandTone: 'indigo',
  }),
  doubao: defPreset('doubao', {
    name: 'Doubao (Volcengine)',
    group: 'gateway',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    apiKeyUrl: 'https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey',
    logoCode: 'DB',
    brandTone: 'sky',
  }),
  minimax: defPreset('minimax', {
    name: 'MiniMax CN',
    group: 'gateway',
    baseUrl: 'https://api.minimaxi.com/v1',
    supportedProtocols: ['openai-chat', 'anthropic-messages'],
    apiKeyUrl: 'https://platform.minimaxi.com/user-center/basic-information/interface-key',
    endpointPresets: [
      { label: 'China (minimaxi.com)', url: 'https://api.minimaxi.com/v1' },
      { label: 'Global (minimax.io)', url: 'https://api.minimax.io/v1' },
    ],
    logoCode: 'MM',
    brandTone: 'rose',
    hint: 'Supports China (api.minimaxi.com) and Global (api.minimax.io) OpenAI-compatible endpoints.',
  }),
  stepfun: defPreset('stepfun', {
    name: 'StepFun',
    group: 'gateway',
    baseUrl: 'https://api.stepfun.com/v1',
    apiKeyUrl: 'https://platform.stepfun.com/interface-key',
    logoCode: 'STF',
    brandTone: 'sky',
  }),
  baichuan: defPreset('baichuan', {
    name: 'Baichuan',
    group: 'gateway',
    baseUrl: 'https://api.baichuan-ai.com/v1',
    apiKeyUrl: 'https://platform.baichuan-ai.com/console/apikey',
    logoCode: 'BC',
    brandTone: 'orange',
  }),
  'baidu-cloud': defPreset('baidu-cloud', {
    name: 'Baidu Cloud',
    group: 'gateway',
    baseUrl: 'https://qianfan.baidubce.com/v2',
    placeholder: 'bce-v3/...',
    apiKeyUrl: 'https://console.bce.baidu.com/iam/#/iam/apikey/list',
    logoCode: 'BD',
    brandTone: 'sky',
  }),
  modelscope: defPreset('modelscope', {
    name: 'ModelScope',
    group: 'gateway',
    baseUrl: 'https://api-inference.modelscope.cn/v1',
    apiKeyUrl: 'https://modelscope.cn/my/myaccesstoken',
    logoCode: 'MO',
    brandTone: 'violet',
  }),
  dmxapi: defPreset('dmxapi', {
    name: 'DMXAPI',
    group: 'gateway',
    baseUrl: 'https://www.dmxapi.cn/v1',
    apiKeyUrl: 'https://www.dmxapi.cn/token',
    endpointPresets: [
      { label: 'China (dmxapi.cn)', url: 'https://www.dmxapi.cn/v1' },
      { label: 'Global (dmxapi.com)', url: 'https://www.dmxapi.com/v1' },
    ],
    logoCode: 'DX',
    brandTone: 'rose',
  }),
  '302ai': defPreset('302ai', {
    name: '302.AI',
    group: 'gateway',
    baseUrl: 'https://api.302.ai/v1',
    apiKeyUrl: 'https://dash.302.ai/apis/markets',
    logoCode: '302',
    brandTone: 'violet',
  }),
  newapi: defPreset('newapi', {
    name: 'New API',
    group: 'gateway',
    baseUrl: 'https://api.newapi.pro/v1',
    apiKeyUrl: 'https://docs.newapi.pro/',
    logoCode: 'NA',
    brandTone: 'cyan',
    hint: 'Self-hosted or managed New API / One API gateway. Enter your server URL and token.',
  }),
  cherryin: defPreset('cherryin', {
    name: 'CherryIN',
    group: 'gateway',
    baseUrl: 'https://open.cherryin.ai/v1',
    apiKeyUrl: 'https://open.cherryin.ai/console/token',
    logoCode: 'IN',
    brandTone: 'rose',
  }),
  ocoolai: defPreset('ocoolai', {
    name: 'ocoolAI',
    group: 'gateway',
    baseUrl: 'https://api.ocoolai.com/v1',
    apiKeyUrl: 'https://one.ocoolai.com/token',
    logoCode: 'OCL',
    brandTone: 'slate',
  }),
  'alaya-new': defPreset('alaya-new', {
    name: 'Alaya NeW',
    group: 'gateway',
    baseUrl: 'https://deepseek.alayanew.com/v1',
    apiKeyUrl: 'https://www.alayanew.com/',
    logoCode: 'AL',
    brandTone: 'amber',
  }),
  aionly: defPreset('aionly', {
    name: 'AiOnly',
    group: 'gateway',
    baseUrl: 'https://api.aiionly.com/v1',
    apiKeyUrl: 'https://www.aiionly.com/',
    logoCode: 'AO',
    brandTone: 'sky',
  }),
  burncloud: defPreset('burncloud', {
    name: 'BurnCloud',
    group: 'gateway',
    baseUrl: 'https://ai.burncloud.com/v1',
    apiKeyUrl: 'https://ai.burncloud.com/token',
    logoCode: 'BR',
    brandTone: 'orange',
  }),
  lanyun: defPreset('lanyun', {
    name: 'LANYUN',
    group: 'gateway',
    baseUrl: 'https://maas-api.lanyun.net/v1',
    supportedProtocols: ['openai-chat', 'anthropic-messages'],
    apiKeyUrl: 'https://console.lanyun.net/',
    logoCode: 'LY',
    brandTone: 'sky',
  }),
  ph8: defPreset('ph8', {
    name: 'PH8',
    group: 'gateway',
    baseUrl: 'https://ph8.co/openai/v1',
    apiKeyUrl: 'https://ph8.co/',
    logoCode: 'PH8',
    brandTone: 'emerald',
  }),
  sophnet: defPreset('sophnet', {
    name: 'SophNet',
    group: 'gateway',
    baseUrl: 'https://www.sophnet.com/api/open-apis/v1',
    apiKeyUrl: 'https://www.sophnet.com/#/panel/key',
    logoCode: 'SN',
    brandTone: 'violet',
  }),
  ppio: defPreset('ppio', {
    name: 'PPIO',
    group: 'gateway',
    baseUrl: 'https://api.ppinfra.com/v3/openai',
    apiKeyUrl: 'https://ppio.com/settings/key-management',
    logoCode: 'PP',
    brandTone: 'indigo',
  }),
  'qiniu-ai': defPreset('qiniu-ai', {
    name: 'Qiniu AI',
    group: 'gateway',
    baseUrl: 'https://api.qnaigc.com/v1',
    apiKeyUrl: 'https://portal.qiniu.com/ai-inference/api-key',
    logoCode: 'QN',
    brandTone: 'cyan',
  }),
  tokendance: defPreset('tokendance', {
    name: 'TokenDance',
    group: 'gateway',
    baseUrl: 'https://tokendance.space/gateway/v1',
    apiKeyUrl: 'https://tokendance.space',
    logoCode: 'TD',
    brandTone: 'slate',
  }),
  tokenhub: defPreset('tokenhub', {
    name: 'TokenHub',
    group: 'gateway',
    baseUrl: 'https://api.tokenhub.com/v1',
    apiKeyUrl: 'https://console.cloud.tencent.com/',
    logoCode: 'TH',
    brandTone: 'sky',
  }),
  'state-cloud-xirang': defPreset('state-cloud-xirang', {
    name: 'State Cloud Xirang',
    group: 'gateway',
    baseUrl: 'https://wishub-x1.ctyun.cn/v1',
    apiKeyUrl: 'https://huiju.ctyun.cn/',
    logoCode: 'XR',
    brandTone: 'rose',
  }),
  'longcat-ai': defPreset('longcat-ai', {
    name: 'LongCat AI',
    group: 'gateway',
    baseUrl: 'https://api.longcat.chat/openai/v1',
    supportedProtocols: ['openai-chat', 'anthropic-messages'],
    apiKeyUrl: 'https://longcat.chat/platform/api_keys',
    endpointPresets: [
      { label: 'OpenAI (/openai/v1)', url: 'https://api.longcat.chat/openai/v1' },
      { label: 'Anthropic (/anthropic)', url: 'https://api.longcat.chat/anthropic' },
    ],
    logoCode: 'LC',
    brandTone: 'emerald',
  }),
  'xiaomi-mimo': defPreset('xiaomi-mimo', {
    name: 'Xiaomi MiMo',
    group: 'gateway',
    baseUrl: 'https://api.xiaomimimo.com/v1',
    supportedProtocols: ['openai-chat', 'anthropic-messages'],
    apiKeyUrl: 'https://platform.xiaomimimo.com/#/console/api-keys',
    endpointPresets: [
      { label: 'OpenAI (/v1)', url: 'https://api.xiaomimimo.com/v1' },
      { label: 'Anthropic (/anthropic)', url: 'https://api.xiaomimimo.com/anthropic' },
    ],
    logoCode: 'XM',
    brandTone: 'slate',
  }),
  custom: defPreset('custom', {
    name: 'Custom API',
    group: 'gateway',
    baseUrl: '',
    requiresKey: false,
    protocol: 'openai-chat',
    supportedProtocols: ['openai-chat', 'anthropic-messages', 'openai-responses'],
    modelsEndpoint: '/models',
    chatEndpoint: '/chat/completions',
    placeholder: 'sk-...',
    logoCode: 'API',
    brandTone: 'slate',
  }),
};

export function inferModelCapabilities(model = {}) {
  const id = String(model.id || model.name || '').toLowerCase();
  const explicit = model.capabilities || {};
  const arch = model.architecture || {};
  const inputModalities = Array.isArray(arch.input_modalities)
    ? arch.input_modalities.map((m) => String(m || '').toLowerCase())
    : [];
  const modalityStr = String(arch.modality || '').toLowerCase();
  const archHasImage =
    inputModalities.includes('image') ||
    inputModalities.includes('vision') ||
    modalityStr.includes('image');

  const vision = typeof explicit.vision === 'boolean'
    ? explicit.vision
    : archHasImage || /vision|vl\b|4o|gpt-4\.1|gpt-5|claude-3|claude-4|sonnet|opus|gemini|pixtral|llava|qwen.*vl|minicpm-v|internvl|grok-2-vision/.test(id);
  const reasoning = typeof explicit.reasoning === 'boolean'
    ? explicit.reasoning
    : /\bo1\b|\bo3\b|\bo4\b|deepseek-r1|deepseek-v3|qwq|qwen3|qwen4|glm-4\.[56]|glm-z1|kimi-k2|thinking|reason|r1\b|claude-3\.7|claude-4|gemini-2\.5|gemini-3|grok-3-mini/.test(id);
  const tools = typeof explicit.tools === 'boolean'
    ? explicit.tools
    : !/embed|whisper|tts|dall-e|moderation|rerank/.test(id);
  return { vision, reasoning, tools };
}

export function isLocalOrPrivateUrl(urlStr) {
  const raw = String(urlStr || '').trim();
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    const h = String(parsed.hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
    if (
      h === 'localhost' ||
      h.endsWith('.localhost') ||
      h.endsWith('.local') ||
      h === '0.0.0.0' ||
      h === '::1' ||
      h.startsWith('127.') ||
      h.startsWith('169.254.') ||
      h.startsWith('10.') ||
      h.startsWith('192.168.')
    ) {
      return true;
    }
    const m = h.match(/^172\.(\d{1,3})\./);
    if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return true;
  } catch {
    return false;
  }
  return false;
}

export function isCloudPreviewOrigin(loc = typeof location !== 'undefined' ? location : null) {
  if (!loc || !loc.hostname) return false;
  if (loc.protocol !== 'http:' && loc.protocol !== 'https:') return false;
  const h = String(loc.hostname).toLowerCase().replace(/^\[|\]$/g, '');
  return !(h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '::1' || h.endsWith('.localhost'));
}

export function normalizeProviderBaseUrl(baseUrl, { providerId = '', protocol = 'openai-chat' } = {}) {
  let clean = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return '';

  // Strip accidentally pasted full endpoint suffixes
  clean = clean
    .replace(/\/chat\/completions$/i, '')
    .replace(/\/completions$/i, '')
    .replace(/\/models$/i, '')
    .replace(/\/messages$/i, '')
    .replace(/\/responses$/i, '')
    .replace(/\/+$/, '');

  // Auto-append /v1 when Strata or a Cloudflare/ngrok/Tailscale tunnel URL is pasted without a path
  if (protocol === 'openai-chat') {
    try {
      const parsed = new URL(clean);
      const host = parsed.hostname.toLowerCase();
      const isTunnelHost = /\.(trycloudflare\.com|ngrok-free\.app|ngrok\.io|ts\.net)$/i.test(host);
      if ((providerId === 'strata' || isTunnelHost) && (!parsed.pathname || parsed.pathname === '/')) {
        clean = `${clean}/v1`;
      }
    } catch {
      // Leave non-URL strings untouched so callers surface validation errors cleanly
    }
  }
  return clean;
}

export function formatProviderHttpError(status, errText = '', { providerId = '', url = '' } = {}) {
  const codeNum = Number(status) || 0;
  const raw = String(errText || '').trim();
  let parsed = null;
  if (raw.startsWith('{')) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  }

  const parsedError = typeof parsed?.error === 'string'
    ? parsed.error
    : typeof parsed?.error?.message === 'string'
      ? parsed.error.message
      : typeof parsed?.message === 'string'
        ? parsed.message
        : '';
  const parsedCode = String(parsed?.code || '').toUpperCase();
  const isStrata = providerId === 'strata';
  const isTryCloudflare = /\.trycloudflare\.com/i.test(String(url || ''));

  if (parsedCode === 'LOCAL_HOST_UNREACHABLE_FROM_CLOUD' || parsedCode === 'METADATA_BLOCKED') {
    return parsedError || 'Cloud preview cannot reach a local IP. Use Strata Cloudflare Tunnel URL instead.';
  }

  if (codeNum === 401 && (isStrata || /invalid api key|unauthorized/i.test(parsedError || raw))) {
    if (isStrata) {
      return 'Invalid Strata API key (HTTP 401). Copy the active API key from Strata → Serving and paste it into the API key field.';
    }
    return `Authentication failed (HTTP 401)${parsedError ? `: ${parsedError}` : '. Check your API key.'}`;
  }

  if (parsedError) {
    // Proxy already built a clear diagnostic message
    if (parsedCode && parsedCode !== 'FETCH_FAILED') {
      return parsedError;
    }
    if (codeNum === 502 && isTryCloudflare && /fetch failed/i.test(parsedError)) {
      return 'Could not reach the Strata Cloudflare Tunnel (HTTP 502). Confirm the tunnel is active in Strata → Serving, wait ~10s if just started, and click Check again.';
    }
    return `HTTP ${codeNum}: ${parsedError.slice(0, 240)}`;
  }

  if ((codeNum === 502 || codeNum === 503 || codeNum === 521 || codeNum === 522 || codeNum === 523 || codeNum === 524) && isTryCloudflare) {
    return `Cloudflare Tunnel could not reach your local Strata server (HTTP ${codeNum}). Confirm Strata shows "API listening · Model ready" and try again.`;
  }

  return `HTTP ${codeNum}${raw ? `: ${raw.slice(0, 180)}` : ''}`;
}

/**
 * Resolves the exact endpoint URL for a given baseUrl, protocol, and operation ('models' | 'chat').
 * Handles trailing `/v1` cleanly so Strata users can enter either `https://...trycloudflare.com/v1`,
 * `https://...trycloudflare.com`, or `http://127.0.0.1:9880/v1`.
 */
export function resolveProviderEndpoint(baseUrl, protocol = 'openai-chat', kind = 'chat', customEndpoint = '', providerId = '') {
  const cleanBase = normalizeProviderBaseUrl(baseUrl, { providerId, protocol });
  if (!cleanBase) return '';

  if (protocol === 'ollama') {
    const rootBase = cleanBase.replace(/\/v1$/i, '');
    return kind === 'models' ? `${rootBase}/api/tags` : `${rootBase}/v1/chat/completions`;
  }

  if (protocol === 'anthropic-messages') {
    const withV1 = /\/v\d+(?:beta\d*)?$/i.test(cleanBase) ? cleanBase : `${cleanBase}/v1`;
    return kind === 'models' ? `${withV1}/models` : `${withV1}/messages`;
  }

  if (protocol === 'openai-responses') {
    const withV1 = /\/v\d+(?:beta\d*)?$/i.test(cleanBase) ? cleanBase : `${cleanBase}/v1`;
    return kind === 'models' ? `${withV1}/models` : `${withV1}/responses`;
  }

  // Default: openai-chat
  if (customEndpoint) {
    // Avoid doubling `/v1/v1/...` if baseUrl already ends with `/v1`
    if (/\/v\d+$/i.test(cleanBase) && /^\/v\d+\//i.test(customEndpoint)) {
      return `${cleanBase}${customEndpoint.replace(/^\/v\d+/i, '')}`;
    }
    return `${cleanBase}${customEndpoint}`;
  }
  return kind === 'models' ? `${cleanBase}/models` : `${cleanBase}/chat/completions`;
}

function defaultProviderConfig(id, preset) {
  return {
    id,
    name: preset.name,
    group: preset.group || (preset.isLocal ? 'local' : 'cloud'),
    enabled: id === 'openrouter' || id === 'strata',
    apiKey: '',
    baseUrl: '',
    models: [],
    custom: false,
    isLocal: Boolean(preset.isLocal),
    requiresKey: Boolean(preset.requiresKey),
    protocol: preset.protocol || 'openai-chat',
    supportedProtocols: preset.supportedProtocols || [preset.protocol || 'openai-chat'],
    useProxy: preset.defaultProxyMode || 'auto', // auto | always | direct
    customHeaders: {},
    modelsEndpoint: preset.modelsEndpoint,
    chatEndpoint: preset.chatEndpoint,
    placeholder: preset.placeholder || '',
    apiKeyUrl: preset.apiKeyUrl || '',
    docsUrl: preset.docsUrl || '',
    logoCode: preset.logoCode || id.slice(0, 2).toUpperCase(),
    brandTone: preset.brandTone || 'slate',
    endpointPresets: preset.endpointPresets || [],
    hint: preset.hint || '',
    lastCheck: null,
  };
}

export class AIProvider {
  constructor() {
    this.type = 'openrouter';
    this.apiKey = '';
    this.baseUrl = '';
    this.model = '';
    this.models = [];
    this.overrideSampling = false;
    this.temperature = 0.7;
    this.maxTokens = 16384;
    this.topP = 0.95;
    this.contextWindow = 32768;
    this.reliabilityTier = 'auto'; // 'auto' | 'low' | 'medium' | 'high'
    this.thinkingBudget = 'auto'; // 'auto' | 'off' | 'low' | 'medium' | 'high' | 'xhigh'
    this.disableThinking = false;
    this.contextBudgetMode = CONTEXT_BUDGET_MODES.AUTO; // 'auto' | 'preset' | 'custom'
    this.customContextWindow = null;
    this.connected = false;
    this.abortController = null;
    this._activeControllers = new Set();
    this.lastReasoning = '';
    this.simulationScenario = 'clean';
    this.lastBlindPayloadAudit = null;
    this._simAttemptCounters = new Map();

    // Extended multi-provider & role-model state (persisted inside wf_provider)
    this.providerConfigs = {};
    for (const [id, preset] of Object.entries(PROVIDER_PRESETS)) {
      this.providerConfigs[id] = defaultProviderConfig(id, preset);
    }
    this.roleModels = {
      build: '',
      quick: '',
      planning: '',
      vision: '',
    };
    this.defaultBuildProviderId = this.type;

    this.load();
  }

  isSimulationActive(providerId = this.type) {
    const cfg = this.providerConfigs[providerId];
    const key = providerId === this.type ? (this.apiKey || cfg?.apiKey || '') : (cfg?.apiKey || '');
    return isSimulationKey(key);
  }

  setSimulationScenario(scenario = 'clean') {
    this.simulationScenario = normalizeSimulationScenario(scenario);
    this._simAttemptCounters.clear();
    this.save();
    return this.simulationScenario;
  }

  async enableSimulationMode(providerId = this.type, { scenario, model } = {}) {
    const targetId = this.providerConfigs[providerId] ? providerId : 'strata';
    const cfg = this.providerConfigs[targetId];
    if (!cfg) throw new Error(`Unknown provider: ${targetId}`);
    cfg.apiKey = SIMULATION_KEY;
    cfg.enabled = true;
    this.type = targetId;
    this.apiKey = SIMULATION_KEY;
    this.baseUrl = cfg.baseUrl || '';
    if (scenario !== undefined) {
      this.simulationScenario = normalizeSimulationScenario(scenario);
      this._simAttemptCounters.clear();
    }
    const models = await this.fetchModelsForProvider(targetId);
    if (model && models.some((m) => m.id === model)) {
      this.model = model;
    } else if (!this.model || !models.some((m) => m.id === this.model)) {
      this.model = models[0]?.id || SIMULATION_MODELS[0].id;
    }
    this.roleModels.build = this.model;
    this.defaultBuildProviderId = targetId;
    this.connected = true;
    this.save();
    return { ok: true, providerId: targetId, model: this.model, models };
  }

  get preset() {
    const cfg = this.providerConfigs[this.type];
    if (PROVIDER_PRESETS[this.type]) return PROVIDER_PRESETS[this.type];
    if (cfg) {
      return {
        name: cfg.name || 'Custom API',
        group: cfg.group || (cfg.isLocal ? 'local' : 'gateway'),
        baseUrl: cfg.baseUrl || '',
        requiresKey: false,
        isLocal: Boolean(cfg.isLocal),
        protocol: cfg.protocol || 'openai-chat',
        supportedProtocols: cfg.supportedProtocols || ['openai-chat', 'anthropic-messages', 'openai-responses'],
        modelsEndpoint: cfg.modelsEndpoint || '/models',
        chatEndpoint: cfg.chatEndpoint || '/chat/completions',
        placeholder: cfg.placeholder || 'sk-...',
        apiKeyUrl: cfg.apiKeyUrl || '',
        logoCode: cfg.logoCode || 'API',
        brandTone: cfg.brandTone || 'slate',
      };
    }
    return PROVIDER_PRESETS.openrouter;
  }

  get effectiveBaseUrl() {
    return (this.baseUrl || this.preset.baseUrl).replace(/\/+$/, '');
  }

  get effectiveProtocol() {
    const cfg = this.providerConfigs[this.type];
    return cfg?.protocol || this.preset.protocol || 'openai-chat';
  }

  get headers() {
    return this._buildHeadersFor(this.type, this.apiKey, this.effectiveProtocol);
  }

  _buildHeadersFor(providerId, apiKey, protocolOverride = null, { method = 'POST' } = {}) {
    const cfg = this.providerConfigs[providerId];
    const preset = PROVIDER_PRESETS[providerId];
    const protocol = protocolOverride || cfg?.protocol || preset?.protocol || 'openai-chat';
    const upperMethod = String(method || 'POST').toUpperCase();
    const h = {};
    if (upperMethod !== 'GET' && upperMethod !== 'HEAD') {
      h['Content-Type'] = 'application/json';
    }

    const cleanKey = String(apiKey || '').trim();
    const effUrl = this._effectiveUrlFor(providerId);
    if (protocol === 'anthropic-messages') {
      if (cleanKey) h['x-api-key'] = cleanKey;
      h['anthropic-version'] = '2023-06-01';
      // Only send anthropic-dangerous-direct-browser-access to official Anthropic cloud;
      // local/tunneled servers like Strata reject unknown headers during CORS preflight.
      if (providerId === 'anthropic' || /api\.anthropic\.com/i.test(effUrl)) {
        h['anthropic-dangerous-direct-browser-access'] = 'true';
      }
    } else if (cleanKey) {
      h['Authorization'] = `Bearer ${cleanKey}`;
      if (providerId === 'azure-openai' || /\.openai\.azure\.com/i.test(effUrl)) {
        h['api-key'] = cleanKey;
      }
    }

    if (providerId === 'openrouter') {
      h['HTTP-Referer'] = typeof location !== 'undefined' ? location.href : 'http://localhost:3000/';
      h['X-Title'] = 'WebForge Studio';
    }

    if (providerId === 'github-copilot' && /api\.githubcopilot\.com/i.test(effUrl)) {
      h['Editor-Version'] = 'vscode/1.99.0';
      h['Copilot-Integration-Id'] = 'vscode-chat';
    }

    if (cfg?.customHeaders && typeof cfg.customHeaders === 'object') {
      for (const [k, v] of Object.entries(cfg.customHeaders)) {
        if (k && typeof v === 'string' && v.trim()) h[k.trim()] = v.trim();
      }
    }
    return h;
  }

  _effectiveUrlFor(providerId) {
    const cfg = this.providerConfigs[providerId];
    const preset = PROVIDER_PRESETS[providerId];
    const raw = (cfg?.baseUrl || preset?.baseUrl || '').trim();
    return raw.replace(/\/+$/, '');
  }

  _canUseLocalProxy() {
    if (typeof location === 'undefined') return false;
    return location.protocol === 'http:' || location.protocol === 'https:';
  }

  async _fetchWithProxyFallback(url, options = {}, { providerId = this.type, fetchImpl = globalThis.fetch } = {}) {
    const cfg = this.providerConfigs[providerId];
    const proxyMode = cfg?.useProxy || 'auto';
    const canProxy = this._canUseLocalProxy();

    const runProxy = async () => {
      const proxyRes = await fetchImpl('/api/provider-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetUrl: url,
          method: options.method || 'GET',
          headers: options.headers || {},
          body: options.body,
        }),
        signal: options.signal,
      });
      return proxyRes;
    };

    if (proxyMode === 'always' && canProxy) {
      return await runProxy();
    }

    try {
      return await fetchImpl(url, options);
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      const isNetwork = err?.name === 'TypeError' || /failed to fetch|networkerror|load failed|cors/i.test(String(err?.message || ''));
      if (isNetwork && proxyMode === 'auto' && canProxy) {
        return await runProxy();
      }
      throw err;
    }
  }

  getAllProviders() {
    return Object.values(this.providerConfigs).map((cfg) => {
      const preset = PROVIDER_PRESETS[cfg.id];
      const hasUrl = Boolean((cfg.baseUrl || preset?.baseUrl || '').trim());
      const hasKeyOrOptional = !cfg.requiresKey || Boolean((cfg.apiKey || '').trim());
      const configured = hasUrl && hasKeyOrOptional && (cfg.models?.length > 0 || cfg.lastCheck?.ok || Boolean(cfg.apiKey));
      return {
        ...cfg,
        group: cfg.group || preset?.group || (cfg.isLocal ? 'local' : 'gateway'),
        protocol: cfg.protocol || preset?.protocol || 'openai-chat',
        supportedProtocols: cfg.supportedProtocols || preset?.supportedProtocols || [cfg.protocol || 'openai-chat'],
        defaultBaseUrl: preset?.baseUrl || '',
        effectiveBaseUrl: this._effectiveUrlFor(cfg.id),
        endpointPresets: cfg.endpointPresets || preset?.endpointPresets || [],
        hint: cfg.hint || preset?.hint || '',
        brandTone: cfg.brandTone || preset?.brandTone || 'slate',
        logoUrl: preset?.logoUrl || cfg.logoUrl || '',
        logoDarkUrl: preset?.logoDarkUrl || cfg.logoDarkUrl || '',
        logoPadded: Boolean(preset?.logoPadded ?? cfg.logoPadded),
        configured: Boolean(cfg.enabled && configured),
      };
    });
  }

  getProviderConfig(providerId) {
    return this.providerConfigs[providerId] || null;
  }

  updateProvider(providerId, patch = {}) {
    const cfg = this.providerConfigs[providerId];
    if (!cfg) return null;
    if (typeof patch.enabled === 'boolean') cfg.enabled = patch.enabled;
    if (typeof patch.apiKey === 'string') cfg.apiKey = patch.apiKey;
    if (typeof patch.baseUrl === 'string') cfg.baseUrl = patch.baseUrl;
    if (typeof patch.name === 'string' && patch.name.trim()) cfg.name = patch.name.trim();
    if (typeof patch.protocol === 'string' && PROVIDER_PROTOCOLS[patch.protocol]) {
      cfg.protocol = patch.protocol;
      cfg.modelsEndpoint = PROVIDER_PROTOCOLS[patch.protocol].modelsPath;
      cfg.chatEndpoint = PROVIDER_PROTOCOLS[patch.protocol].chatPath;
    }
    if (typeof patch.useProxy === 'string' && ['auto', 'always', 'direct'].includes(patch.useProxy)) {
      cfg.useProxy = patch.useProxy;
    }
    if (patch.customHeaders && typeof patch.customHeaders === 'object') {
      cfg.customHeaders = { ...patch.customHeaders };
    }
    if (Array.isArray(patch.models)) cfg.models = patch.models;
    if (patch.lastCheck !== undefined) cfg.lastCheck = patch.lastCheck;

    // Keep active provider properties in sync when editing active provider
    if (providerId === this.type) {
      this.apiKey = cfg.apiKey;
      this.baseUrl = cfg.baseUrl;
      this.models = cfg.models;
      if (cfg.lastCheck?.ok) this.connected = true;
    } else if (patch.enabled === true && !this.providerConfigs[this.type]?.enabled) {
      this.activateProvider(providerId);
      return cfg;
    }
    this.save();
    return cfg;
  }

  activateProvider(providerId) {
    const cfg = this.providerConfigs[providerId];
    if (!cfg) return;
    cfg.enabled = true;
    this.type = providerId;
    this.defaultBuildProviderId = providerId;
    this.apiKey = cfg.apiKey || '';
    this.baseUrl = cfg.baseUrl || '';
    this.models = Array.isArray(cfg.models) ? cfg.models : [];
    this.connected = Boolean(cfg.lastCheck?.ok || isSimulationKey(this.apiKey));
    if (this.models.length && !this.models.some((m) => m.id === this.model)) {
      this.model = this.models[0].id;
      this.roleModels.build = this.model;
    } else if (this.model) {
      this.roleModels.build = this.model;
    }
    const activeMeta = this.models.find((m) => m.id === this.model);
    if (activeMeta?.contextLength) {
      this.contextWindow = activeMeta.contextLength;
    }
    this.save();
  }

  addCustomProvider({ name = '', baseUrl = '', apiKey = '', isLocal = false, protocol = 'openai-chat' } = {}) {
    const cleanName = String(name || '').trim() || 'Custom Provider';
    const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'provider';
    const id = `custom-${slug}-${Date.now().toString(36).slice(-4)}`;
    const logoCode = cleanName
      .split(/\s+/)
      .map((w) => w[0] || '')
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'AI';
    const safeProto = PROVIDER_PROTOCOLS[protocol] ? protocol : 'openai-chat';
    const detectedLocal = Boolean(isLocal) || /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|192\.168\.|10\.)/i.test(baseUrl);
    const cfg = {
      id,
      name: cleanName,
      group: detectedLocal ? 'local' : 'gateway',
      enabled: true,
      apiKey: String(apiKey || '').trim(),
      baseUrl: String(baseUrl || '').trim(),
      models: [],
      custom: true,
      isLocal: detectedLocal,
      requiresKey: false,
      protocol: safeProto,
      supportedProtocols: ['openai-chat', 'anthropic-messages', 'openai-responses'],
      useProxy: 'auto',
      customHeaders: {},
      modelsEndpoint: PROVIDER_PROTOCOLS[safeProto].modelsPath,
      chatEndpoint: PROVIDER_PROTOCOLS[safeProto].chatPath,
      placeholder: 'sk-...',
      apiKeyUrl: '',
      docsUrl: '',
      logoCode,
      brandTone: detectedLocal ? 'emerald' : 'violet',
      endpointPresets: [],
      hint: '',
      lastCheck: null,
    };
    this.providerConfigs[id] = cfg;
    this.save();
    return cfg;
  }

  deleteCustomProvider(providerId) {
    const cfg = this.providerConfigs[providerId];
    if (!cfg || !cfg.custom) return false;
    delete this.providerConfigs[providerId];
    if (this.type === providerId) {
      this.activateProvider('openrouter');
    } else {
      this.save();
    }
    return true;
  }

  addManualModel(providerId, { id, name, contextLength = 32768, capabilities } = {}) {
    const cfg = this.providerConfigs[providerId];
    const cleanId = String(id || '').trim();
    if (!cfg || !cleanId) return null;
    if (cfg.models.some((m) => m.id === cleanId)) return cfg.models.find((m) => m.id === cleanId);
    const entry = {
      id: cleanId,
      name: String(name || cleanId).trim(),
      free: cleanId.includes(':free'),
      contextLength: Number.isFinite(Number(contextLength)) && Number(contextLength) >= 2048 ? Math.round(Number(contextLength)) : 32768,
      capabilities: capabilities || inferModelCapabilities({ id: cleanId, name }),
      manual: true,
    };
    cfg.models = [...cfg.models, entry];
    if (providerId === this.type) {
      this.models = cfg.models;
      if (!this.model) {
        this.model = entry.id;
        this.roleModels.build = entry.id;
      }
    }
    this.save();
    return entry;
  }

  getModelDisplayName(modelId = this.model, providerId = this.type) {
    const targetId = String(modelId || '').trim();
    if (!targetId) return '';
    const cfg = this.providerConfigs[providerId];
    let meta = (cfg?.models || []).find((m) => m.id === targetId)
      || (this.models || []).find((m) => m.id === targetId);
    if (!meta) {
      for (const pCfg of Object.values(this.providerConfigs)) {
        const hit = (pCfg?.models || []).find((m) => m.id === targetId);
        if (hit) {
          meta = hit;
          break;
        }
      }
    }
    return String(meta?.name || targetId);
  }

  getModelCapabilities(modelId = this.model, providerId = this.type) {
    const targetId = String(modelId || '').trim();
    const cfg = this.providerConfigs[providerId];
    const meta = (cfg?.models || []).find((m) => m.id === targetId)
      || (this.models || []).find((m) => m.id === targetId);
    return meta?.capabilities ? { ...inferModelCapabilities(meta), ...meta.capabilities } : inferModelCapabilities({ id: targetId });
  }

  _markActiveModelReasoningCapable(modelId = this.model, providerId = this.type) {
    const cfg = this.providerConfigs[providerId];
    const item = (cfg?.models || []).find((m) => m.id === modelId);
    if (!item) return;
    const caps = item.capabilities || inferModelCapabilities(item);
    if (caps.reasoning === true) return;
    item.capabilities = { ...caps, reasoning: true };
    if (providerId === this.type) {
      this.models = cfg.models;
    }
    this.save();
  }

  updateModelSettings(providerId, modelId, patch = {}) {
    const cfg = this.providerConfigs[providerId];
    if (!cfg) return null;
    const item = cfg.models.find((m) => m.id === modelId);
    if (!item) return null;
    if (typeof patch.name === 'string' && patch.name.trim()) item.name = patch.name.trim();
    if (Number.isFinite(Number(patch.contextLength)) && Number(patch.contextLength) >= 2048) {
      item.contextLength = Math.round(Number(patch.contextLength));
    }
    if (patch.capabilities && typeof patch.capabilities === 'object') {
      item.capabilities = { ...inferModelCapabilities(item), ...patch.capabilities };
    }
    item.userEdited = true;
    if (providerId === this.type && this.model === modelId && item.contextLength) {
      this.contextWindow = item.contextLength;
    }
    this.save();
    return item;
  }

  removeModel(providerId, modelId) {
    const cfg = this.providerConfigs[providerId];
    if (!cfg) return false;
    const before = cfg.models.length;
    cfg.models = cfg.models.filter((m) => m.id !== modelId);
    if (cfg.models.length === before) return false;
    if (providerId === this.type) {
      this.models = cfg.models;
      if (this.model === modelId) {
        this.model = cfg.models[0]?.id || '';
        this.roleModels.build = this.model;
      }
    }
    this.save();
    return true;
  }

  getAllAvailableModels() {
    const out = [];
    const seen = new Set();
    for (const cfg of Object.values(this.providerConfigs)) {
      if (!cfg.enabled && cfg.id !== this.type) continue;
      for (const m of cfg.models || []) {
        const key = `${cfg.id}::${m.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          ...m,
          providerId: cfg.id,
          providerName: cfg.name,
          capabilities: m.capabilities || inferModelCapabilities(m),
        });
      }
    }
    return out;
  }

  setRoleModel(role, modelId, providerId = null) {
    if (!['build', 'quick', 'planning', 'vision'].includes(role)) return;
    this.roleModels[role] = String(modelId || '');
    if (role === 'build') {
      if (providerId && this.providerConfigs[providerId] && providerId !== this.type) {
        const cfg = this.providerConfigs[providerId];
        cfg.enabled = true;
        this.type = providerId;
        this.apiKey = cfg.apiKey || '';
        this.baseUrl = cfg.baseUrl || '';
        this.models = Array.isArray(cfg.models) ? cfg.models : [];
        this.connected = Boolean(cfg.lastCheck?.ok);
      }
      this.defaultBuildProviderId = providerId || this.type;
      this.model = String(modelId || '');
      const meta = this.models.find((m) => m.id === this.model);
      if (meta?.contextLength) this.contextWindow = meta.contextLength;
    }
    this.save();
  }

  /**
   * Switch active runtime model/provider/effort for the current project without
   * mutating the global default Build role (`roleModels.build` / `defaultBuildProviderId`).
   */
  applySessionModelOverride({ providerId = null, modelId = '', effort = null } = {}) {
    if (providerId && this.providerConfigs[providerId] && providerId !== this.type) {
      const cfg = this.providerConfigs[providerId];
      cfg.enabled = true;
      this.type = providerId;
      this.apiKey = cfg.apiKey || '';
      this.baseUrl = cfg.baseUrl || '';
      this.models = Array.isArray(cfg.models) ? cfg.models : [];
      this.connected = Boolean(cfg.lastCheck?.ok || isSimulationKey(this.apiKey));
    }
    if (typeof modelId === 'string' && modelId) {
      this.model = modelId;
      const meta = this.models.find((m) => m.id === modelId);
      if (meta?.contextLength) this.contextWindow = meta.contextLength;
    }
    if (typeof effort === 'string' && effort) {
      this.thinkingBudget = normalizeThinkingLevel(effort);
      this.disableThinking = this.thinkingBudget === 'off';
    }
    this.save();
  }

  getActiveProviderReportedContext() {
    const activeId = this.roleModels?.build || this.model;
    if (!activeId) return null;
    const all = this.getAllAvailableModels ? this.getAllAvailableModels() : (this.models || []);
    const meta = all.find((m) => m.id === activeId && (!m.providerId || m.providerId === this.type))
      || (this.models || []).find((m) => m.id === activeId);
    return clampContextTokens(meta?.contextLength || meta?.context_length || meta?.max_context_length || null);
  }

  getEffectiveContextBudget() {
    return resolveContextBudget({
      mode: this.contextBudgetMode,
      customContextWindow: this.customContextWindow,
      providerReportedLimit: this.getActiveProviderReportedContext(),
    });
  }

  getEffectiveReliabilityTier() {
    const activeId = this.roleModels?.build || this.model || '';
    const cfg = this.providerConfigs[this.type];
    return inferModelReliabilityTier({
      modelId: activeId,
      providerId: this.type,
      isLocal: Boolean(cfg?.isLocal),
      userOverride: this.reliabilityTier,
    });
  }

  configure({
    type,
    apiKey,
    baseUrl,
    model,
    overrideSampling,
    temperature,
    maxTokens,
    topP,
    contextWindow,
    roleModels,
    reliabilityTier,
    thinkingBudget,
    disableThinking,
    contextBudgetMode,
    customContextWindow,
  } = {}) {
    if (type !== undefined && (PROVIDER_PRESETS[type] || this.providerConfigs[type])) {
      if (type !== this.type) {
        this.type = type;
        const cfg = this.providerConfigs[type];
        if (cfg) {
          cfg.enabled = true;
          this.apiKey = apiKey !== undefined ? apiKey : (cfg.apiKey || '');
          this.baseUrl = baseUrl !== undefined ? baseUrl : (cfg.baseUrl || '');
          this.models = Array.isArray(cfg.models) ? cfg.models : [];
          this.connected = Boolean(cfg.lastCheck?.ok);
          this.model = model !== undefined ? model : (this.models[0]?.id || '');
        } else {
          this.models = [];
          this.model = '';
          this.connected = false;
        }
      }
    }
    if (apiKey !== undefined) {
      this.apiKey = apiKey;
      if (this.providerConfigs[this.type]) this.providerConfigs[this.type].apiKey = apiKey;
    }
    if (baseUrl !== undefined) {
      this.baseUrl = baseUrl;
      if (this.providerConfigs[this.type]) this.providerConfigs[this.type].baseUrl = baseUrl;
    }
    if (model !== undefined) {
      this.model = model;
      this.roleModels.build = model;
    }
    if (roleModels && typeof roleModels === 'object') {
      for (const k of ['build', 'quick', 'planning', 'vision']) {
        if (typeof roleModels[k] === 'string') this.roleModels[k] = roleModels[k];
      }
      if (this.roleModels.build) this.model = this.roleModels.build;
    }
    if (overrideSampling !== undefined) {
      this.overrideSampling = Boolean(overrideSampling);
    }
    if (temperature !== undefined && Number.isFinite(Number(temperature))) {
      this.temperature = Math.max(0, Math.min(2, Number(temperature)));
    }
    if (maxTokens !== undefined && Number.isFinite(Number(maxTokens)) && Number(maxTokens) > 0) {
      this.maxTokens = Math.round(Number(maxTokens));
    }
    if (topP !== undefined && Number.isFinite(Number(topP))) {
      this.topP = Math.max(0, Math.min(1, Number(topP)));
    }
    if (reliabilityTier !== undefined) {
      const validTiers = ['auto', ...Object.values(MODEL_TIERS)];
      if (validTiers.includes(reliabilityTier)) this.reliabilityTier = reliabilityTier;
    }
    if (thinkingBudget !== undefined) {
      this.thinkingBudget = normalizeThinkingLevel(thinkingBudget);
    }
    if (disableThinking !== undefined) {
      this.disableThinking = Boolean(disableThinking);
    }
    if (contextBudgetMode !== undefined && Object.values(CONTEXT_BUDGET_MODES).includes(contextBudgetMode)) {
      this.contextBudgetMode = contextBudgetMode;
      if (contextBudgetMode === CONTEXT_BUDGET_MODES.AUTO && customContextWindow === undefined) {
        this.customContextWindow = null;
      }
    }
    if (customContextWindow !== undefined) {
      this.customContextWindow = customContextWindow === null ? null : clampContextTokens(customContextWindow);
      if (this.customContextWindow) {
        this.contextWindow = this.customContextWindow;
      }
    }
    if (contextWindow !== undefined && Number.isFinite(Number(contextWindow)) && Number(contextWindow) >= 2048) {
      this.contextWindow = Math.round(Number(contextWindow));
    }
    this.save();
  }

  _formatConnectionError(err, providerId = this.type) {
    const msg = String(err?.message || err || 'Unknown error');
    const url = this._effectiveUrlFor(providerId) || this.effectiveBaseUrl;
    const isNetwork = err?.name === 'TypeError' || /failed to fetch|networkerror|load failed/i.test(msg);
    if (!isNetwork) return msg;
    if (providerId === 'strata') {
      if (isCloudPreviewOrigin() && isLocalOrPrivateUrl(url)) {
        return `Cloud preview cannot reach local Strata address (${url}). Enable Cloudflare Tunnel in Strata → Serving and paste the https://....trycloudflare.com/v1 URL instead.`;
      }
      if (/\.trycloudflare\.com/i.test(url)) {
        return `Cannot reach Strata Cloudflare Tunnel at ${url}. Confirm the tunnel is active in Strata → Serving (or wait ~10s if just started) and click Check again.`;
      }
      return `Cannot reach Strata at ${url}. Start Strata server (default port 9880) or paste your Cloudflare Tunnel URL and try Check again.`;
    }
    if (providerId === 'ollama') {
      return `Cannot reach Ollama at ${url}. Ensure Ollama is running (WebForge auto-relays via local proxy when served locally, or set OLLAMA_ORIGINS="*").`;
    }
    if (providerId === 'lmstudio') {
      return `Cannot reach LM Studio at ${url}. Start the local server in LM Studio on port 1234.`;
    }
    if (providerId === 'custom' || String(providerId).startsWith('custom-')) {
      return `Cannot reach endpoint at ${url || 'configured host'}. Check the URL, server status, and proxy settings.`;
    }
    return `Network error reaching ${url}: ${msg}`;
  }

  async fetchModelsForProvider(providerId = this.type, { fetchImpl = globalThis.fetch } = {}) {
    const cfg = this.providerConfigs[providerId];
    const preset = PROVIDER_PRESETS[providerId] || cfg;
    if (!cfg || !preset) throw new Error(`Unknown provider: ${providerId}`);

    // Built-in Local LLM Simulation Key (`wf-sim-local`) — zero external network calls
    const activeKey = providerId === this.type ? (this.apiKey || cfg.apiKey || '') : (cfg.apiKey || '');
    if (isSimulationKey(activeKey)) {
      const simModels = SIMULATION_MODELS.map((m) => ({
        ...m,
        capabilities: { ...(m.capabilities || {}) },
      }));
      const manualModels = (cfg.models || []).filter((m) => m.manual && !simModels.some((p) => p.id === m.id));
      cfg.models = [...manualModels, ...simModels];
      cfg.lastCheck = { ok: true, count: cfg.models.length, latencyMs: 4, ts: Date.now(), simulated: true };
      cfg.enabled = true;
      if (providerId === this.type) {
        this.models = cfg.models;
        if (!this.model || !this.models.some((m) => m.id === this.model)) {
          this.model = simModels[0].id;
          this.roleModels.build = this.model;
          this.defaultBuildProviderId = providerId;
        }
        const activeMeta = this.models.find((m) => m.id === this.model);
        if (activeMeta?.contextLength) this.contextWindow = activeMeta.contextLength;
        this.connected = true;
      }
      this.save();
      return cfg.models;
    }

    const base = this._effectiveUrlFor(providerId);
    if (!base) throw new Error('Enter an API host URL first.');

    const placeholderToken = detectPlaceholderBaseUrl(base);
    if (placeholderToken) {
      throw new Error(`Replace "${placeholderToken}" in the ${preset.name || providerId} API host URL with your actual value before checking.`);
    }

    if (cfg.requiresKey && !String(activeKey || '').trim()) {
      throw new Error(`Enter an API key for ${preset.name || providerId} first, or click Get API key to create one.`);
    }

    const protocol = cfg.protocol || preset.protocol || 'openai-chat';
    const url = resolveProviderEndpoint(base, protocol, 'models', preset.modelsEndpoint, providerId);

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25000);
    const t0 = Date.now();
    let res;
    try {
      res = await this._fetchWithProxyFallback(
        url,
        {
          method: 'GET',
          headers: this._buildHeadersFor(providerId, activeKey, protocol, { method: 'GET' }),
          signal: ctrl.signal,
        },
        { providerId, fetchImpl }
      );
    } catch (err) {
      if (err?.name === 'AbortError') {
        throw new Error(`Timed out reaching ${base}. Verify ${preset.name || 'the server'} is running and the URL is reachable.`);
      }
      throw new Error(this._formatConnectionError(err, providerId));
    } finally {
      clearTimeout(timer);
    }

    const latencyMs = Math.max(1, Date.now() - t0);
    const fallbackList = Array.isArray(preset.fallbackModels) ? preset.fallbackModels : [];
    let parsed = [];
    let usedFallbackCatalog = false;

    if (!res.ok) {
      if ((res.status === 404 || res.status === 405) && fallbackList.length > 0) {
        usedFallbackCatalog = true;
        parsed = fallbackList.map((m) => ({
          id: m.id,
          name: m.name || m.id,
          free: false,
          contextLength: m.contextLength || 128000,
          capabilities: inferModelCapabilities({ id: m.id, name: m.name || m.id }),
        }));
      } else {
        const errText = await res.text().catch(() => '');
        throw new Error(formatProviderHttpError(res.status, errText, { providerId, url }));
      }
    } else {
      const data = await res.json();

      if (protocol === 'ollama') {
        parsed = (data.models || []).map((m) => ({
          id: m.name,
          name: m.name,
          free: false,
          contextLength: 32768,
          capabilities: inferModelCapabilities({ id: m.name, name: m.name }),
        }));
      } else if (providerId === 'openrouter') {
        parsed = (data.data || [])
          .filter((m) => !!m.id)
          .map((m) => {
            const promptPrice = m.pricing?.prompt;
            const completionPrice = m.pricing?.completion;
            const freeByPrice =
              (promptPrice === '0' || promptPrice === 0) &&
              (completionPrice === '0' || completionPrice === 0);
            const free = m.id.includes(':free') || freeByPrice;
            const caps = inferModelCapabilities({
              id: m.id,
              name: m.name || m.id,
              architecture: m.architecture,
            });
            return {
              id: m.id,
              name: m.name || m.id,
              free,
              contextLength: m.context_length || 32768,
              capabilities: caps,
            };
          })
          .sort((a, b) => {
            if (a.free !== b.free) return a.free ? -1 : 1;
            return a.name.localeCompare(b.name);
          });
      } else {
        const rawList = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
        parsed = rawList
          .filter((m) => Boolean(m?.id || m?.name))
          .map((m) => {
            const id = m.id || m.name;
            const rawDisplay = m.meta?.label || m.display_name || m.name || id;
            const displayName = providerId === 'gemini' ? String(rawDisplay).replace(/^models\//, '') : rawDisplay;
            return {
              id,
              name: displayName,
              free: false,
              contextLength: m.context_length || m.max_context_length || 32768,
              capabilities: inferModelCapabilities({
                id,
                name: displayName,
                architecture: m.architecture,
              }),
            };
          });
      }
    }

    // Preserve user-edited metadata on synced models as well as manual models
    const prevById = new Map((cfg.models || []).map((m) => [m.id, m]));
    const mergedParsed = parsed.map((p) => {
      const prev = prevById.get(p.id);
      if (prev && prev.userEdited) {
        return {
          ...p,
          name: prev.name || p.name,
          contextLength: prev.contextLength || p.contextLength,
          capabilities: prev.capabilities ? { ...p.capabilities, ...prev.capabilities } : p.capabilities,
          userEdited: true,
        };
      }
      return p;
    });
    const manualModels = (cfg.models || []).filter((m) => m.manual && !mergedParsed.some((p) => p.id === m.id));
    cfg.models = [...manualModels, ...mergedParsed];
    cfg.lastCheck = { ok: true, count: cfg.models.length, latencyMs, ts: Date.now(), fallbackCatalog: usedFallbackCatalog };
    cfg.enabled = true;

    if (providerId === this.type) {
      this.models = cfg.models;
      if (this.models.length && (!this.model || !this.models.some((m) => m.id === this.model))) {
        this.model = this.models[0].id;
        this.roleModels.build = this.model;
      }
      const activeMeta = this.models.find((m) => m.id === this.model);
      if (activeMeta?.contextLength) {
        this.contextWindow = activeMeta.contextLength;
      }
      this.connected = true;
    }

    this.save();
    return cfg.models;
  }

  async fetchModels() {
    return this.fetchModelsForProvider(this.type);
  }

  async testConnectionForProvider(providerId = this.type, { fetchImpl = globalThis.fetch } = {}) {
    try {
      const models = await this.fetchModelsForProvider(providerId, { fetchImpl });
      const cfg = this.providerConfigs[providerId];
      return { ok: true, models: models.length, latencyMs: cfg?.lastCheck?.latencyMs || 0 };
    } catch (e) {
      const cfg = this.providerConfigs[providerId];
      if (cfg) {
        cfg.lastCheck = { ok: false, error: e.message || 'Connection failed', ts: Date.now() };
      }
      if (providerId === this.type) this.connected = false;
      this.save();
      return { ok: false, error: e.message || 'Connection failed' };
    }
  }

  async testConnection() {
    return this.testConnectionForProvider(this.type);
  }

  /**
   * Builds protocol-specific request { url, headers, body, protocol } for generation.
   * Pure helper exported via method so unit tests can assert exact wire shapes for Strata & all clouds.
   */
  buildChatRequest(systemPrompt, userPromptContent, history = [], opts = {}) {
    const protocol = opts.protocol || this.effectiveProtocol;
    const model = opts.model || this.model;
    const base = this.effectiveBaseUrl;
    const url = resolveProviderEndpoint(base, protocol, 'chat', this.preset.chatEndpoint, this.type);
    const headers = this._buildHeadersFor(this.type, this.apiKey, protocol, { method: 'POST' });
    const sendSampling = opts.overrideSampling !== undefined
      ? Boolean(opts.overrideSampling)
      : Boolean(this.overrideSampling);
    const effort = this.disableThinking ? 'off' : String(this.thinkingBudget || 'auto');
    const rawTools = Array.isArray(opts.tools) && opts.tools.length > 0 ? opts.tools : null;

    if (protocol === 'anthropic-messages') {
      const allMsgs = userPromptContent !== undefined && userPromptContent !== null
        ? [...history, { role: 'user', content: userPromptContent }]
        : [...history];
      const anthropicMsgs = allMsgs.map((m) => {
        if (m.role === 'tool') {
          return {
            role: 'user',
            content: [{
              type: 'tool_result',
              tool_use_id: m.tool_call_id || m.id || 'tool_call',
              content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? ''),
            }],
          };
        }
        if (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length > 0) {
          const blocks = [];
          if (m.content) blocks.push({ type: 'text', text: String(m.content) });
          for (const tc of m.tool_calls) {
            let inputObj = {};
            try {
              inputObj = typeof tc.function?.arguments === 'string'
                ? JSON.parse(tc.function.arguments || '{}')
                : (tc.function?.arguments || {});
            } catch {
              inputObj = {};
            }
            blocks.push({
              type: 'tool_use',
              id: tc.id || `call_${Date.now()}`,
              name: tc.function?.name || 'tool',
              input: inputObj,
            });
          }
          return { role: 'assistant', content: blocks };
        }
        if (Array.isArray(m.content)) {
          const blocks = m.content.map((part) => {
            if (part?.type === 'image_url' && part.image_url?.url) {
              const dataMatch = String(part.image_url.url).match(/^data:([^;]+);base64,(.+)$/);
              if (dataMatch) {
                return {
                  type: 'image',
                  source: { type: 'base64', media_type: dataMatch[1], data: dataMatch[2] },
                };
              }
            }
            return { type: 'text', text: String(part?.text || '') };
          });
          return { role: m.role === 'assistant' ? 'assistant' : 'user', content: blocks };
        }
        return { role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '') };
      });

      const body = {
        model,
        system: systemPrompt,
        messages: anthropicMsgs,
        max_tokens: opts.maxTokens || this.maxTokens || 8192,
        stream: true,
      };
      const thinkingBudgets = { low: 1024, medium: 4096, high: 12000, xhigh: 24000 };
      if (thinkingBudgets[effort]) {
        body.thinking = { type: 'enabled', budget_tokens: thinkingBudgets[effort] };
      } else if (sendSampling) {
        body.temperature = opts.temperature !== undefined ? opts.temperature : this.temperature;
      }
      if (rawTools) {
        body.tools = rawTools.map((t) => ({
          name: t.function?.name || t.name,
          description: t.function?.description || t.description || '',
          input_schema: t.function?.parameters || t.input_schema || { type: 'object', properties: {} },
        }));
      }
      return { protocol, url, headers, body };
    }

    if (protocol === 'openai-responses') {
      const allMsgs = userPromptContent !== undefined && userPromptContent !== null
        ? [...history, { role: 'user', content: userPromptContent }]
        : [...history];
      const input = allMsgs.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: Array.isArray(m.content)
          ? m.content.map((p) => (p.type === 'image_url' ? { type: 'input_image', image_url: p.image_url?.url } : { type: 'input_text', text: p.text || '' }))
          : String(m.content || ''),
      }));
      const body = {
        model,
        instructions: systemPrompt,
        input,
        stream: true,
      };
      if (sendSampling) {
        body.temperature = opts.temperature !== undefined ? opts.temperature : this.temperature;
        body.max_output_tokens = opts.maxTokens || this.maxTokens;
      }
      if (['low', 'medium', 'high', 'xhigh'].includes(effort)) {
        body.reasoning = { effort: effort === 'xhigh' ? 'high' : effort };
      }
      if (rawTools) {
        body.tools = rawTools.map((t) => ({
          type: 'function',
          name: t.function?.name || t.name,
          description: t.function?.description || t.description || '',
          parameters: t.function?.parameters || { type: 'object', properties: {} },
        }));
      }
      return { protocol, url, headers, body };
    }

    // Default: openai-chat & ollama
    const messages = [
      { role: 'system', content: systemPrompt },
      ...history,
      ...(userPromptContent !== undefined && userPromptContent !== null
        ? [{ role: 'user', content: userPromptContent }]
        : []),
    ];
    const body = {
      model,
      messages,
      stream: true,
    };
    if (sendSampling) {
      body.temperature = opts.temperature !== undefined ? opts.temperature : this.temperature;
      body.top_p = opts.topP !== undefined ? opts.topP : this.topP;
      body.max_tokens = opts.maxTokens || this.maxTokens;
    } else if (opts.maxTokens !== undefined) {
      body.max_tokens = opts.maxTokens;
    }
    if (effort === 'off') {
      if (this.preset?.isLocal || /qwen|deepseek|glm/i.test(String(model || ''))) {
        body.chat_template_kwargs = { enable_thinking: false };
      }
    } else if (['low', 'medium', 'high', 'xhigh'].includes(effort)) {
      body.reasoning_effort = effort === 'xhigh' ? 'high' : effort;
    }
    if (rawTools) {
      body.tools = rawTools;
      body.tool_choice = opts.toolChoice || 'auto';
    }
    return {
      protocol,
      url,
      headers,
      body,
    };
  }

  async generate(systemPrompt, userPromptContent, onChunk, history = [], opts = {}) {
    if (!this.model) throw new Error('No model selected. Open Settings to load and select a model.');

    const controller = new AbortController();
    this.abortController = controller;
    this._activeControllers.add(controller);

    const onExternalAbort = () => controller.abort();
    if (opts.signal) {
      if (opts.signal.aborted) controller.abort();
      else opts.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    this.lastReasoning = '';

    // Built-in Local LLM Simulation Mode (`wf-sim-local`) — exercises 100% of real WebForge pipeline
    if (this.isSimulationActive()) {
      try {
        const promptSig = String(typeof userPromptContent === 'string' ? userPromptContent : JSON.stringify(userPromptContent || '')).slice(0, 320);
        const prevAttempts = this._simAttemptCounters.get(promptSig) || 0;
        const attemptNumber = prevAttempts + 1;
        this._simAttemptCounters.set(promptSig, attemptNumber);

        const sim = generateSimulatedLocalResponse({
          systemPrompt,
          userPrompt: userPromptContent,
          history,
          model: opts.model || this.model,
          scenario: opts.simulationScenario || this.simulationScenario,
          attemptNumber,
        });
        this.lastBlindPayloadAudit = {
          ...sim.audit,
          providerId: this.type,
          modelId: opts.model || this.model,
          scenario: opts.simulationScenario || this.simulationScenario,
          attemptNumber,
          injectedFault: sim.injectedFault || null,
        };
        if (sim.reasoning) this.lastReasoning = sim.reasoning;

        return await streamSimulatedResponse({
          content: sim.content,
          reasoning: sim.reasoning,
          onChunk: (delta, full, fullReas, reasDelta) => {
            if (fullReas) this.lastReasoning = fullReas;
            onChunk?.(delta, full, fullReas, reasDelta);
          },
          signal: controller.signal,
          chunkSize: Number.isFinite(opts.simChunkSize) ? opts.simChunkSize : 220,
          delayMs: Number.isFinite(opts.simDelayMs) ? opts.simDelayMs : 8,
        });
      } finally {
        this._activeControllers.delete(controller);
        if (opts.signal) opts.signal.removeEventListener('abort', onExternalAbort);
        if (this.abortController === controller) this.abortController = null;
      }
    }

    const reqSpec = this.buildChatRequest(systemPrompt, userPromptContent, history, opts);

    try {
      let res;
      try {
        res = await this._fetchWithProxyFallback(
          reqSpec.url,
          {
            method: 'POST',
            headers: reqSpec.headers,
            body: JSON.stringify(reqSpec.body),
            signal: controller.signal,
          },
          { providerId: this.type, fetchImpl: opts.fetchImpl || globalThis.fetch }
        );
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        throw new Error(this._formatConnectionError(err));
      }

      if (!res.ok) {
        const err = await res.text().catch(() => '');
        throw new Error(formatProviderHttpError(res.status, err, { providerId: this.type, url: reqSpec.url }));
      }

      const contentType = res.headers?.get('content-type') || '';
      if (!res.body || (contentType.includes('application/json') && !contentType.includes('event-stream'))) {
        const json = await res.json().catch(() => null);
        const extracted = this._extractNonStreamingResponse(json, reqSpec.protocol);
        if (extracted.reasoning) this.lastReasoning = extracted.reasoning;
        if (extracted.content || extracted.reasoning) {
          onChunk?.(extracted.content, extracted.content, extracted.reasoning, extracted.reasoning);
        }
        return extracted.content;
      }

      return await this._readStream(res.body, onChunk, reqSpec.protocol);
    } finally {
      this._activeControllers.delete(controller);
      if (opts.signal) opts.signal.removeEventListener('abort', onExternalAbort);
      if (this.abortController === controller) this.abortController = null;
    }
  }

  /**
   * Message-array streaming adapter used by Pipeline v2 (`executeV2Turn`).
   * Routes cleanly through `generate()` for both live providers and Simulation Mode.
   */
  async streamChat(messages = [], onChunk = null, opts = {}) {
    const list = Array.isArray(messages) ? messages : [];
    const systemMsg = list.find((m) => m?.role === 'system');
    const nonSystem = list.filter((m) => m?.role !== 'system');
    const lastMsg = nonSystem.length ? nonSystem[nonSystem.length - 1] : { role: 'user', content: '' };
    const history = nonSystem.slice(0, -1);
    const systemPrompt = String(opts.systemPrompt || systemMsg?.content || 'You are a concise coding assistant.');
    const userContent = lastMsg?.content ?? '';

    return this.generate(
      systemPrompt,
      userContent,
      (delta, full, fullReasoning, reasoningDelta) => {
        if (reasoningDelta && typeof opts.onReasoning === 'function') {
          opts.onReasoning(reasoningDelta, fullReasoning);
        }
        if (delta && typeof onChunk === 'function') {
          onChunk(delta, full);
        }
      },
      history,
      opts
    );
  }

  _extractNonStreamingResponse(json, protocol = 'openai-chat') {
    if (!json || typeof json !== 'object') return { content: '', reasoning: '', toolCalls: [], finishReason: '' };
    if (protocol === 'anthropic-messages' && Array.isArray(json.content)) {
      const content = json.content.filter((b) => b.type === 'text').map((b) => b.text || '').join('');
      const reasoning = json.content.filter((b) => b.type === 'thinking').map((b) => b.thinking || '').join('');
      const toolCalls = json.content
        .filter((b) => b.type === 'tool_use')
        .map((b, idx) => ({
          id: b.id || `call_${idx}`,
          type: 'function',
          function: {
            name: String(b.name || ''),
            arguments: JSON.stringify(b.input || {}),
          },
        }));
      return { content, reasoning, toolCalls, finishReason: String(json.stop_reason || '') };
    }
    if (protocol === 'openai-responses') {
      const content = typeof json.output_text === 'string'
        ? json.output_text
        : (json.output || [])
            .flatMap((o) => o.content || [])
            .filter((c) => c.type === 'output_text' || c.type === 'text')
            .map((c) => c.text || '')
            .join('');
      const toolCalls = (json.output || [])
        .filter((o) => o.type === 'function_call')
        .map((o, idx) => ({
          id: o.call_id || o.id || `call_${idx}`,
          type: 'function',
          function: {
            name: String(o.name || ''),
            arguments: typeof o.arguments === 'string' ? o.arguments : JSON.stringify(o.arguments || {}),
          },
        }));
      return { content, reasoning: '', toolCalls, finishReason: String(json.status || '') };
    }
    const msg = json?.choices?.[0]?.message || {};
    const content = String(msg.content || '');
    const reasoning = String(msg.reasoning_content || msg.reasoning || '');
    const toolCalls = Array.isArray(msg.tool_calls)
      ? msg.tool_calls.map((tc, idx) => ({
          id: tc.id || `call_${idx}`,
          type: 'function',
          function: {
            name: String(tc.function?.name || ''),
            arguments: typeof tc.function?.arguments === 'string'
              ? tc.function.arguments
              : JSON.stringify(tc.function?.arguments || {}),
          },
        }))
      : [];
    const finishReason = String(json?.choices?.[0]?.finish_reason || '');
    return { content, reasoning, toolCalls, finishReason };
  }

  parseSseLine(line, protocol = 'openai-chat') {
    const trimmed = String(line || '').trim();
    if (!trimmed || !trimmed.startsWith('data:')) return null;
    const payloadStr = trimmed.slice(5).trim();
    if (!payloadStr || payloadStr === '[DONE]') return null;
    try {
      const json = JSON.parse(payloadStr);

      // Anthropic Messages SSE format
      if (protocol === 'anthropic-messages' || json.type === 'content_block_delta' || json.type === 'content_block_start') {
        if (json.type === 'content_block_start' && json.content_block?.type === 'tool_use') {
          return {
            contentDelta: '',
            reasoningDelta: '',
            toolCallDeltas: [{
              index: Number(json.index) || 0,
              id: json.content_block.id || '',
              name: json.content_block.name || '',
              argumentsDelta: '',
            }],
            finishReason: '',
          };
        }
        if (json.type === 'content_block_delta' && json.delta) {
          if (json.delta.type === 'text_delta') {
            return { contentDelta: String(json.delta.text || ''), reasoningDelta: '', toolCallDeltas: [], finishReason: '' };
          }
          if (json.delta.type === 'thinking_delta') {
            return { contentDelta: '', reasoningDelta: String(json.delta.thinking || ''), toolCallDeltas: [], finishReason: '' };
          }
          if (json.delta.type === 'input_json_delta') {
            return {
              contentDelta: '',
              reasoningDelta: '',
              toolCallDeltas: [{
                index: Number(json.index) || 0,
                id: '',
                name: '',
                argumentsDelta: String(json.delta.partial_json || ''),
              }],
              finishReason: '',
            };
          }
        }
        if (json.type === 'message_delta' && json.delta?.stop_reason) {
          return { contentDelta: '', reasoningDelta: '', toolCallDeltas: [], finishReason: String(json.delta.stop_reason) };
        }
        return null;
      }

      // OpenAI Responses API SSE format
      if (protocol === 'openai-responses' || String(json.type || '').startsWith('response.')) {
        if (json.type === 'response.output_text.delta' && typeof json.delta === 'string') {
          return { contentDelta: json.delta, reasoningDelta: '', toolCallDeltas: [], finishReason: '' };
        }
        if (
          (json.type === 'response.reasoning_summary_text.delta' || json.type === 'response.reasoning_text.delta') &&
          typeof json.delta === 'string'
        ) {
          return { contentDelta: '', reasoningDelta: json.delta, toolCallDeltas: [], finishReason: '' };
        }
        if (json.type === 'response.output_item.added' && json.item?.type === 'function_call') {
          return {
            contentDelta: '',
            reasoningDelta: '',
            toolCallDeltas: [{
              index: Number(json.output_index) || 0,
              id: json.item.call_id || json.item.id || '',
              name: json.item.name || '',
              argumentsDelta: '',
            }],
            finishReason: '',
          };
        }
        if (json.type === 'response.function_call_arguments.delta' && typeof json.delta === 'string') {
          return {
            contentDelta: '',
            reasoningDelta: '',
            toolCallDeltas: [{
              index: Number(json.output_index) || 0,
              id: '',
              name: '',
              argumentsDelta: json.delta,
            }],
            finishReason: '',
          };
        }
        return null;
      }

      // OpenAI Chat Completions SSE format (default)
      const choice = json.choices?.[0] || {};
      const delta = choice.delta || {};
      const contentDelta = typeof delta.content === 'string' ? delta.content : '';
      const reasoningDelta =
        typeof delta.reasoning_content === 'string'
          ? delta.reasoning_content
          : typeof delta.reasoning === 'string'
            ? delta.reasoning
            : typeof delta.thinking === 'string'
              ? delta.thinking
              : '';
      const toolCallDeltas = Array.isArray(delta.tool_calls)
        ? delta.tool_calls.map((tc, i) => ({
            index: typeof tc.index === 'number' ? tc.index : i,
            id: typeof tc.id === 'string' ? tc.id : '',
            name: typeof tc.function?.name === 'string' ? tc.function.name : '',
            argumentsDelta: typeof tc.function?.arguments === 'string' ? tc.function.arguments : '',
          }))
        : [];
      const finishReason = typeof choice.finish_reason === 'string' ? choice.finish_reason : '';
      return { contentDelta, reasoningDelta, toolCallDeltas, finishReason };
    } catch {
      return null;
    }
  }

  async _readStream(body, onChunk, protocol = 'openai-chat') {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let fullContent = '';
    let fullReasoning = '';
    let buffer = '';

    const handleLine = (line) => {
      const parsed = this.parseSseLine(line, protocol);
      if (!parsed) return;
      const { contentDelta, reasoningDelta } = parsed;
      if (reasoningDelta) {
        if (!fullReasoning) {
          this._markActiveModelReasoningCapable();
        }
        fullReasoning += reasoningDelta;
        this.lastReasoning = fullReasoning;
      }
      if (contentDelta) {
        fullContent += contentDelta;
      }
      if (contentDelta || reasoningDelta) {
        onChunk?.(contentDelta, fullContent, fullReasoning, reasoningDelta);
      }
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        handleLine(line);
      }
    }

    if (buffer.trim()) handleLine(buffer);
    return fullContent;
  }

  async _readStreamWithTools(body, onChunk, protocol = 'openai-chat', onToolCallDelta = null) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let fullContent = '';
    let fullReasoning = '';
    let finishReason = '';
    let buffer = '';
    const toolMap = new Map();

    const handleLine = (line) => {
      const parsed = this.parseSseLine(line, protocol);
      if (!parsed) return;
      const { contentDelta, reasoningDelta, toolCallDeltas = [], finishReason: fr = '' } = parsed;
      if (fr) finishReason = fr;
      if (reasoningDelta) {
        if (!fullReasoning) {
          this._markActiveModelReasoningCapable();
        }
        fullReasoning += reasoningDelta;
        this.lastReasoning = fullReasoning;
      }
      if (contentDelta) {
        fullContent += contentDelta;
      }
      if (toolCallDeltas.length > 0) {
        for (const td of toolCallDeltas) {
          const idx = Number.isFinite(td.index) ? td.index : 0;
          let entry = toolMap.get(idx);
          if (!entry) {
            entry = {
              id: td.id || `call_${idx}_${Date.now().toString(36)}`,
              type: 'function',
              function: { name: '', arguments: '' },
            };
            toolMap.set(idx, entry);
          }
          if (td.id) entry.id = td.id;
          if (td.name) entry.function.name += td.name;
          if (td.argumentsDelta) entry.function.arguments += td.argumentsDelta;
          onToolCallDelta?.(entry, td);
        }
      }
      if (contentDelta || reasoningDelta) {
        onChunk?.(contentDelta, fullContent, fullReasoning, reasoningDelta);
      }
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        handleLine(line);
      }
    }

    if (buffer.trim()) handleLine(buffer);
    const toolCalls = Array.from(toolMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, entry]) => entry)
      .filter((tc) => Boolean(tc.function.name));

    return { content: fullContent, reasoning: fullReasoning, toolCalls, finishReason };
  }

  /**
   * Executes a single chat completion round with native OpenAI/Anthropic/Responses tool calling.
   * Returns { content, reasoning, toolCalls, finishReason }.
   * Throws an Error with `err.toolsUnsupported = true` if the provider rejects the `tools` parameter.
   */
  async generateWithTools(systemPrompt, messages = [], opts = {}) {
    if (!this.model) throw new Error('No model selected. Open Settings to load and select a model.');

    const controller = new AbortController();
    this.abortController = controller;
    this._activeControllers.add(controller);

    const onExternalAbort = () => controller.abort();
    if (opts.signal) {
      if (opts.signal.aborted) controller.abort();
      else opts.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    this.lastReasoning = '';
    const reqSpec = this.buildChatRequest(systemPrompt, null, messages, opts);

    try {
      let res;
      try {
        res = await this._fetchWithProxyFallback(
          reqSpec.url,
          {
            method: 'POST',
            headers: reqSpec.headers,
            body: JSON.stringify(reqSpec.body),
            signal: controller.signal,
          },
          { providerId: this.type, fetchImpl: opts.fetchImpl || globalThis.fetch }
        );
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        throw new Error(this._formatConnectionError(err));
      }

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const formatted = formatProviderHttpError(res.status, errText, { providerId: this.type, url: reqSpec.url });
        const error = new Error(formatted);
        if (
          (res.status === 400 || res.status === 422 || res.status === 501) &&
          /tool|function|unsupported|not support|invalid.*param|unknown.*field/i.test(errText)
        ) {
          error.toolsUnsupported = true;
        }
        throw error;
      }

      const contentType = res.headers?.get('content-type') || '';
      if (!res.body || (contentType.includes('application/json') && !contentType.includes('event-stream'))) {
        const json = await res.json().catch(() => null);
        const extracted = this._extractNonStreamingResponse(json, reqSpec.protocol);
        if (extracted.reasoning) {
          this.lastReasoning = extracted.reasoning;
          this._markActiveModelReasoningCapable(opts.model || this.model, this.type);
        }
        if (extracted.content || extracted.reasoning) {
          opts.onChunk?.(extracted.content, extracted.content, extracted.reasoning, extracted.reasoning);
        }
        return extracted;
      }

      return await this._readStreamWithTools(res.body, opts.onChunk, reqSpec.protocol, opts.onToolCallDelta);
    } finally {
      this._activeControllers.delete(controller);
      if (opts.signal) opts.signal.removeEventListener('abort', onExternalAbort);
      if (this.abortController === controller) this.abortController = null;
    }
  }

  stop() {
    for (const ctrl of this._activeControllers) {
      try { ctrl.abort(); } catch {}
    }
    this._activeControllers.clear();
    this.abortController = null;
  }

  save() {
    // Persist compact per-provider configs (only save modified/enabled/custom providers to protect localStorage quota)
    const serializedProviders = {};
    for (const [id, cfg] of Object.entries(this.providerConfigs)) {
      const preset = PROVIDER_PRESETS[id];
      const hasCustomHeaders = cfg.customHeaders && Object.keys(cfg.customHeaders).length > 0;
      const isDefaultUnmodified =
        preset &&
        !cfg.custom &&
        cfg.enabled === (id === 'openrouter' || id === 'strata') &&
        !cfg.apiKey &&
        !cfg.baseUrl &&
        cfg.protocol === (preset.protocol || 'openai-chat') &&
        cfg.useProxy === (preset.defaultProxyMode || 'auto') &&
        !hasCustomHeaders &&
        (!cfg.models || cfg.models.length === 0);
      if (isDefaultUnmodified) continue;

      serializedProviders[id] = {
        id: cfg.id,
        name: cfg.name,
        group: cfg.group || 'gateway',
        enabled: Boolean(cfg.enabled),
        apiKey: cfg.apiKey || '',
        baseUrl: cfg.baseUrl || '',
        protocol: cfg.protocol || 'openai-chat',
        useProxy: cfg.useProxy || 'auto',
        customHeaders: hasCustomHeaders ? { ...cfg.customHeaders } : {},
        custom: Boolean(cfg.custom),
        isLocal: Boolean(cfg.isLocal),
        logoCode: cfg.logoCode || '',
        brandTone: cfg.brandTone || 'slate',
        models: Array.isArray(cfg.models) ? cfg.models.slice(0, 120) : [],
      };
    }

    safeStorageSet(
      STORAGE_KEYS.PROVIDER,
      JSON.stringify({
        type: this.type,
        apiKey: this.apiKey,
        baseUrl: this.baseUrl,
        model: this.model,
        overrideSampling: Boolean(this.overrideSampling),
        temperature: this.temperature,
        maxTokens: this.maxTokens,
        topP: this.topP,
        contextWindow: this.contextWindow,
        reliabilityTier: this.reliabilityTier,
        thinkingBudget: this.thinkingBudget,
        disableThinking: this.disableThinking,
        contextBudgetMode: this.contextBudgetMode,
        customContextWindow: this.customContextWindow,
        simulationScenario: this.simulationScenario,
        roleModels: this.roleModels,
        defaultBuildProviderId: this.defaultBuildProviderId || this.type,
        providerConfigs: serializedProviders,
      })
    );
  }

  load() {
    const d = safeStorageJsonGet(STORAGE_KEYS.PROVIDER, null);
    if (!d || typeof d !== 'object') return;

    if (d.providerConfigs && typeof d.providerConfigs === 'object') {
      for (const [id, saved] of Object.entries(d.providerConfigs)) {
        if (this.providerConfigs[id]) {
          const proto = saved.protocol && PROVIDER_PROTOCOLS[saved.protocol]
            ? saved.protocol
            : this.providerConfigs[id].protocol;
          const savedHeaders = saved.customHeaders && typeof saved.customHeaders === 'object'
            ? { ...saved.customHeaders }
            : {};
          this.providerConfigs[id] = {
            ...this.providerConfigs[id],
            enabled: typeof saved.enabled === 'boolean' ? saved.enabled : this.providerConfigs[id].enabled,
            apiKey: typeof saved.apiKey === 'string' ? saved.apiKey : '',
            baseUrl: typeof saved.baseUrl === 'string' ? saved.baseUrl : '',
            protocol: proto,
            useProxy: ['auto', 'always', 'direct'].includes(saved.useProxy)
              ? saved.useProxy
              : this.providerConfigs[id].useProxy,
            customHeaders: savedHeaders,
            models: Array.isArray(saved.models) ? saved.models : [],
          };
        } else if (saved && saved.custom) {
          const proto = saved.protocol && PROVIDER_PROTOCOLS[saved.protocol] ? saved.protocol : 'openai-chat';
          const savedHeaders = saved.customHeaders && typeof saved.customHeaders === 'object'
            ? { ...saved.customHeaders }
            : {};
          this.providerConfigs[id] = {
            id,
            name: saved.name || 'Custom Provider',
            group: saved.group || (saved.isLocal ? 'local' : 'gateway'),
            enabled: Boolean(saved.enabled),
            apiKey: typeof saved.apiKey === 'string' ? saved.apiKey : '',
            baseUrl: typeof saved.baseUrl === 'string' ? saved.baseUrl : '',
            models: Array.isArray(saved.models) ? saved.models : [],
            custom: true,
            isLocal: Boolean(saved.isLocal),
            requiresKey: false,
            protocol: proto,
            supportedProtocols: ['openai-chat', 'anthropic-messages', 'openai-responses'],
            useProxy: ['auto', 'always', 'direct'].includes(saved.useProxy) ? saved.useProxy : 'auto',
            customHeaders: savedHeaders,
            modelsEndpoint: PROVIDER_PROTOCOLS[proto].modelsPath,
            chatEndpoint: PROVIDER_PROTOCOLS[proto].chatPath,
            placeholder: 'sk-...',
            apiKeyUrl: '',
            docsUrl: '',
            logoCode: saved.logoCode || 'AI',
            brandTone: saved.brandTone || (saved.isLocal ? 'emerald' : 'violet'),
            endpointPresets: [],
            hint: '',
            lastCheck: null,
          };
        }
      }
    }

    if (d.type && (PROVIDER_PRESETS[d.type] || this.providerConfigs[d.type])) this.type = d.type;
    if (typeof d.apiKey === 'string') this.apiKey = d.apiKey;
    if (typeof d.baseUrl === 'string') this.baseUrl = d.baseUrl;
    if (typeof d.model === 'string') this.model = d.model;
    if (typeof d.overrideSampling === 'boolean') this.overrideSampling = d.overrideSampling;
    if (Number.isFinite(Number(d.temperature))) this.temperature = Math.max(0, Math.min(2, Number(d.temperature)));
    if (Number.isFinite(Number(d.maxTokens)) && Number(d.maxTokens) > 0) this.maxTokens = Math.round(Number(d.maxTokens));
    if (Number.isFinite(Number(d.topP))) this.topP = Math.max(0, Math.min(1, Number(d.topP)));
    if (Number.isFinite(Number(d.contextWindow)) && Number(d.contextWindow) >= 2048) this.contextWindow = Math.round(Number(d.contextWindow));
    if (['auto', ...Object.values(MODEL_TIERS)].includes(d.reliabilityTier)) {
      this.reliabilityTier = d.reliabilityTier;
    }
    if (typeof d.thinkingBudget === 'string') {
      this.thinkingBudget = normalizeThinkingLevel(d.thinkingBudget);
    }
    if (typeof d.disableThinking === 'boolean') {
      this.disableThinking = d.disableThinking;
    }
    if (Object.values(CONTEXT_BUDGET_MODES).includes(d.contextBudgetMode)) {
      this.contextBudgetMode = d.contextBudgetMode;
    }
    if (d.customContextWindow !== undefined) {
      this.customContextWindow = d.customContextWindow === null ? null : clampContextTokens(d.customContextWindow);
    }
    if (typeof d.simulationScenario === 'string') {
      this.simulationScenario = normalizeSimulationScenario(d.simulationScenario);
    }

    if (d.roleModels && typeof d.roleModels === 'object') {
      for (const k of ['build', 'quick', 'planning', 'vision']) {
        if (typeof d.roleModels[k] === 'string') this.roleModels[k] = d.roleModels[k];
      }
    }
    if (!this.roleModels.build && this.model) this.roleModels.build = this.model;
    if (typeof d.defaultBuildProviderId === 'string' && this.providerConfigs[d.defaultBuildProviderId]) {
      this.defaultBuildProviderId = d.defaultBuildProviderId;
    } else {
      this.defaultBuildProviderId = this.type;
    }

    // Backwards-compatibility sync into active providerConfig
    const activeCfg = this.providerConfigs[this.type];
    if (activeCfg) {
      if (!activeCfg.apiKey && this.apiKey) activeCfg.apiKey = this.apiKey;
      if (!activeCfg.baseUrl && this.baseUrl) activeCfg.baseUrl = this.baseUrl;
      activeCfg.enabled = true;
      this.models = Array.isArray(activeCfg.models) ? activeCfg.models : [];
    }
  }
}
