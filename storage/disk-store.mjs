/**
 * WebForge v2 Storage — Disk-First Node Persistence Store (.webforge-data/)
 *
 * Layout:
 *   <dataDir>/
 *     projects/<projectId>/
 *       meta.json
 *       session.jsonl
 *       checkpoints/
 *         index.json
 *         <checkpointId>.json
 *       blobs/
 *         <blobId>.txt
 *     meta/<key>.json
 *
 * Security & Reliability:
 *  - Every identifier (projectId, checkpointId, blobId, metaKey) is strictly validated
 *    against /^[A-Za-z0-9_-]{1,80}$/ before touching the filesystem.
 *  - Every resolved path is asserted to remain strictly inside `dataDir`.
 *  - JSON writes are atomic (write temp file + fs.renameSync).
 *  - Reasoning blobs are capped at MAX_REASONING_BLOB_CHARS (128 KB).
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { isValidId } from '../core/types.mjs';
import { MAX_REASONING_BLOB_CHARS } from '../core/session-log.mjs';

export const DEFAULT_DATA_DIR_NAME = '.webforge-data';

function assertSafeId(value, label = 'id') {
  if (!isValidId(value)) {
    const err = new Error(`Invalid ${label}: must match /^[A-Za-z0-9_-]{1,80}$/`);
    err.code = 'INVALID_ID';
    err.statusCode = 400;
    throw err;
  }
  return value;
}

function sanitizeBlobHint(hint = 'blob') {
  const cleaned = String(hint || 'blob')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'blob';
}

function writeFileAtomic(filePath, content) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export class DiskStorageStore {
  constructor({ dataDir } = {}) {
    if (!dataDir || typeof dataDir !== 'string') {
      throw new TypeError('DiskStorageStore requires a non-empty dataDir path');
    }
    this.dataDir = path.resolve(dataDir);
    fs.mkdirSync(this.dataDir, { recursive: true });
  }

  _resolveInside(...segments) {
    const resolved = path.resolve(this.dataDir, ...segments);
    if (resolved !== this.dataDir && !resolved.startsWith(this.dataDir + path.sep)) {
      const err = new Error('Path escapes storage root');
      err.code = 'PATH_TRAVERSAL';
      err.statusCode = 400;
      throw err;
    }
    return resolved;
  }

  _projectDir(projectId) {
    assertSafeId(projectId, 'projectId');
    return this._resolveInside('projects', projectId);
  }

  _sessionLogPath(projectId) {
    return this._resolveInside('projects', assertSafeId(projectId, 'projectId'), 'session.jsonl');
  }

  _checkpointsDir(projectId) {
    return this._resolveInside('projects', assertSafeId(projectId, 'projectId'), 'checkpoints');
  }

  _checkpointIndexPath(projectId) {
    return this._resolveInside('projects', assertSafeId(projectId, 'projectId'), 'checkpoints', 'index.json');
  }

  _checkpointFilePath(projectId, checkpointId) {
    return this._resolveInside(
      'projects',
      assertSafeId(projectId, 'projectId'),
      'checkpoints',
      `${assertSafeId(checkpointId, 'checkpointId')}.json`
    );
  }

  _blobFilePath(projectId, blobId) {
    return this._resolveInside(
      'projects',
      assertSafeId(projectId, 'projectId'),
      'blobs',
      `${assertSafeId(blobId, 'blobId')}.txt`
    );
  }

  _projectMetaPath(projectId) {
    return this._resolveInside('projects', assertSafeId(projectId, 'projectId'), 'meta.json');
  }

  _globalMetaPath(key) {
    return this._resolveInside('meta', `${assertSafeId(key, 'metaKey')}.json`);
  }

  async appendLogEvent(projectId, event) {
    const logPath = this._sessionLogPath(projectId);
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    const record = event && typeof event === 'object' ? event : { value: event };
    const line = JSON.stringify(record) + '\n';
    fs.appendFileSync(logPath, line, 'utf8');
    return record;
  }

  async readLogEvents(projectId, { afterSeq = 0, limit = 0 } = {}) {
    const logPath = this._sessionLogPath(projectId);
    if (!fs.existsSync(logPath)) return [];
    const raw = fs.readFileSync(logPath, 'utf8');
    const lines = raw.split(/\r?\n/).filter(Boolean);
    const minSeq = Math.max(0, Number(afterSeq) || 0);
    const events = [];
    for (const line of lines) {
      try {
        const parsed = JSON.parse(line);
        if (minSeq > 0 && Number(parsed?.seq || 0) <= minSeq) continue;
        events.push(parsed);
      } catch {
        // Skip any partially flushed trailing line safely
      }
    }
    const maxItems = Math.max(0, Number(limit) || 0);
    return maxItems > 0 ? events.slice(-maxItems) : events;
  }

  async putReasoningBlob(projectId, blobKeyHint, text = '') {
    assertSafeId(projectId, 'projectId');
    const str = String(text ?? '');
    const truncated = str.length > MAX_REASONING_BLOB_CHARS;
    const storedText = truncated ? str.slice(0, MAX_REASONING_BLOB_CHARS) : str;
    const hash = crypto.createHash('sha256').update(storedText).digest('hex').slice(0, 10);
    const baseHint = sanitizeBlobHint(blobKeyHint);
    const blobId = `${baseHint}-${Date.now().toString(36)}-${hash}`.slice(0, 80);
    assertSafeId(blobId, 'blobId');
    const blobPath = this._blobFilePath(projectId, blobId);
    writeFileAtomic(blobPath, storedText);
    return {
      blobId,
      chars: str.length,
      storedChars: storedText.length,
      truncated,
    };
  }

  async getReasoningBlob(projectId, blobId) {
    const blobPath = this._blobFilePath(projectId, blobId);
    if (!fs.existsSync(blobPath)) return null;
    return fs.readFileSync(blobPath, 'utf8');
  }

  async saveGreenCheckpoint(projectId, checkpoint) {
    assertSafeId(projectId, 'projectId');
    if (!checkpoint || typeof checkpoint !== 'object') {
      const err = new Error('Checkpoint must be an object');
      err.statusCode = 400;
      throw err;
    }
    const checkpointId = assertSafeId(String(checkpoint.id || ''), 'checkpointId');
    if (!checkpoint.gatePassed || !checkpoint.verifyPassed) {
      const err = new Error('Refusing to persist unverified checkpoint');
      err.statusCode = 400;
      throw err;
    }

    const cpPath = this._checkpointFilePath(projectId, checkpointId);
    writeFileAtomic(cpPath, JSON.stringify(checkpoint, null, 2));

    const indexPath = this._checkpointIndexPath(projectId);
    const existingIndex = readJsonSafe(indexPath, []);
    const list = Array.isArray(existingIndex) ? existingIndex.filter((item) => item?.id !== checkpointId) : [];
    const summary = {
      id: checkpointId,
      projectId,
      parentCheckpointId: checkpoint.parentCheckpointId || null,
      stackId: checkpoint.stackId || '',
      turnId: checkpoint.turnId || '',
      type: checkpoint.type || 'auto',
      label: checkpoint.label || 'Green build',
      prompt: checkpoint.prompt || '',
      createdAt: Number(checkpoint.createdAt || Date.now()),
      fileCount: Number(checkpoint.fileCount || Object.keys(checkpoint.files || {}).length),
      changedPaths: Array.isArray(checkpoint.changedPaths) ? checkpoint.changedPaths : [],
      contentHash: checkpoint.contentHash || '',
      gatePassed: true,
      verifyPassed: true,
      qaSummary: checkpoint.qaSummary || null,
    };
    list.unshift(summary);
    writeFileAtomic(indexPath, JSON.stringify(list, null, 2));
    return checkpoint;
  }

  async listGreenCheckpoints(projectId) {
    const indexPath = this._checkpointIndexPath(projectId);
    const list = readJsonSafe(indexPath, []);
    return Array.isArray(list) ? list : [];
  }

  async getGreenCheckpoint(projectId, checkpointId) {
    const cpPath = this._checkpointFilePath(projectId, checkpointId);
    return readJsonSafe(cpPath, null);
  }

  async getLatestGreenCheckpoint(projectId) {
    const list = await this.listGreenCheckpoints(projectId);
    if (!list.length) return null;
    const latestId = list[0]?.id;
    if (!latestId || !isValidId(latestId)) return null;
    return this.getGreenCheckpoint(projectId, latestId);
  }

  async saveProjectMeta(projectId, meta = {}) {
    assertSafeId(projectId, 'projectId');
    const metaPath = this._projectMetaPath(projectId);
    const prev = readJsonSafe(metaPath, {}) || {};
    const merged = {
      ...prev,
      ...(meta && typeof meta === 'object' ? meta : {}),
      id: projectId,
      updatedAt: Date.now(),
    };
    if (!merged.createdAt) merged.createdAt = merged.updatedAt;
    writeFileAtomic(metaPath, JSON.stringify(merged, null, 2));
    return merged;
  }

  async getProjectMeta(projectId) {
    const metaPath = this._projectMetaPath(projectId);
    return readJsonSafe(metaPath, null);
  }

  async listProjects() {
    const projectsRoot = this._resolveInside('projects');
    if (!fs.existsSync(projectsRoot)) return [];
    const entries = fs.readdirSync(projectsRoot, { withFileTypes: true });
    const projects = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !isValidId(entry.name)) continue;
      const meta = readJsonSafe(this._projectMetaPath(entry.name), null);
      if (meta) {
        projects.push(meta);
      } else {
        projects.push({ id: entry.name, name: entry.name, updatedAt: 0 });
      }
    }
    projects.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
    return projects;
  }

  async getMeta(key) {
    return readJsonSafe(this._globalMetaPath(key), null);
  }

  async setMeta(key, value) {
    const target = this._globalMetaPath(key);
    writeFileAtomic(target, JSON.stringify({ key, value, updatedAt: Date.now() }, null, 2));
    return value;
  }
}

export function createDiskStorageStore(rootDir, { dataDirName = DEFAULT_DATA_DIR_NAME } = {}) {
  const dataDir = path.resolve(rootDir, dataDirName);
  return new DiskStorageStore({ dataDir });
}
