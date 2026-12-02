/**
 * Pinned Kokonut UI Pattern Reference Manifest (MIT License)
 *
 * Source: https://kokonutui.com (MIT License — https://github.com/kokonut-labs/kokonutui)
 * Registry: https://kokonutui.com/r/registry.json (offline mirror indexed in data/kokonut-ui-index.json)
 *
 * Copyright (c) Kokonut Labs / Dorian Baffier
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this
 * software and associated documentation files (the "Software"), to deal in the Software
 * without restriction, including without limitation the rights to use, copy, modify,
 * merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
 * permit persons to whom the Software is furnished to do so, subject to the following
 * conditions: The above copyright notice and this permission notice shall be included
 * in all copies or substantial portions of the Software.
 *
 * IMPORTANT ARCHITECTURE RULE:
 * WebForge's host UI runs zero-build native ES modules + CSS design tokens (no React/Tailwind
 * host bundler). Per Phase 0 specification (docs/design/chat-ux-spec.md), Kokonut UI
 * interaction patterns, state contracts, and calm motion timings are pinned here and
 * NEVER imported directly by feature code — only through WebForge wrappers in
 * `src/components/chat/wrappers.mjs`.
 */

export const KOKONUT_VENDOR_VERSION = '2026.03-pinned';

export const KOKONUT_PATTERN_REGISTRY = Object.freeze({
  'ai-prompt': {
    code: 'AI-01',
    slug: 'kokonut/ai-prompt',
    name: 'AI Input Selector',
    disposition: 'use',
    motionMs: 180,
    easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    maxFooterControls: 6,
    maxTextareaLines: 8,
  },
  'ai-model-selector': {
    code: 'AI-19',
    slug: 'kokonut/ai-model-selector',
    name: 'AI Model Selector',
    disposition: 'use',
    motionMs: 160,
    efforts: ['auto', 'off', 'low', 'medium', 'high', 'xhigh'],
  },
  'ai-context-meter': {
    code: 'AI-16',
    slug: 'kokonut/ai-context-meter',
    name: 'AI Context Meter',
    disposition: 'use',
    warnPct: 65,
    criticalPct: 85,
  },
  'ai-message-queue': {
    code: 'AI-24',
    slug: 'kokonut/ai-message-queue',
    name: 'AI Message Queue',
    disposition: 'use',
    motionMs: 180,
  },
  'ai-loading': {
    code: 'AI-03',
    slug: 'kokonut/ai-loading',
    name: 'AI State Loading',
    disposition: 'use',
    motionMs: 200,
    noFakePercentages: true,
  },
  'ai-text-loading': {
    code: 'AI-04',
    slug: 'kokonut/ai-text-loading',
    name: 'AI Text Loading',
    disposition: 'use',
    motionMs: 220,
    maxConcurrentAnimationsPerTurn: 1,
  },
  'ai-tool-calls': {
    code: 'AI-07',
    slug: 'kokonut/ai-tool-calls',
    name: 'AI Tool Calls',
    disposition: 'use',
    foldOnDone: true,
  },
  'ai-diff-review': {
    code: 'AI-18',
    slug: 'kokonut/ai-diff-review',
    name: 'AI Diff Review',
    disposition: 'use',
    statuses: ['streaming', 'proposed', 'accepted', 'rejected', 'reverted'],
  },
  'ai-connect': {
    code: 'AI-09',
    slug: 'kokonut/ai-connect',
    name: 'AI Connect',
    disposition: 'use',
    resumesPendingTurn: true,
  },
  'ai-input-search': {
    code: 'AI-02',
    slug: 'kokonut/ai-input-search',
    name: 'AI Input Search (Source Trace)',
    disposition: 'adapt',
  },
  'ai-attachment': {
    code: 'AI-12',
    slug: 'kokonut/ai-attachment',
    name: 'AI Attachment',
    disposition: 'adapt',
  },
  'ai-inline-edit': {
    code: 'AI-23',
    slug: 'kokonut/ai-inline-edit',
    name: 'AI Inline Edit',
    disposition: 'adapt',
  },
  'ai-agent-lanes': {
    code: 'AI-22',
    slug: 'kokonut/ai-agent-lanes',
    name: 'AI Agent Lanes',
    disposition: 'use',
    motionMs: 180,
    noFakePercentages: true,
  },
  'ai-branches': {
    code: 'AI-21',
    slug: 'kokonut/ai-branches',
    name: 'AI Conversation Branches',
    disposition: 'use',
    motionMs: 160,
    anchoredToCheckpoints: true,
  },
  'ai-citations': {
    code: 'AI-17',
    slug: 'kokonut/ai-citations',
    name: 'AI Inline Citations',
    disposition: 'use',
    motionMs: 160,
  },
  'ai-memory': {
    code: 'AI-26',
    slug: 'kokonut/ai-memory',
    name: 'AI Project Memory',
    disposition: 'use',
    categories: ['brand', 'palette', 'tone', 'locked'],
  },
  'ai-tool-approval': {
    code: 'AI-06',
    slug: 'kokonut/ai-tool-approval',
    name: 'AI Tool Approval',
    disposition: 'use',
    requiresHoldConfirm: true,
  },
  'inline-alert': {
    code: 'FB-02',
    slug: 'kokonut/inline-alert',
    name: 'Inline Alert',
    disposition: 'use',
    maxPrimaryActions: 1,
  },
  'promise-toast': {
    code: 'FB-01',
    slug: 'kokonut/promise-toast',
    name: 'Promise Toast',
    disposition: 'use',
    undoWindowMs: 8000,
  },
  'save-status': {
    code: 'FB-03',
    slug: 'kokonut/save-status',
    name: 'Save Status',
    disposition: 'use',
  },
  'empty-state': {
    code: 'FB-04',
    slug: 'kokonut/empty-state',
    name: 'Empty State',
    disposition: 'use',
    starterChipCount: [3, 4],
  },
  'helpful-rating': {
    code: 'FB-05',
    slug: 'kokonut/helpful-rating',
    name: 'Helpful Rating',
    disposition: 'use',
  },
  'action-search-bar': {
    code: 'NV-05',
    slug: 'kokonut/action-search-bar',
    name: 'Command Palette',
    disposition: 'use',
  },
  'status-island': {
    code: 'NV-09',
    slug: 'kokonut/status-island',
    name: 'Status Island',
    disposition: 'use',
  },
  'toolbar': {
    code: 'NV-02',
    slug: 'kokonut/toolbar',
    name: 'Tool Dock',
    disposition: 'use',
  },
  'undo-button': {
    code: 'BT-13',
    slug: 'kokonut/undo-button',
    name: 'Undo Button',
    disposition: 'use',
  },
  'hold-button': {
    code: 'BT-05',
    slug: 'kokonut/hold-button',
    name: 'Hold-to-Confirm Button',
    disposition: 'use',
    holdDurationMs: 1200,
  },
  'command-button': {
    code: 'BT-06',
    slug: 'kokonut/command-button',
    name: 'Command Button',
    disposition: 'use',
  },
});

export function getKokonutPattern(key) {
  return KOKONUT_PATTERN_REGISTRY[key] || null;
}
