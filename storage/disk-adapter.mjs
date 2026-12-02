/**
 * WebForge v2 Storage — Disk HTTP Storage Adapter
 * Browser client talking to `/api/v2/storage/*` mounted in `tools/serve.mjs`.
 */

import { isValidId } from '../core/types.mjs';

export class DiskHttpStorageAdapter {
  constructor({ apiBase = '/api/v2/storage', fetchImpl = null } = {}) {
    this.kind = 'disk-http';
    this.apiBase = String(apiBase || '/api/v2/storage').replace(/\/+$/, '');
    this._fetch = fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  }

  async _request(pathname, { method = 'GET', body = undefined } = {}) {
    if (!this._fetch) {
      throw new Error('DiskHttpStorageAdapter requires a fetch implementation');
    }
    const res = await this._fetch(`${this.apiBase}${pathname}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = {};
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = { error: text };
      }
    }
    if (!res.ok) {
      const err = new Error(json?.error || `Storage API HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return json;
  }

  async health() {
    return this._request('/health');
  }

  async appendLogEvent(projectId, event) {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    const data = await this._request('/logs', {
      method: 'POST',
      body: { projectId, event },
    });
    return data.event;
  }

  async readLogEvents(projectId, { afterSeq = 0, limit = 0 } = {}) {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    const qs = new URLSearchParams({ projectId });
    if (afterSeq) qs.set('afterSeq', String(afterSeq));
    if (limit) qs.set('limit', String(limit));
    const data = await this._request(`/logs?${qs.toString()}`);
    return Array.isArray(data.events) ? data.events : [];
  }

  async putReasoningBlob(projectId, blobKeyHint, text) {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    return this._request('/blobs', {
      method: 'POST',
      body: { projectId, blobKeyHint, text: String(text ?? '') },
    });
  }

  async getReasoningBlob(projectId, blobId) {
    if (!isValidId(projectId) || !isValidId(blobId)) throw new Error('Invalid id');
    const qs = new URLSearchParams({ projectId, blobId });
    try {
      const data = await this._request(`/blobs?${qs.toString()}`);
      return typeof data.text === 'string' ? data.text : null;
    } catch (err) {
      if (err?.status === 404) return null;
      throw err;
    }
  }

  async saveGreenCheckpoint(projectId, checkpoint) {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    const data = await this._request('/checkpoints', {
      method: 'POST',
      body: { projectId, checkpoint },
    });
    return data.checkpoint;
  }

  async listGreenCheckpoints(projectId) {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    const qs = new URLSearchParams({ projectId });
    const data = await this._request(`/checkpoints?${qs.toString()}`);
    return Array.isArray(data.checkpoints) ? data.checkpoints : [];
  }

  async getGreenCheckpoint(projectId, checkpointId) {
    if (!isValidId(projectId) || !isValidId(checkpointId)) throw new Error('Invalid id');
    const qs = new URLSearchParams({ projectId, checkpointId });
    try {
      const data = await this._request(`/checkpoints?${qs.toString()}`);
      return data.checkpoint || null;
    } catch (err) {
      if (err?.status === 404) return null;
      throw err;
    }
  }

  async getLatestGreenCheckpoint(projectId) {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    const qs = new URLSearchParams({ projectId });
    const data = await this._request(`/checkpoints/latest?${qs.toString()}`);
    return data.checkpoint || null;
  }

  async saveProjectMeta(projectId, meta = {}) {
    if (!isValidId(projectId)) throw new Error('Invalid projectId');
    const data = await this._request('/projects', {
      method: 'POST',
      body: { projectId, meta },
    });
    return data.project;
  }

  async listProjects() {
    const data = await this._request('/projects');
    return Array.isArray(data.projects) ? data.projects : [];
  }
}
