import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { updateReminder } from "@/lib/api";
import { medsQuery, remindersQuery } from "@/lib/queries";
import { doseStatus } from "@/lib/schedule";

const ALERT_WINDOW_MS = 15 * 60 * 1000;
const FIRED_KEY = "medreminder.alerted";

function readFired(): Record<string, number> {
  try {
    return JSON.parse(window.localStorage.getItem(FIRED_KEY) ?? "{}");
  } catch {
    return {};
  }
}

/** While the app is open, pops an alert (and a browser notification if allowed) when a dose is due. */
export function ReminderAlerts() {
  const qc = useQueryClient();
  const reminders = useQuery(remindersQuery);
  const meds = useQuery(medsQuery);
  const take = useMutation({
    mutationFn: (id: number) => updateReminder(id, { isTaken: true }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reminders"] });
      toast.success("Marked as taken");
    },
  });
  const takeRef = useRef(take.mutate);
  takeRef.current = take.mutate;

  useEffect(() => {
    const list = reminders.data;
    if (!list) return;
    const check = () => {
      const now = new Date();
      const fired = readFired();
      const medById = new Map((meds.data ?? []).map((m) => [m.id, m]));
      for (const r of list) {
        const med = medById.get(r.medication_id);
        if (!med) continue; // archived or deleted medications don't alert
        const { status, currentDose } = doseStatus(r, now);
        const age = now.getTime() - currentDose.getTime();
        const key = `${r.id}:${currentDose.getTime()}`;
        if (status !== "due" || age > ALERT_WINDOW_MS || fired[key]) continue;
        fired[key] = now.getTime();
        const body = `${med.dosage}${r.message ? ` · ${r.message}` : ""}`;
        toast(`Time for ${med.name}`, {
          description: body,
          duration: 60_000,
          action: { label: "Mark taken", onClick: () => takeRef.current(r.id) },
        });
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification(`Time for ${med.name}`, { body });
        }
      }
      // keep only the last day of alert history
      const cutoff = now.getTime() - 86_400_000;
      window.localStorage.setItem(FIRED_KEY, JSON.stringify(Object.fromEntries(Object.entries(fired).filter(([, t]) => t > cutoff))));
    };
    check();
    const id = window.setInterval(check, 20_000);
    return () => window.clearInterval(id);
  }, [reminders.data, meds.data]);

  return null;
}
