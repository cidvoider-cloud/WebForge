/**
 * WebForge v2 Stacks — Stack Profile Plugin Registry
 * Core never imports stack profiles directly; it receives a registered StackProfile
 * validated through `assertStackProfile()`.
 */

import { assertStackProfile } from '../core/types.mjs';

export class StackRegistry {
  constructor() {
    this._profiles = new Map();
  }

  register(profile) {
    assertStackProfile(profile);
    this._profiles.set(profile.id, profile);
    return profile;
  }

  get(stackId) {
    return this._profiles.get(String(stackId || '')) || null;
  }

  has(stackId) {
    return this._profiles.has(String(stackId || ''));
  }

  list() {
    return Array.from(this._profiles.values());
  }

  /**
   * Runs `detect(project)` across all registered profiles and returns the
   * highest-confidence match, or null if none match.
   */
  detect(project) {
    let best = null;
    for (const profile of this._profiles.values()) {
      let result = null;
      try {
        result = profile.detect(project);
      } catch {
        continue;
      }
      if (!result || !result.match) continue;
      const confidence = Number(result.confidence || 0);
      if (!best || confidence > best.confidence) {
        best = {
          profile,
          confidence,
          reason: String(result.reason || ''),
        };
      }
    }
    return best;
  }

  /**
   * Checks whether a library component manifest is compatible with the given stackId.
   */
  isComponentCompatible(stackId, manifest) {
    const profile = this.get(stackId);
    if (!profile) return false;
    try {
      return Boolean(profile.libraryAdapter.isCompatible(manifest));
    } catch {
      return false;
    }
  }
}

export function createStackRegistry(profiles = []) {
  const registry = new StackRegistry();
  for (const p of profiles) {
    registry.register(p);
  }
  return registry;
}
