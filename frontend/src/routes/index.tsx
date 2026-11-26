import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BellRing, HeartHandshake, Users } from "lucide-react";

import heroImage from "@/assets/hero-pills.jpg";
import { LoginForm } from "@/components/login-form";
import { Button } from "@/components/ui/button";
import { useToken } from "@/lib/auth";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Medication Reminder — Never miss a dose" },
      { name: "description", content: "Keep your medication list, get reminded when it's time, and share it with the people who care for you." },
      { property: "og:title", content: "Medication Reminder — Never miss a dose" },
      { property: "og:description", content: "Keep your medication list, get reminded when it's time, and share it with caregivers." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const cards = [
  { icon: BellRing, title: "Medication reminder", text: "Keep every medication in one list and get a gentle nudge when a dose is due — daily, weekly, monthly or just once." },
  { icon: HeartHandshake, title: "Share with caregivers", text: "Send a private invite link to someone you trust so they can see your medication list, read-only." },
  { icon: Users, title: "Who is this for?", text: "People managing several medications, family members helping a loved one, and busy adults who just need a reminder." },
];

function Index() {
  const token = useToken();

  return (
    <main>
      <section className="px-5 pb-10 pt-14 text-center">
        <h1 className="text-5xl font-semibold md:text-6xl">Medication Reminder</h1>
        <p className="mt-3 text-lg text-muted-foreground">Your doses, on time — gently.</p>
      </section>

      <section className="relative isolate overflow-hidden">
        <img src={heroImage} alt="Pink and white capsules scattered on a soft lavender background" width={1600} height={912} className="absolute inset-0 -z-10 size-full object-cover" />
        <div className="mx-auto flex min-h-[520px] max-w-6xl items-center justify-center px-5 py-16">
          <div className="w-full max-w-sm rounded-3xl border border-border bg-card/95 p-7 shadow-lift backdrop-blur">
            {token ? (
              <div className="text-center">
                <h2 className="text-2xl font-semibold">Welcome back</h2>
                <p className="mt-2 text-sm text-muted-foreground">Your medication list is ready for you.</p>
                <Button asChild className="mt-6 h-11 w-full rounded-full text-base">
                  <Link to="/dashboard">
                    Open my medications <ArrowRight />
                  </Link>
                </Button>
              </div>
            ) : (
              <>
                <h2 className="mb-5 text-center text-2xl font-semibold">Sign in</h2>
                <LoginForm />
              </>
            )}
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-5 px-5 py-16 sm:grid-cols-3">
        {cards.map(({ icon: Icon, title, text }) => (
          <div key={title} className="rounded-3xl border border-border bg-secondary/60 p-7 text-center shadow-soft">
            <span className="mx-auto grid size-11 place-items-center rounded-2xl bg-card text-primary shadow-soft">
              <Icon className="size-5" />
            </span>
            <h3 className="mt-4 text-lg font-semibold">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
