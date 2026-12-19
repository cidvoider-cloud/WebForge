import { Pin, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useMotionProfile } from "@/editor/lib/motion-presets";

export interface PinnedFilesChipsProps {
  files: string[];
  onOpenFile: (path: string) => void;
  onUnpinFile: (path: string) => void;
}

export function PinnedFilesChips({
  files,
  onOpenFile,
  onUnpinFile,
}: PinnedFilesChipsProps) {
  const profile = useMotionProfile();
  if (!files.length) return null;

  return (
    <div
      aria-label="Pinned context files"
      className="flex flex-wrap items-center gap-1.5 pb-1.5"
      role="list"
    >
      <span className="inline-flex items-center gap-1 px-0.5 text-[11px] font-medium text-slate-500 dark:text-zinc-500">
        <Pin aria-hidden="true" className="size-3" strokeWidth={2} />
        <span>Pinned</span>
      </span>

      <AnimatePresence initial={false} mode="popLayout">
        {files.map((filePath) => {
          const fileName = filePath.split("/").pop() || filePath;
          return (
            <motion.span
              animate={{ opacity: 1, scale: 1 }}
              className="inline-flex h-7 items-center gap-0.5 rounded-full bg-slate-100 pl-2.5 pr-1 text-xs text-slate-700 ring-1 ring-slate-900/10 transition-colors duration-150 hover:bg-slate-200/80 dark:bg-white/5 dark:text-zinc-200 dark:ring-0 dark:hover:bg-white/10"
              exit={{ opacity: 0, scale: 0.88, transition: profile.exitFast }}
              initial={profile.reduced ? false : { opacity: 0, scale: 0.88 }}
              key={filePath}
              layout={profile.reduced ? false : "position"}
              role="listitem"
              transition={profile.springSnappy}
            >
              <button
                className="max-w-[140px] truncate rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:focus-visible:ring-zinc-400/50"
                data-pin-open={filePath}
                onClick={() => onOpenFile(filePath)}
                title={`Open ${filePath}`}
                type="button"
              >
                {fileName}
              </button>
              <button
                aria-label={`Unpin ${filePath}`}
                className="flex size-5 items-center justify-center rounded-full text-slate-500 outline-hidden transition-colors duration-150 hover:bg-slate-900/10 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-zinc-500 dark:hover:bg-white/10 dark:hover:text-zinc-100 dark:focus-visible:ring-zinc-400/50"
                data-pin-remove={filePath}
                onClick={() => onUnpinFile(filePath)}
                title={`Unpin ${filePath}`}
                type="button"
              >
                <X aria-hidden="true" className="size-3" strokeWidth={2} />
              </button>
            </motion.span>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
