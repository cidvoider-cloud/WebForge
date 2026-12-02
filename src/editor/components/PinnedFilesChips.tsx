import { Pin, X } from "lucide-react";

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
  if (!files.length) return null;

  return (
    <div
      aria-label="Pinned context files"
      className="flex flex-wrap items-center gap-1.5 pb-1.5"
      role="list"
    >
      <span className="inline-flex items-center gap-1 px-0.5 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
        <Pin aria-hidden="true" className="size-3" strokeWidth={2} />
        <span>Pinned</span>
      </span>

      {files.map((filePath) => {
        const fileName = filePath.split("/").pop() || filePath;
        return (
          <span
            className="inline-flex h-7 items-center gap-0.5 rounded-full bg-black/5 pl-2.5 pr-1 text-xs text-zinc-700 transition-colors duration-150 hover:bg-black/10 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10"
            key={filePath}
            role="listitem"
          >
            <button
              className="max-w-[140px] truncate rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-zinc-400/50"
              data-pin-open={filePath}
              onClick={() => onOpenFile(filePath)}
              title={`Open ${filePath}`}
              type="button"
            >
              {fileName}
            </button>
            <button
              aria-label={`Unpin ${filePath}`}
              className="flex size-5 items-center justify-center rounded-full text-zinc-400 outline-hidden transition-colors duration-150 hover:bg-black/10 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-500 dark:hover:bg-white/10 dark:hover:text-zinc-100"
              data-pin-remove={filePath}
              onClick={() => onUnpinFile(filePath)}
              title={`Unpin ${filePath}`}
              type="button"
            >
              <X aria-hidden="true" className="size-3" strokeWidth={2} />
            </button>
          </span>
        );
      })}
    </div>
  );
}
