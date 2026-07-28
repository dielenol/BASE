import { toast } from "sonner";

const COMPLETION_UNDO_DURATION_MS = 8_000;

export function showTaskCompletionToast(
  onUndo: () => void | Promise<void>,
) {
  toast.success("작업을 완료했습니다.", {
    duration: COMPLETION_UNDO_DURATION_MS,
    action: {
      label: "되돌리기",
      onClick: () => {
        void onUndo();
      },
    },
  });
}
