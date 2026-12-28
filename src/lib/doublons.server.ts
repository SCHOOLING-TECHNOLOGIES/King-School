import type { SupabaseClient } from "@supabase/supabase-js";

import { ErreurMetier, supabaseAdmin } from "./comptes.server";
import { estMemeIdentiteEleve, type IdentiteEleve } from "./identite-eleve";

const db = supabaseAdmin as unknown as SupabaseClient<any>;

/** Refuse une identité déjà présente dans l'école, quand la date de naissance est connue. */
export async function refuserDoublon(etablissementId: string, eleve: IdentiteEleve): Promise<void> {
  if (!eleve.dateNaissance) return;
  const { data, error } = await db.from("students").select("matricule, nom, postnom, prenom, date_naissance")
    .eq("etablissement_id", etablissementId).eq("date_naissance", eleve.dateNaissance);
  if (error) throw error;
  const doublon = (data ?? []).find((c) => estMemeIdentiteEleve(eleve, { ...c, dateNaissance: c.date_naissance } as IdentiteEleve));
  if (doublon) {
    throw new ErreurMetier(`Doublon probable : le dossier ${doublon.matricule} existe déjà dans cette école. Ouvrez la fiche existante ou vérifiez l'identité avant de poursuivre.`);
  }
}
