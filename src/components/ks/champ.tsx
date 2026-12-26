import { useId, type ComponentProps, type ReactNode } from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const libelle = "text-[13px] font-semibold text-muted-foreground";

export function Champ({
  label,
  aide,
  erreur,
  className,
  ...props
}: ComponentProps<typeof Input> & { label: string; aide?: ReactNode; erreur?: string | null }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={libelle}>
        {label}
      </label>
      <Input
        id={id}
        aria-invalid={erreur ? true : undefined}
        aria-describedby={erreur || aide ? `${id}-aide` : undefined}
        className={cn(erreur && "border-bad", className)}
        {...props}
      />
      {(erreur || aide) && (
        <p id={`${id}-aide`} className={cn("text-xs", erreur ? "text-bad" : "text-muted-foreground")}>
          {erreur || aide}
        </p>
      )}
    </div>
  );
}

export function ChampListe({
  label,
  erreur,
  className,
  children,
  ...props
}: ComponentProps<"select"> & { label: string; erreur?: string | null }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={libelle}>
        {label}
      </label>
      <select
        id={id}
        aria-invalid={erreur ? true : undefined}
        aria-describedby={erreur ? `${id}-aide` : undefined}
        className={cn(
          "h-11 w-full rounded-[10px] border border-input bg-muted px-3 text-[15px] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden disabled:opacity-60",
          erreur && "border-bad",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      {erreur && <p id={`${id}-aide`} className="text-xs text-bad">{erreur}</p>}
    </div>
  );
}
