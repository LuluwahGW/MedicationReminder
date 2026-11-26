import type { ReactNode } from "react";

import heroImage from "@/assets/hero-pills.jpg";

export function AuthCard({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <main className="relative flex min-h-[calc(100vh-4rem)] items-center justify-center overflow-hidden px-5 py-16">
      <img src={heroImage} alt="" aria-hidden width={1600} height={912} className="absolute inset-0 -z-10 size-full object-cover opacity-70" />
      <div className="absolute inset-0 -z-10 bg-background/40" />
      <div className="w-full max-w-md rounded-3xl border border-border bg-card/95 p-8 shadow-lift backdrop-blur sm:p-10">
        <h1 className="text-center text-3xl font-semibold">{title}</h1>
        <p className="mt-2 text-center text-muted-foreground">{subtitle}</p>
        <div className="mt-8">{children}</div>
      </div>
    </main>
  );
}
