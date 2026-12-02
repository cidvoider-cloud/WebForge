/**
 * WebForge v2 Core — Deterministic Quality Gates Runner (R7)
 * Strictly stack-agnostic: zero framework, bundler, or package-manager references.
 *
 * Evaluates both static token discipline and live preview DOM snapshots:
 *   1. Runtime console / uncaught errors === 0
 *   2. Non-empty mounted render
 *   3. Library fidelity markers present in rendered DOM
 *   4. WCAG AA text contrast >= 4.5:1 (normal text) / >= 3.0:1 (large text, optional strict 4.5:1)
 *   5. No horizontal overflow at 375px mobile viewport
 *   6. Colors derived from design tokens only in unlocked user-authored files
 */

import { createNormalizedDiagnostic, SEVERITIES } from './types.mjs';
import { dedupeDiagnostics, extractCodeExcerpt, countErrorDiagnostics } from './diagnostics.mjs';

export const DEFAULT_MIN_CONTRAST_NORMAL = 4.5;
export const DEFAULT_MIN_CONTRAST_LARGE = 3.0;
export const MOBILE_VIEWPORT_WIDTH_PX = 375;
export const DEFAULT_OVERFLOW_TOLERANCE_PX = 1;

const HARDCODED_COLOR_RE = /(#[0-9a-fA-F]{3,8}\b|\brgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*[\d.]+)?\s*\)|\bhsla?\(\s*\d{1,3}\s*,\s*\d{1,3}%\s*,\s*\d{1,3}%(?:\s*,\s*[\d.]+)?\s*\))/g;

function isAuditableColorFile(filePath = '') {
  const lower = String(filePath || '').toLowerCase();
  return (
    lower.endsWith('.css') ||
    lower.endsWith('.scss') ||
    lower.endsWith('.less') ||
    lower.endsWith('.html') ||
    lower.endsWith('.js') ||
    lower.endsWith('.mjs') ||
    lower.endsWith('.ts') ||
    /\.[jt]s[x]$/.test(lower)
  );
}

/**
 * Parses a CSS color string (`#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb(...)`, `rgba(...)`, `transparent`)
 * into normalized `{ r, g, b, a }` channels (0-255 for RGB, 0-1 for alpha).
 */
export function parseCssColor(raw = '') {
  const input = String(raw || '').trim().toLowerCase();
  if (!input) return null;
  if (input === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };

  // Hex notation
  if (input.startsWith('#')) {
    const hex = input.slice(1);
    if (/^[0-9a-f]{3}$/.test(hex)) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: 1,
      };
    }
    if (/^[0-9a-f]{4}$/.test(hex)) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: parseInt(hex[3] + hex[3], 16) / 255,
      };
    }
    if (/^[0-9a-f]{6}$/.test(hex)) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: 1,
      };
    }
    if (/^[0-9a-f]{8}$/.test(hex)) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: parseInt(hex.slice(6, 8), 16) / 255,
      };
    }
    return null;
  }

  // rgb() / rgba() with comma or space+slash CSS Color 4 syntax
  const rgbMatch = input.match(
    /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/
  );
  if (rgbMatch) {
    const r = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[1]))));
    const g = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[2]))));
    const b = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[3]))));
    let a = 1;
    if (rgbMatch[4] !== undefined) {
      const rawA = rgbMatch[4];
      a = rawA.endsWith('%') ? parseFloat(rawA) / 100 : parseFloat(rawA);
      if (!Number.isFinite(a)) a = 1;
      a = Math.max(0, Math.min(1, a));
    }
    return { r, g, b, a };
  }

  return null;
}

/**
 * Alpha-composites foreground `fg` over opaque background `bg`.
 */
export function blendColorOver(fg, bg = { r: 255, g: 255, b: 255, a: 1 }) {
  if (!fg) return null;
  const alpha = Math.max(0, Math.min(1, fg.a ?? 1));
  if (alpha >= 0.999) {
    return { r: fg.r, g: fg.g, b: fg.b, a: 1 };
  }
  const base = bg || { r: 255, g: 255, b: 255, a: 1 };
  return {
    r: Math.round(fg.r * alpha + base.r * (1 - alpha)),
    g: Math.round(fg.g * alpha + base.g * (1 - alpha)),
    b: Math.round(fg.b * alpha + base.b * (1 - alpha)),
    a: 1,
  };
}

function relativeLuminance(rgb) {
  const channels = [rgb.r, rgb.g, rgb.b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/**
 * Computes WCAG 2.1 contrast ratio (1.00 - 21.00) between foreground and background CSS colors.
 */
export function computeContrastRatio(fgInput, bgInput) {
  const fgRaw = typeof fgInput === 'string' ? parseCssColor(fgInput) : fgInput;
  const bgRaw = typeof bgInput === 'string' ? parseCssColor(bgInput) : bgInput;
  if (!fgRaw || !bgRaw) return 0;

  const opaqueBg = bgRaw.a < 1 ? blendColorOver(bgRaw, { r: 255, g: 255, b: 255, a: 1 }) : bgRaw;
  const opaqueFg = blendColorOver(fgRaw, opaqueBg);
  if (!opaqueFg || !opaqueBg) return 0;

  const lA = relativeLuminance(opaqueFg);
  const lB = relativeLuminance(opaqueBg);
  const lighter = Math.max(lA, lB);
  const darker = Math.min(lA, lB);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function isLargeText(fontSizePx = 16, fontWeight = 400) {
  const size = Number(fontSizePx) || 0;
  const weight = Number(fontWeight) || (String(fontWeight).toLowerCase() === 'bold' ? 700 : 400);
  return size >= 24 || (size >= 18.66 && weight >= 700);
}

/**
 * Static audit checking that unlocked user-authored source/style files use design tokens
 * (`var(--...)`) rather than raw hardcoded hex/rgb/hsl colors.
 */
export function auditTokenOnlyColors(
  files = {},
  {
    lockedPaths = [],
    tokenDefinitionPaths = [],
    severity = SEVERITIES.ERROR,
    maxDiagnostics = 12,
  } = {}
) {
  const lockedSet = new Set(Array.isArray(lockedPaths) ? lockedPaths : []);
  const tokenDefSet = new Set(Array.isArray(tokenDefinitionPaths) ? tokenDefinitionPaths : []);
  const diagnostics = [];

  for (const [filePath, content] of Object.entries(files || {})) {
    if (typeof content !== 'string' || !content.trim()) continue;
    if (lockedSet.has(filePath) || tokenDefSet.has(filePath)) continue;
    if (!isAuditableColorFile(filePath)) continue;
    if (/(?:^|\/)(?:ui-tokens|tokens|theme-tokens)\.css$/i.test(filePath)) continue;

    const lines = content.replace(/\r\n/g, '\n').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const lineText = lines[i];
      const trimmed = lineText.trim();
      // Skip comments and CSS custom property declarations (`--token: #...;`)
      if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) continue;
      if (/^--[a-z0-9-_]+\s*:/i.test(trimmed)) continue;

      HARDCODED_COLOR_RE.lastIndex = 0;
      let match;
      while ((match = HARDCODED_COLOR_RE.exec(lineText)) !== null) {
        const token = match[1];
        // Ignore URL hash fragments (`href="#pricing"`, `#root`)
        if (token.startsWith('#')) {
          const before = lineText.slice(Math.max(0, match.index - 8), match.index);
          if (/(?:href|id|for|url\(|#)\s*=\s*['"]?$/i.test(before)) continue;
          if (!/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(token)) continue;
        }

        diagnostics.push(
          createNormalizedDiagnostic({
            file: filePath,
            line: i + 1,
            col: match.index + 1,
            code: 'QA_HARDCODED_COLOR',
            message: `Hardcoded color "${token}" found outside token definitions; use semantic CSS tokens instead`,
            severity,
            excerpt: extractCodeExcerpt(content, i + 1, match.index + 1, 2),
            source: 'qa',
          })
        );
        if (diagnostics.length >= maxDiagnostics) {
          return diagnostics;
        }
      }
    }
  }

  return diagnostics;
}

/**
 * Runs all deterministic R7 quality gates over a project + preview DOM snapshot.
 */
export function runQualityGates({
  files = {},
  expectedMarkers = [],
  lockedPaths = [],
  tokenDefinitionPaths = [],
  previewSnapshot = null,
  consoleDiagnostics = [],
  enforceTokenColors = true,
  tokenColorSeverity = SEVERITIES.ERROR,
  minContrastNormal = DEFAULT_MIN_CONTRAST_NORMAL,
  minContrastLarge = DEFAULT_MIN_CONTRAST_LARGE,
  strictNormalContrast = false,
  overflowTolerancePx = DEFAULT_OVERFLOW_TOLERANCE_PX,
} = {}) {
  const diagnostics = [];

  // 1. Runtime console / uncaught preview errors
  const runtimeErrors = (Array.isArray(consoleDiagnostics) ? consoleDiagnostics : []).filter(
    (d) => d && d.severity !== SEVERITIES.WARNING
  );
  for (const err of runtimeErrors) {
    diagnostics.push(
      createNormalizedDiagnostic({
        file: err.file || '<runtime>',
        line: err.line || 0,
        col: err.col || 0,
        code: err.code || 'QA_RUNTIME_CONSOLE_ERROR',
        message: err.message || 'Runtime console error detected in preview',
        severity: SEVERITIES.ERROR,
        excerpt: err.excerpt || '',
        source: 'qa',
      })
    );
  }

  // 2. Preview mount check
  const snap = previewSnapshot && typeof previewSnapshot === 'object' ? previewSnapshot : null;
  const mounted = snap ? Boolean(snap.mounted) : true;
  const textLength = snap ? Math.max(0, Number(snap.textLength || 0)) : 0;
  const mountPassed = snap ? mounted && textLength > 0 : true;
  if (snap && !mountPassed) {
    diagnostics.push(
      createNormalizedDiagnostic({
        file: '<preview>',
        line: 0,
        col: 0,
        code: 'QA_EMPTY_RENDER',
        message: 'Preview root mounted with no visible content',
        severity: SEVERITIES.ERROR,
        source: 'qa',
      })
    );
  }

  // 3. Library fidelity markers check
  const expected = Array.from(
    new Set((Array.isArray(expectedMarkers) ? expectedMarkers : []).filter((m) => typeof m === 'string' && m.trim()))
  );
  const renderedSet = new Set(
    Array.isArray(snap?.renderedMarkers)
      ? snap.renderedMarkers.map((m) => String(m || '').trim()).filter(Boolean)
      : []
  );
  const missingMarkers = snap
    ? expected.filter((m) => !renderedSet.has(m))
    : [];

  for (const missing of missingMarkers) {
    diagnostics.push(
      createNormalizedDiagnostic({
        file: '<preview>',
        line: 0,
        col: 0,
        code: 'QA_MISSING_LIBRARY_MARKER',
        message: `Expected library section marker "${missing}" was not rendered in the preview DOM`,
        severity: SEVERITIES.ERROR,
        source: 'qa',
      })
    );
  }

  // 4. WCAG AA contrast check (>= 4.5:1 normal, >= 3.0:1 large or strict 4.5:1)
  const samples = Array.isArray(snap?.contrastSamples) ? snap.contrastSamples : [];
  const contrastFailures = [];
  let worstRatio = null;

  for (const sample of samples) {
    if (!sample || typeof sample !== 'object') continue;
    const ratio = computeContrastRatio(sample.fg, sample.bg);
    if (!ratio) continue;
    if (worstRatio === null || ratio < worstRatio) {
      worstRatio = ratio;
    }
    const large = isLargeText(sample.fontSizePx, sample.fontWeight);
    const required = strictNormalContrast
      ? minContrastNormal
      : (large ? minContrastLarge : minContrastNormal);

    if (ratio < required) {
      contrastFailures.push({
        selector: sample.selector || '<element>',
        text: String(sample.text || '').slice(0, 60),
        fg: sample.fg,
        bg: sample.bg,
        ratio,
        required,
      });
    }
  }

  for (const fail of contrastFailures.slice(0, 8)) {
    diagnostics.push(
      createNormalizedDiagnostic({
        file: '<preview>',
        line: 0,
        col: 0,
        code: 'QA_CONTRAST_FAILURE',
        message: `Low text contrast ${fail.ratio}:1 (min ${fail.required}:1) on "${fail.selector}" ("${fail.text}") — fg ${fail.fg} on bg ${fail.bg}`,
        severity: SEVERITIES.ERROR,
        source: 'qa',
      })
    );
  }

  // 5. 375px mobile horizontal overflow check
  const mobile = snap?.mobileViewport && typeof snap.mobileViewport === 'object'
    ? snap.mobileViewport
    : null;
  let mobileOverflowPassed = true;
  let overflowPx = 0;
  if (mobile) {
    const clientW = Number(mobile.clientWidth || mobile.viewportWidth || MOBILE_VIEWPORT_WIDTH_PX);
    const scrollW = Number(mobile.scrollWidth || clientW);
    overflowPx = Math.max(0, Math.round(scrollW - clientW));
    if (overflowPx > overflowTolerancePx) {
      mobileOverflowPassed = false;
      const offender = mobile.offendingSelector ? ` (offender: ${mobile.offendingSelector})` : '';
      diagnostics.push(
        createNormalizedDiagnostic({
          file: '<preview>',
          line: 0,
          col: 0,
          code: 'QA_MOBILE_OVERFLOW',
          message: `Horizontal scroll detected at ${mobile.viewportWidth || MOBILE_VIEWPORT_WIDTH_PX}px mobile width: scrollWidth ${scrollW}px > clientWidth ${clientW}px (+${overflowPx}px)${offender}`,
          severity: SEVERITIES.ERROR,
          source: 'qa',
        })
      );
    }
  }

  // 6. Token-only color compliance check on unlocked user-authored files
  const tokenColorDiags = enforceTokenColors
    ? auditTokenOnlyColors(files, {
        lockedPaths,
        tokenDefinitionPaths,
        severity: tokenColorSeverity,
      })
    : [];
  diagnostics.push(...tokenColorDiags);

  const uniqueDiagnostics = dedupeDiagnostics(diagnostics);
  const errorCount = countErrorDiagnostics(uniqueDiagnostics);
  const warningCount = uniqueDiagnostics.length - errorCount;
  const passed = errorCount === 0;

  const checks = {
    runtimeConsole: {
      passed: runtimeErrors.length === 0,
      errorCount: runtimeErrors.length,
    },
    mounted: {
      passed: mountPassed,
      textLength,
    },
    libraryFidelity: {
      passed: missingMarkers.length === 0,
      expectedCount: expected.length,
      presentCount: expected.length - missingMarkers.length,
      missingMarkers,
    },
    contrast: {
      passed: contrastFailures.length === 0,
      sampledCount: samples.length,
      worstRatio,
      failureCount: contrastFailures.length,
      failures: contrastFailures.slice(0, 8),
    },
    mobileOverflow375: {
      passed: mobileOverflowPassed,
      viewportWidth: mobile?.viewportWidth || MOBILE_VIEWPORT_WIDTH_PX,
      scrollWidth: mobile?.scrollWidth ?? null,
      clientWidth: mobile?.clientWidth ?? null,
      overflowPx,
    },
    tokenColors: {
      passed: tokenColorDiags.filter((d) => d.severity !== SEVERITIES.WARNING).length === 0,
      violationCount: tokenColorDiags.length,
    },
  };

  const summary = passed
    ? `QA passed (${samples.length} contrast samples, ${checks.libraryFidelity.presentCount}/${expected.length} markers, 0 overflow at 375px, 0 runtime errors).`
    : `QA failed with ${errorCount} error(s) and ${warningCount} warning(s).`;

  return {
    passed,
    errorCount,
    warningCount,
    checks,
    diagnostics: uniqueDiagnostics,
    summary,
  };
}

/**
 * Stack-agnostic orchestrator that collects a live QA snapshot from `profile.preview`
 * (when available) and executes `runQualityGates()`.
 */
export async function evaluateProjectQuality({
  profile,
  files = {},
  expectedMarkers = [],
  lockedPaths = [],
  previewSnapshot = null,
  qaOptions = {},
} = {}) {
  const consoleDiagnostics =
    typeof profile?.preview?.captureConsoleErrors === 'function'
      ? profile.preview.captureConsoleErrors()
      : [];

  let snapshot = previewSnapshot;
  if (!snapshot && typeof profile?.preview?.collectQaSnapshot === 'function') {
    snapshot = await profile.preview.collectQaSnapshot(qaOptions);
  }

  const tokenDefinitionPaths = Array.isArray(profile?.qa?.tokenDefinitionPaths)
    ? profile.qa.tokenDefinitionPaths
    : [];

  return runQualityGates({
    files,
    expectedMarkers,
    lockedPaths,
    tokenDefinitionPaths,
    previewSnapshot: snapshot,
    consoleDiagnostics,
    ...qaOptions,
  });
}
