/**
 * WebForge v2 Core — Atomic Candidate Buffer & Last-Green-Checkpoint Store
 * Enforces the Last-Green-Checkpoint Invariant:
 *   - All stage mutations happen inside an isolated CandidateWorkspace buffer.
 *   - Nothing reaches persistent project state until Gate + Verify pass.
 *   - Aborts, cap hits, or validation errors discard the candidate buffer so a
 *     broken project is NEVER saved.
 */

import { assertStorageAdapter } from './types.mjs';
import { shortHash } from './diagnostics.mjs';

function cloneFiles(files = {}) {
  const out = {};
  if (!files || typeof files !== 'object') return out;
  for (const [k, v] of Object.entries(files)) {
    if (typeof k === 'string' && typeof v === 'string') {
      out[k] = v;
    }
  }
  return out;
}

function computeFileSetHash(files = {}) {
  const sorted = Object.keys(files).sort();
  return shortHash(sorted.map((p) => `${p}\0${files[p]}`).join('\n'));
}

export class CandidateWorkspace {
  constructor({ projectId, baseCheckpointId = null, initialFiles = {}, lockedPaths = [] } = {}) {
    this.projectId = String(projectId || '');
    this.baseCheckpointId = baseCheckpointId || null;
    this.baseFiles = cloneFiles(initialFiles);
    this.files = cloneFiles(initialFiles);
    this.lockedPaths = new Set(Array.isArray(lockedPaths) ? lockedPaths : []);
    this.status = 'open'; // open | committed | rolled_back
    this.touchedPaths = new Set();
  }

  lockPaths(paths = []) {
    for (const p of Array.isArray(paths) ? paths : []) {
      if (typeof p === 'string' && p) this.lockedPaths.add(p);
    }
  }

  isLocked(path) {
    return this.lockedPaths.has(path);
  }

  /**
   * Writes a file into the candidate buffer.
   * Rejects overwrites to locked paths unless `systemOverride: true` (harness-owned stage).
   */
  writeFile(path, content, { systemOverride = false } = {}) {
    if (this.status !== 'open') {
      throw new Error(`Cannot mutate candidate workspace in status "${this.status}"`);
    }
    if (!systemOverride && this.lockedPaths.has(path)) {
      return { ok: false, reason: 'LOCKED_PATH', path };
    }
    this.files[path] = String(content ?? '');
    this.touchedPaths.add(path);
    return { ok: true, path };
  }

  deleteFile(path, { systemOverride = false } = {}) {
    if (this.status !== 'open') {
      throw new Error(`Cannot mutate candidate workspace in status "${this.status}"`);
    }
    if (!systemOverride && this.lockedPaths.has(path)) {
      return { ok: false, reason: 'LOCKED_PATH', path };
    }
    delete this.files[path];
    this.touchedPaths.add(path);
    return { ok: true, path };
  }

  applyFileMap(fileMap = {}, opts = {}) {
    const rejected = [];
    const applied = [];
    for (const [path, content] of Object.entries(fileMap || {})) {
      const res = this.writeFile(path, content, opts);
      if (res.ok) applied.push(path);
      else rejected.push(path);
    }
    return { applied, rejected };
  }

  snapshot() {
    return cloneFiles(this.files);
  }

  changedPaths() {
    const allKeys = new Set([...Object.keys(this.baseFiles), ...Object.keys(this.files)]);
    const changed = [];
    for (const k of allKeys) {
      if (this.baseFiles[k] !== this.files[k]) changed.push(k);
    }
    return changed.sort();
  }

  rollback() {
    this.files = cloneFiles(this.baseFiles);
    this.status = 'rolled_back';
    return this.snapshot();
  }
}

export class CheckpointStore {
  constructor(storageAdapter) {
    this.adapter = assertStorageAdapter(storageAdapter);
  }

  async getCurrentGreen(projectId) {
    return this.adapter.getLatestGreenCheckpoint(projectId);
  }

  async listCheckpoints(projectId) {
    return this.adapter.listGreenCheckpoints(projectId);
  }

  async getCheckpoint(projectId, checkpointId) {
    return this.adapter.getGreenCheckpoint(projectId, checkpointId);
  }

  /**
   * Starts a new isolated candidate buffer seeded from the latest green checkpoint
   * (or explicit fallback files for brand-new projects).
   */
  async beginCandidate(projectId, { fallbackFiles = {}, lockedPaths = [] } = {}) {
    const latest = await this.getCurrentGreen(projectId);
    const seedFiles = latest?.files ? latest.files : fallbackFiles;
    return new CandidateWorkspace({
      projectId,
      baseCheckpointId: latest?.id || null,
      initialFiles: seedFiles,
      lockedPaths,
    });
  }

  /**
   * Atomically commits a verified green candidate workspace as the new current checkpoint.
   * Refuses to commit unless `gatePassed === true` and `verifyPassed === true`.
   */
  async commitGreen(
    candidate,
    {
      label = 'Green build',
      prompt = '',
      stackId = '',
      turnId = '',
      type = 'auto',
      gatePassed = false,
      verifyPassed = false,
      qaSummary = null,
      plan = null,
      modelMeta = null,
    } = {}
  ) {
    if (!(candidate instanceof CandidateWorkspace)) {
      throw new TypeError('commitGreen requires a CandidateWorkspace instance');
    }
    if (candidate.status !== 'open') {
      throw new Error(`Cannot commit candidate with status "${candidate.status}"`);
    }
    if (!gatePassed || !verifyPassed) {
      throw new Error('Refusing to commit checkpoint: both gatePassed and verifyPassed must be true');
    }

    const files = candidate.snapshot();
    const id = `cp-${Date.now().toString(36)}-${shortHash(`${candidate.projectId}:${Date.now()}:${Math.random()}`).slice(0, 6)}`;
    const checkpoint = {
      schemaVersion: 2,
      id,
      projectId: candidate.projectId,
      parentCheckpointId: candidate.baseCheckpointId,
      stackId: String(stackId || ''),
      turnId: String(turnId || ''),
      type: String(type || 'auto'),
      label: String(label || 'Green build').slice(0, 80),
      prompt: String(prompt || '').slice(0, 260),
      createdAt: Date.now(),
      fileCount: Object.keys(files).length,
      changedPaths: candidate.changedPaths(),
      contentHash: computeFileSetHash(files),
      files,
      gatePassed: true,
      verifyPassed: true,
      qaSummary: qaSummary || null,
      plan: plan || null,
      modelMeta: modelMeta || null,
    };

    await this.adapter.saveGreenCheckpoint(candidate.projectId, checkpoint);
    candidate.status = 'committed';
    return checkpoint;
  }

  /**
   * Explicitly restores an earlier green checkpoint by recording a new green checkpoint
   * pointing to the restored file tree (append-only checkpoint history).
   */
  async restoreCheckpoint(projectId, targetCheckpointId, { label = '' } = {}) {
    const target = await this.adapter.getGreenCheckpoint(projectId, targetCheckpointId);
    if (!target) {
      throw new Error(`Checkpoint not found: ${targetCheckpointId}`);
    }
    const candidate = new CandidateWorkspace({
      projectId,
      baseCheckpointId: target.id,
      initialFiles: target.files,
    });
    return this.commitGreen(candidate, {
      label: label || `Restored ${target.label}`,
      prompt: target.prompt || '',
      stackId: target.stackId || '',
      type: 'restore',
      gatePassed: true,
      verifyPassed: true,
      plan: target.plan || null,
    });
  }
}
