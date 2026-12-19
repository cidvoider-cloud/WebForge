import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";
import { useMotionProfile } from "@/editor/lib/motion-presets";

interface StudioMotionConfigProps {
  children: ReactNode;
}

/**
 * Dynamic MotionConfig wrapper that keeps every WebForge React island synced
 * with Settings -> Appearance -> Motion speed and OS prefers-reduced-motion.
 */
export function StudioMotionConfig({ children }: StudioMotionConfigProps) {
  const profile = useMotionProfile();
  return (
    <MotionConfig
      reducedMotion={profile.reduced ? "always" : "user"}
      transition={profile.springSnappy}
    >
      {children}
    </MotionConfig>
  );
}
