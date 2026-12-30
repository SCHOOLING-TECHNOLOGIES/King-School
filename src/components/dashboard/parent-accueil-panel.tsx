import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CalendarPlus, GraduationCap } from "lucide-react";

import { Carte } from "@/components/ks/carte";
import type { Contexte } from "@/lib/comptes.functions";
import { listerEleves } from "@/lib/scolarite.functions";

export function ParentAccueilPanel({ compte }: { compte: Contexte }) {
  const enfants = useQuery({
    queryKey: ["parent", "enfants", compte.etablissement?.id],
    queryFn: () => listerEleves(),
  });

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h1 className="text-xl">Bonjour {compte.nom.split(" ")[0]}</h1>
        <p className="text-xs text-muted-foreground">
          Espace Parent{compte.etablissement ? ` · ${compte.etablissement.nom}` : ""}
        </p>
      </div>

      <Carte className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <b className="text-sm">Mes enfants</b>
          <span className="rounded-full bg-muted px-2 py-1 text-xs tabular-nums">
            {enfants.data?.length ?? 0}
          </span>
        </div>
        {enfants.isPending ? (
          <p className="text-sm text-muted-foreground">Chargement des enfants rattachés…</p>
        ) : enfants.isError ? (
          <p role="alert" className="text-sm text-bad">Les enfants liés à ce compte n'ont pas pu être chargés.</p>
        ) : enfants.data?.length ? (
          <div className="divide-y divide-border">
            {enfants.data.map((enfant) => (
              <div key={enfant.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted">
                  <GraduationCap className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-sm">{enfant.nom} {enfant.postnom} {enfant.prenom}</b>
                  <span className="block text-xs text-muted-foreground">
                    {enfant.matricule} · {enfant.classe}
                  </span>
                </span>
                {enfant.archive && <span className="text-xs text-muted-foreground">Archivé</span>}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Aucun enfant n'est encore rattaché à ce compte. Demandez à l'école de vérifier la fiche de chaque enfant.
          </p>
        )}
        {enfants.data?.length ? (
          <Link to="/app/$onglet" params={{ onglet: "resultats" }} className="text-sm font-semibold text-primary underline-offset-4 hover:underline">
            Consulter les résultats publiés
          </Link>
        ) : null}
      </Carte>

      <Carte className="flex flex-col gap-2 md:max-w-xl md:p-5">
        <b className="text-sm">Action disponible</b>
        <p className="text-sm text-muted-foreground">Utilisez cet espace pour signaler une absence à l’école.</p>
        <Link to="/app/$onglet" params={{ onglet: "justifier" }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] bg-primary px-4 text-sm font-semibold text-primary-foreground">
          <CalendarPlus className="size-4" /> Signaler une absence
        </Link>
      </Carte>
    </div>
  );
}
