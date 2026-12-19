import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const editorDir = path.resolve(__dirname, "..");
const componentsDir = path.join(editorDir, "components");

test("every editor component that references EASE_OUT defines or imports it", () => {
  const files = fs
    .readdirSync(componentsDir)
    .filter((f) => f.endsWith(".tsx") || f.endsWith(".ts"));

  assert.ok(files.length > 0, "Expected editor component files to inspect");

  for (const file of files) {
    const source = fs.readFileSync(path.join(componentsDir, file), "utf8");
    const usesEaseOut = /\bEASE_OUT\b/.test(source);
    if (!usesEaseOut) continue;

    const declaresOrImportsEaseOut =
      /\bconst\s+EASE_OUT\b/.test(source) ||
      /\bimport\s+[\s\S]*?\bEASE_OUT\b[\s\S]*?\bfrom\b/.test(source);

    assert.equal(
      declaresOrImportsEaseOut,
      true,
      `${file} references EASE_OUT without declaring or importing it (would throw ReferenceError at runtime and unmount the island)`
    );
  }
});

test("ModelPicker selected checkmark uses profile.easeBase rather than an unbound EASE_OUT", () => {
  const src = fs.readFileSync(path.join(componentsDir, "ModelPicker.tsx"), "utf8");
  assert.equal(/\bEASE_OUT\b/.test(src), false);
  assert.match(src, /transition=\{profile\.easeBase\}/);
});

test("EditorComposerIsland is wrapped in IslandErrorBoundary inside editor-entry.tsx", () => {
  const src = fs.readFileSync(path.join(editorDir, "editor-entry.tsx"), "utf8");
  assert.match(
    src,
    /function\s+EditorComposerIsland\([\s\S]*?<IslandErrorBoundary[^>]*>[\s\S]*?<EditorComposer/
  );
});
