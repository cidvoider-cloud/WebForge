import { motion } from "motion/react";
import { useMotionProfile } from "@/editor/lib/motion-presets";
import type { StarterSuggestionItem } from "@/editor/lib/shell-state";

interface ChatEmptyStateProps {
  projectName: string;
  summary: string;
  starters: StarterSuggestionItem[];
  onPickStarter: (starter: StarterSuggestionItem) => void;
}

export function ChatEmptyState({
  projectName,
  summary,
  starters,
  onPickStarter,
}: ChatEmptyStateProps) {
  const profile = useMotionProfile();

  return (
    <section
      aria-label="Workspace starter suggestions"
      className="flex flex-col gap-4 px-1 py-4"
    >
      <div className="space-y-1 px-1">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
          {projectName}
        </h2>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
          {summary}
        </p>
      </div>

      <div className="flex flex-col gap-2" role="list">
        {starters.slice(0, 4).map((starter, idx) => (
          <motion.button
            animate={{ opacity: 1, y: 0 }}
            className="flex w-full items-center justify-between gap-3 rounded-full bg-white px-3.5 py-2 text-left text-xs font-medium text-slate-800 shadow-[0_1px_2px_rgb(15_23_42/0.06)] ring-1 ring-slate-900/12 outline-hidden transition-colors duration-150 hover:bg-slate-50 hover:text-slate-950 hover:ring-blue-950/25 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:bg-white/5 dark:font-normal dark:text-zinc-200 dark:shadow-none dark:ring-0 dark:hover:bg-white/10 dark:hover:text-zinc-100 dark:focus-visible:ring-zinc-400/50"
            data-starter-index={idx}
            initial={profile.reduced ? false : { opacity: 0, y: 6 }}
            key={`${starter.label}-${idx}`}
            onClick={() => onPickStarter(starter)}
            role="listitem"
            transition={
              profile.reduced
                ? profile.easeFast
                : {
                    ...profile.springSnappy,
                    delay: idx * 0.03 * profile.scale,
                  }
            }
            type="button"
            whileHover={profile.reduced ? undefined : { x: 2 }}
            whileTap={profile.reduced ? undefined : { scale: profile.tapScale }}
          >
            <span className="truncate">{starter.label}</span>
            {starter.hint && (
              <span className="shrink-0 text-[11px] font-medium text-slate-500 dark:text-zinc-500">
                {starter.hint}
              </span>
            )}
          </motion.button>
        ))}
      </div>
    </section>
  );
}
