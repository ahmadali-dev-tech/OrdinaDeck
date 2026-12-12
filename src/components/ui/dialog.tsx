import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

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
/** Standard modal / side-panel footer: secondary first, primary last; stacks full-width on mobile. Put a destructive button first with `sm:mr-auto`. */
export const modalActions = "mt-1 flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-end [&>button]:w-full sm:[&>button]:w-auto";
