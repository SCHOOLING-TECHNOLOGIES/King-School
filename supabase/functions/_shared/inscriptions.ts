export interface EcoleOuverte {
  id: string;
  nom: string;
  ville: string;
  anneeScolaire: string;
  niveaux: string[];
}

export interface EtablissementPublic {
  id: string;
  nom: string;
  ville: string | null;
  annee_scolaire: string;
}

export interface ClassePublique {
  etablissement_id: string;
  annee_scolaire: string;
  niveau: string;
}

export function normaliserEcolesOuvertes(
  ecoles: EtablissementPublic[],
  classes: ClassePublique[],
): EcoleOuverte[] {
  return ecoles.map((ecole) => ({
    id: ecole.id,
    nom: ecole.nom,
    ville: ecole.ville ?? "",
    anneeScolaire: ecole.annee_scolaire,
    niveaux: [...new Set(
      classes
        .filter((classe) =>
          classe.etablissement_id === ecole.id &&
          classe.annee_scolaire === ecole.annee_scolaire
        )
        .map((classe) => classe.niveau)
        .filter((niveau) => typeof niveau === "string" && niveau.trim().length > 0),
    )].sort((a, b) => a.localeCompare(b, "fr", { numeric: true })),
  })).filter((ecole) => ecole.niveaux.length > 0);
}

export function originesAutorisees(raw: string | undefined): string[] {
  return (raw ?? "http://localhost:3000,http://localhost:5173")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

export function originePermise(origin: string | null, allowed: string[]): boolean {
  return origin === null || allowed.includes(origin);
}
