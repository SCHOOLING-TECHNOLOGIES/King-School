import { cheminStorageDansEtablissement } from "./chemin-storage";

/**
 * Supprime des objets Storage uniquement après validation de leur tenant.
 * Toute erreur est propagée afin que l'appelant conserve la référence en base.
 */
export async function retirerObjetsStorage(
  etablissementId: string,
  chemins: (string | null | undefined)[],
  retirer: (liste: string[]) => Promise<{ error: { message: string } | null }>,
): Promise<void> {
  const demandes = chemins.filter((chemin): chemin is string => Boolean(chemin));
  const invalides = demandes.filter((chemin) => !cheminStorageDansEtablissement(etablissementId, chemin));
  if (invalides.length) {
    throw new Error("Suppression Storage refusée : un chemin ne correspond pas à l'établissement.");
  }
  if (!demandes.length) return;
  const { error } = await retirer(demandes);
  if (error) throw new Error(`Suppression Storage impossible : ${error.message}`);
}
