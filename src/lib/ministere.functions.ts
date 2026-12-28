import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { chargerActeur, ErreurMetier, executer, supabaseAdmin } from "./comptes.server";

const db = supabaseAdmin as unknown as SupabaseClient<any>;

/** Une valeur nulle est masquée : groupe trop petit pour rester anonyme. */
export interface GroupeAnonyme {
  nom: string;
  eleves: number | null;
  filles: number | null;
  garcons: number | null;
}

export interface StatistiquesMinistere {
  ecoles: number;
  classes: number;
  enseignants: number;
  total: GroupeAnonyme;
  /** Pourcentage de présents et retardataires sur 30 jours. */
  presence: number | null;
  parVille: (GroupeAnonyme & { ecoles: number })[];
  parNiveau: GroupeAnonyme[];
}

/** Lecture seule. La base calcule les totaux : aucune ligne nominative n'arrive jusqu'ici. */
export const obtenirStatistiquesMinistere = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) =>
    executer(async () => {
      const acteur = await chargerActeur(context.supabase, context.userId);
      if (acteur.role !== "minedu_admin") throw new ErreurMetier("Ces statistiques sont réservées au Ministère.");
      const { data, error } = await db.rpc("statistiques_ministere");
      if (error) throw error;
      return { statistiques: data as StatistiquesMinistere };
    }),
  );
