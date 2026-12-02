/**
 * WebForge v2 Core — Stack-Agnostic Slot-Assembled Generation Engine
 *
 * Implements R1 & R8:
 *   - The model CHOOSES component IDs (PLAN) and FILLS typed JSON content slots (FILL).
 *   - The harness deterministically ASSEMBLES verified library files, locks them,
 *     validates & merges slot payloads, and delegates all stack specifics to StackProfile.
 *   - Strictly stack-agnostic: zero framework, bundler, or package-manager references.
 */

import { MODEL_TIERS, PIPELINE_STAGES } from './types.mjs';
import { stripReasoningBlocks } from './patch-apply.mjs';

/**
 * Extracts a JSON object from raw model output safely after stripping
 * reasoning traces (<think>/<reasoning>) and markdown code fences.
 */
export function extractJsonPayload(rawText = '') {
  const stripped = stripReasoningBlocks(rawText);
  if (!stripped) {
    return { ok: false, data: null, error: 'Empty output after stripping reasoning' };
  }

  // Strip surrounding ```json ... ``` fences if present
  const unfenced = stripped
    .replace(/^\s*```(?:json)?\s*\r?\n/i, '')
    .replace(/\r?\n```\s*$/i, '')
    .trim();

  // Direct parse first
  try {
    const parsed = JSON.parse(unfenced);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ok: true, data: parsed, error: null };
    }
  } catch {
    // Fall through to balanced-brace extraction
  }

  // Balanced outermost `{ ... }` extraction tolerating leading/trailing prose
  const start = unfenced.indexOf('{');
  if (start === -1) {
    return { ok: false, data: null, error: 'No JSON object found in output' };
  }

  let depth = 0;
  let inString = false;
  let escapeNext = false;
  let end = -1;

  for (let i = start; i < unfenced.length; i++) {
    const ch = unfenced[i];
    if (escapeNext) {
      escapeNext = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escapeNext = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }

  if (end === -1) {
    return { ok: false, data: null, error: 'Unterminated JSON object in output' };
  }

  try {
    const parsed = JSON.parse(unfenced.slice(start, end + 1));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ok: true, data: parsed, error: null };
    }
    return { ok: false, data: null, error: 'Parsed JSON is not an object' };
  } catch (err) {
    return { ok: false, data: null, error: err?.message || 'Invalid JSON syntax' };
  }
}

function sanitizeSafeString(val, maxLen = 400) {
  return String(val ?? '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, maxLen);
}

/**
 * Recursively validates and merges a candidate JSON value against a default schema template.
 * Preserves schema types, clamps string lengths / array counts, and fills missing fields from defaults.
 */
function mergeValueWithDefault(candidateVal, defaultVal, depth = 0) {
  if (depth > 6) return defaultVal;

  if (typeof defaultVal === 'string') {
    if (typeof candidateVal !== 'string') return defaultVal;
    const cleaned = sanitizeSafeString(candidateVal, Math.max(120, defaultVal.length * 4));
    return cleaned || defaultVal;
  }

  if (typeof defaultVal === 'number') {
    const num = Number(candidateVal);
    return Number.isFinite(num) ? num : defaultVal;
  }

  if (typeof defaultVal === 'boolean') {
    return typeof candidateVal === 'boolean' ? candidateVal : defaultVal;
  }

  if (Array.isArray(defaultVal)) {
    if (!Array.isArray(candidateVal) || candidateVal.length === 0) {
      return structuredClone(defaultVal);
    }
    const itemTemplate = defaultVal[0];
    const maxItems = Math.max(8, defaultVal.length * 2);
    const merged = candidateVal
      .slice(0, maxItems)
      .map((item) =>
        itemTemplate !== undefined
          ? mergeValueWithDefault(item, itemTemplate, depth + 1)
          : item
      );
    return merged.length > 0 ? merged : structuredClone(defaultVal);
  }

  if (defaultVal && typeof defaultVal === 'object') {
    const src = candidateVal && typeof candidateVal === 'object' && !Array.isArray(candidateVal)
      ? candidateVal
      : {};
    const out = {};
    for (const [key, defChild] of Object.entries(defaultVal)) {
      out[key] = mergeValueWithDefault(src[key], defChild, depth + 1);
    }
    return out;
  }

  return candidateVal !== undefined ? candidateVal : defaultVal;
}

/**
 * Filters a component catalog down to components compatible with the active StackProfile.
 */
export function filterCompatibleCatalog(stackProfile, catalog = []) {
  if (!stackProfile?.libraryAdapter || typeof stackProfile.libraryAdapter.isCompatible !== 'function') {
    return [];
  }
  return (Array.isArray(catalog) ? catalog : []).filter((item) => {
    if (!item || typeof item !== 'object' || !item.id) return false;
    try {
      return Boolean(stackProfile.libraryAdapter.isCompatible(item));
    } catch {
      return false;
    }
  });
}

/**
 * Builds a deterministic baseline plan from the compatible catalog when a model
 * fails to emit valid JSON or omits required slots.
 */
export function buildDefaultPlan({
  stackId,
  compatibleCatalog = [],
  themePresetId = '',
  brandName = 'Studio App',
  brandTagline = 'Built with verified components.',
  defaultSlots = ['navbar', 'hero', 'features', 'pricing', 'cta', 'footer'],
} = {}) {
  const sections = [];
  for (const slot of defaultSlots) {
    const match = compatibleCatalog.find((c) => c.slot === slot);
    if (!match) continue;
    sections.push({
      slot,
      componentId: match.id,
      marker: `wf-sec-${slot}`,
    });
  }
  // If catalog uses custom slot names, take up to 5 compatible components
  if (!sections.length) {
    for (const comp of compatibleCatalog.slice(0, 5)) {
      const slot = String(comp.slot || 'section').toLowerCase();
      sections.push({
        slot,
        componentId: comp.id,
        marker: `wf-sec-${slot}-${sections.length + 1}`,
      });
    }
  }
  return {
    stackId: String(stackId || ''),
    mode: 'slot-assembled',
    themePresetId: String(themePresetId || ''),
    brand: {
      name: sanitizeSafeString(brandName, 80) || 'Studio App',
      tagline: sanitizeSafeString(brandTagline, 180) || 'Built with verified components.',
    },
    sections,
    customSections: [],
  };
}

/**
 * Validates and normalizes a model-emitted BuildPlan against:
 *   - Active StackProfile compatibility (`isCompatible`)
 *   - Model reliability tier strictness (`low` = strict slot-assembled, zero customSections, preset themes only)
 */
export function normalizeAndValidatePlan({
  rawPlan,
  stackProfile,
  compatibleCatalog = [],
  modelTier = MODEL_TIERS.LOW,
  themePresetIds = [],
  fallbackBrandName = 'Studio App',
} = {}) {
  const adjustments = [];
  const catalogById = new Map(compatibleCatalog.map((c) => [c.id, c]));
  const defaultTheme = themePresetIds[0] || '';
  const tier = Object.values(MODEL_TIERS).includes(modelTier) ? modelTier : MODEL_TIERS.LOW;

  const fallbackPlan = buildDefaultPlan({
    stackId: stackProfile?.id || '',
    compatibleCatalog,
    themePresetId: defaultTheme,
    brandName: fallbackBrandName,
  });

  if (!rawPlan || typeof rawPlan !== 'object') {
    adjustments.push('Used deterministic default plan because model plan was missing or invalid');
    return { plan: fallbackPlan, adjustments, usedDefaultPlan: true };
  }

  // Enforce mode & customSections based on reliability tier (R8)
  let mode = ['slot-assembled', 'hybrid', 'freeform'].includes(rawPlan.mode)
    ? rawPlan.mode
    : 'slot-assembled';
  let customSections = Array.isArray(rawPlan.customSections) ? rawPlan.customSections : [];

  if (tier === MODEL_TIERS.LOW) {
    if (mode !== 'slot-assembled') {
      adjustments.push(`Forced mode "slot-assembled" for low reliability tier (was "${mode}")`);
      mode = 'slot-assembled';
    }
    if (customSections.length > 0) {
      adjustments.push(`Stripped ${customSections.length} customSection(s) in strict low-tier slot mode`);
      customSections = [];
    }
  } else {
    customSections = customSections
      .filter((cs) => cs && typeof cs === 'object' && typeof cs.id === 'string' && typeof cs.filePath === 'string')
      .slice(0, 4)
      .map((cs, idx) => ({
        id: sanitizeSafeString(cs.id, 60) || `custom-${idx + 1}`,
        slot: sanitizeSafeString(cs.slot || 'custom', 40) || 'custom',
        filePath: sanitizeSafeString(cs.filePath, 160),
        title: sanitizeSafeString(cs.title || 'Custom Section', 80),
        marker: sanitizeSafeString(cs.marker || `wf-sec-custom-${idx + 1}`, 60),
      }));
  }

  // Theme preset validation
  let themePresetId = String(rawPlan.themePresetId || '').trim();
  if (themePresetIds.length > 0 && !themePresetIds.includes(themePresetId)) {
    if (themePresetId) {
      adjustments.push(`Replaced unknown themePresetId "${themePresetId}" with "${defaultTheme}"`);
    }
    themePresetId = defaultTheme;
  }

  // Brand validation
  const brand = {
    name: sanitizeSafeString(rawPlan?.brand?.name || fallbackBrandName, 80) || fallbackBrandName,
    tagline: sanitizeSafeString(rawPlan?.brand?.tagline || fallbackPlan.brand.tagline, 180) || fallbackPlan.brand.tagline,
  };

  // Sections validation: every componentId MUST exist in compatibleCatalog
  const rawSections = Array.isArray(rawPlan.sections) ? rawPlan.sections : [];
  const usedMarkers = new Set();
  const normalizedSections = [];

  for (let i = 0; i < rawSections.length; i++) {
    const sec = rawSections[i];
    if (!sec || typeof sec !== 'object') continue;
    const slot = sanitizeSafeString(sec.slot || 'section', 40).toLowerCase() || 'section';
    const requestedId = String(sec.componentId || '').trim();
    let chosen = catalogById.get(requestedId) || null;

    if (!chosen) {
      chosen = compatibleCatalog.find((c) => c.slot === slot) || null;
      if (chosen) {
        adjustments.push(
          `Replaced incompatible or unknown component "${requestedId}" for slot "${slot}" with "${chosen.id}"`
        );
      } else {
        adjustments.push(`Dropped unsupported slot "${slot}" (component "${requestedId}" not compatible)`);
        continue;
      }
    }

    let marker = sanitizeSafeString(sec.marker || `wf-sec-${slot}`, 60) || `wf-sec-${slot}`;
    if (usedMarkers.has(marker)) {
      marker = `${marker}-${i + 1}`;
    }
    usedMarkers.add(marker);

    normalizedSections.push({
      slot: chosen.slot || slot,
      componentId: chosen.id,
      marker,
    });
  }

  const finalSections = normalizedSections.length > 0 ? normalizedSections : fallbackPlan.sections;
  if (normalizedSections.length === 0) {
    adjustments.push('No valid sections remained in model plan; applied default compatible sections');
  }

  return {
    plan: {
      stackId: stackProfile?.id || String(rawPlan.stackId || ''),
      mode,
      themePresetId,
      brand,
      sections: finalSections,
      customSections,
    },
    adjustments,
    usedDefaultPlan: normalizedSections.length === 0,
  };
}

/**
 * Validates and merges model-produced slot JSON payloads against each planned
 * component's default slot schema. Never crashes on partial or malformed fields.
 */
export function validateAndMergeSlotPayloads({
  plan,
  rawSlotPayloads = {},
  catalog = [],
} = {}) {
  const catalogById = new Map((Array.isArray(catalog) ? catalog : []).map((c) => [c.id, c]));
  const incoming = rawSlotPayloads && typeof rawSlotPayloads === 'object' ? rawSlotPayloads : {};
  const merged = {};
  const filledMarkers = [];
  const fallbackMarkers = [];

  for (const sec of Array.isArray(plan?.sections) ? plan.sections : []) {
    const comp = catalogById.get(sec.componentId);
    const defaultPayload = comp?.defaultSlotPayload || comp?.slotSchema?.defaults || {};
    const candidatePayload = incoming[sec.marker] ?? incoming[sec.slot] ?? null;

    if (candidatePayload && typeof candidatePayload === 'object') {
      merged[sec.marker] = mergeValueWithDefault(candidatePayload, defaultPayload);
      filledMarkers.push(sec.marker);
    } else {
      merged[sec.marker] = structuredClone(defaultPayload);
      fallbackMarkers.push(sec.marker);
    }
  }

  return {
    payloads: merged,
    filledMarkers,
    fallbackMarkers,
  };
}

/**
 * Builds a lean, low-overhead PLAN prompt containing ONLY component IDs, slot names,
 * short descriptions, and theme presets — NEVER raw component source code (R1).
 */
export function buildPlanPrompt({
  userPrompt = '',
  stackProfile,
  compatibleCatalog = [],
  themePresets = [],
  modelTier = MODEL_TIERS.LOW,
} = {}) {
  const catalogSummary = compatibleCatalog.map((c) => ({
    id: c.id,
    slot: c.slot,
    name: c.name,
    summary: String(c.summary || c.description || '').slice(0, 90),
  }));

  const themeList = themePresets.map((t) => ({
    id: t.id,
    label: t.label,
    tone: t.tone || 'dark',
  }));

  const tierRule = modelTier === MODEL_TIERS.LOW
    ? 'Return mode "slot-assembled" and customSections: []. Choose ONLY from the listed component IDs and themePresetId values.'
    : 'Prefer mode "slot-assembled" using the listed component IDs; optionally add up to 2 customSections if strictly needed.';

  return [
    `TASK: Produce a BuildPlan JSON for stack "${stackProfile?.id || ''}".`,
    `USER REQUEST: ${sanitizeSafeString(userPrompt, 600)}`,
    `RULES: Output strict JSON only (no prose, no code). ${tierRule}`,
    `THEMES: ${JSON.stringify(themeList)}`,
    `COMPATIBLE_COMPONENTS: ${JSON.stringify(catalogSummary)}`,
    `OUTPUT_SCHEMA: {"stackId":"${stackProfile?.id || ''}","mode":"slot-assembled","themePresetId":"...","brand":{"name":"...","tagline":"..."},"sections":[{"slot":"...","componentId":"...","marker":"wf-sec-..."}],"customSections":[]}`,
  ].join('\n');
}

/**
 * Builds a lean, strict-JSON FILL prompt asking the model to populate ONLY typed content slots.
 */
export function buildFillPrompt({
  userPrompt = '',
  plan,
  catalog = [],
  modelTier = MODEL_TIERS.LOW,
} = {}) {
  const catalogById = new Map((Array.isArray(catalog) ? catalog : []).map((c) => [c.id, c]));
  const slotTemplates = {};

  for (const sec of Array.isArray(plan?.sections) ? plan.sections : []) {
    const comp = catalogById.get(sec.componentId);
    slotTemplates[sec.marker] = comp?.defaultSlotPayload || comp?.slotSchema?.defaults || {};
  }

  const strictLine = modelTier === MODEL_TIERS.LOW
    ? 'STRICT SLOT MODE: Output ONLY a single JSON object keyed by section marker. Zero source code, zero markdown fences.'
    : 'Output a single JSON object keyed by section marker matching the template structure.';

  return [
    `TASK: Fill realistic domain-authentic content for "${plan?.brand?.name || 'App'}".`,
    `USER REQUEST: ${sanitizeSafeString(userPrompt, 600)}`,
    strictLine,
    `SLOT_TEMPLATE_JSON: ${JSON.stringify(slotTemplates)}`,
  ].join('\n');
}

/**
 * Creates ready-to-use `PLAN`, `ASSEMBLE`, and `FILL` stage handlers for `StageRunner`.
 */
export function createSlotStageHandlers({
  profile,
  catalog = [],
  themePresets = [],
  modelTier = MODEL_TIERS.LOW,
  requestPlanJson = null,
  requestSlotFillJson = null,
  requestCustomSections = null,
} = {}) {
  const compatibleCatalog = filterCompatibleCatalog(profile, catalog);
  const themePresetIds = themePresets.map((t) => t.id);

  return {
    [PIPELINE_STAGES.PLAN]: async (ctx) => {
      const promptText = buildPlanPrompt({
        userPrompt: ctx.prompt,
        stackProfile: profile,
        compatibleCatalog,
        themePresets,
        modelTier,
      });

      let parsedRaw = null;
      if (typeof requestPlanJson === 'function') {
        const rawOut = await requestPlanJson({ prompt: promptText, ctx, modelTier });
        if (typeof rawOut === 'string') {
          const extracted = extractJsonPayload(rawOut);
          parsedRaw = extracted.ok ? extracted.data : null;
        } else if (rawOut && typeof rawOut === 'object') {
          parsedRaw = rawOut;
        }
      }

      const { plan, adjustments, usedDefaultPlan } = normalizeAndValidatePlan({
        rawPlan: parsedRaw,
        stackProfile: profile,
        compatibleCatalog,
        modelTier,
        themePresetIds,
      });

      ctx.planAdjustments = adjustments;
      ctx.usedDefaultPlan = usedDefaultPlan;
      return plan;
    },

    [PIPELINE_STAGES.ASSEMBLE]: async (ctx) => {
      const plan = ctx.plan;
      const scaffolded = profile.scaffold(plan);
      const { payloads: defaultPayloads } = validateAndMergeSlotPayloads({
        plan,
        rawSlotPayloads: {},
        catalog: compatibleCatalog,
      });

      const assembled = await profile.libraryAdapter.assembleFromPlan(
        plan,
        compatibleCatalog,
        defaultPayloads,
        plan.themePresetId
      );

      // Harness writes scaffold + verified library files verbatim via systemOverride
      const combinedFiles = {
        ...(scaffolded?.files || {}),
        ...(assembled?.files || {}),
      };
      ctx.candidate.applyFileMap(combinedFiles, { systemOverride: true });
      ctx.candidate.lockPaths(assembled?.lockedPaths || []);
      ctx.expectedMarkers = assembled?.expectedMarkers || [];
      ctx.assembledMeta = assembled;
      return assembled;
    },

    [PIPELINE_STAGES.FILL]: async (ctx) => {
      const plan = ctx.plan;
      const fillPrompt = buildFillPrompt({
        userPrompt: ctx.prompt,
        plan,
        catalog: compatibleCatalog,
        modelTier,
      });

      let rawSlots = {};
      if (typeof requestSlotFillJson === 'function') {
        const rawOut = await requestSlotFillJson({ prompt: fillPrompt, plan, ctx, modelTier });
        if (typeof rawOut === 'string') {
          const extracted = extractJsonPayload(rawOut);
          rawSlots = extracted.ok ? extracted.data : {};
        } else if (rawOut && typeof rawOut === 'object') {
          rawSlots = rawOut;
        }
      }

      const merged = validateAndMergeSlotPayloads({
        plan,
        rawSlotPayloads: rawSlots,
        catalog: compatibleCatalog,
      });

      if (typeof profile.libraryAdapter.applySlotPayloads === 'function') {
        await profile.libraryAdapter.applySlotPayloads(ctx.candidate, merged.payloads, plan);
      }

      // Medium/high tiers may author custom sections into unlocked files (still subject to lockedPaths & Gate)
      let customFilesWritten = [];
      let customFilesRejected = [];
      if (
        modelTier !== MODEL_TIERS.LOW &&
        Array.isArray(plan?.customSections) &&
        plan.customSections.length > 0 &&
        typeof requestCustomSections === 'function'
      ) {
        const customMap = await requestCustomSections({ plan, ctx, modelTier });
        if (customMap && typeof customMap === 'object') {
          const applied = ctx.candidate.applyFileMap(customMap, { systemOverride: false });
          customFilesWritten = applied.applied;
          customFilesRejected = applied.rejected;
        }
      }

      ctx.slotFillResult = {
        filledMarkers: merged.filledMarkers,
        fallbackMarkers: merged.fallbackMarkers,
        customFilesWritten,
        customFilesRejected,
      };
      return ctx.slotFillResult;
    },
  };
}
