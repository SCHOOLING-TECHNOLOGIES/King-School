// Le modèle V2 supprime les offres SaaS, leurs seuils et tout verrou de type read_only.
import type { CodePlafond, Plafond } from "./offres";

export async function lirePlafonds(
  _etablissementId: string,
  _codes?: readonly CodePlafond[],
): Promise<Plafond[]> {
  return [];
}

/** Compatibilité temporaire avec les parcours existants; aucune limite commerciale ne s'applique. */
export async function exigerCapacite(_etablissementId: string, _code: CodePlafond): Promise<void> {}
