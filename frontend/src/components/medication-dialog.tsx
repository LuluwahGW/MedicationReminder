import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import { BellPlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ReminderFields, defaultReminderDraft, type ReminderDraft } from "@/components/reminder-fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { createMedication, createReminder, deleteReminder, updateMedication, type Medication } from "@/lib/api";
import { remindersQuery } from "@/lib/queries";
import { formatWhen, frequencyLabel, nextOccurrence, parseLocal } from "@/lib/schedule";

function reminderPayload(medication: Medication, draft: ReminderDraft) {
  return {
    medication_id: medication.id,
    name: medication.name,
    reminder_time: `${draft.time}:00`,
    frequency: draft.frequency,
    message: draft.message.trim(),
  };
}

export function MedicationDialog({ medication, trigger, defaultName = "" }: { medication?: Medication; trigger: ReactNode; defaultName?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-lg">
        {open && <MedicationForm medication={medication} defaultName={defaultName} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function MedicationForm({ medication, defaultName, onDone }: { medication?: Medication | undefined; defaultName: string; onDone: () => void }) {
  const qc = useQueryClient();
  const editing = !!medication;
  const [name, setName] = useState(medication?.name ?? defaultName);
  const [dosage, setDosage] = useState(medication?.dosage ?? "");
  const [remind, setRemind] = useState(true);
  const [draft, setDraft] = useState<ReminderDraft>(defaultReminderDraft);
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      if (medication) return updateMedication(medication.id, { name: name.trim(), dosage: dosage.trim() });
      const med = await createMedication({ name: name.trim(), dosage: dosage.trim() });
      if (remind) await createReminder(reminderPayload(med, draft));
      return med;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["meds"] });
      qc.invalidateQueries({ queryKey: ["reminders"] });
      toast.success(editing ? "Medication updated" : remind ? "Medication and reminder added" : "Medication added");
      onDone();
    },
    onError: (e) => setError(e.message),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    save.mutate();
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="font-display text-2xl">{editing ? "Edit medication" : "Add a medication"}</DialogTitle>
        <DialogDescription>{editing ? "Update the details or manage its reminders." : "Add it to your list and set when to take it."}</DialogDescription>
      </DialogHeader>
      <form onSubmit={onSubmit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
          <div className="space-y-2">
            <Label htmlFor="med-name">Name of medication</Label>
            <Input id="med-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Vitamin D" className="h-11" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="med-dosage">Dosage</Label>
            <Input id="med-dosage" required value={dosage} onChange={(e) => setDosage(e.target.value)} placeholder="e.g. 1 tablet" className="h-11" />
          </div>
        </div>
        {!editing && (
          <div className="space-y-4 rounded-2xl bg-secondary/70 p-4">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="font-medium">Remind me to take it</span>
              <Switch checked={remind} onCheckedChange={setRemind} aria-label="Remind me to take it" />
            </label>
            {remind && <ReminderFields idPrefix="new" value={draft} onChange={setDraft} />}
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={save.isPending} className="h-11 w-full rounded-full text-base">
          {save.isPending && <Loader2 className="animate-spin" />} {editing ? "Save changes" : "Add medication"}
        </Button>
      </form>
      {medication && <MedicationReminders medication={medication} />}
    </>
  );
}

function MedicationReminders({ medication }: { medication: Medication }) {
  const qc = useQueryClient();
  const reminders = useQuery(remindersQuery);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<ReminderDraft>(defaultReminderDraft);
  const mine = (reminders.data ?? []).filter((r) => r.medication_id === medication.id);

  const add = useMutation({
    mutationFn: () => createReminder(reminderPayload(medication, draft)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reminders"] });
      toast.success("Reminder added");
      setAdding(false);
      setDraft(defaultReminderDraft());
    },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: number) => deleteReminder(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["reminders"] }),
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="border-t border-border pt-5">
      <h3 className="font-display text-lg font-semibold">Reminders</h3>
      {mine.length === 0 && !adding && <p className="mt-1 text-sm text-muted-foreground">No reminders for this medication yet.</p>}
      <ul className="mt-3 space-y-2">
        {mine.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 rounded-xl bg-secondary/70 px-4 py-3 text-sm">
            <div>
              <p className="font-medium">{frequencyLabel[r.frequency]}</p>
              <p className="text-muted-foreground">Next: {formatWhen(nextOccurrence(parseLocal(r.reminder_time), r.frequency))}</p>
            </div>
            <Button variant="ghost" size="icon" aria-label="Delete reminder" disabled={remove.isPending} onClick={() => remove.mutate(r.id)}>
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      {adding ? (
        <div className="mt-3 space-y-4 rounded-2xl border border-border p-4">
          <ReminderFields idPrefix="extra" value={draft} onChange={setDraft} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button className="rounded-full" disabled={add.isPending || !draft.time} onClick={() => add.mutate()}>
              {add.isPending && <Loader2 className="animate-spin" />} Add reminder
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="outline" className="mt-3 rounded-full" onClick={() => setAdding(true)}>
          <BellPlus /> Add a reminder
        </Button>
      )}
    </div>
  );
}
