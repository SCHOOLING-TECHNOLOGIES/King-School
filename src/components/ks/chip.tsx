import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type TonChip = "ok" | "warn" | "bad" | "info" | "mute";

const TONS: Record<TonChip, string> = {
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
  info: "bg-info-soft text-info",
  mute: "bg-mute text-muted-foreground",
};

export function Chip({
  ton = "mute",
  className,
  children,
}: {
  ton?: TonChip;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        TONS[ton],
        className,
      )}
    >
      {children}
    </span>
  );
}
