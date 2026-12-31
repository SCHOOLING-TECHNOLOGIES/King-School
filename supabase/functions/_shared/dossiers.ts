export const ROLES_DOSSIER = ["dir", "direction", "admin"] as const;
export const TAILLE_PHOTO_MAX = 400_000;

const PROVINCES = [
  "Kinshasa", "Kongo Central", "Kwango", "Kwilu", "Mai-Ndombe", "Kasaï", "Kasaï Central",
  "Kasaï Oriental", "Lomami", "Sankuru", "Maniema", "Sud-Kivu", "Nord-Kivu", "Ituri",
  "Haut-Uele", "Tshopo", "Bas-Uele", "Nord-Ubangi", "Mongala", "Sud-Ubangi", "Équateur",
  "Tshuapa", "Tanganyika", "Haut-Lomami", "Lualaba", "Haut-Katanga", "Hors RDC",
] as const;

type Field = { max?: number; choices?: readonly string[]; type?: "phone" | "number" };
const FIELDS: Record<string, Field> = {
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
  pereTelephone: { type: "phone" },
  mereNom: { max: 120 },
  mereProfession: {},
  mereTelephone: { type: "phone" },
  responsableNom: { max: 120 },
  responsableLien: { choices: ["Père", "Mère", "Tuteur ou tutrice"] },
  responsableTelephone: { type: "phone" },
  responsableProfession: {},
  responsableAdresse: { max: 240 },
  urgenceNom: { max: 120 },
  urgenceTelephone: { type: "phone" },
  groupeSanguin: { choices: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] },
  sante: { max: 300 },
};

export function roleDossierAutorise(role: string): boolean {
  return (ROLES_DOSSIER as readonly string[]).includes(role);
}

export function uuidDossierValide(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function cheminDossierValide(schoolId: string, path: unknown): path is string {
  if (!schoolId || typeof path !== "string" || path.length > 1024 || !path.startsWith(schoolId + "/")) return false;
  const segments = path.split("/");
  return segments.length >= 2 && segments[0] === schoolId &&
    segments.every((part) => part.length > 0 && part !== "." && part !== ".." && /^[A-Za-z0-9_.-]+$/.test(part));
}

export function nomDossierSecurise(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sans-nom";
}

export function normaliserTelephoneDossier(input: string): string | null {
  const raw = input.trim();
  let digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  if (!raw.startsWith("+")) {
    if (digits.startsWith("00")) digits = digits.slice(2);
    else if (digits.startsWith("0") && digits.length === 10) digits = `243${digits.slice(1)}`;
    else if (digits.length === 9) digits = `243${digits}`;
  }
  return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
}

export function normaliserDetailsDossier(value: unknown):
  | { ok: true; details: Record<string, string> }
  | { ok: false; erreur: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, erreur: "Le dossier doit être un objet de champs texte." };
  }
  const input = value as Record<string, unknown>;
  const output: Record<string, string> = {};
  for (const [key, field] of Object.entries(FIELDS)) {
    const raw = input[key];
    if (raw === undefined || raw === null || raw === "") continue;
    if (typeof raw !== "string") return { ok: false, erreur: "Un champ du dossier n'est pas valide." };
    let text = raw.trim();
    if (!text) continue;
    if (text.length > (field.max ?? 80)) return { ok: false, erreur: "Un champ du dossier dépasse la longueur autorisée." };
    if (field.choices && !field.choices.includes(text)) return { ok: false, erreur: "Un choix du dossier n'est pas autorisé." };
    if (field.type === "phone") {
      const normalized = normaliserTelephoneDossier(text);
      if (!normalized) return { ok: false, erreur: "Un numéro de téléphone du dossier est invalide." };
      text = normalized;
    } else if (field.type === "number") {
      const n = Number(text.replace(",", ".").replace("%", ""));
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        return { ok: false, erreur: "Le pourcentage doit être compris entre 0 et 100." };
      }
      text = String(n);
    }
    output[key] = text;
  }
  return { ok: true, details: output };
}

export function decoderPhotoJpeg(base64: unknown): Uint8Array | null {
  if (typeof base64 !== "string" || base64.length > Math.ceil(TAILLE_PHOTO_MAX / 3) * 4 ||
      !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null;
  try {
    const binary = atob(base64);
    if (!binary.length || binary.length > TAILLE_PHOTO_MAX) return null;
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    return bytes;
  } catch {
    return null;
  }
}
