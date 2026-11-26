import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Bell, HeartHandshake, ListChecks, LogOut, Pill, UserRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { setToken, useToken } from "@/lib/auth";

const nav = [
  { to: "/dashboard", label: "Medications", icon: ListChecks },
  { to: "/reminders", label: "Reminders", icon: Bell },
  { to: "/caregivers", label: "Caregivers", icon: HeartHandshake },
  { to: "/account", label: "Account", icon: UserRound },
] as const;

export function useSignOut() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    setToken(null);
    navigate({ to: "/login", replace: true });
  };
}

export function SiteHeader() {
  const token = useToken();
  const signOut = useSignOut();

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5">
          <Link to={token ? "/dashboard" : "/"} className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-full bg-primary text-primary-foreground">
              <Pill className="size-4" />
            </span>
            <span className="whitespace-nowrap font-display text-base font-semibold sm:text-lg">Medication Reminder</span>
          </Link>
          {token ? (
            <nav className="flex items-center gap-1">
              <div className="hidden items-center gap-1 md:flex">
                {nav.map(({ to, label }) => (
                  <Link
                    key={to}
                    to={to}
                    className="rounded-full px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                    activeProps={{ className: "bg-primary-soft text-secondary-foreground" }}
                  >
                    {label}
                  </Link>
                ))}
              </div>
              <Button variant="ghost" size="sm" onClick={signOut} className="rounded-full">
                <LogOut /> <span className="hidden sm:inline">Sign out</span>
              </Button>
            </nav>
          ) : (
            <nav className="flex items-center gap-2">
              <Button asChild variant="ghost" size="sm" className="rounded-full">
                <Link to="/login">Log in</Link>
              </Button>
              <Button asChild size="sm" className="rounded-full">
                <Link to="/signup">Sign up</Link>
              </Button>
            </nav>
          )}
        </div>
      </header>
      {token && (
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur md:hidden">
          <div className="grid grid-cols-4">
            {nav.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                className="flex flex-col items-center gap-1 py-2.5 text-xs font-medium text-muted-foreground"
                activeProps={{ className: "text-primary" }}
              >
                <Icon className="size-5" />
                {label}
              </Link>
            ))}
          </div>
        </nav>
      )}
    </>
  );
}
