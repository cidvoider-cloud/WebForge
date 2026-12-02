/**
 * WebForge v2 Storage — IndexedDB Fallback Adapter (Static Hosting Mode)
 * Implements the exact StorageAdapter contract using IndexedDB when `tools/serve.mjs`
 * is not available.
 */

import { isValidId } from '../core/types.mjs';
import { MAX_REASONING_BLOB_CHARS } from '../core/session-log.mjs';
import { shortHash } from '../core/diagnostics.mjs';

const DB_NAME = 'webforge_v2';
const DB_VERSION = 1;

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB request failed'));
  });
}

function sanitizeHint(hint = 'blob') {
  const cleaned = String(hint || 'blob')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'blob';
}

export class IndexedDbStorageAdapter {
  constructor({ dbName = DB_NAME, indexedDBImpl = null } = {}) {
    this.kind = 'indexeddb';
    this.dbName = dbName;
    this._idb = indexedDBImpl || (typeof indexedDB !== 'undefined' ? indexedDB : null);
    this._dbPromise = null;
  }

  _openDb() {
    if (this._dbPromise) return this._dbPromise;
    if (!this._idb) {
      return Promise.reject(new Error('IndexedDB is not available in this environment'));
    }
    this._dbPromise = new Promise((resolve, reject) => {
      const openReq = this._idb.open(this.dbName, DB_VERSION);
      openReq.onupgradeneeded = () => {
        const db = openReq.result;
        if (!db.objectStoreNames.contains('projects')) {
          db.createObjectStore('projects', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('logs')) {
          const store = db.createObjectStore('logs', { keyPath: 'key' });
          store.createIndex('byProject', 'projectId', { unique: false });
        }
        if (!db.objectStoreNames.contains('checkpoints')) {
          const store = db.createObjectStore('checkpoints', { keyPath: 'key' });
          store.createIndex('byProject', 'projectId', { unique: false });
        }
        if (!db.objectStoreNames.contains('blobs')) {
          db.createObjectStore('blobs', { keyPath: 'key' });
        }
      };
      openReq.onsuccess = () => resolve(openReq.result);
      openReq.onerror = () => reject(openReq.error || new Error('Failed to open IndexedDB'));
    });
    return this._dbPromise;
  }

  async _withStore(storeName, mode, fn) {
    const db = await this._openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      let result;
      Promise.resolve(fn(store))
        .then((val) => {
          result = val;
        })
        .catch(reject);
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || new Error(`IndexedDB transaction failed on ${storeName}`));
      tx.onabort = () => reject(tx.error || new Error(`IndexedDB transaction aborted on ${storeName}`));
    });
  }

  async appendLogEvent(projectId, event) {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    const seq = Number(event?.seq || 0);
    const padded = String(seq).padStart(10, '0');
    const key = `${projectId}::${padded}::${Date.now()}`;
    await this._withStore('logs', 'readwrite', (store) =>
      reqToPromise(store.put({ key, projectId, seq, event }))
    );
    return event;
  }

  async readLogEvents(projectId, { afterSeq = 0, limit = 0 } = {}) {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    const rows = await this._withStore('logs', 'readonly', (store) => {
      const idx = store.index('byProject');
      return reqToPromise(idx.getAll(projectId));
    });
    const minSeq = Math.max(0, Number(afterSeq) || 0);
    const events = (rows || [])
      .map((r) => r.event)
      .filter((ev) => !minSeq || Number(ev?.seq || 0) > minSeq)
      .sort((a, b) => Number(a?.seq || 0) - Number(b?.seq || 0));
    const maxItems = Math.max(0, Number(limit) || 0);
    return maxItems > 0 ? events.slice(-maxItems) : events;
  }

  async putReasoningBlob(projectId, blobKeyHint, text = '') {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    const str = String(text ?? '');
    const truncated = str.length > MAX_REASONING_BLOB_CHARS;
    const storedText = truncated ? str.slice(0, MAX_REASONING_BLOB_CHARS) : str;
    const blobId = `${sanitizeHint(blobKeyHint)}-${Date.now().toString(36)}-${shortHash(storedText)}`.slice(0, 80);
    const key = `${projectId}::${blobId}`;
    await this._withStore('blobs', 'readwrite', (store) =>
      reqToPromise(store.put({ key, projectId, blobId, text: storedText, createdAt: Date.now() }))
    );
    return { blobId, chars: str.length, storedChars: storedText.length, truncated };
  }

  async getReasoningBlob(projectId, blobId) {
    if (!isValidId(projectId) || !isValidId(blobId)) throw new Error('Invalid id');
    const key = `${projectId}::${blobId}`;
    const row = await this._withStore('blobs', 'readonly', (store) => reqToPromise(store.get(key)));
    return row ? row.text : null;
  }

  async saveGreenCheckpoint(projectId, checkpoint) {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    if (!checkpoint || !isValidId(String(checkpoint.id || ''))) {
      throw new Error('Invalid checkpointId');
    }
    if (!checkpoint.gatePassed || !checkpoint.verifyPassed) {
      throw new Error('Refusing to persist unverified checkpoint');
    }
    const key = `${projectId}::${checkpoint.id}`;
    await this._withStore('checkpoints', 'readwrite', (store) =>
      reqToPromise(
        store.put({
          key,
          projectId,
          id: checkpoint.id,
          createdAt: Number(checkpoint.createdAt || Date.now()),
          checkpoint,
        })
      )
    );
    return checkpoint;
  }

  async listGreenCheckpoints(projectId) {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    const rows = await this._withStore('checkpoints', 'readonly', (store) => {
      const idx = store.index('byProject');
      return reqToPromise(idx.getAll(projectId));
    });
    return (rows || [])
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .map((r) => {
        const cp = r.checkpoint || {};
        return {
          id: cp.id,
          projectId,
          parentCheckpointId: cp.parentCheckpointId || null,
          stackId: cp.stackId || '',
          turnId: cp.turnId || '',
          type: cp.type || 'auto',
          label: cp.label || 'Green build',
          prompt: cp.prompt || '',
          createdAt: Number(cp.createdAt || r.createdAt || 0),
          fileCount: Number(cp.fileCount || Object.keys(cp.files || {}).length),
          changedPaths: Array.isArray(cp.changedPaths) ? cp.changedPaths : [],
          contentHash: cp.contentHash || '',
          gatePassed: true,
          verifyPassed: true,
          qaSummary: cp.qaSummary || null,
        };
      });
  }

  async getGreenCheckpoint(projectId, checkpointId) {
    if (!isValidId(projectId) || !isValidId(checkpointId)) throw new Error('Invalid id');
    const key = `${projectId}::${checkpointId}`;
    const row = await this._withStore('checkpoints', 'readonly', (store) => reqToPromise(store.get(key)));
    return row ? row.checkpoint : null;
  }

  async getLatestGreenCheckpoint(projectId) {
    const list = await this.listGreenCheckpoints(projectId);
    if (!list.length) return null;
    return this.getGreenCheckpoint(projectId, list[0].id);
  }

  async saveProjectMeta(projectId, meta = {}) {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    const existing = await this._withStore('projects', 'readonly', (store) =>
      reqToPromise(store.get(projectId))
    );
    const merged = {
      ...(existing || {}),
      ...(meta && typeof meta === 'object' ? meta : {}),
      id: projectId,
      updatedAt: Date.now(),
    };
    if (!merged.createdAt) merged.createdAt = merged.updatedAt;
    await this._withStore('projects', 'readwrite', (store) => reqToPromise(store.put(merged)));
    return merged;
  }

  async listProjects() {
    const rows = await this._withStore('projects', 'readonly', (store) => reqToPromise(store.getAll()));
    return (rows || []).sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
  }
}
