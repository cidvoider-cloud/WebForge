#!/usr/bin/env node
/**
 * Local offline build pipeline for WebForge's Kokonut React/Tailwind/Motion editor surfaces
 * and the `/dev/editor` reference gallery. Zero runtime CDN or network access.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "dist", "editor");

fs.mkdirSync(outDir, { recursive: true });

// 1. Compile Tailwind v4 stylesheet (`src/editor/styles.css` -> `dist/editor/editor-ui.css`)
const tailwindBin = path.join(
  root,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "tailwindcss.cmd" : "tailwindcss"
);
const cssIn = path.join(root, "src", "editor", "styles.css");
const cssOut = path.join(outDir, "editor-ui.css");

execFileSync(tailwindBin, ["-i", cssIn, "-o", cssOut, "--minify"], {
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

// Automatically include main editor entry point once created in Phase 2+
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
console.log(
  `[build-editor] OK: editor-ui.css (${(cssBytes / 1024).toFixed(1)} KB), gallery.js (${(galleryBytes / 1024).toFixed(1)} KB)`
);
