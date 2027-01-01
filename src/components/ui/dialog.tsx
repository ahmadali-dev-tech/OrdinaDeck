import * as D from "@radix-ui/react-dialog";
import { AlertTriangle, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/primitives";

interface Props { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; side?: boolean; children: React.ReactNode }
export function Modal({ open, onOpenChange, title, description, side, children }: Props) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="animate__animated animate__fadeIn fixed inset-0 z-50 bg-[hsl(200_62%_5%/.55)] backdrop-blur-sm" style={{ ["--animate-duration" as string]: ".2s" }} />
        <D.Content aria-describedby={undefined}
          className={cn("animate__animated fixed z-50 flex flex-col overflow-hidden border bg-surface shadow-2xl focus:outline-none", side ? "animate__slideInRight" : "animate__fadeIn",
            side ? "inset-y-0 right-0 w-full max-w-md border-y-0 border-r-0" : "left-1/2 top-1/2 max-h-[90vh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 rounded-2xl")} style={{ ["--animate-duration" as string]: ".25s" }}>
          <div className="flex items-start justify-between border-b bg-gradient-to-r from-primary-soft/70 to-transparent px-5 py-4">
            <div><D.Title className="font-display text-lg font-bold">{title}</D.Title>{description && <p className="mt-0.5 text-xs text-subtle">{description}</p>}</div>
            <D.Close className="rounded-lg p-1.5 text-subtle transition hover:rotate-90 hover:bg-muted" aria-label="Close"><X className="h-4 w-4" /></D.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar p-5">{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

interface ConfirmModalProps {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
}
export function ConfirmModal({
  open,
  onOpenChange,
  title,
  description = "This action cannot be undone.",
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  destructive = true,
  onConfirm,
}: ConfirmModalProps) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="animate__animated animate__fadeIn fixed inset-0 z-50 bg-[hsl(200_62%_5%/.55)] backdrop-blur-sm" style={{ ["--animate-duration" as string]: ".18s" }} />
        <D.Content
          aria-describedby={undefined}
          className="animate__animated animate__fadeIn fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border bg-surface p-5 shadow-2xl focus:outline-none"
          style={{ ["--animate-duration" as string]: ".2s" }}
        >
          <div className="flex items-start gap-3.5">
            <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", destructive ? "bg-danger/10 text-danger" : "bg-primary-soft text-primary")}>
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <D.Title className="font-display text-base font-bold text-fg">{title}</D.Title>
              <p className="mt-1 text-sm text-subtle">{description}</p>
            </div>
            <D.Close className="rounded-lg p-1 text-subtle transition hover:bg-muted" aria-label="Close">
              <X className="h-4 w-4" />
            </D.Close>
          </div>
          <div className="mt-5 flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-end [&>button]:w-full sm:[&>button]:w-auto">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              {cancelLabel}
            </Button>
            <Button
              type="button"
              variant={destructive ? "outline" : "primary"}
              size="sm"
              className={destructive ? "border-transparent bg-danger text-white hover:bg-danger/90 hover:text-white" : undefined}
              onClick={() => {
                onConfirm();
                onOpenChange(false);
              }}
            >
              {confirmLabel}
            </Button>
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

/** Standard modal / side-panel footer: secondary first, primary last; stacks full-width on mobile. Put a destructive button first with `sm:mr-auto`. */
export const modalActions = "sticky -bottom-5 z-10 -mx-5 -mb-5 mt-2 flex flex-col-reverse gap-2 border-t border-border bg-surface px-5 pt-4 pb-5 sm:flex-row sm:items-center sm:justify-end [&>button]:w-full sm:[&>button]:w-auto";
