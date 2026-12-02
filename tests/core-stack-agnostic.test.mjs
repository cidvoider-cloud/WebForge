import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORBIDDEN_CORE_TERMS, scanCoreDirectory } from '../tools/check-core-stack-agnostic.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const realCoreDir = path.resolve(__dirname, '..', 'core');

test('CI guard passes with zero violations on actual /core/ directory', () => {
  const result = scanCoreDirectory(realCoreDir);
  assert.equal(result.ok, true, `Unexpected violations: ${JSON.stringify(result.violations)}`);
  assert.ok(result.filesScanned >= 6, `Expected at least 6 core files, got ${result.filesScanned}`);
  assert.equal(result.violations.length, 0);
});

test('CI guard detects forbidden framework, bundler, and runtime terms in synthetic core files', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-core-guard-'));
  try {
    fs.writeFileSync(
      path.join(tmpDir, 'bad-file.mjs'),
      [
        'export const note = "clean line";',
        'export const a = "Uses React and Tailwind";',
        'export const b = "Compiles with esbuild or Babel";',
        'export const c = "Runs on Bun via npm";',
      ].join('\n'),
      'utf8'
    );

    const result = scanCoreDirectory(tmpDir);
    assert.equal(result.ok, false);
    const terms = new Set(result.violations.map((v) => v.term));
    assert.ok(terms.has('react'));
    assert.ok(terms.has('tailwind'));
    assert.ok(terms.has('esbuild'));
    assert.ok(terms.has('babel'));
    assert.ok(terms.has('bun'));
    assert.ok(terms.has('npm'));
    assert.ok(FORBIDDEN_CORE_TERMS.includes('vite'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
