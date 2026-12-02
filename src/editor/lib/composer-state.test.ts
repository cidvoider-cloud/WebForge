import test from "node:test";
import assert from "node:assert/strict";
import {
  buildContextSegments,
  deriveEffortDisplay,
  filterSlashCommands,
  formatComposerModelLabel,
} from "./composer-state";

test("formatComposerModelLabel strips provider prefix and truncates long model ids", () => {
  assert.equal(formatComposerModelLabel("", "OpenRouter"), "Select model");
  assert.equal(
    formatComposerModelLabel("anthropic/claude-sonnet-4", "OpenRouter"),
    "claude-sonnet-4"
  );
  assert.equal(
    formatComposerModelLabel("openai/very-long-reasoning-model-identifier-v2", "OpenRouter"),
    "very-long-reasoning-mo…"
  );
});

test("deriveEffortDisplay hides chip on auto/off and shows 1-3 bars on explicit tiers", () => {
  assert.equal(deriveEffortDisplay("auto").visible, false);
  assert.equal(deriveEffortDisplay("off").visible, false);

  const low = deriveEffortDisplay("low");
  assert.equal(low.visible, true);
  assert.equal(low.activeBars, 1);

  const med = deriveEffortDisplay("medium");
  assert.equal(med.visible, true);
  assert.equal(med.activeBars, 2);

  const high = deriveEffortDisplay("high");
  assert.equal(high.visible, true);
  assert.equal(high.activeBars, 3);
});

test("buildContextSegments maps WebForge budget breakdown into Kokonut ContextSegment list", () => {
  const segments = buildContextSegments({
    total: 10500,
    limit: 32768,
    breakdown: {
      system: 2400,
      files: 5100,
      history: 2000,
      prompt: 235,
      images: 765,
    },
  });
  assert.equal(segments.length, 4);
  assert.equal(segments[0].tokens, 2400);
  assert.equal(segments[1].tokens, 5100);
  assert.equal(segments[2].tokens, 2235);
  assert.equal(segments[3].tokens, 765);
});

test("filterSlashCommands matches leading slash queries and ignores normal prompts", () => {
  assert.equal(filterSlashCommands("hello world").length, 0);
  assert.equal(filterSlashCommands("/plan build a site").length, 0);
  assert.equal(filterSlashCommands("/").length, 6);
  const plan = filterSlashCommands("/pl");
  assert.equal(plan.length, 1);
  assert.equal(plan[0].id, "plan");
});
