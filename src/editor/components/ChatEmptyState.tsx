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
  return (
    <section
      aria-label="Workspace starter suggestions"
      className="flex flex-col gap-4 px-1 py-4"
    >
      <div className="space-y-1 px-1">
        <h2 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
          {projectName}
        </h2>
        <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          {summary}
        </p>
      </div>

      <div className="flex flex-col gap-2" role="list">
        {starters.slice(0, 4).map((starter, idx) => (
          <button
            className="flex w-full items-center justify-between gap-3 rounded-full bg-black/5 px-3.5 py-2 text-left text-xs text-zinc-700 outline-hidden transition-colors duration-150 hover:bg-black/10 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10 dark:hover:text-zinc-100"
            data-starter-index={idx}
            key={`${starter.label}-${idx}`}
            onClick={() => onPickStarter(starter)}
            role="listitem"
            type="button"
          >
            <span className="truncate">{starter.label}</span>
            {starter.hint && (
              <span className="shrink-0 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                {starter.hint}
              </span>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}
