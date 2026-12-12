import { toast } from "sonner";

/**
 * Shows a deletion toast with an "Undo" action button.
 * Calling `onUndo` restores the deleted item(s).
 */
export function toastUndoDelete(label: string, onUndo: () => void) {
  let undone = false;
  toast.success(label, {
    duration: 6000,
    action: {
      label: "Undo",
      onClick: () => {
        if (undone) return;
        undone = true;
        onUndo();
        toast.success("Restored");
      },
    },
  });
}
