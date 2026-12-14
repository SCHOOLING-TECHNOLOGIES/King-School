import type { HTMLAttributes } from "react";

import { cn } from "@/lib/utils";

/** Carte de base : bord fin, coins arrondis, ombre discrète. `flush` : lignes collées aux bords. */
export function Carte({
  className,
  flush = false,
  ...props
}: HTMLAttributes<HTMLDivElement> & { flush?: boolean }) {
  return (
    <div
      className={cn(
        "flex flex-col rounded-[14px] border border-border bg-card shadow-card",
        flush ? "overflow-hidden" : "gap-2 p-3",
        className,
      )}
      {...props}
    />
  );
}

export function TitreSection({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cn(
        "mt-1.5 font-sans text-xs font-bold tracking-[0.06em] text-muted-foreground uppercase",
        className,
      )}
      {...props}
    />
  );
}
