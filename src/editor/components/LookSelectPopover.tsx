import { Check, ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { useMotionProfile } from "@/editor/lib/motion-presets";
import type { SelectOptionItem } from "@/editor/lib/shell-state";
import { cn } from "@/lib/utils";

export interface LookSelectPopoverProps {
  id?: string;
  ariaLabel: string;
  prefixLabel?: string;
  options: SelectOptionItem[];
  value: string;
  onChange: (value: string) => void;
  align?: "left" | "right";
  direction?: "down" | "up";
  widthClass?: string;
}

export function LookSelectPopover({
  id,
  ariaLabel,
  prefixLabel,
  options,
  value,
  onChange,
  align = "left",
  direction = "down",
  widthClass = "w-60",
}: LookSelectPopoverProps) {
  const profile = useMotionProfile();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (
        e.key === "ArrowDown" ||
        e.key === "ArrowUp" ||
        e.key === "Home" ||
        e.key === "End"
      ) {
        const optionButtons = Array.from(
          rootRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') || []
        );
        if (!optionButtons.length) return;
        e.preventDefault();
        const activeIdx = optionButtons.findIndex((btn) => btn === document.activeElement);
        let nextIdx = 0;
        if (e.key === "Home") {
          nextIdx = 0;
        } else if (e.key === "End") {
          nextIdx = optionButtons.length - 1;
        } else if (e.key === "ArrowDown") {
          nextIdx = activeIdx < 0 ? 0 : (activeIdx + 1) % optionButtons.length;
        } else if (e.key === "ArrowUp") {
          nextIdx =
            activeIdx <= 0 ? optionButtons.length - 1 : activeIdx - 1;
        }
        optionButtons[nextIdx]?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  const active = options.find((opt) => opt.value === value) || options[0];

  return (
    <div className="relative inline-flex" ref={rootRef}>
      <button
        aria-controls={listId}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        className={cn(
          "inline-flex h-7 items-center gap-1.5 rounded-full bg-slate-100 px-2.5 text-xs text-slate-800 ring-1 ring-slate-900/10 outline-hidden transition-colors duration-150 hover:bg-slate-200/80 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:bg-white/5 dark:text-zinc-200 dark:ring-0 dark:hover:bg-white/10 dark:focus-visible:ring-zinc-400/50",
          open && "bg-slate-200/90 text-slate-950 dark:bg-white/10 dark:text-zinc-100"
        )}
        id={id}
        onClick={() => setOpen((v) => !v)}
        ref={triggerRef}
        type="button"
      >
        {prefixLabel && (
          <span className="text-slate-500 dark:text-zinc-500">{prefixLabel}</span>
        )}
        <span className="max-w-[180px] truncate font-medium">
          {active?.label || "Select"}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-3.5 shrink-0 text-slate-500 transition-transform duration-150 dark:text-zinc-400",
            open && "rotate-180"
          )}
          strokeWidth={2}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className={cn(
              "absolute z-50 rounded-2xl bg-white p-1.5 shadow-[0_16px_38px_-8px_rgb(15_23_42/0.20)] ring-1 ring-slate-900/12 dark:bg-zinc-900 dark:ring-white/10",
              widthClass,
              align === "right" ? "right-0" : "left-0",
              direction === "up"
                ? "bottom-full mb-1.5 origin-bottom"
                : "top-full mt-1.5 origin-top"
            )}
            exit={{
              opacity: 0,
              scale: 0.96,
              y: direction === "up" ? 4 : -4,
              transition: profile.exitFast,
            }}
            id={listId}
            initial={{ opacity: 0, scale: 0.96, y: direction === "up" ? 5 : -5 }}
            role="listbox"
            transition={profile.springPopover}
          >
            <div className="max-h-60 overflow-y-auto">
              {options.map((opt) => {
                const selected = opt.value === active?.value;
                return (
                  <button
                    aria-selected={selected}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-zinc-400/50",
                      selected
                        ? "bg-zinc-100 font-medium text-zinc-900 dark:bg-white/10 dark:text-zinc-100"
                        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/5 dark:hover:text-zinc-100"
                    )}
                    key={opt.value}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                    role="option"
                    type="button"
                  >
                    <span className="truncate">{opt.label}</span>
                    {selected && (
                      <motion.span
                        animate={{ scale: 1, opacity: 1 }}
                        className="inline-flex shrink-0"
                        initial={profile.reduced ? false : { scale: 0.5, opacity: 0 }}
                        transition={profile.springSnappy}
                      >
                        <Check
                          aria-hidden="true"
                          className="size-3.5 text-zinc-900 dark:text-zinc-100"
                          strokeWidth={2}
                        />
                      </motion.span>
                    )}
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
