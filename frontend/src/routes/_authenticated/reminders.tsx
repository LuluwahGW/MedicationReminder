import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { BellRing, Check, Loader2, Pencil, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";

import { ConfirmButton } from "@/components/confirm-button";
import { PageBand } from "@/components/page-band";
import { PillIcon } from "@/components/pill-icon";
import { ReminderFields, type ReminderDraft } from "@/components/reminder-fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { deleteReminder, updateReminder, type Medication, type Reminder } from "@/lib/api";
import { medsQuery, remindersQuery } from "@/lib/queries";
import { doseStatus, formatWhen, frequencyLabel, parseLocal, toLocalInput, type DoseStatus } from "@/lib/schedule";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/reminders")({
  head: () => ({
    meta: [
      { title: "Reminders — Medication Reminder" },
      { name: "description", content: "See every reminder, mark doses as taken and change their schedule." },
      { property: "og:title", content: "Reminders — Medication Reminder" },
      { property: "og:description", content: "See every reminder and mark doses as taken." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RemindersPage,
});

function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

function AlertsToggle() {
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");
  useEffect(() => setPerm("Notification" in window ? Notification.permission : "unsupported"), []);
  if (perm === "unsupported") return null;
  if (perm === "granted")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-band-foreground/15 px-3 py-1.5 text-sm">
        <Check className="size-4" /> Alerts on
      </span>
    );
  return (
    <Button
      variant="glass"
      size="sm"
      className="rounded-full"
      disabled={perm === "denied"}
      onClick={async () => setPerm(await Notification.requestPermission())}
    >
      <BellRing /> {perm === "denied" ? "Alerts blocked in browser" : "Turn on alerts"}
    </Button>
  );
}

function RemindersPage() {
  const reminders = useQuery(remindersQuery);
  const meds = useQuery(medsQuery);
  const now = useNow();
  const medById = new Map((meds.data ?? []).map((m) => [m.id, m]));
  const rows = (reminders.data ?? [])
    .filter((r) => medById.has(r.medication_id))
    .map((r) => ({ r, s: doseStatus(r, now) }));
  const due = rows.filter((x) => x.s.status === "due").sort((a, b) => a.s.currentDose.getTime() - b.s.currentDose.getTime());
  const later = rows.filter((x) => x.s.status !== "due").sort((a, b) => a.s.next.getTime() - b.s.next.getTime());
  const loading = reminders.isPending || meds.isPending;

  return (
    <main>
      <PageBand title="Reminders" subtitle="Alerts appear while this site is open" actions={<AlertsToggle />} />
      <div className="relative z-10 mx-auto -mt-8 max-w-3xl space-y-6 px-5 pb-16">
        {loading ? (
          <Skeleton className="h-40 rounded-3xl" />
        ) : reminders.error ? (
          <p className="rounded-3xl bg-destructive/10 p-6 text-destructive">{reminders.error.message}</p>
        ) : rows.length === 0 ? (
          <div className="rounded-3xl border border-border bg-card p-10 text-center shadow-soft">
            <p className="font-semibold">No reminders yet</p>
            <p className="mt-1 text-sm text-muted-foreground">Add a medication and switch on “Remind me to take it”.</p>
            <Button asChild className="mt-5 rounded-full">
              <Link to="/dashboard">Go to my medications</Link>
            </Button>
          </div>
        ) : (
          <>
            {due.length > 0 && <ReminderGroup title="Due now" items={due} medById={medById} highlight />}
            {later.length > 0 && <ReminderGroup title="Coming up" items={later} medById={medById} />}
          </>
        )}
      </div>
    </main>
  );
}

function ReminderGroup({
  title,
  items,
  medById,
  highlight,
}: {
  title: string;
  items: { r: Reminder; s: DoseStatus }[];
  medById: Map<number, Medication>;
  highlight?: boolean;
}) {
  return (
    <section className={cn("rounded-3xl border bg-card p-5 shadow-soft sm:p-6", highlight ? "border-blush" : "border-border")}>
      <h2 className="text-xl font-semibold">{title}</h2>
      <ul className="mt-3 divide-y divide-border">
        {items.map(({ r, s }) => (
          <ReminderRow key={r.id} reminder={r} status={s} med={medById.get(r.medication_id)!} />
        ))}
      </ul>
    </section>
  );
}

function ReminderRow({ reminder: r, status: s, med }: { reminder: Reminder; status: DoseStatus; med: Medication }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["reminders"] });
  const setTaken = useMutation({
    mutationFn: (isTaken: boolean) => updateReminder(r.id, { isTaken }),
    onSuccess: (_d, isTaken) => {
      refresh();
      toast.success(isTaken ? `${med.name} marked as taken` : "Marked as not taken");
    },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: () => deleteReminder(r.id),
    onSuccess: () => {
      refresh();
      toast.success("Reminder deleted");
    },
    onError: (e) => toast.error(e.message),
  });

  const when =
    s.status === "taken"
      ? r.frequency === "ONCE"
        ? `Taken · was ${formatWhen(s.currentDose)}`
        : `Taken · next ${formatWhen(s.next)}`
      : s.status === "due"
        ? `Due ${formatWhen(s.currentDose)}`
        : formatWhen(s.currentDose);

  return (
    <li className="flex flex-wrap items-center gap-4 py-4">
      <PillIcon id={med.id} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {med.name} <span className="font-normal text-muted-foreground">· {med.dosage}</span>
        </p>
        <p className={cn("text-sm", s.status === "due" ? "font-medium text-blush-foreground" : "text-muted-foreground")}>{when}</p>
        <p className="text-xs text-muted-foreground">
          {frequencyLabel[r.frequency]}
          {r.message && ` · ${r.message}`}
        </p>
      </div>
      <div className="flex items-center gap-1">
        {s.status === "taken" ? (
          <Button variant="ghost" size="sm" className="rounded-full" disabled={setTaken.isPending} onClick={() => setTaken.mutate(false)}>
            <Undo2 /> Undo
          </Button>
        ) : (
          <Button size="sm" variant={s.status === "due" ? "default" : "outline"} className="rounded-full" disabled={setTaken.isPending} onClick={() => setTaken.mutate(true)}>
            <Check /> Taken
          </Button>
        )}
        <EditReminderDialog reminder={r} medName={med.name} />
        <ConfirmButton
          trigger={
            <Button variant="ghost" size="icon" aria-label={`Delete reminder for ${med.name}`} disabled={remove.isPending}>
              <Trash2 />
            </Button>
          }
          title="Delete this reminder?"
          description={`You won't be reminded about ${med.name} at this time anymore. The medication stays on your list.`}
          confirmLabel="Delete"
          onConfirm={() => remove.mutate()}
        />
      </div>
    </li>
  );
}

function EditReminderDialog({ reminder, medName }: { reminder: Reminder; medName: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ReminderDraft>(() => ({
    time: toLocalInput(parseLocal(reminder.reminder_time)),
    frequency: reminder.frequency,
    message: reminder.message,
  }));
  const save = useMutation({
    mutationFn: () => updateReminder(reminder.id, { reminder_time: `${draft.time}:00`, frequency: draft.frequency, message: draft.message.trim() }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reminders"] });
      toast.success("Reminder updated");
      setOpen(false);
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Edit reminder for ${medName}`}>
          <Pencil />
        </Button>
      </DialogTrigger>
      <DialogContent className="rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Edit reminder</DialogTitle>
          <DialogDescription>{medName}</DialogDescription>
        </DialogHeader>
        <ReminderFields idPrefix={`edit-${reminder.id}`} value={draft} onChange={setDraft} />
        <Button className="h-11 rounded-full" disabled={save.isPending || !draft.time} onClick={() => save.mutate()}>
          {save.isPending && <Loader2 className="animate-spin" />} Save
        </Button>
      </DialogContent>
    </Dialog>
  );
}
