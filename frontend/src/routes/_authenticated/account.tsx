import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Loader2, LogOut, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ConfirmButton } from "@/components/confirm-button";
import { PageBand } from "@/components/page-band";
import { useSignOut } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ApiError, deleteMe, deleteMedication, listArchivedMedications, listMedications, updateMe } from "@/lib/api";
import { setToken } from "@/lib/auth";
import { meQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/account")({
  head: () => ({
    meta: [
      { title: "Account — Medication Reminder" },
      { name: "description", content: "Update your name and email, or delete your account." },
      { property: "og:title", content: "Account — Medication Reminder" },
      { property: "og:description", content: "Manage your Medication Reminder account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AccountPage,
});

/**
 * The service can't delete an account that still has medications, so on a
 * server error we clear them (the user asked to delete everything) and retry.
 */
async function deleteAccountEverything() {
  try {
    await deleteMe();
  } catch (err) {
    if (!(err instanceof ApiError) || err.status < 500) throw err;
    const meds = [...(await listMedications()), ...(await listArchivedMedications())];
    for (const m of meds) await deleteMedication(m.id);
    await deleteMe();
  }
}

function AccountPage() {
  const qc = useQueryClient();
  const me = useQuery(meQuery);
  const signOut = useSignOut();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");

  useEffect(() => {
    if (me.data) {
      setName(me.data.name);
      setEmail(me.data.email);
    }
  }, [me.data]);

  const save = useMutation({
    mutationFn: () => {
      const changes: { name?: string; email?: string } = {};
      if (name.trim() !== me.data?.name) changes.name = name.trim();
      if (email.trim() !== me.data?.email) changes.email = email.trim();
      return updateMe(changes);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["me"] });
      toast.success("Details saved");
    },
    onError: (e) => toast.error(e.message),
  });

  const emailReminders = useMutation({
    mutationFn: (on: boolean) => updateMe({ email_reminders: on }),
    onSuccess: (_data, on) => {
      qc.invalidateQueries({ queryKey: ["me"] });
      toast.success(on ? "Reminder emails are on" : "Reminder emails are off");
    },
    onError: (e) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: deleteAccountEverything,
    onSuccess: async () => {
      await qc.cancelQueries();
      await navigate({ to: "/", replace: true });
      qc.clear();
      setToken(null);
      toast.success("Your account has been deleted");
    },
    onError: (e) => toast.error(e.message, { duration: 10_000 }),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    save.mutate();
  }

  const dirty = !!me.data && (name.trim() !== me.data.name || email.trim() !== me.data.email);

  return (
    <main>
      <PageBand title="Account" subtitle={me.data?.email ?? " "} />
      <div className="relative z-10 mx-auto -mt-8 max-w-xl space-y-6 px-5 pb-16">
        <section className="rounded-3xl border border-border bg-card p-6 shadow-soft">
          <h2 className="text-xl font-semibold">Your details</h2>
          {me.isPending ? (
            <Skeleton className="mt-5 h-40 rounded-2xl" />
          ) : (
            <form onSubmit={onSubmit} className="mt-5 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="acc-name">Name</Label>
                <Input id="acc-name" required value={name} onChange={(e) => setName(e.target.value)} className="h-11" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="acc-email">Email</Label>
                <Input id="acc-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" />
              </div>
              <Button type="submit" className="rounded-full" disabled={!dirty || save.isPending}>
                {save.isPending && <Loader2 className="animate-spin" />} Save changes
              </Button>
            </form>
          )}
        </section>

        <section className="flex items-center justify-between gap-4 rounded-3xl border border-border bg-card p-6 shadow-soft">
          <div>
            <h2 className="text-xl font-semibold">Reminder emails</h2>
            <p className="text-sm text-muted-foreground">
              Get an email at {me.data?.email ?? "your address"} when a dose is due, even if the app is closed.
            </p>
          </div>
          <Switch
            aria-label="Send me reminder emails"
            checked={me.data?.email_reminders ?? true}
            disabled={!me.data || emailReminders.isPending}
            onCheckedChange={(on) => emailReminders.mutate(on)}
          />
        </section>

        <section className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-border bg-card p-6 shadow-soft">
          <div>
            <h2 className="text-xl font-semibold">Sign out</h2>
            <p className="text-sm text-muted-foreground">Sign out on this device.</p>
          </div>
          <Button variant="outline" className="rounded-full" onClick={signOut}>
            <LogOut /> Sign out
          </Button>
        </section>

        <section className="rounded-3xl border border-destructive/30 bg-card p-6 shadow-soft">
          <h2 className="text-xl font-semibold">Delete account</h2>
          <p className="mt-1 text-sm text-muted-foreground">Permanently removes your account, medications and reminders.</p>
          <ConfirmButton
            trigger={
              <Button variant="destructive" className="mt-4 rounded-full" disabled={remove.isPending}>
                {remove.isPending ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete my account
              </Button>
            }
            title="Delete your account?"
            description="This permanently removes your account, all medications and reminders. This can't be undone."
            confirmLabel="Delete everything"
            onConfirm={() => remove.mutate()}
          />
        </section>
      </div>
    </main>
  );
}
