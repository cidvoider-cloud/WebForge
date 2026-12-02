/**
 * WebForge v2 — Server-Side Native esbuild Compilation Handler
 *
 * Mounted at `POST /api/v2/compile/esbuild` inside `tools/serve.mjs`.
 * Strictly in-memory `esbuild.transform()` ONLY — never touches host filesystem.
 */

import * as esbuild from 'esbuild';
import {
  compileFilesWithEngine,
  ESBUILD_PINNED_VERSION,
} from './compiler.mjs';

export const MAX_COMPILE_FILES = 120;
export const MAX_COMPILE_TOTAL_CHARS = 4 * 1024 * 1024;

export function validateCompileRequestBody(body) {
  if (!body || typeof body !== 'object' || !body.files || typeof body.files !== 'object' || Array.isArray(body.files)) {
    const err = new Error('Compile request requires a "files" object map');
    err.statusCode = 400;
    throw err;
  }

  const entries = Object.entries(body.files);
  if (entries.length > MAX_COMPILE_FILES) {
    const err = new Error(`Too many files in compile request (max ${MAX_COMPILE_FILES})`);
    err.statusCode = 413;
    throw err;
  }

  const cleanFiles = {};
  let totalChars = 0;

  for (const [rawPath, content] of entries) {
    if (typeof rawPath !== 'string' || !rawPath.trim() || rawPath.length > 260 || rawPath.includes('\0')) {
      const err = new Error('Invalid file path in compile request');
      err.statusCode = 400;
      throw err;
    }
    if (typeof content !== 'string') {
      const err = new Error(`File content for "${rawPath}" must be a string`);
      err.statusCode = 400;
      throw err;
    }
    totalChars += content.length;
    if (totalChars > MAX_COMPILE_TOTAL_CHARS) {
      const err = new Error('Total source size exceeds compile limit');
      err.statusCode = 413;
      throw err;
    }
    cleanFiles[rawPath] = content;
  }

  return cleanFiles;
}

export async function handleServerEsbuildCompile(body) {
  const cleanFiles = validateCompileRequestBody(body);
  const result = await compileFilesWithEngine(esbuild, cleanFiles, {
    engineKind: 'server-native-esbuild',
  });
  return {
    ...result,
    esbuildVersion: esbuild.version || ESBUILD_PINNED_VERSION,
  };
}
