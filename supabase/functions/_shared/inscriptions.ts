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
  return (raw ?? "http://localhost:3000,http://localhost:5173,https://king-school-frontend.vercel.app")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

export function originePermise(origin: string | null, allowed: string[]): boolean {
  return origin === null || allowed.includes(origin);
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 10;
export const PHOTO_MAX_BYTES = 400_000;
const PROVINCES = [
  "Kinshasa", "Kongo Central", "Kwango", "Kwilu", "Mai-Ndombe", "Kasaï", "Kasaï Central",
  "Kasaï Oriental", "Lomami", "Sankuru", "Maniema", "Sud-Kivu", "Nord-Kivu", "Ituri",
  "Haut-Uele", "Tshopo", "Bas-Uele", "Nord-Ubangi", "Mongala", "Sud-Ubangi", "Équateur",
  "Tshuapa", "Tanganyika", "Haut-Lomami", "Lualaba", "Haut-Katanga", "Hors RDC",
] as const;

const DETAIL_RULES: Record<string, { max?: number; choices?: readonly string[]; type?: "tel" | "number" }> = {
  lieuNaissance: {}, nationalite: { max: 60 }, provinceOrigine: { choices: PROVINCES },
  territoireOrigine: {}, langue: { max: 60 }, quartier: {}, commune: {}, ville: {},
  ecoleProvenance: { max: 120 }, derniereClasse: {}, derniereAnnee: { max: 20 },
  pourcentage: { max: 8, type: "number" }, numeroPermanent: { max: 40 },
  pereNom: { max: 120 }, pereProfession: {}, pereTelephone: { type: "tel" },
  mereNom: { max: 120 }, mereProfession: {}, mereTelephone: { type: "tel" },
  responsableNom: { max: 120 },
  responsableLien: { choices: ["Père", "Mère", "Tuteur ou tutrice"] },
  responsableTelephone: { type: "tel" }, responsableProfession: {},
  responsableAdresse: { max: 240 }, urgenceNom: { max: 120 },
  urgenceTelephone: { type: "tel" },
  groupeSanguin: { choices: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] },
  sante: { max: 300 },
};
const REQUIRED_DETAILS = [
  "lieuNaissance", "nationalite", "provinceOrigine", "commune", "ville",
  "responsableNom", "responsableLien", "responsableTelephone",
] as const;

export interface DemandePubliqueValidee {
  numero: string;
  etablissementId: string;
  niveau: string;
  nom: string;
  postnom: string;
  prenom: string;
  sexe: "F" | "M";
  dateNaissance: string;
  adresse: string;
  details: Record<string, string>;
  photo: string | null;
}

export type ValidationDemande =
  | { ok: true; value: DemandePubliqueValidee }
  | { ok: false; erreur: string };

export function normaliserCodeDossier(input: string): string | null {
  let code = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length === CODE_LENGTH + 3 && code.startsWith("INS")) code = code.slice(3);
  return code.length === CODE_LENGTH &&
    [...code].every((character) => CODE_ALPHABET.includes(character))
    ? code
    : null;
}

export function normaliserTelephonePublic(input: string): string | null {
  const brut = input.trim();
  let chiffres = brut.replace(/\D/g, "");
  if (!chiffres) return null;
  if (brut.startsWith("+")) {
    // Numéro déjà international.
  } else if (chiffres.startsWith("00")) {
    chiffres = chiffres.slice(2);
  } else if (chiffres.startsWith("0") && chiffres.length === 10) {
    chiffres = `243${chiffres.slice(1)}`;
  } else if (chiffres.length === 9) {
    chiffres = `243${chiffres}`;
  }
  if (!/^[1-9]\d{7,14}$/.test(chiffres)) return null;
  return `+${chiffres}`;
}

export function normaliserIdentitePublique(input: {
  nom: string; postnom?: string | null; prenom: string;
}): string {
  return [input.nom, input.postnom ?? "", input.prenom]
    .join(" ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function texte(value: unknown, min: number, max: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean.length >= min && clean.length <= max ? clean : null;
}

function dateValide(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return false;
  const age = (Date.now() - parsed.getTime()) / 31_557_600_000;
  return age >= 2 && age <= 30;
}

export function validerDemandePublique(input: unknown): ValidationDemande {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, erreur: "Le formulaire est invalide." };
  }
  const source = input as Record<string, unknown>;
  const numero = typeof source.numero === "string" ? normaliserCodeDossier(source.numero) : null;
  if (!numero) return { ok: false, erreur: "Numéro de dossier invalide." };
  if (typeof source.etablissementId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(source.etablissementId)) {
    return { ok: false, erreur: "Choisissez une école." };
  }
  const niveau = texte(source.niveau, 2, 40);
  if (!niveau) return { ok: false, erreur: "Choisissez une classe." };
  const nom = texte(source.nom, 2, 80);
  if (!nom) return { ok: false, erreur: "Indiquez le nom de l'élève." };
  const postnom = texte(source.postnom ?? "", 0, 80);
  if (postnom === null) return { ok: false, erreur: "Le postnom est trop long." };
  const prenom = texte(source.prenom, 2, 80);
  if (!prenom) return { ok: false, erreur: "Indiquez le prénom de l'élève." };
  if (source.sexe !== "F" && source.sexe !== "M") {
    return { ok: false, erreur: "Choisissez le sexe." };
  }
  if (!dateValide(source.dateNaissance)) {
    return { ok: false, erreur: "Vérifiez la date de naissance." };
  }
  const adresse = texte(source.adresse, 2, 240);
  if (!adresse) return { ok: false, erreur: "Indiquez l'adresse de l'élève." };
  if (!source.details || typeof source.details !== "object" || Array.isArray(source.details)) {
    return { ok: false, erreur: "Vérifiez les renseignements du dossier." };
  }
  const detailsSource = source.details as Record<string, unknown>;
  const details: Record<string, string> = {};
  for (const [key, rule] of Object.entries(DETAIL_RULES)) {
    const raw = detailsSource[key] ?? "";
    if (typeof raw !== "string") return { ok: false, erreur: "Vérifiez les renseignements du dossier." };
    let value = raw.trim();
    if (!value) {
      if ((REQUIRED_DETAILS as readonly string[]).includes(key)) {
        return { ok: false, erreur: `Champ obligatoire : ${key}.` };
      }
      continue;
    }
    if (value.length > (rule.max ?? 80)) {
      return { ok: false, erreur: `Le champ ${key} est trop long.` };
    }
    if (rule.choices && !rule.choices.includes(value)) {
      return { ok: false, erreur: `Choix invalide pour ${key}.` };
    }
    if (rule.type === "tel") {
      const phone = normaliserTelephonePublic(value);
      if (!phone) return { ok: false, erreur: "Numéro de téléphone invalide. Exemple : 081 234 5678." };
      value = phone;
    }
    if (rule.type === "number") {
      const number = Number(value.replace(",", ".").replace("%", ""));
      if (!Number.isFinite(number) || number < 0 || number > 100) {
        return { ok: false, erreur: "Indiquez un pourcentage entre 0 et 100." };
      }
      value = String(number);
    }
    details[key] = value;
  }

  const photo = source.photo === undefined || source.photo === null ? null : source.photo;
  if (photo !== null &&
      (typeof photo !== "string" || photo.length > Math.ceil(PHOTO_MAX_BYTES / 3) * 4 ||
       !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(photo))) {
    return { ok: false, erreur: "La photo doit être une image JPEG de moins de 400 Ko." };
  }

  return {
    ok: true,
    value: {
      numero,
      etablissementId: source.etablissementId,
      niveau, nom, postnom, prenom, sexe: source.sexe,
      dateNaissance: source.dateNaissance, adresse, details, photo,
    },
  };
}
