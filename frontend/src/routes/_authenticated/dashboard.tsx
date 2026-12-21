import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Archive, ArchiveRestore, Bell, Check, Pencil, Plus, Search, Share2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ConfirmButton } from "@/components/confirm-button";
import { MedicationDialog } from "@/components/medication-dialog";
import { MotivationBlob } from "@/components/motivation-blob";
import { PageBand } from "@/components/page-band";
import { PillIcon } from "@/components/pill-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { archiveMedication, deleteMedication, restoreMedication, updateReminder, type Medication, type Reminder } from "@/lib/api";
import { archivedMedsQuery, medsQuery, meQuery, remindersQuery } from "@/lib/queries";
import { doseStatus, formatWhen } from "@/lib/schedule";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "My medications — Medication Reminder" },
      { name: "description", content: "Your medication list, upcoming doses and reminders." },
      { property: "og:title", content: "My medications — Medication Reminder" },
      { property: "og:description", content: "Your medication list, upcoming doses and reminders." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Dashboard,
});

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function Dashboard() {
  const me = useQuery(meQuery);
  const meds = useQuery(medsQuery);
  const archived = useQuery(archivedMedsQuery);
  const reminders = useQuery(remindersQuery);
  const [search, setSearch] = useState("");
  const firstName = me.data?.name.split(" ")[0];

  const term = search.trim().toLowerCase();
  const filter = (list: Medication[] | undefined) =>
    (list ?? []).filter((m) => !term || m.name.toLowerCase().includes(term) || m.dosage.toLowerCase().includes(term));

  return (
    <main>
      <PageBand
        title={firstName ? `${greeting()}, ${firstName}` : "Medication Reminder"}
        subtitle="Your medication list"
        actions={
          <Button asChild variant="glass" size="sm" className="rounded-full">
            <Link to="/caregivers">
              <Share2 /> Share
            </Link>
          </Button>
        }
      >
        <div className="mx-auto flex max-w-xl items-center gap-2 rounded-full border border-border bg-card p-1.5 text-card-foreground shadow-lift">
          <Search className="ml-3 size-4 shrink-0 text-muted-foreground" />
          <Input
            aria-label="Search medications"
            placeholder="Search your medications"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-10 border-0 bg-transparent shadow-none focus-visible:ring-0"
          />
          <MedicationDialog
            defaultName={search.trim()}
            trigger={
              <Button size="icon" className="size-10 shrink-0 rounded-full" aria-label="Add a medication">
                <Plus />
              </Button>
            }
          />
        </div>
      </PageBand>

      <div className="mx-auto grid max-w-5xl gap-6 px-5 pb-16 pt-16 md:grid-cols-[1.5fr_1fr]">
        <section className="min-w-0 rounded-3xl border border-border bg-card p-5 shadow-soft sm:p-6">
          <Tabs defaultValue="current">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-2xl font-semibold">Meds list</h2>
                <p className="text-sm text-muted-foreground">Current meds</p>
              </div>
              <TabsList className="rounded-full">
                <TabsTrigger value="current" className="rounded-full">
                  Current {meds.data ? `(${meds.data.length})` : ""}
                </TabsTrigger>
                <TabsTrigger value="archived" className="rounded-full">
                  Archived {archived.data ? `(${archived.data.length})` : ""}
                </TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="current" className="mt-5">
              <MedList loading={meds.isPending} error={meds.error} meds={filter(meds.data)} reminders={reminders.data ?? []} searching={!!term} archived={false} />
            </TabsContent>
            <TabsContent value="archived" className="mt-5">
              <MedList loading={archived.isPending} error={archived.error} meds={filter(archived.data)} reminders={[]} searching={!!term} archived />
            </TabsContent>
          </Tabs>
        </section>

        <aside className="min-w-0 space-y-6">
          <NextUp meds={meds.data ?? []} reminders={reminders.data ?? []} loading={reminders.isPending || meds.isPending} />
          <MotivationBlob />
        </aside>
      </div>
    </main>
  );
}

function MedList({
  meds,
  reminders,
  loading,
  error,
  searching,
  archived,
}: {
  meds: Medication[];
  reminders: Reminder[];
  loading: boolean;
  error: Error | null;
  searching: boolean;
  archived: boolean;
}) {
  if (loading)
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-16 rounded-2xl" />
        ))}
      </div>
    );
  if (error) return <p className="rounded-xl bg-destructive/10 p-4 text-sm text-destructive">{error.message}</p>;
  if (meds.length === 0)
    return (
      <div className="rounded-2xl border border-dashed border-border px-6 py-10 text-center">
        <p className="font-medium">{searching ? "No medications match your search." : archived ? "Nothing archived." : "No medications yet."}</p>
        {!archived && !searching && <p className="mt-1 text-sm text-muted-foreground">Tap the + button to add your first one.</p>}
      </div>
    );
  return (
    <ul className="divide-y divide-border">
      {meds.map((m) => (
        <MedRow key={m.id} med={m} archived={archived} reminders={reminders.filter((r) => r.medication_id === m.id)} />
      ))}
    </ul>
  );
}

function MedRow({ med, reminders, archived }: { med: Medication; reminders: Reminder[]; archived: boolean }) {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["meds"] });
    qc.invalidateQueries({ queryKey: ["reminders"] });
  };
  const archive = useMutation({
    mutationFn: () => archiveMedication(med.id),
    onSuccess: () => {
      refresh();
      toast.success(`${med.name} archived`);
    },
    onError: (e) => toast.error(e.message),
  });
  const restore = useMutation({
    mutationFn: () => restoreMedication(med.id),
    onSuccess: () => {
      refresh();
      toast.success(`${med.name} is back on your list`);
    },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: () => deleteMedication(med.id),
    onSuccess: () => {
      refresh();
      toast.success(`${med.name} deleted`);
    },
    onError: (e) => toast.error(e.message),
  });

  const statuses = reminders.map((r) => doseStatus(r));
  const isDue = statuses.some((st) => st.status === "due");
  const next = statuses
    .map((st) => (st.status === "taken" ? st.next : st.currentDose))
    .sort((x, y) => x.getTime() - y.getTime())[0];

  return (
    <li className="flex items-center gap-4 py-3.5">
      <PillIcon id={med.id} className={cn(archived && "opacity-50 grayscale")} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{med.name}</p>
        <p className="truncate text-sm text-muted-foreground">
          {med.dosage}
          {!archived && (isDue ? " · Due now" : next ? ` · Next ${formatWhen(next)}` : " · No reminder")}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {archived ? (
          <>
            <Button variant="ghost" size="icon" aria-label={`Restore ${med.name}`} disabled={restore.isPending} onClick={() => restore.mutate()}>
              <ArchiveRestore />
            </Button>
            <ConfirmButton
              trigger={
                <Button variant="ghost" size="icon" aria-label={`Delete ${med.name}`} disabled={remove.isPending}>
                  <Trash2 />
                </Button>
              }
              title={`Delete ${med.name}?`}
              description="This removes the medication and all of its reminders for good."
              confirmLabel="Delete"
              onConfirm={() => remove.mutate()}
            />
          </>
        ) : (
          <>
            <MedicationDialog
              medication={med}
              trigger={
                <Button variant="ghost" size="icon" aria-label={`Edit ${med.name}`}>
                  <Pencil />
                </Button>
              }
            />
            <Button variant="ghost" size="icon" aria-label={`Archive ${med.name}`} disabled={archive.isPending} onClick={() => archive.mutate()}>
              <Archive />
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

function NextUp({ meds, reminders, loading }: { meds: Medication[]; reminders: Reminder[]; loading: boolean }) {
  const qc = useQueryClient();
  const take = useMutation({
    mutationFn: (id: number) => updateReminder(id, { isTaken: true }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reminders"] });
      toast.success("Marked as taken");
    },
    onError: (e) => toast.error(e.message),
  });
  const medById = useMemo(() => new Map(meds.map((m) => [m.id, m])), [meds]);
  const items = reminders
    .filter((r) => medById.has(r.medication_id))
    .map((r) => ({ r, s: doseStatus(r) }))
    .filter(({ r, s }) => !(r.frequency === "ONCE" && s.status === "taken"))
    .sort((a, b) => {
      const rank = { due: 0, upcoming: 1, taken: 2 };
      return rank[a.s.status] - rank[b.s.status] || (a.s.status === "taken" ? a.s.next : a.s.currentDose).getTime() - (b.s.status === "taken" ? b.s.next : b.s.currentDose).getTime();
    })
    .slice(0, 4);

  return (
    <section className="rounded-3xl border border-border bg-card p-5 shadow-soft sm:p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">Next up</h2>
        <Link to="/reminders" className="text-sm font-medium text-primary hover:underline">
          All reminders
        </Link>
      </div>
      {loading ? (
        <Skeleton className="mt-4 h-24 rounded-2xl" />
      ) : items.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No reminders scheduled.</p>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {items.map(({ r, s }) => {
            const med = medById.get(r.medication_id)!;
            return (
              <li key={r.id} className={cn("flex items-center gap-3 rounded-2xl px-3.5 py-3", s.status === "due" ? "bg-blush-soft" : "bg-secondary/70")}>
                <Bell className={cn("size-4 shrink-0", s.status === "due" ? "text-blush-foreground" : "text-muted-foreground")} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{med.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {s.status === "taken" ? `Taken · next ${formatWhen(s.next)}` : s.status === "due" ? `Due ${formatWhen(s.currentDose)}` : formatWhen(s.currentDose)}
                  </p>
                </div>
                {s.status === "taken" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-xs font-medium text-success">
                    <Check className="size-3.5" /> Taken
                  </span>
                ) : (
                  <Button size="sm" variant={s.status === "due" ? "default" : "outline"} className="rounded-full" disabled={take.isPending} onClick={() => take.mutate(r.id)}>
                    Take
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
