// Plafonds de l'offre d'une école : jamais importé par un composant.
import type { SupabaseClient } from "@supabase/supabase-js";

import { baseAncienne } from "./base-a-jour";
import { abonnementActif, ErreurMetier, supabaseAdmin } from "./comptes.server";
import { PLAFONDS, refusPlafond, type CodePlafond, type Plafond } from "./offres";

const db = supabaseAdmin as unknown as SupabaseClient<any>;

async function compter(etablissementId: string, code: CodePlafond): Promise<number> {
  const table = { active_classes: "classes", students: "students", receipts_issued: "paiements" }[code];
  let requete = db.from(table).select("id", { count: "exact", head: true }).eq("etablissement_id", etablissementId);
  if (code === "active_classes") requete = requete.eq("archivee", false);
  if (code === "students") requete = requete.eq("archive", false);
  if (code === "receipts_issued") {
    const maintenant = new Date();
    requete = requete.gte("created_at", new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), 1)).toISOString());
  }
  const { count, error } = await requete;
  // Module Caisse pas encore installé dans la base : aucun reçu n'existe.
  if (code === "receipts_issued" && baseAncienne(error)) return 0;
  if (error) throw error;
  return count ?? 0;
}

/** Usage et limites de l'école : ceux de son offre payée, sinon ceux du mode gratuit. */
export async function lirePlafonds(
  etablissementId: string,
  codes: readonly CodePlafond[] = Object.keys(PLAFONDS) as CodePlafond[],
): Promise<Plafond[]> {
  const [abonnement, { data: definitions, error }] = await Promise.all([
    abonnementActif(etablissementId),
    db.from("ks3_quota_definitions").select("id, code, free_limit").eq("audience", "school").eq("active", true).in("code", codes),
  ]);
  if (error) throw error;
  const { data: limites, error: erreurLimites } = abonnement
    ? await db.from("ks3_subscription_plan_quotas").select("quota_id, limit_count").eq("plan_id", abonnement.planId).eq("active", true)
    : { data: [], error: null };
  if (erreurLimites) throw erreurLimites;
  const deLOffre = new Map((limites ?? []).map((x) => [x.quota_id as string, x.limit_count as number | null]));
  return Promise.all(
    codes.flatMap((code) => {
      const definition = (definitions ?? []).find((d) => d.code === code);
      if (!definition) return [];
      const limite = deLOffre.has(definition.id) ? deLOffre.get(definition.id)! : (definition.free_limit as number | null);
      return [compter(etablissementId, code).then((utilise) => ({ code, utilise, limite }))];
    }),
  );
}

/** Refuse un ajout qui dépasserait l'offre. Ne bloque jamais la lecture ni la modification de l'existant. */
export async function exigerCapacite(etablissementId: string, code: CodePlafond): Promise<void> {
  const [plafond] = await lirePlafonds(etablissementId, [code]);
  const refus = plafond && refusPlafond(plafond);
  if (refus) throw new ErreurMetier(refus);
}
