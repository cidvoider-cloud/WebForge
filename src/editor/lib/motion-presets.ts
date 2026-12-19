import { useEffect, useState } from "react";
import type { Transition } from "motion/react";

export type MotionSpeed = "snappy" | "balanced" | "expressive" | "reduced";

export const MOTION_SPEED_STORAGE_KEY = "wf_motion_speed";
export const MOTION_SPEED_EVENT = "wf:motion-speed-change";
export const DEFAULT_MOTION_SPEED: MotionSpeed = "balanced";

export const MOTION_SPEED_OPTIONS: ReadonlyArray<{
  id: MotionSpeed;
  label: string;
  description: string;
  scale: number;
}> = [
  {
    id: "snappy",
    label: "Snappy",
    description: "Crisp 0.7x springs for rapid editing",
    scale: 0.7,
  },
  {
    id: "balanced",
    label: "Balanced",
    description: "Default tactile springs and subtle morphs",
    scale: 1.0,
  },
  {
    id: "expressive",
    label: "Expressive",
    description: "Livelier 1.35x spring settle and morphs",
    scale: 1.35,
  },
  {
    id: "reduced",
    label: "Reduced",
    description: "Instant or gentle opacity fades only",
    scale: 0,
  },
];

export const EASE_OUT = [0.23, 1, 0.32, 1] as const;
export const EASE_IN_OUT = [0.4, 0, 0.2, 1] as const;

export interface MotionProfile {
  speed: MotionSpeed;
  scale: number;
  reduced: boolean;
  /** Rapid button tap / micro-control spring */
  springSnappy: Transition;
  /** Kokonut Cart-Button inspired in-place layout morph spring */
  springMorph: Transition;
  /** Segmented pill / tab glider spring */
  springGlider: Transition;
  /** Origin-anchored popover / dropdown enter spring */
  springPopover: Transition;
  /** Asymmetric fast exit for popovers & menus */
  exitFast: Transition;
  /** Standard smooth ease-out transition scaled by speed */
  easeFast: Transition;
  easeBase: Transition;
  easeSlow: Transition;
  /** Press compression scale for tactile buttons */
  tapScale: number;
}

const INSTANT_TRANSITION: Transition = { duration: 0.01 };
const SOFT_FADE_TRANSITION: Transition = { duration: 0.08, ease: EASE_OUT };

const MOTION_PROFILES: Record<MotionSpeed, MotionProfile> = {
  snappy: {
    speed: "snappy",
    scale: 0.7,
    reduced: false,
    springSnappy: { type: "spring", stiffness: 580, damping: 36, mass: 0.72 },
    springMorph: { type: "spring", stiffness: 500, damping: 33, mass: 0.78 },
    springGlider: { type: "spring", stiffness: 540, damping: 35, mass: 0.75 },
    springPopover: { type: "spring", stiffness: 560, damping: 35, mass: 0.7 },
    exitFast: { duration: 0.085, ease: EASE_OUT },
    easeFast: { duration: 0.1, ease: EASE_OUT },
    easeBase: { duration: 0.15, ease: EASE_OUT },
    easeSlow: { duration: 0.21, ease: EASE_OUT },
    tapScale: 0.965,
  },
  balanced: {
    speed: "balanced",
    scale: 1.0,
    reduced: false,
    springSnappy: { type: "spring", stiffness: 450, damping: 30, mass: 0.85 },
    springMorph: { type: "spring", stiffness: 390, damping: 28, mass: 0.9 },
    springGlider: { type: "spring", stiffness: 420, damping: 29, mass: 0.88 },
    springPopover: { type: "spring", stiffness: 440, damping: 30, mass: 0.82 },
    exitFast: { duration: 0.115, ease: EASE_OUT },
    easeFast: { duration: 0.14, ease: EASE_OUT },
    easeBase: { duration: 0.21, ease: EASE_OUT },
    easeSlow: { duration: 0.29, ease: EASE_OUT },
    tapScale: 0.96,
  },
  expressive: {
    speed: "expressive",
    scale: 1.35,
    reduced: false,
    springSnappy: { type: "spring", stiffness: 350, damping: 23, mass: 0.95 },
    springMorph: { type: "spring", stiffness: 300, damping: 21, mass: 1.0 },
    springGlider: { type: "spring", stiffness: 330, damping: 22, mass: 0.96 },
    springPopover: { type: "spring", stiffness: 350, damping: 24, mass: 0.92 },
    exitFast: { duration: 0.15, ease: EASE_OUT },
    easeFast: { duration: 0.19, ease: EASE_OUT },
    easeBase: { duration: 0.28, ease: EASE_OUT },
    easeSlow: { duration: 0.39, ease: EASE_OUT },
    tapScale: 0.95,
  },
  reduced: {
    speed: "reduced",
    scale: 0,
    reduced: true,
    springSnappy: INSTANT_TRANSITION,
    springMorph: SOFT_FADE_TRANSITION,
    springGlider: INSTANT_TRANSITION,
    springPopover: SOFT_FADE_TRANSITION,
    exitFast: SOFT_FADE_TRANSITION,
    easeFast: SOFT_FADE_TRANSITION,
    easeBase: SOFT_FADE_TRANSITION,
    easeSlow: SOFT_FADE_TRANSITION,
    tapScale: 1,
  },
};

export function normalizeMotionSpeed(raw: unknown): MotionSpeed {
  if (raw === "snappy" || raw === "balanced" || raw === "expressive" || raw === "reduced") {
    return raw;
  }
  return DEFAULT_MOTION_SPEED;
}

export function resolveEffectiveMotionSpeed(
  preference: unknown,
  osPrefersReduced: boolean
): MotionSpeed {
  if (osPrefersReduced) return "reduced";
  return normalizeMotionSpeed(preference);
}

export function getMotionProfile(speed: MotionSpeed): MotionProfile {
  return MOTION_PROFILES[normalizeMotionSpeed(speed)];
}

export function scaleDurationMs(baseMs: number, speed: MotionSpeed): number {
  const safeBase = Math.max(0, Number(baseMs) || 0);
  const profile = getMotionProfile(speed);
  if (profile.reduced) return 0;
  return Math.round(safeBase * profile.scale);
}

/**
 * Pure state machine for Kokonut Cart-Button inspired in-place morphing buttons
 * (idle -> busy -> success | error -> idle).
 */
export type MorphButtonPhase = "idle" | "busy" | "success" | "error";
export type MorphButtonEvent = "START" | "SUCCEED" | "FAIL" | "RESET";

export function reduceMorphPhase(
  current: MorphButtonPhase,
  event: MorphButtonEvent
): MorphButtonPhase {
  switch (event) {
    case "START":
      return "busy";
    case "SUCCEED":
      return "success";
    case "FAIL":
      return "error";
    case "RESET":
      return "idle";
    default:
      return current;
  }
}

function readDomMotionSpeed(): MotionSpeed {
  if (typeof document !== "undefined") {
    const attr = document.documentElement?.dataset?.motionSpeed;
    if (attr) return normalizeMotionSpeed(attr);
  }
  if (typeof localStorage !== "undefined") {
    try {
      const saved = localStorage.getItem(MOTION_SPEED_STORAGE_KEY);
      if (saved) return normalizeMotionSpeed(saved);
    } catch {
      // ignore storage restrictions
    }
  }
  return DEFAULT_MOTION_SPEED;
}

function readOsReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function useMotionProfile(): MotionProfile {
  const [speed, setSpeed] = useState<MotionSpeed>(() =>
    resolveEffectiveMotionSpeed(readDomMotionSpeed(), readOsReducedMotion())
  );

  useEffect(() => {
    const sync = () => {
      setSpeed(resolveEffectiveMotionSpeed(readDomMotionSpeed(), readOsReducedMotion()));
    };

    const onCustomChange = (e: Event) => {
      const detailSpeed = (e as CustomEvent<{ speed?: string }>).detail?.speed;
      setSpeed(
        resolveEffectiveMotionSpeed(detailSpeed ?? readDomMotionSpeed(), readOsReducedMotion())
      );
    };

    window.addEventListener(MOTION_SPEED_EVENT, onCustomChange as EventListener);
    window.addEventListener("storage", sync);

    let mql: MediaQueryList | null = null;
    try {
      mql = window.matchMedia("(prefers-reduced-motion: reduce)");
      mql.addEventListener?.("change", sync);
    } catch {
      mql = null;
    }

    sync();

    return () => {
      window.removeEventListener(MOTION_SPEED_EVENT, onCustomChange as EventListener);
      window.removeEventListener("storage", sync);
      mql?.removeEventListener?.("change", sync);
    };
  }, []);

  return getMotionProfile(speed);
}
