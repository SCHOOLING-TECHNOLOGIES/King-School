import { Link } from "@tanstack/react-router";
import { CalendarPlus } from "lucide-react";

import { Carte } from "@/components/ks/carte";
import type { Contexte } from "@/lib/comptes.functions";

export function ParentAccueilPanel({ compte }: { compte: Contexte }) {
  return <div className="flex flex-col gap-3">
    <div><h1 className="text-xl">Bonjour {compte.nom.split(" ")[0]}</h1><p className="text-xs text-muted-foreground">Espace Parent</p></div>
    <Carte className="flex flex-col gap-2 md:max-w-xl md:p-5"><b className="text-sm">Action disponible</b><p className="text-sm text-muted-foreground">Utilisez cet espace pour signaler une absence à l’école.</p>
      <Link to="/app/$onglet" params={{ onglet: "justifier" }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] bg-primary px-4 text-sm font-semibold text-primary-foreground"><CalendarPlus className="size-4" /> Signaler une absence</Link>
    </Carte>
  </div>;
}
