import type { ReactNode } from "react";

/** Lavender header band from the prototype: big title, small subtitle, optional actions. */
export function PageBand({ title, subtitle, actions, children }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <section className="bg-band relative text-band-foreground">
      <div className="mx-auto max-w-5xl px-5 pb-16 pt-10 md:pb-20 md:pt-14">
        {actions && <div className="mb-6 flex justify-end gap-2">{actions}</div>}
        <h1 className="text-center text-4xl font-semibold md:text-5xl">{title}</h1>
        {subtitle && <p className="mt-2 text-center text-band-foreground/80">{subtitle}</p>}
      </div>
      {children && <div className="absolute inset-x-0 bottom-0 translate-y-1/2 px-5">{children}</div>}
    </section>
  );
}
