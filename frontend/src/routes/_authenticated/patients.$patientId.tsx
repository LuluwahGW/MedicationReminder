import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Eye } from "lucide-react";

import { PageBand } from "@/components/page-band";
import { PillIcon } from "@/components/pill-icon";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { patientMedsQuery, patientsQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/patients/$patientId")({
  head: () => ({
    meta: [
      { title: "Shared medication list — Medication Reminder" },
      { name: "description", content: "A read-only medication list shared with you." },
      { property: "og:title", content: "Shared medication list — Medication Reminder" },
      { property: "og:description", content: "A read-only medication list shared with you." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PatientPage,
});

function PatientPage() {
  const { patientId } = Route.useParams();
  const id = Number(patientId);
  const patients = useQuery(patientsQuery);
  const meds = useQuery({ ...patientMedsQuery(id), enabled: Number.isFinite(id) });
  const email = patients.data?.find((p) => p.patient_id === id)?.patient_email;
  const list = (meds.data ?? []).filter((m) => !m.archived);

  return (
    <main>
      <PageBand
        title="Medication Reminder"
        subtitle={
          <span className="inline-flex items-center gap-1.5">
            <Eye className="size-4" /> Read only{email ? ` · ${email}` : ""}
          </span>
        }
        actions={
          <Button asChild variant="glass" size="sm" className="rounded-full">
            <Link to="/caregivers">
              <ArrowLeft /> Back
            </Link>
          </Button>
        }
      />
      <div className="relative z-10 mx-auto -mt-8 max-w-xl px-5 pb-16">
        <section className="rounded-3xl border border-border bg-card p-6 shadow-soft">
          <h2 className="text-2xl font-semibold">Meds list</h2>
          <p className="text-sm text-muted-foreground">Current meds</p>
          {meds.isPending ? (
            <Skeleton className="mt-5 h-32 rounded-2xl" />
          ) : meds.error ? (
            <p className="mt-5 rounded-xl bg-destructive/10 p-4 text-sm text-destructive">{meds.error.message}</p>
          ) : list.length === 0 ? (
            <p className="mt-5 rounded-2xl bg-secondary/70 px-4 py-3 text-sm text-muted-foreground">No current medications.</p>
          ) : (
            <ul className="mt-4 divide-y divide-border">
              {list.map((m) => (
                <li key={m.id} className="flex items-center gap-4 py-3.5">
                  <PillIcon id={m.id} />
                  <div>
                    <p className="font-semibold">{m.name}</p>
                    <p className="text-sm text-muted-foreground">{m.dosage}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
