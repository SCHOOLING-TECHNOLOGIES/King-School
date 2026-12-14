import type { ReactNode } from "react";

export function EtatVide({
  icone,
  titre,
  children,
}: {
  icone: ReactNode;
  titre: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[14px] border border-dashed border-border bg-muted/60 px-5 py-10 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-info-soft text-info [&_svg]:size-6">
        {icone}
      </span>
      <h2 className="text-lg">{titre}</h2>
      <div className="max-w-[30ch] text-sm text-muted-foreground">{children}</div>
    </div>
  );
}
