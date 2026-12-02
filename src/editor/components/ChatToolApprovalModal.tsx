import AIToolApproval from "@/components/kokonut/ai-tool-approval";
import {
  mapApprovalSpecToKokonut,
  type ToolApprovalSpecLike,
} from "@/editor/lib/chat-activity";

export interface ChatToolApprovalModalProps {
  spec: ToolApprovalSpecLike;
  onRespond: (approved: boolean, always: boolean, toolSlug: string) => void;
}

export function ChatToolApprovalModal({
  spec,
  onRespond,
}: ChatToolApprovalModalProps) {
  const call = mapApprovalSpecToKokonut(spec);

  return (
    <div
      className="wf-kokonut-root w-full rounded-2xl bg-white shadow-[0_20px_60px_rgb(0_0_0/0.32)] ring-1 ring-black/10 dark:bg-zinc-950 dark:ring-white/10"
      data-approval-destructive={call.destructive ? "true" : "false"}
      data-approval-tool={call.tool}
    >
      <AIToolApproval
        calls={[call]}
        className="max-w-none"
        onRespond={(_id, approved, always) => {
          onRespond(approved, always, call.tool);
        }}
      />
    </div>
  );
}
