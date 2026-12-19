import { AlertCircle, Check, Loader2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  reduceMorphPhase,
  useMotionProfile,
  type MorphButtonPhase,
} from "@/editor/lib/motion-presets";
import { cn } from "@/lib/utils";

/**
 * Manages transient Kokonut Cart-Button inspired stateful morph feedback
 * (idle -> busy -> success | error -> idle) with interruptible timer cleanup.
 */
export function useMorphActionState(resetMs = 1750) {
  const [phase, setPhase] = useState<MorphButtonPhase>("idle");
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const scheduleReset = useCallback(() => {
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setPhase((cur) => reduceMorphPhase(cur, "RESET"));
    }, resetMs);
  }, [clearTimer, resetMs]);

  const triggerSuccess = useCallback(() => {
    setPhase((cur) => reduceMorphPhase(cur, "SUCCEED"));
    scheduleReset();
  }, [scheduleReset]);

  const triggerError = useCallback(() => {
    setPhase((cur) => reduceMorphPhase(cur, "FAIL"));
    scheduleReset();
  }, [scheduleReset]);

  const runAction = useCallback(
    async (fn: () => Promise<boolean | void> | boolean | void) => {
      clearTimer();
      setPhase((cur) => reduceMorphPhase(cur, "START"));
      try {
        const result = await fn();
        if (result === false) {
          setPhase((cur) => reduceMorphPhase(cur, "FAIL"));
        } else {
          setPhase((cur) => reduceMorphPhase(cur, "SUCCEED"));
        }
        scheduleReset();
      } catch {
        setPhase((cur) => reduceMorphPhase(cur, "FAIL"));
        scheduleReset();
      }
    },
    [clearTimer, scheduleReset]
  );

  return { phase, setPhase, runAction, triggerSuccess, triggerError };
}

export interface MorphActionButtonProps {
  id?: string;
  dataTestId?: string;
  title?: string;
  ariaLabel?: string;
  phase: MorphButtonPhase;
  idleLabel: string;
  busyLabel?: string;
  successLabel?: string;
  errorLabel?: string;
  idleIcon?: ReactNode;
  successIcon?: ReactNode;
  errorIcon?: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
  successClassName?: string;
  errorClassName?: string;
  labelClassName?: string;
}

/**
 * Kokonut UI Cart-Button inspired stateful morphing button:
 * - Physical press compression (scale 0.96 -> spring settle)
 * - In-place layout width morphing without shifting siblings harshly
 * - Directional popLayout icon/label cross-fade across idle -> busy -> success | error
 * - Honors WebForge Motion speed + OS prefers-reduced-motion automatically
 */
export function MorphActionButton({
  id,
  dataTestId,
  title,
  ariaLabel,
  phase,
  idleLabel,
  busyLabel = "Working…",
  successLabel = "Done",
  errorLabel = "Retry",
  idleIcon,
  successIcon,
  errorIcon,
  disabled = false,
  onClick,
  className,
  successClassName,
  errorClassName,
  labelClassName,
}: MorphActionButtonProps) {
  const profile = useMotionProfile();
  const isBusy = phase === "busy";
  const isSuccess = phase === "success";
  const isError = phase === "error";

  const activeLabel = isBusy
    ? busyLabel
    : isSuccess
      ? successLabel
      : isError
        ? errorLabel
        : idleLabel;

  const activeIcon = isBusy ? (
    <Loader2 aria-hidden="true" className="size-3.5 shrink-0 animate-spin" strokeWidth={2} />
  ) : isSuccess ? (
    successIcon ?? <Check aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2.25} />
  ) : isError ? (
    errorIcon ?? <AlertCircle aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2} />
  ) : (
    idleIcon
  );

  return (
    <motion.button
      aria-busy={isBusy || undefined}
      aria-label={ariaLabel}
      className={cn(
        "relative inline-flex items-center justify-center gap-1.5 overflow-hidden whitespace-nowrap outline-hidden transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50",
        className,
        isSuccess && successClassName,
        isError && errorClassName
      )}
      data-testid={dataTestId}
      disabled={disabled || isBusy}
      id={id}
      layout={profile.reduced ? false : "size"}
      onClick={onClick}
      title={title}
      transition={profile.springMorph}
      type="button"
      whileHover={disabled || isBusy || profile.reduced ? undefined : { y: -0.5 }}
      whileTap={disabled || isBusy || profile.reduced ? undefined : { scale: profile.tapScale }}
    >
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          animate={{ opacity: 1, y: 0, scale: 1 }}
          className="inline-flex items-center gap-1.5"
          exit={profile.reduced ? { opacity: 0 } : { opacity: 0, y: -7, scale: 0.94 }}
          initial={profile.reduced ? { opacity: 0 } : { opacity: 0, y: 7, scale: 0.94 }}
          key={`${phase}-${activeLabel}`}
          transition={profile.reduced ? profile.easeFast : profile.springMorph}
        >
          {activeIcon}
          <span className={labelClassName}>{activeLabel}</span>
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}
