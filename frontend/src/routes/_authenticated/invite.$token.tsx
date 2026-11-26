import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HeartHandshake, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { acceptInvite, previewInvite } from "@/lib/api";

export const Route = createFileRoute("/_authenticated/invite/$token")({
  head: () => ({
    meta: [
      { title: "Caregiver invite — Medication Reminder" },
      { name: "description", content: "Someone invited you to help keep track of their medications." },
      { property: "og:title", content: "Caregiver invite — Medication Reminder" },
      { property: "og:description", content: "Someone invited you to help keep track of their medications." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: InvitePage,
});

function InvitePage() {
  const { token } = Route.useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const preview = useQuery({ queryKey: ["invite", token], queryFn: () => previewInvite(token), retry: false });
  const accept = useMutation({
    mutationFn: () => acceptInvite(token),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["patients"] });
      toast.success("You're now a caregiver");
      navigate({ to: "/caregivers" });
    },
  });

  const who = preview.data ? (preview.data.patient_name ?? preview.data.patient_email) : "";

  return (
    <main className="bg-calm flex min-h-[calc(100vh-4rem)] items-center justify-center px-5 py-16">
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-8 text-center shadow-lift">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-blush-soft text-blush-foreground">
          <HeartHandshake className="size-6" />
        </span>
        {preview.isPending ? (
          <div className="mt-6 space-y-3">
            <Skeleton className="mx-auto h-7 w-3/4" />
            <Skeleton className="mx-auto h-4 w-1/2" />
          </div>
        ) : preview.error ? (
          <>
            <h1 className="mt-5 text-2xl font-semibold">This invite can't be used</h1>
            <p className="mt-2 text-muted-foreground">{preview.error.message}</p>
            <Button asChild variant="outline" className="mt-6 rounded-full">
              <Link to="/dashboard">Go to my medications</Link>
            </Button>
          </>
        ) : (
          <>
            <h1 className="mt-5 text-2xl font-semibold">{who} invited you</h1>
            <p className="mt-2 text-muted-foreground">
              Accept to become their caregiver and see their medication list. They can remove you at any time.
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {preview.data.patient_email} · expires {new Date(preview.data.expires_at).toLocaleDateString([], { month: "short", day: "numeric" })}
            </p>
            {accept.error && (
              <p role="alert" className="mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {accept.error.message}
              </p>
            )}
            <div className="mt-6 flex flex-col gap-2">
              <Button className="h-11 rounded-full text-base" disabled={accept.isPending} onClick={() => accept.mutate()}>
                {accept.isPending && <Loader2 className="animate-spin" />} Accept invite
              </Button>
              <Button asChild variant="ghost" className="rounded-full">
                <Link to="/dashboard">Not now</Link>
              </Button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
