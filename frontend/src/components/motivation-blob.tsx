import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";

import { motivationQuery } from "@/lib/queries";

export function MotivationBlob() {
  const q = useQuery(motivationQuery);
  const text = q.data ?? (q.isError ? "Small steps every day add up." : "");
  return (
    <div className="relative mx-auto grid aspect-square w-full max-w-72 place-items-center">
      <div className="blob absolute inset-0 bg-blush shadow-lift" aria-hidden />
      <div className="relative px-10 text-center">
        <p className="text-xs font-semibold uppercase tracking-widest text-blush-foreground/70">Today's thought</p>
        <p className="mt-3 font-display text-xl leading-snug text-blush-foreground" aria-live="polite">
          {q.isPending ? "…" : `“${text}”`}
        </p>
        <button
          type="button"
          onClick={() => q.refetch()}
          className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-card/60 px-3 py-1.5 text-xs font-medium text-blush-foreground transition hover:bg-card/90"
        >
          <RefreshCw className={q.isFetching ? "size-3.5 animate-spin" : "size-3.5"} /> Another one
        </button>
      </div>
    </div>
  );
}
