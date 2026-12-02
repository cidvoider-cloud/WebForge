/**
 * WebForge v2 Storage — Adapter Factory & In-Memory Reference Implementation
 * Core modules only interact with objects validated by `assertStorageAdapter()`.
 */

import { assertStorageAdapter, isValidId } from '../core/types.mjs';
import { MAX_REASONING_BLOB_CHARS } from '../core/session-log.mjs';
import { shortHash } from '../core/diagnostics.mjs';
import { DiskHttpStorageAdapter } from './disk-adapter.mjs';
import { IndexedDbStorageAdapter } from './indexeddb-adapter.mjs';

function sanitizeHint(hint = 'blob') {
  const cleaned = String(hint || 'blob')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'blob';
}

export class MemoryStorageAdapter {
  constructor() {
    this.kind = 'memory';
    this._logs = new Map(); // projectId -> event[]
    this._blobs = new Map(); // `${projectId}::${blobId}` -> text
    this._checkpoints = new Map(); // projectId -> checkpoint[] (newest first)
    this._projects = new Map(); // projectId -> meta
  }

  async appendLogEvent(projectId, event) {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    if (!this._logs.has(projectId)) this._logs.set(projectId, []);
    const copy = structuredClone(event);
    this._logs.get(projectId).push(copy);
    return copy;
  }

  async readLogEvents(projectId, { afterSeq = 0, limit = 0 } = {}) {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    const list = this._logs.get(projectId) || [];
    const minSeq = Math.max(0, Number(afterSeq) || 0);
    const filtered = minSeq > 0 ? list.filter((e) => Number(e?.seq || 0) > minSeq) : list.slice();
    const maxItems = Math.max(0, Number(limit) || 0);
    return structuredClone(maxItems > 0 ? filtered.slice(-maxItems) : filtered);
  }

  async putReasoningBlob(projectId, blobKeyHint, text = '') {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    const str = String(text ?? '');
    const truncated = str.length > MAX_REASONING_BLOB_CHARS;
    const storedText = truncated ? str.slice(0, MAX_REASONING_BLOB_CHARS) : str;
    const blobId = `${sanitizeHint(blobKeyHint)}-${Date.now().toString(36)}-${shortHash(storedText)}`.slice(0, 80);
    this._blobs.set(`${projectId}::${blobId}`, storedText);
    return { blobId, chars: str.length, storedChars: storedText.length, truncated };
  }

  async getReasoningBlob(projectId, blobId) {
    if (!isValidId(projectId) || !isValidId(blobId)) throw new Error('Invalid id');
    const key = `${projectId}::${blobId}`;
    return this._blobs.has(key) ? this._blobs.get(key) : null;
  }

  async saveGreenCheckpoint(projectId, checkpoint) {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    if (!checkpoint || !isValidId(String(checkpoint.id || ''))) throw new Error('Invalid checkpointId');
    if (!checkpoint.gatePassed || !checkpoint.verifyPassed) {
      throw new Error('Refusing to persist unverified checkpoint');
    }
    const list = this._checkpoints.get(projectId) || [];
    const filtered = list.filter((c) => c.id !== checkpoint.id);
    const copy = structuredClone(checkpoint);
    filtered.unshift(copy);
    this._checkpoints.set(projectId, filtered);
    return copy;
  }

  async listGreenCheckpoints(projectId) {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    const list = this._checkpoints.get(projectId) || [];
    return list.map((cp) => ({
      id: cp.id,
      projectId,
      parentCheckpointId: cp.parentCheckpointId || null,
      stackId: cp.stackId || '',
      turnId: cp.turnId || '',
      type: cp.type || 'auto',
      label: cp.label || 'Green build',
      prompt: cp.prompt || '',
      createdAt: Number(cp.createdAt || 0),
      fileCount: Number(cp.fileCount || Object.keys(cp.files || {}).length),
      changedPaths: Array.isArray(cp.changedPaths) ? cp.changedPaths : [],
      contentHash: cp.contentHash || '',
      gatePassed: true,
      verifyPassed: true,
      qaSummary: cp.qaSummary || null,
    }));
  }

  async getGreenCheckpoint(projectId, checkpointId) {
    if (!isValidId(projectId) || !isValidId(checkpointId)) throw new Error('Invalid id');
    const list = this._checkpoints.get(projectId) || [];
    const found = list.find((c) => c.id === checkpointId);
    return found ? structuredClone(found) : null;
  }

  async getLatestGreenCheckpoint(projectId) {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    const list = this._checkpoints.get(projectId) || [];
    return list.length ? structuredClone(list[0]) : null;
  }

  async saveProjectMeta(projectId, meta = {}) {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    const prev = this._projects.get(projectId) || {};
    const merged = {
      ...prev,
      ...(meta && typeof meta === 'object' ? meta : {}),
      id: projectId,
      updatedAt: Date.now(),
    };
    if (!merged.createdAt) merged.createdAt = merged.updatedAt;
    this._projects.set(projectId, merged);
    return structuredClone(merged);
  }

  async listProjects() {
    return Array.from(this._projects.values())
      .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0))
      .map((p) => structuredClone(p));
  }
}

/**
 * Selects disk-first storage when the local Node server is reachable,
 * falling back to IndexedDB in static browser mode (or MemoryStorageAdapter in tests).
 */
export async function createStorageAdapter({
  preferDisk = true,
  apiBase = '/api/v2/storage',
  fetchImpl = null,
  indexedDBImpl = null,
} = {}) {
  const fetcher = fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);

  if (preferDisk && fetcher) {
    const disk = new DiskHttpStorageAdapter({ apiBase, fetchImpl: fetcher });
    try {
      const health = await disk.health();
      if (health && health.ok) {
        return assertStorageAdapter(disk);
      }
    } catch {
      // Server unreachable (static hosting) -> fall through to IndexedDB
    }
  }

  const idb = indexedDBImpl || (typeof indexedDB !== 'undefined' ? indexedDB : null);
  if (idb) {
    return assertStorageAdapter(new IndexedDbStorageAdapter({ indexedDBImpl: idb }));
  }

  return assertStorageAdapter(new MemoryStorageAdapter());
}
