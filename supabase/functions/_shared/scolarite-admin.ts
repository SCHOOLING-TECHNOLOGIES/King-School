export const NIVEAUX_SCOLAIRES = [
  "Maternelle",
  "1re Primaire",
  "2e Primaire",
  "3e Primaire",
  "4e Primaire",
  "5e Primaire",
  "6e Primaire",
  "7e CTEB",
  "8e CTEB",
  "1re Humanités",
  "2e Humanités",
  "3e Humanités",
  "4e Humanités",
] as const;

export const DOMAINES_SCOLAIRES = [
  "Domaine des langues",
  "Domaine des mathématiques",
  "Domaine des sciences",
  "Domaine de l'univers social et environnement",
  "Domaine des arts",
  "Domaine du développement personnel",
  "Cours techniques et professionnels",
  "Autres branches",
] as const;

const PROVINCES = [
  "Kinshasa", "Kongo Central", "Kwango", "Kwilu", "Mai-Ndombe", "Kasaï",
  "Kasaï Central", "Kasaï Oriental", "Lomami", "Sankuru", "Maniema", "Sud-Kivu",
  "Nord-Kivu", "Ituri", "Haut-Uele", "Tshopo", "Bas-Uele", "Nord-Ubangi",
  "Mongala", "Sud-Ubangi", "Équateur", "Tshuapa", "Tanganyika",
  "Haut-Lomami", "Lualaba", "Haut-Katanga", "Hors RDC",
] as const;

const DETAIL_RULES: Record<string, { max?: number; choices?: readonly string[]; type?: "tel" | "number" }> = {
  lieuNaissance: {},
  nationalite: { max: 60 },
  provinceOrigine: { choices: PROVINCES },
  territoireOrigine: {},
  langue: { max: 60 },
  quartier: {},
  commune: {},
  ville: {},
  ecoleProvenance: { max: 120 },
  derniereClasse: {},
  derniereAnnee: { max: 20 },
  pourcentage: { max: 8, type: "number" },
  numeroPermanent: { max: 40 },
  pereNom: { max: 120 },
  pereProfession: {},
  pereTelephone: { type: "tel" },
  mereNom: { max: 120 },
  mereProfession: {},
  mereTelephone: { type: "tel" },
  responsableNom: { max: 120 },
  responsableLien: { choices: ["Père", "Mère", "Tuteur ou tutrice"] },
  responsableTelephone: { type: "tel" },
  responsableProfession: {},
  responsableAdresse: { max: 240 },
  urgenceNom: { max: 120 },
  urgenceTelephone: { type: "tel" },
  groupeSanguin: { choices: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] },
  sante: { max: 300 },
};

export function estUuidScolarite(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function autoriserMutationScolarite(role: string, action: string): boolean {
  if (["create-class", "archive-class", "create-subject"].includes(action)) return role === "dir";
  if (["create-student", "archive-student", "edit-student", "change-class"].includes(action)) {
    return ["dir", "direction", "admin"].includes(role);
  }
  if ([
    "read-dossier", "produce-fiche", "save-dossier",
    "list-class-documents", "generate-fiches", "read-document",
  ].includes(action)) {
    return ["dir", "direction", "admin"].includes(role);
  }
  if (action === "list-convocations") return ["dir", "direction", "disc", "admin", "parent"].includes(role);
  if (action === "create-convocation" || action === "close-convocation") return ["dir", "disc"].includes(role);
  if (action === "consult-convocation") return role === "parent";
  if (action === "list-schedules") return ["dir", "direction", "disc", "prof", "surv", "admin", "caisse"].includes(role);
  if (action === "set-schedule" || action === "delete-schedule") return role === "dir";
  return false;
}

export function normaliserTelephoneScolarite(input: string): string | null {
  const brut = input.trim();
  let digits = brut.replace(/\D/g, "");
  if (!digits) return null;
  if (brut.startsWith("+")) {
    // Le numéro est déjà international.
  } else if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0") && digits.length === 10) {
    digits = `243${digits.slice(1)}`;
  } else if (digits.length === 9) {
    digits = `243${digits}`;
  }
  return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
}

export function normaliserIdentiteScolarite(input: {
  nom: string;
  postnom?: string | null;
  prenom: string;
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

export type ValidationScolarite<T> = { ok: true; value: T } | { ok: false; erreur: string };

export interface DetailsEleveScolarite {
  [key: string]: string;
}

export function validerDetailsScolarite(input: unknown): ValidationScolarite<DetailsEleveScolarite> {
  if (input !== undefined && (input === null || typeof input !== "object" || Array.isArray(input))) {
    return { ok: false, erreur: "Vérifiez les renseignements du dossier." };
  }
  const source = (input ?? {}) as Record<string, unknown>;
  if (Object.values(source).some((value) => typeof value !== "string")) {
    return { ok: false, erreur: "Vérifiez les renseignements du dossier." };
  }
  const details: DetailsEleveScolarite = {};
  for (const [key, rule] of Object.entries(DETAIL_RULES)) {
    const raw = source[key] ?? "";
    if (typeof raw !== "string") return { ok: false, erreur: "Vérifiez les renseignements du dossier." };
    let value = raw.trim();
    if (!value) continue;
    if (value.length > (rule.max ?? 80)) {
      return { ok: false, erreur: `Le champ ${key} est trop long.` };
    }
    if (rule.choices && !rule.choices.includes(value)) {
      return { ok: false, erreur: `Choix invalide pour ${key}.` };
    }
    if (rule.type === "tel") {
      const phone = normaliserTelephoneScolarite(value);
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
  return { ok: true, value: details };
}

export interface ConvocationScolarite {
  eleveId: string;
  motif: string;
  message: string;
  date: string;
}

export function validerConvocationScolarite(input: unknown): ValidationScolarite<ConvocationScolarite> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, erreur: "Données de convocation invalides." };
  }
  const value = input as Record<string, unknown>;
  if (!estUuidScolarite(value.eleveId)) return { ok: false, erreur: "Élève invalide." };
  if (typeof value.motif !== "string" || value.motif.trim().length < 3 || value.motif.trim().length > 160) {
    return { ok: false, erreur: "Le motif doit contenir de 3 à 160 caractères." };
  }
  if (typeof value.message !== "string" || value.message.trim().length < 3 || value.message.trim().length > 1200) {
    return { ok: false, erreur: "Le message doit contenir de 3 à 1 200 caractères." };
  }
  if (typeof value.date !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value.date)) {
    return { ok: false, erreur: "Date de convocation invalide." };
  }
  const [year, month, day] = value.date.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return { ok: false, erreur: "Date de convocation invalide." };
  }
  return { ok: true, value: {
    eleveId: value.eleveId, motif: value.motif.trim(), message: value.message.trim(), date: value.date,
  } };
}

export interface HoraireScolarite {
  classeId: string;
  matiereId: string;
  jour: number;
  periode: number;
  heureDebut: string | null;
  heureFin: string | null;
}

export function validerHoraireScolarite(input: unknown): ValidationScolarite<HoraireScolarite> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, erreur: "Données d'horaire invalides." };
  }
  const value = input as Record<string, unknown>;
  if (!estUuidScolarite(value.classeId) || !estUuidScolarite(value.matiereId)) {
    return { ok: false, erreur: "Classe ou matière invalide." };
  }
  if (!Number.isInteger(value.jour) || (value.jour as number) < 1 || (value.jour as number) > 7) {
    return { ok: false, erreur: "Jour invalide." };
  }
  if (!Number.isInteger(value.periode) || (value.periode as number) < 1 || (value.periode as number) > 24) {
    return { ok: false, erreur: "Période invalide." };
  }
  const start = value.heureDebut;
  const end = value.heureFin;
  const validTime = (time: unknown): time is string =>
    typeof time === "string" && /^([01]\\d|2[0-3]):[0-5]\\d$/.test(time);
  if (!((start === null && end === null) || (validTime(start) && validTime(end)))) {
    return { ok: false, erreur: "Renseignez les deux heures ou laissez-les vides." };
  }
  if (start !== null && end !== null && end <= start) {
    return { ok: false, erreur: "L'heure de fin doit suivre l'heure de début." };
  }
  return { ok: true, value: {
    classeId: value.classeId, matiereId: value.matiereId,
    jour: value.jour as number, periode: value.periode as number,
    heureDebut: start, heureFin: end,
  } };
}

export interface CreationClasseScolarite {
  niveau: typeof NIVEAUX_SCOLAIRES[number];
  section: string;
  fraisUsd: number;
}
export function validerCreationClasseScolarite(input: unknown): ValidationScolarite<CreationClasseScolarite> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, erreur: "Données de classe invalides." };
  const value = input as Record<string, unknown>;
  if (!(NIVEAUX_SCOLAIRES as readonly unknown[]).includes(value.niveau)) return { ok: false, erreur: "Choisissez un niveau scolaire valide." };
  if (typeof value.section !== "string" || value.section.trim().length < 1 || value.section.trim().length > 8) {
    return { ok: false, erreur: "La section doit contenir de 1 à 8 caractères." };
  }
  if (typeof value.fraisUsd !== "number" || !Number.isFinite(value.fraisUsd) || value.fraisUsd < 0 || value.fraisUsd > 100000) {
    return { ok: false, erreur: "Le montant des frais doit être compris entre 0 et 100 000 USD." };
  }
  return { ok: true, value: { niveau: value.niveau as CreationClasseScolarite["niveau"], section: value.section.trim().toUpperCase(), fraisUsd: value.fraisUsd } };
}

export interface CreationEleveScolarite {
  nom: string; postnom: string; prenom: string; classeId: string;
  dateNaissance: string | null; sexe: "F" | "M" | null; adresse: string;
  parents: string[]; details: DetailsEleveScolarite; photo: string | null;
}
export function validerCreationEleveScolarite(input: unknown): ValidationScolarite<CreationEleveScolarite> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, erreur: "Données d'élève invalides." };
  const value = input as Record<string, unknown>;
  for (const field of ["nom", "prenom"] as const) {
    if (typeof value[field] !== "string" || value[field].trim().length < 2 || value[field].trim().length > 80) {
      return { ok: false, erreur: "Saisissez un nom et un prénom de 2 à 80 caractères." };
    }
  }
  if (value.postnom !== undefined && typeof value.postnom !== "string") return { ok: false, erreur: "Le postnom est invalide." };
  const postnom = typeof value.postnom === "string" ? value.postnom.trim() : "";
  if (postnom.length > 80) return { ok: false, erreur: "Le postnom est trop long." };
  if (!estUuidScolarite(value.classeId)) return { ok: false, erreur: "Choisissez une classe valide." };
  const dateNaissance = value.dateNaissance;
  if (dateNaissance !== null && (typeof dateNaissance !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateNaissance))) {
    return { ok: false, erreur: "La date de naissance est invalide." };
  }
  const sexe = value.sexe;
  if (sexe !== null && sexe !== "F" && sexe !== "M") return { ok: false, erreur: "Le sexe est invalide." };
  if (value.adresse !== undefined && typeof value.adresse !== "string") return { ok: false, erreur: "L'adresse est invalide." };
  const adresse = typeof value.adresse === "string" ? value.adresse.trim() : "";
  if (adresse.length > 240) return { ok: false, erreur: "L'adresse est trop longue." };
  const parents = value.parents === undefined ? [] : value.parents;
  if (!Array.isArray(parents) || parents.length > 4 || !parents.every(estUuidScolarite)) {
    return { ok: false, erreur: "Sélectionnez au maximum quatre comptes parent valides." };
  }
  if (new Set(parents).size !== parents.length) return { ok: false, erreur: "Un même parent ne peut pas être sélectionné deux fois." };
  const details = validerDetailsScolarite(value.details);
  if (!details.ok) return details;
  const photo = value.photo === undefined || value.photo === null ? null : value.photo;
  if (photo !== null && (typeof photo !== "string" || photo.length > 533_336 || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(photo))) {
    return { ok: false, erreur: "La photo doit être une image JPEG de moins de 400 Ko." };
  }
  return {
    ok: true,
    value: {
      nom: (value.nom as string).trim(),
      postnom,
      prenom: (value.prenom as string).trim(),
      classeId: value.classeId,
      dateNaissance: dateNaissance as string | null,
      sexe: sexe as "F" | "M" | null,
      adresse,
      parents: [...parents] as string[],
      details: details.value,
      photo: photo as string | null,
    },
  };
}

export interface CreationMatiereScolarite {
  classeId: string; nom: string; coefficient: number; professeurId: string | null; domaine: string;
}
export function validerCreationMatiereScolarite(input: unknown): ValidationScolarite<CreationMatiereScolarite> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, erreur: "Données de matière invalides." };
  const value = input as Record<string, unknown>;
  if (!estUuidScolarite(value.classeId)) return { ok: false, erreur: "Choisissez une classe valide." };
  if (typeof value.nom !== "string" || value.nom.trim().length < 2 || value.nom.trim().length > 80) return { ok: false, erreur: "Le nom de la matière doit contenir de 2 à 80 caractères." };
  if (typeof value.coefficient !== "number" || !Number.isFinite(value.coefficient) || value.coefficient <= 0 || value.coefficient > 100) return { ok: false, erreur: "Le coefficient doit être supérieur à zéro et inférieur ou égal à 100." };
  const professeurId = value.professeurId === null || value.professeurId === "" || value.professeurId === undefined ? null : value.professeurId;
  if (professeurId !== null && !estUuidScolarite(professeurId)) return { ok: false, erreur: "Choisissez un professeur valide." };
  if (value.domaine !== undefined && typeof value.domaine !== "string") return { ok: false, erreur: "Choisissez un domaine de bulletin valide." };
  const domaine = typeof value.domaine === "string" ? value.domaine : "";
  if (domaine && !(DOMAINES_SCOLAIRES as readonly string[]).includes(domaine)) return { ok: false, erreur: "Choisissez un domaine de bulletin valide." };
  return { ok: true, value: { classeId: value.classeId, nom: value.nom.trim(), coefficient: value.coefficient, professeurId: professeurId as string | null, domaine: domaine || "Autres branches" } };
}

export function validerUuidEtBool(input: unknown, idKey: string, boolKey: string): boolean {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const value = input as Record<string, unknown>;
  return estUuidScolarite(value[idKey]) && typeof value[boolKey] === "boolean";
}

export function validerModificationEleve(input: unknown): ValidationScolarite<{
  eleveId: string; nom: string; postnom: string; prenom: string;
  dateNaissance: string | null; sexe: "F" | "M" | null; adresse: string;
}> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, erreur: "Données d'élève invalides." };
  const value = input as Record<string, unknown>;
  if (!estUuidScolarite(value.eleveId)) return { ok: false, erreur: "Élève introuvable." };
  if (typeof value.nom !== "string" || value.nom.trim().length < 2 || value.nom.trim().length > 80 ||
      typeof value.prenom !== "string" || value.prenom.trim().length < 2 || value.prenom.trim().length > 80) {
    return { ok: false, erreur: "Saisissez un nom et un prénom de 2 à 80 caractères." };
  }
  if (value.postnom !== undefined && typeof value.postnom !== "string") return { ok: false, erreur: "Le postnom est invalide." };
  const postnom = typeof value.postnom === "string" ? value.postnom.trim() : "";
  if (postnom.length > 80) return { ok: false, erreur: "Le postnom est trop long." };
  const dateNaissance = value.dateNaissance;
  if (dateNaissance !== null && (typeof dateNaissance !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateNaissance))) return { ok: false, erreur: "La date de naissance est invalide." };
  const sexe = value.sexe;
  if (sexe !== null && sexe !== "F" && sexe !== "M") return { ok: false, erreur: "Le sexe est invalide." };
  if (value.adresse !== undefined && typeof value.adresse !== "string") return { ok: false, erreur: "L'adresse est invalide." };
  const adresse = typeof value.adresse === "string" ? value.adresse.trim() : "";
  if (adresse.length > 240) return { ok: false, erreur: "L'adresse est trop longue." };
  return { ok: true, value: { eleveId: value.eleveId, nom: value.nom.trim(), postnom, prenom: value.prenom.trim(), dateNaissance: dateNaissance as string | null, sexe: sexe as "F" | "M" | null, adresse } };
}
