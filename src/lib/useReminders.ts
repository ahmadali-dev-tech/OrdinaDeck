import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useStore } from "@/store/store";

/** Fires task reminders while the app is open (toast + browser notification if permitted). */
export function useReminders() {
  const { data, update } = useStore();
  const ref = useRef(data); ref.current = data;
  useEffect(() => {
    const tick = () => {
      const now = Date.now();
      ref.current.tasks.forEach((t) => {
        if (t.done || !t.reminder || t.reminded || new Date(t.reminder).getTime() > now) return;
        update("tasks", t.id, { reminded: true });
        toast.warning(`Reminder: ${t.title}`, { duration: 12000 });
        if ("Notification" in window && Notification.permission === "granted") new Notification("OrdinaDeck reminder", { body: t.title });
      });
    };
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, []); // eslint-disable-line
}
