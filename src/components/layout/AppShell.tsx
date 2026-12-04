import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { useReminders } from "@/lib/useReminders";
import { useStore } from "@/store/store";
import { toast } from "sonner";
import { AlertTriangle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/dialog";
import type { PendingOperation } from "@/store/offlineDb";
import type { Row } from "@/store/mappers";

const describeItem = (item: Row | null | undefined) => {
  if (!item) return "Record was deleted in the cloud";
  return Object.entries(item)
    .filter(([key, value]) => key !== "id" && key !== "updatedAt" && (typeof value !== "object" || value === null))
    .slice(0, 4)
    .map(([key, value]) => `${key}: ${value ?? "—"}`)
    .join(" · ") || "No details";
};
const conflictTitle = (item: PendingOperation) => {
  const record = (item.localItem as Row | null) ?? item.remoteItem;
  return String(record?.title || record?.name || record?.source || record?.client || item.entityKey);
};

export function AppShell() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("ordinadeck:sidebar") === "1");
  const [mobile, setMobile] = useState(false);
  const { pathname } = useLocation();
  useReminders();
  const { localData, uploadLocal, discardLocal, status, online, error, pendingCount, conflicts, retrySync, resolveConflict } = useStore();
  const [busy, setBusy] = useState(false); const [hide, setHide] = useState(() => sessionStorage.getItem("ordinadeck:hide-import") === "1");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  useEffect(() => { localStorage.setItem("ordinadeck:sidebar", collapsed ? "1" : "0"); }, [collapsed]);
  return (
    <div className="flex h-full">
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} mobileOpen={mobile} onClose={() => setMobile(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onMenu={() => setMobile(true)} />
        {(!online || status === "syncing" || status === "offline" || status === "error" || pendingCount > 0) && (
          <div className="flex flex-wrap items-center gap-3 border-b bg-muted px-4 py-2 text-sm" role={status === "error" ? "alert" : "status"}>
            <span className="flex-1">
              {!online ? `Offline${pendingCount ? ` · ${pendingCount} change${pendingCount === 1 ? "" : "s"} waiting to sync` : " · showing saved data"}` :
                status === "offline" ? `Sync paused${error ? `: ${error}` : ""}${pendingCount ? ` · ${pendingCount} change${pendingCount === 1 ? "" : "s"} waiting` : ""}` :
                status === "syncing" ? "Syncing changes…" :
                  status === "error" ? `Sync paused: ${error}` :
                    `${pendingCount} change${pendingCount === 1 ? "" : "s"} waiting to sync`}
            </span>
            {(status === "error" || (online && status === "offline") || (online && pendingCount > 0 && !conflicts.length)) && (
              <Button size="sm" disabled={!online || status === "syncing"} onClick={() => void retrySync()}>Retry sync</Button>
            )}
          </div>
        )}
        {conflicts.map((conflict) => (
          <div key={conflict.id} className="space-y-2 border-b border-warn/30 bg-warn/10 px-4 py-3 text-sm" role="alert">
            <p className="font-medium">Sync conflict: {conflictTitle(conflict)}</p>
            <p className="text-xs text-subtle">On this device: {conflict.op.kind === "delete" ? "Deleted on this device" : describeItem(conflict.localItem as Row | null)}</p>
            <p className="text-xs text-subtle">In cloud: {describeItem(conflict.remoteItem)}</p>
            <div className="flex gap-2">
              <Button size="sm" variant="primary" onClick={() => void resolveConflict(conflict.id, "local")}>Keep device version</Button>
              <Button size="sm" onClick={() => void resolveConflict(conflict.id, "server")}>Use cloud version</Button>
            </div>
          </div>
        ))}
        {localData && !hide && (
          <div className="flex flex-wrap items-center gap-3 border-b bg-primary-soft px-4 py-2 text-sm" role="status">
            <span className="flex-1">Data from before you signed in is saved on this device. Upload it to your account?</span>
            <Button size="sm" variant="primary" disabled={busy} onClick={async () => { setBusy(true); try { await uploadLocal(); toast.success("Uploaded to your account"); } catch (e) { toast.error("Upload failed: " + (e as Error).message); } finally { setBusy(false); } }}>Upload</Button>
            <Button size="sm" disabled={busy} onClick={() => { sessionStorage.setItem("ordinadeck:hide-import", "1"); setHide(true); }}>Not now</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmDiscard(true)}>Delete local copy</Button>
          </div>)}
        <Modal open={confirmDiscard} onOpenChange={setConfirmDiscard} title="Delete local copy?" description="This action can't be undone.">
          <div className="flex items-start gap-3 rounded-lg border border-danger/20 bg-danger/5 p-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-danger/10 text-danger">
              <AlertTriangle className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-medium">Your saved device data will be permanently removed.</p>
              <p className="mt-1 text-xs leading-relaxed text-subtle">This deletes only the local copy on this device. Any data not uploaded to your account cannot be recovered.</p>
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={() => setConfirmDiscard(false)}>Cancel</Button>
            <Button variant="primary" className="bg-danger text-white hover:opacity-90" onClick={() => { discardLocal(); setConfirmDiscard(false); }}>
              <Trash2 className="h-4 w-4" />Delete local copy
            </Button>
          </div>
        </Modal>
        <main className="flex-1 overflow-y-auto p-4 md:p-6">
          <motion.div key={pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} className="mx-auto max-w-7xl">
            <Outlet />
          </motion.div>
        </main>
      </div>
    </div>
  );
}
