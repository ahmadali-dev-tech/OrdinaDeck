import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; side?: boolean; children: React.ReactNode }
export function Modal({ open, onOpenChange, title, description, side, children }: Props) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <D.Content aria-describedby={undefined}
          className={cn("fixed z-50 flex flex-col border bg-surface shadow-xl focus:outline-none",
            side ? "inset-y-0 right-0 w-full max-w-md border-y-0 border-r-0" : "left-1/2 top-1/2 max-h-[90vh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 rounded-lg")}>
          <div className="flex items-start justify-between border-b px-5 py-4">
            <div><D.Title className="text-base font-semibold">{title}</D.Title>{description && <p className="mt-0.5 text-xs text-subtle">{description}</p>}</div>
            <D.Close className="rounded p-1 text-subtle hover:bg-muted" aria-label="Close"><X className="h-4 w-4" /></D.Close>
          </div>
          <div className="flex-1 overflow-y-auto p-5">{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
