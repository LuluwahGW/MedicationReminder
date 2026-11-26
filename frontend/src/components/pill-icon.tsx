import { Pill } from "lucide-react";

import { cn } from "@/lib/utils";

const tones = ["bg-pill-1", "bg-pill-2", "bg-pill-3", "bg-pill-4", "bg-pill-5"];

export function PillIcon({ id, className }: { id: number; className?: string }) {
  return (
    <span className={cn("grid size-10 shrink-0 place-items-center rounded-full text-foreground/80 ring-4 ring-card", tones[id % tones.length], className)}>
      <Pill className="size-4.5" />
    </span>
  );
}
