#!/usr/bin/env node
/**
 * WebForge Editor Kokonut Look Spec CI Guard (`scripts/check-look.mjs`)
 *
 * Enforces the non-negotiable Kokonut Look Spec rules:
 * 1. Verbatim integrity: every file under `src/components/kokonut/` (and tracked hooks)
 *    matches its pinned SHA-256 hash in `upstream-manifest.json` and retains its MIT license header.
 * 2. Zero native `<select` elements inside WebForge-authored editor/model-settings TSX files (`src/editor/**`).
 * 3. Zero outer `border` / `border-*` classes on cards/popovers in `src/editor/**`
 *    (hairline internal dividers `border-t`, `border-b`, `border-l`, `border-r` and `border-0` are allowed).
 * 4. Zero raw hex color literals (`#rgb`, `#rrggbb`, `#rrggbbaa`) in `src/editor/**`.
 * 5. Only allowed Kokonut chrome radii `{rounded-full, rounded-2xl, rounded-lg, rounded-[3px], rounded-none}`
 *    inside WebForge-authored `src/editor/**` components.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, "..");

export const ALLOWED_EDITOR_RADII = new Set([
  "rounded-full",
  "rounded-2xl",
  "rounded-lg",
  "rounded-[3px]",
  "rounded-none",
]);

/**
 * Strip single-line comments and block comments (excluding JSX attributes/strings)
 * carefully so hex codes in URLs/comments don't cause false positives while keeping
 * all className strings and JSX tags intact.
 */
function stripCommentsPreservingLines(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, (m, prefix) => prefix + " ".repeat(m.length - prefix.length));
}

/**
 * Scan a single WebForge-authored editor TSX/TS file against Look Spec rules 2–5.
 * Returns an array of `{ file, line, rule, message }` violations.
 */
export function lintEditorSource(filePath, source) {
  const violations = [];
  const cleaned = stripCommentsPreservingLines(source);
  const lines = cleaned.split("\n");

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;

    // Rule 2: No native <select> elements
    if (/<select\b/i.test(line)) {
      violations.push({
        file: filePath,
        line: lineNum,
        rule: "no-native-select",
        message: "Native <select> element is forbidden in editor/model-settings surfaces; use ModelPicker or Look Spec ring popover.",
      });
    }

    // Rule 4: No raw hex colors (#fff, #18181b, #18181bcc)
    // Ignore URL hash fragments like href="#section"
    const hexMatches = line.matchAll(/(?<!href=["'])(#[0-9a-fA-F]{3,8})\b/g);
    for (const m of hexMatches) {
      const hex = m[1];
      if ([4, 5, 7, 9].includes(hex.length)) {
        violations.push({
          file: filePath,
          line: lineNum,
          rule: "no-hex-color",
          message: `Raw hex color "${hex}" is forbidden in editor components; use Kokonut zinc / white / black alpha Tailwind classes.`,
        });
      }
    }

    // Inspect Tailwind class tokens inside string literals / template chunks
    const tokenRegex = /(?:^|[\s"'`{,])((?:[a-z0-9-]+:)*)(rounded(?:-[a-z0-9[\]/.]+)?|border(?:-[a-z0-9[\]/.]+)?)(?=$|[\s"'`},;)])/g;
    for (const m of line.matchAll(tokenRegex)) {
      const fullToken = `${m[1]}${m[2]}`;
      const baseToken = m[2];

      // Rule 5: Allowed radii only
      if (baseToken.startsWith("rounded")) {
        if (!ALLOWED_EDITOR_RADII.has(baseToken)) {
          violations.push({
            file: filePath,
            line: lineNum,
            rule: "allowed-radius-only",
            message: `Disallowed radius "${fullToken}". Allowed WebForge editor chrome radii: ${[...ALLOWED_EDITOR_RADII].join(", ")}.`,
          });
        }
      }

      // Rule 3: No outer `border` on cards/popovers; only directional hairlines (border-t/b/l/r),
      // color qualifiers paired with directional hairlines (border-zinc-*, border-white/*, border-black/*),
      // or border-0 / border-none / border-transparent / border-dashed.
      if (baseToken === "border" || /^border-[248]$/.test(baseToken) || /^border-\[\d+px\]$/.test(baseToken)) {
        violations.push({
          file: filePath,
          line: lineNum,
          rule: "no-outer-border",
          message: `Outer border class "${fullToken}" is forbidden on editor cards/popovers; use ring-1 ring-black/10 dark:ring-white/10 or directional hairline border-t/b/l/r.`,
        });
      }
    }
  }

  return violations;
}

/**
 * Verify every vendored file in `src/components/kokonut/` and `upstream-manifest.json`.
 */
export function verifyVendoredKokonut(root = DEFAULT_ROOT) {
  const violations = [];
  const kokonutDir = path.join(root, "src", "components", "kokonut");
  const manifestPath = path.join(kokonutDir, "upstream-manifest.json");

  if (!fs.existsSync(manifestPath)) {
    violations.push({
      file: "src/components/kokonut/upstream-manifest.json",
      line: 1,
      rule: "kokonut-manifest-missing",
      message: "Missing src/components/kokonut/upstream-manifest.json.",
    });
    return violations;
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const trackedEntries = manifest.files || {};

  // Check every tracked file matches its SHA-256 and contains @license: MIT
  for (const [relPath, info] of Object.entries(trackedEntries)) {
    const absPath = path.join(root, relPath);
    if (!fs.existsSync(absPath)) {
      violations.push({
        file: relPath,
        line: 1,
        rule: "kokonut-file-missing",
        message: `Vendored Kokonut file "${relPath}" is missing.`,
      });
      continue;
    }
    const content = fs.readFileSync(absPath, "utf8");
    const actualSha = crypto.createHash("sha256").update(content, "utf8").digest("hex");
    if (actualSha !== info.sha256) {
      violations.push({
        file: relPath,
        line: 1,
        rule: "kokonut-verbatim-hash",
        message: `Vendored Kokonut file "${relPath}" was modified (expected ${info.sha256.slice(0, 12)}, got ${actualSha.slice(0, 12)}). Keep upstream source verbatim.`,
      });
    }
    if (!/@license:\s*MIT/i.test(content)) {
      violations.push({
        file: relPath,
        line: 1,
        rule: "kokonut-license-header",
        message: `Vendored Kokonut file "${relPath}" is missing its MIT license header.`,
      });
    }
  }

  // Ensure no untracked TSX/TS files were sneaked into src/components/kokonut/
  if (fs.existsSync(kokonutDir)) {
    for (const entry of fs.readdirSync(kokonutDir)) {
      if (entry === "upstream-manifest.json") continue;
      const rel = path.posix.join("src/components/kokonut", entry);
      if (!trackedEntries[rel]) {
        violations.push({
          file: rel,
          line: 1,
          rule: "kokonut-untracked-file",
          message: `Untracked file "${rel}" inside src/components/kokonut/. Only verbatim upstream Kokonut files belong here.`,
        });
      }
    }
  }

  return violations;
}

function walkTsxFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTsxFiles(full, out);
    } else if (/\.(tsx|jsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

export function runLookCheck(root = DEFAULT_ROOT) {
  const violations = [...verifyVendoredKokonut(root)];
  const editorDir = path.join(root, "src", "editor");
  const files = walkTsxFiles(editorDir);

  for (const absFile of files) {
    const rel = path.relative(root, absFile).replace(/\\/g, "/");
    const content = fs.readFileSync(absFile, "utf8");
    violations.push(...lintEditorSource(rel, content));
  }

  return {
    ok: violations.length === 0,
    scannedEditorFiles: files.length,
    violations,
  };
}

const isCli =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCli) {
  const result = runLookCheck(DEFAULT_ROOT);
  if (!result.ok) {
    console.error(`[check-look] FAIL: ${result.violations.length} Look Spec violation(s):`);
    for (const v of result.violations) {
      console.error(`  ${v.file}:${v.line} [${v.rule}] ${v.message}`);
    }
    process.exit(1);
  }
  console.log(
    `[check-look] PASS: vendored Kokonut manifest verified & ${result.scannedEditorFiles} editor file(s) conform to Kokonut Look Spec.`
  );
}
