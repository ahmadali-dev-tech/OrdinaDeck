import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Collection, Data, Settings } from "./types";
import { uid } from "@/lib/utils";
import { DEFAULT_MARKETPLACES } from "@/lib/fees";
import { toast } from "sonner";
import { cloudEnabled } from "@/lib/supabase";
import { useAuth } from "@/auth/AuthProvider";
import {
  hydrate,
  importLocal,
  localKey,
  readLocal,
  syncQueued,
} from "./remote";
import {
  applyQueuedOperations,
  cacheData,
  listQueuedOperations,
  queueOperation,
  readCachedData,
  removeQueuedOperation,
  updateQueuedOperation,
  type Op,
  type PendingOperation,
} from "./offlineDb";
import { toRow, type Row } from "./mappers";

const KEY = localKey;
const empty: Data = {
  orders: [], income: [], expenses: [], subscriptions: [], tasks: [], notes: [],
  settings: { name: "", currency: "USD", dark: false, marketplaces: DEFAULT_MARKETPLACES, voiceLang: "en-US" },
};
const load = (): Data => {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || "{}");
    return { ...empty, ...p, settings: { ...empty.settings, ...(p.settings || {}) } };
  } catch { return empty; }
};

type SyncStatus = "local" | "loading" | "ready" | "offline" | "syncing" | "conflict" | "error";
interface Ctx {
  data: Data;
  add: <C extends Collection>(c: C, item: Omit<Data[C][number], "id">) => string;
  update: <C extends Collection>(c: C, id: string, patch: Partial<Data[C][number]>) => void;
  remove: (c: Collection, id: string) => void;
  setSettings: (p: Partial<Settings>) => void;
  status: SyncStatus; initializing: boolean; error: string; online: boolean; pendingCount: number; conflicts: PendingOperation[];
  reload: () => void; retrySync: () => Promise<void>;
  resolveConflict: (id: string, choice: "local" | "server") => Promise<void>;
  localData: Data | null; uploadLocal: () => Promise<void>; discardLocal: () => void;
}
const StoreCtx = createContext<Ctx>(null!);
export const useStore = () => useContext(StoreCtx);

export function StoreProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth();
  const [data, setData] = useState<Data>(cloudEnabled ? empty : load);
  const [status, setStatus] = useState<SyncStatus>(cloudEnabled ? "loading" : "local");
  const [initializing, setInitializing] = useState(cloudEnabled);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const [localData, setLocalData] = useState<Data | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [queue, setQueue] = useState<PendingOperation[]>([]);
  const uid_ = useRef(userId);
  const hasData = useRef(!cloudEnabled);
  const dataOwner = useRef<string | null>(null);
  const dataRef = useRef(data);
  uid_.current = userId;
  dataRef.current = data;

  const reconcile = async (targetUserId: string) => {
    if (!navigator.onLine) {
      setQueue(await listQueuedOperations(targetUserId));
      setStatus("offline");
      return;
    }
    setStatus("syncing");
    try {
      const result = await syncQueued(targetUserId);
      const remote = await hydrate(targetUserId);
      const remaining = await listQueuedOperations(targetUserId);
      const next = applyQueuedOperations(remote, remaining);
      await cacheData(targetUserId, next);
      if (uid_.current !== targetUserId) return;
      hasData.current = true;
      dataOwner.current = targetUserId;
      setData(next);
      setQueue(remaining);
      setError(result.error || "");
      setStatus(result.error ? "offline" : remaining.some((op) => op.status === "conflict") ? "conflict" : "ready");
    } catch (e) {
      const remaining = await listQueuedOperations(targetUserId).catch(() => []);
      if (uid_.current !== targetUserId) return;
      setQueue(remaining);
      setError((e as Error).message);
      const message = (e as Error).message;
      const networkFailure = !navigator.onLine || /failed to fetch|network|timeout|load failed/i.test(message);
      if (hasData.current || networkFailure) {
        dataOwner.current = targetUserId;
        hasData.current = true;
        setStatus("offline");
      } else setStatus("error");
    }
  };

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      if (uid_.current) void reconcile(uid_.current);
    };
    const onOffline = () => {
      setOnline(false);
      if (uid_.current) {
        setStatus("offline");
        void listQueuedOperations(uid_.current).then(setQueue).catch((e) => setError((e as Error).message));
      }
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (!cloudEnabled) return;
    if (!userId) {
      hasData.current = false;
      dataOwner.current = null;
      setData(empty); setQueue([]); setStatus("loading"); setLocalData(null); setInitializing(false);
      return;
    }
    if (dataOwner.current !== userId) {
      dataOwner.current = null;
      hasData.current = false;
      setError("");
      setData(empty);
    }
    let live = true;
    setStatus("loading");
    setInitializing(true);
    void (async () => {
      const [cached, pending] = await Promise.all([readCachedData(userId), listQueuedOperations(userId)]);
      if (!live) return;
      setQueue(pending);
      if (cached) hasData.current = true;
      if (cached || pending.length) setData(applyQueuedOperations(cached ?? empty, pending));
      if (!navigator.onLine) {
        dataOwner.current = userId;
        setStatus("offline");
        setLocalData(readLocal());
        setInitializing(false);
        return;
      }
      await reconcile(userId);
      if (live) { setLocalData(readLocal()); setInitializing(false); }
    })().catch((e) => {
      if (live) { setError((e as Error).message); setStatus("error"); setInitializing(false); }
    });
    return () => { live = false; };
  }, [userId, tick]);

  useEffect(() => {
    if (!cloudEnabled) {
      try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { console.error("Persist failed", e); }
    } else if (userId && dataOwner.current === userId && status !== "loading") {
      void cacheData(userId, data).catch((e) => {
        setError((e as Error).message);
        toast.error("Couldn't save the offline copy: " + (e as Error).message);
      });
    }
    if (!cloudEnabled || !initializing) {
      document.documentElement.classList.toggle("dark", data.settings.dark);
      try { localStorage.setItem("ordinadeck:dark", data.settings.dark ? "1" : "0"); } catch {}
    }
  }, [data, userId, status, initializing]);

  const queueWrite = (op: Op, localItem: Row | Settings | null, baseUpdatedAt: string | null) => {
    const targetUserId = uid_.current;
    if (!cloudEnabled || !targetUserId) return;
    void queueOperation(targetUserId, op, localItem, baseUpdatedAt)
      .then(async () => {
        const pending = await listQueuedOperations(targetUserId);
        if (uid_.current !== targetUserId) return;
        setQueue(pending);
        if (navigator.onLine) await reconcile(targetUserId);
        else setStatus("offline");
      })
      .catch((e) => {
        setError((e as Error).message);
        setStatus("error");
        toast.error("Couldn't save this change for sync: " + (e as Error).message);
      });
  };

  const value = useMemo<Ctx>(() => ({
    data, status, initializing, error, online, pendingCount: queue.length,
    conflicts: queue.filter((op) => op.status === "conflict"),
    reload: () => setTick((t) => t + 1),
    retrySync: async () => { if (uid_.current) await reconcile(uid_.current); },
    resolveConflict: async (id, choice) => {
      const conflict = queue.find((item) => item.id === id && item.status === "conflict");
      if (!conflict || !uid_.current) return;
      try {
        if (choice === "local") {
          await updateQueuedOperation(id, { status: "pending", force: true, remoteItem: undefined, error: undefined });
          await reconcile(uid_.current);
          return;
        }
        await removeQueuedOperation(id);
        if (conflict.op.kind !== "settings") {
          const { table, id: recordId } = conflict.op;
          setData((current) => {
            const records = current[table] as unknown as Row[];
            const rest = records.filter((item) => item.id !== recordId);
            const remote = conflict.remoteItem;
            return { ...current, [table]: remote ? [remote, ...rest] : rest };
          });
        }
        const remaining = await listQueuedOperations(uid_.current);
        setQueue(remaining);
        if (navigator.onLine) await reconcile(uid_.current);
        else setStatus("offline");
      } catch (e) {
        setError((e as Error).message);
        setStatus("offline");
        toast.error("Couldn't resolve this sync conflict: " + (e as Error).message);
      }
    },
    add: (collection, item) => {
      const id = uid();
      const record = { ...item, id } as Data[typeof collection][number] & Row;
      dataRef.current = { ...dataRef.current, [collection]: [record, ...(dataRef.current[collection] as unknown[])] };
      setData((current) => ({ ...current, [collection]: [record, ...(current[collection] as unknown[])] }));
      queueWrite({ kind: "insert", table: collection, id, row: toRow(collection, record) }, record, null);
      return id;
    },
    update: (collection, id, patch) => {
      const records = dataRef.current[collection] as unknown as (Row & { id: string })[];
      const existing = records.find((item) => item.id === id);
      if (!existing) return;
      const updated = { ...existing, ...patch };
      dataRef.current = { ...dataRef.current, [collection]: records.map((item) => item.id === id ? updated : item) };
      setData((current) => ({ ...current, [collection]: (current[collection] as unknown[]).map((item) => (item as { id: string }).id === id ? updated : item) }));
      const baseUpdatedAt = typeof existing.updatedAt === "string" ? existing.updatedAt : null;
      queueWrite({ kind: "update", table: collection, id, row: toRow(collection, patch as Record<string, unknown>) }, updated, baseUpdatedAt);
    },
    remove: (collection, id) => {
      const records = dataRef.current[collection] as unknown as (Row & { id: string })[];
      const existing = records.find((item) => item.id === id);
      if (!existing) return;
      dataRef.current = { ...dataRef.current, [collection]: records.filter((item) => item.id !== id) };
      setData((current) => ({ ...current, [collection]: (current[collection] as unknown[]).filter((item) => (item as { id: string }).id !== id) }));
      queueWrite({ kind: "delete", table: collection, id }, null, typeof existing.updatedAt === "string" ? existing.updatedAt : null);
    },
    setSettings: (patch) => {
      const settings = { ...data.settings, ...patch };
      setData((current) => ({ ...current, settings: { ...current.settings, ...patch } }));
      if (uid_.current) queueWrite({ kind: "settings", userId: uid_.current, patch, marketplaces: patch.marketplaces }, settings, null);
    },
    localData,
    uploadLocal: async () => {
      if (!localData || !uid_.current) return;
      await importLocal(localData, uid_.current);
      localStorage.removeItem(KEY); setLocalData(null); setTick((t) => t + 1);
    },
    discardLocal: () => { localStorage.removeItem(KEY); setLocalData(null); },
  }), [data, status, initializing, error, online, queue, localData]); // eslint-disable-line

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}
