import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-8 shrink-0", className)} aria-hidden="true">
      <rect width="64" height="64" rx="16" className="fill-primary" />
      <path d="M14 44l-4-22 12 9 10-15 10 15 12-9-4 22z" className="fill-sun" />
      <rect x="14" y="47" width="36" height="5" rx="2.5" className="fill-sun" />
    </svg>
  );
}

/** Nom du produit. `surSombre` : variante posée sur un fond bleu profond. */
export function Brand({ className, surSombre = false }: { className?: string; surSombre?: boolean }) {
  return (
    <span className={cn("font-display text-xl font-extrabold tracking-tight", className)}>
      KIN <span className={surSombre ? "text-sun" : "text-brand"}>SCHOOL</span>
    </span>
  );
}
