import { CalendarClock } from "lucide-react";

import { EtatVide } from "@/components/ks/etat-vide";
import type { Contexte } from "@/lib/comptes-client";

/**
 * The weekly timetable table is not provisioned in the current Supabase
 * environments. Keep the route visible without retaining TanStack handlers.
 */
export function HorairesPanel({ compte }: { compte: Contexte }) {
  const role = compte.role;
  const titre = role === "prof" ? "Mon horaire" : role === "parent" ? "Horaire de la classe" : "Horaires";
  return (
    <div className="flex flex-col gap-3">
      <div>
        <h1 className="text-xl">{titre}</h1>
        <p className="text-xs text-muted-foreground">Grille hebdomadaire par jour et période.</p>
      </div>
      <EtatVide icone={<CalendarClock />} titre="Grille non provisionnée">
        <p>
          Le module Horaires est temporairement indisponible : la table des horaires
          de cours n'existe pas encore dans la base de cet environnement.
          La consultation et la gestion des périodes seront réactivées après validation
          du schéma SQL et des contraintes d'affectation des professeurs.
        </p>
      </EtatVide>
    </div>
  );
}
