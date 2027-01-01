import { useRef, useState } from "react";
import { toast } from "sonner";
import { ExternalLink, FileText, Loader2, Paperclip, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { useExtras, type AttachmentItem } from "@/lib/workspaceExtras";

const fmtSize = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

export function AttachmentSection({
  entityType,
  entityId,
  label = "Attachments",
}: {
  entityType: "order" | "expense" | "note";
  entityId: string;
  label?: string;
}) {
  const { extras, uploadAttachment, openAttachment, removeAttachment } = useExtras();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const items = extras.attachments.filter((a) => a.entityType === entityType && a.entityId === entityId);

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const f of Array.from(files)) {
        await uploadAttachment(entityType, entityId, f);
      }
      toast.success(files.length === 1 ? "File attached" : `${files.length} files attached`);
    } catch (e) {
      toast.error((e as Error).message || "Upload failed");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleOpen = async (att: AttachmentItem) => {
    try {
      const url = await openAttachment(att);
      if (!url) return toast.error("Attachment unavailable");
      const a = document.createElement("a");
      a.href = url;
      a.rel = "noopener noreferrer";
      if (url.startsWith("data:") || url.startsWith("blob:")) {
        a.download = att.fileName || "attachment";
      } else {
        a.target = "_blank";
      }
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      toast.error((e as Error).message || "Could not open file");
    }
  };

  return (
    <div className="rounded-lg border bg-muted/25 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-subtle">
          <Paperclip className="h-3.5 w-3.5" />
          {label} ({items.length})
        </span>
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => void handleFiles(e.target.files)}
        />
        <Button type="button" size="sm" variant="outline" disabled={uploading} onClick={() => inputRef.current?.click()}>
          {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
          {uploading ? "Uploading…" : "Attach file"}
        </Button>
      </div>

      {items.length > 0 && (
        <ul className="divide-y rounded-md border bg-surface">
          {items.map((att) => (
            <li key={att.id} className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs">
              <button
                type="button"
                onClick={() => void handleOpen(att)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-primary"
              >
                <FileText className="h-3.5 w-3.5 shrink-0 text-subtle" />
                <span className="truncate font-medium">{att.fileName}</span>
                <span className="shrink-0 text-[12px] text-subtle">{fmtSize(att.fileSize)}</span>
                <ExternalLink className="h-3 w-3 shrink-0 text-subtle" />
              </button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-danger"
                aria-label={`Remove ${att.fileName}`}
                onClick={() => void removeAttachment(att).then(() => toast.success("Attachment removed"))}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
