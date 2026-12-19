/**
 * Shared cross-platform build & freshness helper for WebForge's Kokonut/React editor bundle.
 * Ensures `dist/editor/editor.js`, `dist/editor/editor-ui.css`, and `dist/editor/gallery.js`
 * exist and stay up to date on Windows, macOS, Linux, and hosted previews without shell wrappers.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

export const REQUIRED_EDITOR_OUTPUTS = [
  "dist/editor/editor.js",
  "dist/editor/editor-ui.css",
  "dist/editor/gallery.js",
];

const EDITOR_INPUT_DIRS = [
  "src/editor",
  "src/components/kokonut",
];

const EDITOR_INPUT_FILES = [
  "scripts/build-editor.mjs",
];

const SOURCE_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".css"]);

const inFlightBuilds = new Map();

function newestMtimeInDir(dirPath) {
  let newest = 0;
  if (!fs.existsSync(dirPath)) return newest;
  const stack = [dirPath];
  while (stack.length > 0) {
    const current = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile() && SOURCE_EXTS.has(path.extname(entry.name))) {
        try {
          const mt = fs.statSync(full).mtimeMs;
          if (mt > newest) newest = mt;
        } catch {
          // ignore racing unlink
        }
      }
    }
  }
  return newest;
}

export function getEditorBundleStatus(root) {
  const missing = [];
  const empty = [];
  const outputs = {};
  let oldestOutputMtime = Infinity;

  for (const rel of REQUIRED_EDITOR_OUTPUTS) {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) {
      missing.push(rel);
      outputs[rel] = { ok: false, bytes: 0, mtimeMs: 0 };
      continue;
    }
    try {
      const stat = fs.statSync(abs);
      if (!stat.isFile() || stat.size === 0) {
        empty.push(rel);
        outputs[rel] = { ok: false, bytes: 0, mtimeMs: 0 };
      } else {
        outputs[rel] = { ok: true, bytes: stat.size, mtimeMs: stat.mtimeMs };
        if (stat.mtimeMs < oldestOutputMtime) oldestOutputMtime = stat.mtimeMs;
      }
    } catch {
      missing.push(rel);
      outputs[rel] = { ok: false, bytes: 0, mtimeMs: 0 };
    }
  }

  let newestInputMtime = 0;
  for (const dirRel of EDITOR_INPUT_DIRS) {
    const mt = newestMtimeInDir(path.join(root, dirRel));
    if (mt > newestInputMtime) newestInputMtime = mt;
  }
  for (const fileRel of EDITOR_INPUT_FILES) {
    const abs = path.join(root, fileRel);
    if (fs.existsSync(abs)) {
      try {
        const mt = fs.statSync(abs).mtimeMs;
        if (mt > newestInputMtime) newestInputMtime = mt;
      } catch {
        // ignore
      }
    }
  }

  const hasAllFiles = missing.length === 0 && empty.length === 0;
  // Allow 1s filesystem timestamp skew tolerance
  const stale = hasAllFiles && newestInputMtime > oldestOutputMtime + 1000;
  const ok = hasAllFiles && !stale;

  return {
    ok,
    hasAllFiles,
    missing,
    empty,
    stale,
    newestInputMtime,
    oldestOutputMtime: Number.isFinite(oldestOutputMtime) ? oldestOutputMtime : 0,
    outputs,
  };
}

function loadEsbuild(root) {
  try {
    const req = createRequire(path.join(root, "package.json"));
    return req("esbuild");
  } catch {
    return null;
  }
}

export function resolveTailwindCliEntry(root) {
  const candidates = [
    path.join(root, "node_modules", "@tailwindcss", "cli", "dist", "index.mjs"),
    path.join(root, "node_modules", "@tailwindcss", "cli", "dist", "index.js"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return "";
}

export async function buildEditorBundle(root, { log = console.log } = {}) {
  const outDir = path.join(root, "dist", "editor");
  const cssIn = path.join(root, "src", "editor", "styles.css");
  const cssOut = path.join(outDir, "editor-ui.css");

  const tailwindEntry = resolveTailwindCliEntry(root);
  if (!tailwindEntry) {
    throw new Error(
      "Missing @tailwindcss/cli (node_modules/@tailwindcss/cli/dist/index.mjs). Run `npm install` first."
    );
  }

  const esbuild = loadEsbuild(root);
  if (!esbuild || typeof esbuild.build !== "function") {
    throw new Error("Missing esbuild package in node_modules. Run `npm install` first.");
  }

  fs.mkdirSync(outDir, { recursive: true });

  // 1. Run Tailwind CLI directly via Node (avoids Windows tailwindcss.cmd EINVAL without shell: true)
  execFileSync(process.execPath, [tailwindEntry, "-i", cssIn, "-o", cssOut, "--minify"], {
    cwd: root,
    stdio: "inherit",
  });

  // 2. Bundle React + Motion + Lucide + verbatim Kokonut components via esbuild
  const aliasPlugin = {
    name: "webforge-at-alias",
    setup(build) {
      build.onResolve({ filter: /^@\// }, (args) => {
        const sub = args.path.slice(2);
        const base = path.join(root, "src", sub);
        for (const candidate of [
          base,
          `${base}.tsx`,
          `${base}.ts`,
          `${base}.jsx`,
          `${base}.js`,
          path.join(base, "index.tsx"),
          path.join(base, "index.ts"),
        ]) {
          if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            return { path: candidate };
          }
        }
        return { path: base };
      });
    },
  };

  const entryPoints = {
    gallery: path.join(root, "src", "editor", "gallery-entry.tsx"),
  };
  const editorAppEntry = path.join(root, "src", "editor", "editor-entry.tsx");
  if (fs.existsSync(editorAppEntry)) {
    entryPoints.editor = editorAppEntry;
  }

  await esbuild.build({
    entryPoints,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    jsx: "automatic",
    minify: true,
    sourcemap: true,
    outdir: outDir,
    define: {
      "process.env.NODE_ENV": '"production"',
    },
    plugins: [aliasPlugin],
  });

  const cssBytes = fs.statSync(cssOut).size;
  const galleryBytes = fs.statSync(path.join(outDir, "gallery.js")).size;
  const editorPath = path.join(outDir, "editor.js");
  const editorBytes = fs.existsSync(editorPath) ? fs.statSync(editorPath).size : 0;
  if (typeof log === "function") {
    log(
      `[build-editor] OK: editor-ui.css (${(cssBytes / 1024).toFixed(1)} KB), editor.js (${(editorBytes / 1024).toFixed(1)} KB), gallery.js (${(galleryBytes / 1024).toFixed(1)} KB)`
    );
  }
  return getEditorBundleStatus(root);
}

export async function ensureEditorBundle(root, { force = false, log = console.log } = {}) {
  const key = path.resolve(root);
  if (inFlightBuilds.has(key)) {
    return inFlightBuilds.get(key);
  }

  const run = (async () => {
    const initial = getEditorBundleStatus(root);
    if (!force && initial.ok) {
      return { ok: true, built: false, reason: "up-to-date", status: initial };
    }

    const reason = force
      ? "forced"
      : initial.missing.length > 0
        ? `missing: ${initial.missing.join(", ")}`
        : initial.empty.length > 0
          ? `empty: ${initial.empty.join(", ")}`
          : "stale sources";

    try {
      if (typeof log === "function") {
        log(`[editor-bundle] Building dist/editor (${reason})...`);
      }
      const after = await buildEditorBundle(root, { log });
      return { ok: after.hasAllFiles, built: true, reason, status: after };
    } catch (err) {
      return {
        ok: false,
        built: false,
        reason,
        error: err?.message || String(err),
        status: getEditorBundleStatus(root),
      };
    }
  })();

  inFlightBuilds.set(key, run);
  try {
    return await run;
  } finally {
    inFlightBuilds.delete(key);
  }
}
