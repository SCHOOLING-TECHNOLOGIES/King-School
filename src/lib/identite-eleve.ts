export interface IdentiteEleve {
  nom: string;
  postnom?: string | null;
  prenom: string;
  dateNaissance: string | null;
}

export function normaliserIdentiteEleve(identite: IdentiteEleve): string {
  return [identite.nom, identite.postnom ?? "", identite.prenom]
    .join(" ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Ne bloque qu'une identité exacte avec une date connue, afin de préserver les homonymes. */
export function estMemeIdentiteEleve(a: IdentiteEleve, b: IdentiteEleve): boolean {
  return Boolean(
    a.dateNaissance &&
      b.dateNaissance &&
      a.dateNaissance === b.dateNaissance &&
      normaliserIdentiteEleve(a) === normaliserIdentiteEleve(b),
  );
}
