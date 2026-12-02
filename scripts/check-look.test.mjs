import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { lintEditorSource, verifyVendoredKokonut } from "./check-look.mjs";

test("lintEditorSource passes clean Kokonut Look Spec component", () => {
  const clean = `
    export function TopBarPill() {
      return (
        <div className="rounded-2xl bg-white dark:bg-zinc-900 ring-1 ring-black/10 dark:ring-white/10 shadow-[0_8px_24px_-8px_rgb(0_0_0/0.18)]">
          <button className="h-8 rounded-full px-2.5 text-xs hover:bg-black/5 dark:hover:bg-white/10">
            Strata · Connected
          </button>
          <div className="border-t border-zinc-100 dark:border-white/10 pt-2">
            <span className="size-2.5 rounded-[3px] bg-emerald-500" />
            <div className="rounded-lg px-2 py-1 text-xs">Row</div>
          </div>
        </div>
      );
    }
  `;
  const violations = lintEditorSource("src/editor/example.tsx", clean);
  assert.deepEqual(violations, []);
});

test("lintEditorSource rejects native <select> elements", () => {
  const bad = `<select id="role"><option>GPT</option></select>`;
  const violations = lintEditorSource("src/editor/bad.tsx", bad);
  assert.equal(violations.some((v) => v.rule === "no-native-select"), true);
});

test("lintEditorSource rejects outer border classes while allowing hairline dividers", () => {
  const bad = `<div className="rounded-2xl border border-zinc-200 dark:border-white/10" />`;
  const violations = lintEditorSource("src/editor/bad.tsx", bad);
  assert.equal(violations.some((v) => v.rule === "no-outer-border"), true);

  const ok = `<div className="border-t border-zinc-100 dark:border-white/10 border-l" />`;
  assert.deepEqual(lintEditorSource("src/editor/ok.tsx", ok), []);
});

test("lintEditorSource rejects raw hex colors but ignores anchor href fragments", () => {
  const bad = `<div className="bg-[#18181b] text-[#ffffff]" />`;
  const violations = lintEditorSource("src/editor/bad.tsx", bad);
  assert.equal(violations.filter((v) => v.rule === "no-hex-color").length, 2);

  const okHref = `<a href="#abc">Jump</a>`;
  assert.deepEqual(lintEditorSource("src/editor/ok.tsx", okHref), []);
});

test("lintEditorSource rejects radii outside allowed Kokonut chrome set", () => {
  const bad = `<div className="rounded-md rounded-xl rounded-[10px]" />`;
  const violations = lintEditorSource("src/editor/bad.tsx", bad);
  assert.equal(violations.filter((v) => v.rule === "allowed-radius-only").length, 3);
});

test("verifyVendoredKokonut detects tampered upstream file", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wf-look-test-"));
  const dir = path.join(tmp, "src", "components", "kokonut");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "sample.tsx"), "// @license: MIT\nexport const x = 1;\n");
  fs.writeFileSync(
    path.join(dir, "upstream-manifest.json"),
    JSON.stringify({
      files: {
        "src/components/kokonut/sample.tsx": {
          sha256: "0000000000000000000000000000000000000000000000000000000000000000",
        },
      },
    })
  );
  const violations = verifyVendoredKokonut(tmp);
  assert.equal(violations.some((v) => v.rule === "kokonut-verbatim-hash"), true);
  fs.rmSync(tmp, { recursive: true, force: true });
});
