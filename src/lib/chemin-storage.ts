/**
 * Vérifie qu'un chemin Storage reste dans le dossier de l'établissement.
 * Les handlers serveur utilisent service_role : cette vérification évite
 * qu'une ligne photo_url/documents_eleves mal formée fasse lire/supprimer
 * un objet d'un autre tenant.
 */
const SEGMENT_SANS_CARACTERE_SPECIAL = /^[A-Za-z0-9_.-]+$/;

export function cheminStorageDansEtablissement(
  etablissementId: string,
  chemin: unknown,
): chemin is string {
  if (
    !etablissementId ||
    typeof chemin !== "string" ||
    chemin.length > 1024 ||
    !chemin.startsWith(etablissementId + "/")
  ) {
    return false;
  }

  const segments = chemin.split("/");
  return (
    segments.length >= 2 &&
    segments[0] === etablissementId &&
    segments.every(
      (segment) =>
        segment.length > 0 &&
        segment !== "." &&
        segment !== ".." &&
        SEGMENT_SANS_CARACTERE_SPECIAL.test(segment),
    )
  );
}
