import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ChevronRight, Copy, Link2, Loader2, UserMinus } from "lucide-react";
import { toast } from "sonner";

import { ConfirmButton } from "@/components/confirm-button";
import { PageBand } from "@/components/page-band";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { createInviteLink, removeCaregiver, type InviteLink } from "@/lib/api";
import { caregiversQuery, patientsQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/caregivers")({
  head: () => ({
    meta: [
      { title: "Caregivers — Medication Reminder" },
      { name: "description", content: "Share your medication list with someone you trust, and see the people you care for." },
      { property: "og:title", content: "Caregivers — Medication Reminder" },
      { property: "og:description", content: "Share your medication list with someone you trust." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CaregiversPage,
});

function initials(nameOrEmail: string) {
  return nameOrEmail
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

function CaregiversPage() {
  return (
    <main>
      <PageBand title="Caregivers" subtitle="Share with the people who help you" />
      <div className="relative z-10 mx-auto -mt-8 max-w-3xl space-y-6 px-5 pb-16">
        <ShareCard />
        <MyCaregivers />
        <MyPatients />
      </div>
    </main>
  );
}

function ShareCard() {
  const [link, setLink] = useState<InviteLink | null>(null);
  const create = useMutation({ mutationFn: createInviteLink, onSuccess: setLink, onError: (e) => toast.error(e.message) });
  const url = link ? `${window.location.origin}/invite/${link.token}` : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy — select the link and copy it instead");
    }
  }

  return (
    <section className="rounded-3xl border border-border bg-card p-6 shadow-soft">
      <h2 className="text-xl font-semibold">Share it with your caring one</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Create a private link and send it to someone you trust. After they accept, they can see your current medications (read-only).
      </p>
      {link ? (
        <div className="mt-5 space-y-2">
          <div className="flex gap-2">
            <Input readOnly value={url} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} className="h-11 font-mono text-xs" />
            <Button onClick={copy} className="h-11 rounded-full">
              <Copy /> Copy
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Works once · expires {new Date(link.expires_at).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}
          </p>
        </div>
      ) : (
        <Button className="mt-5 rounded-full" disabled={create.isPending} onClick={() => create.mutate()}>
          {create.isPending ? <Loader2 className="animate-spin" /> : <Link2 />} Create invite link
        </Button>
      )}
    </section>
  );
}

function MyCaregivers() {
  const qc = useQueryClient();
  const q = useQuery(caregiversQuery);
  const remove = useMutation({
    mutationFn: (cgId: number) => removeCaregiver(cgId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["caregivers"] });
      toast.success("Caregiver removed");
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <section className="rounded-3xl border border-border bg-card p-6 shadow-soft">
      <h2 className="text-xl font-semibold">My caregivers</h2>
      <p className="mt-1 text-sm text-muted-foreground">People who can see your medication list.</p>
      {q.isPending ? (
        <Skeleton className="mt-4 h-16 rounded-2xl" />
      ) : q.error ? (
        <p className="mt-4 text-sm text-destructive">{q.error.message}</p>
      ) : q.data.length === 0 ? (
        <p className="mt-4 rounded-2xl bg-secondary/70 px-4 py-3 text-sm text-muted-foreground">No one yet — create an invite link above.</p>
      ) : (
        <ul className="mt-4 divide-y divide-border">
          {q.data.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-3">
              <span className="grid size-10 place-items-center rounded-full bg-blush-soft text-sm font-semibold text-blush-foreground">
                {initials(c.caregiver_name ?? c.caregiver_email)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{c.caregiver_name ?? c.caregiver_email}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {c.caregiver_email} · {c.status === "ACCEPTED" ? "Active" : "Pending"}
                </p>
              </div>
              <ConfirmButton
                trigger={
                  <Button variant="ghost" size="sm" className="rounded-full" disabled={remove.isPending}>
                    <UserMinus /> Remove
                  </Button>
                }
                title="Remove this caregiver?"
                description={`${c.caregiver_name ?? c.caregiver_email} will no longer be able to see your medications.`}
                confirmLabel="Remove"
                onConfirm={() => remove.mutate(c.cg_id)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MyPatients() {
  const q = useQuery(patientsQuery);
  return (
    <section className="rounded-3xl border border-border bg-card p-6 shadow-soft">
      <h2 className="text-xl font-semibold">People I care for</h2>
      <p className="mt-1 text-sm text-muted-foreground">When someone shares their list with you, it shows up here.</p>
      {q.isPending ? (
        <Skeleton className="mt-4 h-16 rounded-2xl" />
      ) : q.error ? (
        <p className="mt-4 text-sm text-destructive">{q.error.message}</p>
      ) : q.data.length === 0 ? (
        <p className="mt-4 rounded-2xl bg-secondary/70 px-4 py-3 text-sm text-muted-foreground">No one has shared their list with you yet.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {q.data.map((p) => {
            const active = p.medications.filter((m) => !m.archived).length;
            return (
              <li key={p.patient_id}>
                <Link
                  to="/patients/$patientId"
                  params={{ patientId: String(p.patient_id) }}
                  className="flex items-center gap-3 rounded-2xl bg-secondary/70 px-4 py-3 transition hover:bg-secondary"
                >
                  <span className="grid size-10 place-items-center rounded-full bg-primary-soft text-sm font-semibold text-secondary-foreground">
                    {initials(p.patient_email)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{p.patient_email}</p>
                    <p className="text-sm text-muted-foreground">
                      {active} medication{active === 1 ? "" : "s"}
                    </p>
                  </div>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
