import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";

import type { Role } from "./roles";

/**
 * Un accès est valable si le compte est actif et, hors Plateforme et Ministère, si son école l'est aussi.
 * Mêmes règles que private.has_role, qui n'est plus appelable par l'API : on lit ici les lignes
 * avec les droits du compte connecté (RLS), et une école invisible vaut un refus.
 */
export async function accesValide(
  supabase: SupabaseClient<Database>,
  compte: { role: Role; actif: boolean; etablissementId: string | null },
): Promise<boolean> {
  if (!compte.actif) return false;
  if (compte.role === "plateforme" || compte.role === "minedu_admin") return compte.etablissementId === null;
  if (!compte.etablissementId) return false;
  const { data, error } = await supabase
    .from("etablissements")
    .select("actif")
    .eq("id", compte.etablissementId)
    .maybeSingle();
  if (error) throw error;
  return data?.actif === true;
}
