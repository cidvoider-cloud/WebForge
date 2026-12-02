/**
 * WebForge v2 — React Sandbox WCAG AA Verified Theme Presets
 *
 * Every preset guarantees >= 4.5:1 contrast ratio on:
 *   - text on bg
 *   - text on surface
 *   - textMuted on surface
 *   - accentFg on accent
 * Eliminates white-on-white / unreadable contrast regressions at assembly time.
 */

export const REACT_THEME_PRESETS = Object.freeze([
  Object.freeze({
    id: 'obsidian-emerald',
    label: 'Obsidian Emerald',
    tone: 'dark',
    tokens: Object.freeze({
      bg: '#09090b',
      surface: '#111318',
      surfaceElevated: '#181b22',
      border: '#272b36',
      text: '#f4f4f5',
      textMuted: '#a1a8b8',
      accent: '#10b981',
      accentFg: '#04120d',
      radius: '0.75rem',
      fontSans: 'Inter, ui-sans-serif, system-ui, -apple-system, sans-serif',
    }),
  }),
  Object.freeze({
    id: 'slate-indigo',
    label: 'Slate Indigo',
    tone: 'dark',
    tokens: Object.freeze({
      bg: '#0b1120',
      surface: '#111c33',
      surfaceElevated: '#172542',
      border: '#243556',
      text: '#f1f5f9',
      textMuted: '#a5b4cf',
      accent: '#818cf8',
      accentFg: '#0a0f24',
      radius: '0.75rem',
      fontSans: 'Inter, ui-sans-serif, system-ui, -apple-system, sans-serif',
    }),
  }),
  Object.freeze({
    id: 'carbon-amber',
    label: 'Carbon Amber',
    tone: 'dark',
    tokens: Object.freeze({
      bg: '#0c0a09',
      surface: '#171412',
      surfaceElevated: '#211d1a',
      border: '#332c27',
      text: '#fafaf9',
      textMuted: '#bab2ab',
      accent: '#f59e0b',
      accentFg: '#140c02',
      radius: '0.625rem',
      fontSans: 'Inter, ui-sans-serif, system-ui, -apple-system, sans-serif',
    }),
  }),
  Object.freeze({
    id: 'porcelain-cobalt',
    label: 'Porcelain Cobalt',
    tone: 'light',
    tokens: Object.freeze({
      bg: '#f8fafc',
      surface: '#ffffff',
      surfaceElevated: '#f1f5f9',
      border: '#cbd5e1',
      text: '#0f172a',
      textMuted: '#475569',
      accent: '#1d4ed8',
      accentFg: '#ffffff',
      radius: '0.75rem',
      fontSans: 'Inter, ui-sans-serif, system-ui, -apple-system, sans-serif',
    }),
  }),
  Object.freeze({
    id: 'ivory-forest',
    label: 'Ivory Forest',
    tone: 'light',
    tokens: Object.freeze({
      bg: '#fafaf7',
      surface: '#ffffff',
      surfaceElevated: '#f2f4ef',
      border: '#d4dbd0',
      text: '#111c14',
      textMuted: '#435447',
      accent: '#15803d',
      accentFg: '#ffffff',
      radius: '0.75rem',
      fontSans: 'Inter, ui-sans-serif, system-ui, -apple-system, sans-serif',
    }),
  }),
  Object.freeze({
    id: 'midnight-rose',
    label: 'Midnight Rose',
    tone: 'dark',
    tokens: Object.freeze({
      bg: '#0f0a12',
      surface: '#19111f',
      surfaceElevated: '#23182b',
      border: '#372644',
      text: '#faf5ff',
      textMuted: '#c0afc9',
      accent: '#fb7185',
      accentFg: '#1a050b',
      radius: '0.875rem',
      fontSans: 'Inter, ui-sans-serif, system-ui, -apple-system, sans-serif',
    }),
  }),
]);

function hexToRgb(hex) {
  const clean = String(hex || '').replace(/^#/, '').trim();
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function relativeLuminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Computes WCAG 2.1 contrast ratio between two hex colors (1.0 to 21.0).
 */
export function computeContrastRatio(hexA, hexB) {
  const rgbA = hexToRgb(hexA);
  const rgbB = hexToRgb(hexB);
  if (!rgbA || !rgbB) return 0;
  const lA = relativeLuminance(rgbA);
  const lB = relativeLuminance(rgbB);
  const lighter = Math.max(lA, lB);
  const darker = Math.min(lA, lB);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function getThemePreset(presetId) {
  return (
    REACT_THEME_PRESETS.find((p) => p.id === presetId) ||
    REACT_THEME_PRESETS[0]
  );
}

export function renderThemeTokensCss(presetId) {
  const preset = getThemePreset(presetId);
  const t = preset.tokens;
  return `/* WebForge v2 Scoped Theme Tokens — ${preset.label} (${preset.tone}) */
:root {
  color-scheme: ${preset.tone};
  --wf-bg: ${t.bg};
  --wf-surface: ${t.surface};
  --wf-surface-elevated: ${t.surfaceElevated};
  --wf-border: ${t.border};
  --wf-text: ${t.text};
  --wf-text-muted: ${t.textMuted};
  --wf-accent: ${t.accent};
  --wf-accent-fg: ${t.accentFg};
  --wf-radius: ${t.radius};
  --wf-font-sans: ${t.fontSans};
}

body {
  background-color: var(--wf-bg);
  color: var(--wf-text);
  font-family: var(--wf-font-sans);
  overflow-x: hidden;
}
`;
}
