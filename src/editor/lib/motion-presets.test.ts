import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_MOTION_SPEED,
  MOTION_SPEED_OPTIONS,
  getMotionProfile,
  normalizeMotionSpeed,
  reduceMorphPhase,
  resolveEffectiveMotionSpeed,
  scaleDurationMs,
} from "./motion-presets";

test("normalizeMotionSpeed accepts valid presets and defaults to balanced", () => {
  assert.equal(DEFAULT_MOTION_SPEED, "balanced");
  assert.equal(normalizeMotionSpeed("snappy"), "snappy");
  assert.equal(normalizeMotionSpeed("balanced"), "balanced");
  assert.equal(normalizeMotionSpeed("expressive"), "expressive");
  assert.equal(normalizeMotionSpeed("reduced"), "reduced");
  assert.equal(normalizeMotionSpeed("unknown"), "balanced");
  assert.equal(normalizeMotionSpeed(null), "balanced");
  assert.equal(normalizeMotionSpeed(undefined), "balanced");
});

test("resolveEffectiveMotionSpeed enforces reduced motion whenever OS prefers reduced", () => {
  assert.equal(resolveEffectiveMotionSpeed("snappy", true), "reduced");
  assert.equal(resolveEffectiveMotionSpeed("balanced", true), "reduced");
  assert.equal(resolveEffectiveMotionSpeed("expressive", true), "reduced");
  assert.equal(resolveEffectiveMotionSpeed("reduced", false), "reduced");
  assert.equal(resolveEffectiveMotionSpeed("snappy", false), "snappy");
  assert.equal(resolveEffectiveMotionSpeed("balanced", false), "balanced");
  assert.equal(resolveEffectiveMotionSpeed("expressive", false), "expressive");
});

test("motion profiles scale springs, durations, and tap compression consistently", () => {
  const snappy = getMotionProfile("snappy");
  const balanced = getMotionProfile("balanced");
  const expressive = getMotionProfile("expressive");
  const reduced = getMotionProfile("reduced");

  assert.equal(MOTION_SPEED_OPTIONS.length, 4);
  assert.equal(snappy.scale, 0.7);
  assert.equal(balanced.scale, 1.0);
  assert.equal(expressive.scale, 1.35);
  assert.equal(reduced.scale, 0);
  assert.equal(reduced.reduced, true);
  assert.equal(reduced.tapScale, 1);

  assert.ok(snappy.tapScale < 1 && balanced.tapScale < 1 && expressive.tapScale < 1);
  assert.equal(scaleDurationMs(200, "snappy"), 140);
  assert.equal(scaleDurationMs(200, "balanced"), 200);
  assert.equal(scaleDurationMs(200, "expressive"), 270);
  assert.equal(scaleDurationMs(200, "reduced"), 0);
});

test("reduceMorphPhase handles stateful Kokonut morph transitions cleanly and interruptibly", () => {
  assert.equal(reduceMorphPhase("idle", "START"), "busy");
  assert.equal(reduceMorphPhase("busy", "SUCCEED"), "success");
  assert.equal(reduceMorphPhase("busy", "FAIL"), "error");
  assert.equal(reduceMorphPhase("success", "RESET"), "idle");
  assert.equal(reduceMorphPhase("error", "RESET"), "idle");
  // Interruptible re-trigger mid-confirmation
  assert.equal(reduceMorphPhase("success", "START"), "busy");
  assert.equal(reduceMorphPhase("error", "START"), "busy");
});
