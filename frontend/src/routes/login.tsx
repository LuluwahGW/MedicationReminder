import { createFileRoute } from "@tanstack/react-router";

import { AuthCard } from "@/components/auth-card";
import { LoginForm } from "@/components/login-form";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string | undefined } => ({
    redirect: typeof search["redirect"] === "string" ? search["redirect"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Log in — Medication Reminder" },
      { name: "description", content: "Log in to see your medications, reminders and caregivers." },
      { property: "og:title", content: "Log in — Medication Reminder" },
      { property: "og:description", content: "Log in to your Medication Reminder account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const { redirect } = Route.useSearch();
  return (
    <AuthCard title="Welcome back" subtitle="Log in to see your medications and reminders.">
      <LoginForm redirect={redirect} />
    </AuthCard>
  );
}
