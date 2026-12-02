/**
 * WebForge v2 Storage — Non-Destructive, Idempotent V1 → V2 Migration
 *
 * Reads legacy `localStorage` keys (`wf_projects`, `wf_vfs_<id>`, `wf_checkpoints_<id>`,
 * `wf_provider`, `wf_agent_prefs`) without mutating or deleting them, and seeds the v2
 * StorageAdapter with:
 *   - Project metadata + detected `stackId` (defaults to `'react-sandbox'`).
 *   - A baseline green checkpoint (`type: 'v1-migrated'`) if the project has no v2 checkpoints yet.
 *   - Additive v2 provider & agent preference defaults (thinking budget + context budget auto).
 */

import { assertStorageAdapter, isValidId } from '../core/types.mjs';
import { shortHash } from '../core/diagnostics.mjs';

export const DEFAULT_V2_PROVIDER_DEFAULTS = Object.freeze({
  thinkingBudget: 'auto',
  disableThinking: false,
  contextBudgetMode: 'auto',
  customContextWindow: null,
});

export const DEFAULT_V2_AGENT_PREFS = Object.freeze({
  pipelineV2: false,
});

function readJsonFromStore(legacyStore, key, fallback = null) {
  if (!legacyStore || typeof legacyStore.getItem !== 'function') return fallback;
  try {
    const raw = legacyStore.getItem(key);
    if (raw === null || raw === undefined) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function sanitizeLegacyProjectId(rawId, fallbackIndex = 0) {
  const s = String(rawId || '').trim();
  if (isValidId(s)) return s;
  const cleaned = s.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
  if (cleaned && isValidId(cleaned)) return cleaned;
  return `migrated-${fallbackIndex + 1}-${shortHash(s || String(fallbackIndex))}`;
}

function extractFilesFromVfs(vfsRaw) {
  if (!vfsRaw || typeof vfsRaw !== 'object') return {};
  const source = vfsRaw.files && typeof vfsRaw.files === 'object' ? vfsRaw.files : vfsRaw;
  const files = {};
  for (const [k, v] of Object.entries(source)) {
    if (typeof k === 'string' && typeof v === 'string') {
      files[k] = v;
    }
  }
  return files;
}

export function normalizeV2ProviderSettings(rawProvider = {}) {
  const src = rawProvider && typeof rawProvider === 'object' ? rawProvider : {};
  return {
    ...src,
    thinkingBudget: src.thinkingBudget || DEFAULT_V2_PROVIDER_DEFAULTS.thinkingBudget,
    disableThinking:
      src.disableThinking !== undefined
        ? Boolean(src.disableThinking)
        : DEFAULT_V2_PROVIDER_DEFAULTS.disableThinking,
    contextBudgetMode: src.contextBudgetMode || DEFAULT_V2_PROVIDER_DEFAULTS.contextBudgetMode,
    customContextWindow:
      src.customContextWindow !== undefined
        ? src.customContextWindow
        : DEFAULT_V2_PROVIDER_DEFAULTS.customContextWindow,
  };
}

export function normalizeV2AgentPrefs(rawPrefs = {}) {
  const src = rawPrefs && typeof rawPrefs === 'object' ? rawPrefs : {};
  return {
    ...src,
    pipelineV2: src.pipelineV2 !== undefined ? Boolean(src.pipelineV2) : DEFAULT_V2_AGENT_PREFS.pipelineV2,
  };
}

/**
 * Migrates v1 projects & settings into the v2 StorageAdapter without modifying legacy storage.
 * Safe to invoke repeatedly: projects that already have v2 checkpoints are skipped cleanly.
 */
export async function migrateV1ToV2({
  legacyStore = typeof localStorage !== 'undefined' ? localStorage : null,
  adapter,
  stackRegistry = null,
  defaultStackId = 'react-sandbox',
} = {}) {
  assertStorageAdapter(adapter);

  const report = {
    schemaVersion: 2,
    migratedProjects: 0,
    skippedProjects: 0,
    migratedCheckpoints: 0,
    projectIds: [],
    providerDefaults: normalizeV2ProviderSettings(readJsonFromStore(legacyStore, 'wf_provider', {})),
    agentPrefsDefaults: normalizeV2AgentPrefs(readJsonFromStore(legacyStore, 'wf_agent_prefs', {})),
    errors: [],
  };

  if (!legacyStore || typeof legacyStore.getItem !== 'function') {
    return report;
  }

  const legacyProjects = readJsonFromStore(legacyStore, 'wf_projects', []);
  if (!Array.isArray(legacyProjects) || !legacyProjects.length) {
    return report;
  }

  for (let i = 0; i < legacyProjects.length; i++) {
    const rawProj = legacyProjects[i];
    if (!rawProj || typeof rawProj !== 'object') continue;

    const rawId = String(rawProj.id || '').trim();
    const projectId = sanitizeLegacyProjectId(rawId, i);

    try {
      const existingCheckpoints = await adapter.listGreenCheckpoints(projectId);
      const vfsRaw = readJsonFromStore(legacyStore, `wf_vfs_${rawId}`, null);
      const files = extractFilesFromVfs(vfsRaw);

      let detectedStackId = rawProj.stackId || defaultStackId;
      if (stackRegistry && typeof stackRegistry.detect === 'function' && Object.keys(files).length > 0) {
        const match = stackRegistry.detect(files);
        if (match?.profile?.id) detectedStackId = match.profile.id;
      }

      await adapter.saveProjectMeta(projectId, {
        id: projectId,
        legacyId: rawId || projectId,
        name: String(rawProj.name || 'Untitled Project'),
        stackId: detectedStackId,
        createdAt: Number(rawProj.createdAt || Date.now()),
        migratedFromV1: true,
        migratedAt: Date.now(),
      });

      report.projectIds.push(projectId);

      if (existingCheckpoints.length > 0) {
        report.skippedProjects += 1;
        continue;
      }

      // Seed one baseline green checkpoint from the project's live VFS (or latest v1 checkpoint)
      let baselineFiles = files;
      let baselineLabel = 'Imported from WebForge v1';
      let baselinePrompt = '';

      if (Object.keys(baselineFiles).length === 0) {
        const legacyCps = readJsonFromStore(legacyStore, `wf_checkpoints_${rawId}`, []);
        if (Array.isArray(legacyCps) && legacyCps.length > 0) {
          const newest = legacyCps[0];
          baselineFiles = extractFilesFromVfs(newest?.files || newest);
          baselineLabel = String(newest?.label || baselineLabel);
          baselinePrompt = String(newest?.prompt || '');
        }
      }

      if (Object.keys(baselineFiles).length > 0) {
        const sortedPaths = Object.keys(baselineFiles).sort();
        const contentHash = shortHash(sortedPaths.map((p) => `${p}\0${baselineFiles[p]}`).join('\n'));
        const cpId = `cp-v1-${shortHash(`${projectId}:${contentHash}`)}`;
        await adapter.saveGreenCheckpoint(projectId, {
          schemaVersion: 2,
          id: cpId,
          projectId,
          parentCheckpointId: null,
          stackId: detectedStackId,
          turnId: 'v1-migration',
          type: 'v1-migrated',
          label: baselineLabel.slice(0, 80),
          prompt: baselinePrompt.slice(0, 260),
          createdAt: Number(rawProj.updatedAt || rawProj.createdAt || Date.now()),
          fileCount: sortedPaths.length,
          changedPaths: sortedPaths,
          contentHash,
          files: baselineFiles,
          gatePassed: true,
          verifyPassed: true,
          qaSummary: null,
        });
        report.migratedCheckpoints += 1;
      }

      report.migratedProjects += 1;
    } catch (err) {
      report.errors.push({ projectId, error: String(err?.message || err) });
    }
  }

  return report;
}
