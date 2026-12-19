import { Check, GripVertical, Pencil, Play, X } from "lucide-react";
import { AnimatePresence, motion, Reorder } from "motion/react";
import { useState } from "react";
import type { ComposerQueueItem } from "@/editor/lib/composer-state";
import { useMotionProfile } from "@/editor/lib/motion-presets";

export interface MessageQueueStripProps {
  items: ComposerQueueItem[];
  onReorder: (orderedIds: string[]) => void;
  onEdit: (id: string, nextText: string) => void;
  onSendNow: (id: string) => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
}

export function MessageQueueStrip({
  items,
  onReorder,
  onEdit,
  onSendNow,
  onRemove,
  onClearAll,
}: MessageQueueStripProps) {
  const profile = useMotionProfile();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  if (!items.length) return null;

  const commitEdit = (id: string) => {
    const clean = draft.trim();
    if (clean) {
      onEdit(id, clean);
    }
    setEditingId(null);
    setDraft("");
  };

  return (
    <AnimatePresence initial={false}>
      <motion.div
        animate={{ opacity: 1, y: 0, scale: 1 }}
        aria-label="Queued follow-up messages"
        className="mb-2 overflow-hidden rounded-2xl bg-white ring-1 ring-black/10 dark:bg-zinc-900 dark:ring-white/10"
        exit={{
          opacity: 0,
          y: profile.reduced ? 0 : 4,
          scale: profile.reduced ? 1 : 0.98,
          transition: profile.exitFast,
        }}
        initial={{
          opacity: 0,
          y: profile.reduced ? 0 : 6,
          scale: profile.reduced ? 1 : 0.98,
        }}
        transition={profile.springPopover}
      >
        <div className="flex items-center justify-between px-3 py-1.5">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Queued
            </span>
            <span className="rounded-full bg-black/5 px-1.5 py-0.5 text-[11px] font-medium leading-none tabular-nums text-zinc-600 dark:bg-white/10 dark:text-zinc-300">
              {items.length}
            </span>
          </div>

          <button
            className="rounded-full px-2 py-0.5 text-[11px] font-medium text-zinc-500 outline-hidden transition-colors duration-150 hover:bg-black/5 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
            onClick={onClearAll}
            type="button"
          >
            Clear
          </button>
        </div>

        <Reorder.Group
          axis="y"
          className="border-t border-zinc-100 p-1 dark:border-white/10"
          onReorder={(next) => onReorder(next.map((item) => item.id))}
          values={items}
        >
          {items.map((item, idx) => {
            const isEditing = editingId === item.id;
            return (
              <Reorder.Item
                className="group flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs transition-colors duration-150 hover:bg-zinc-100 dark:hover:bg-white/5"
                key={item.id}
                value={item}
              >
                <span
                  aria-hidden="true"
                  className="flex size-5 shrink-0 cursor-grab items-center justify-center text-zinc-400 active:cursor-grabbing dark:text-zinc-500"
                >
                  <GripVertical className="size-3.5" strokeWidth={2} />
                </span>
                <span className="w-3.5 shrink-0 text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
                  {idx + 1}
                </span>

                {isEditing ? (
                  <div className="flex min-w-0 flex-1 items-center gap-1">
                    <input
                      aria-label="Edit queued message"
                      autoFocus
                      className="h-6 min-w-0 flex-1 rounded-lg bg-black/5 px-2 text-xs text-zinc-900 outline-hidden focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:bg-white/10 dark:text-zinc-100"
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          commitEdit(item.id);
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          setEditingId(null);
                          setDraft("");
                        }
                      }}
                      type="text"
                      value={draft}
                    />
                    <button
                      aria-label="Save edit"
                      className="flex size-6 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-white outline-hidden transition-colors duration-150 hover:bg-zinc-800 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
                      onClick={() => commitEdit(item.id)}
                      type="button"
                    >
                      <Check className="size-3" strokeWidth={2} />
                    </button>
                  </div>
                ) : (
                  <>
                    <p className="min-w-0 flex-1 truncate text-zinc-700 dark:text-zinc-200">
                      {item.text}
                    </p>
                    <div className="flex shrink-0 items-center gap-0.5 opacity-70 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
                      <button
                        aria-label="Edit queued message"
                        className="flex size-6 items-center justify-center rounded-full text-zinc-500 outline-hidden transition-colors duration-150 hover:bg-black/5 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                        onClick={() => {
                          setEditingId(item.id);
                          setDraft(item.text);
                        }}
                        title="Edit"
                        type="button"
                      >
                        <Pencil className="size-3" strokeWidth={2} />
                      </button>
                      <button
                        aria-label="Send now"
                        className="flex size-6 items-center justify-center rounded-full text-zinc-500 outline-hidden transition-colors duration-150 hover:bg-black/5 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                        onClick={() => onSendNow(item.id)}
                        title="Send now"
                        type="button"
                      >
                        <Play className="size-3" strokeWidth={2} />
                      </button>
                      <button
                        aria-label="Remove from queue"
                        className="flex size-6 items-center justify-center rounded-full text-zinc-500 outline-hidden transition-colors duration-150 hover:bg-red-500/10 hover:text-red-600 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-400 dark:hover:text-red-400"
                        onClick={() => onRemove(item.id)}
                        title="Remove"
                        type="button"
                      >
                        <X className="size-3" strokeWidth={2} />
                      </button>
                    </div>
                  </>
                )}
              </Reorder.Item>
            );
          })}
        </Reorder.Group>
      </motion.div>
    </AnimatePresence>
  );
}
