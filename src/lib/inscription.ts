import { z } from "zod";

import { detailsDemandeSchema, photoSchema, type Details } from "./dossier";

/** Sans 0, O, 1, I ni L : le code se recopie à la main depuis une fiche imprimée. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const LONGUEUR = 10;

/** Code aléatoire, présenté en deux groupes de cinq. */
export function nouveauCode(): string {
  let code = "";
  while (code.length < LONGUEUR) {
    const [octet = 255] = crypto.getRandomValues(new Uint8Array(1));
    // Les derniers octets sont écartés pour que chaque caractère reste aussi probable.
    if (octet < 256 - (256 % ALPHABET.length)) code += ALPHABET[octet % ALPHABET.length];
  }
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

/** Accepte minuscules, espaces et le préfixe INS- ; null si le format est faux. */
export function normaliserCode(saisie: string): string | null {
  let code = saisie.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length === LONGUEUR + 3 && code.startsWith("INS")) code = code.slice(3);
  return code.length === LONGUEUR && [...code].every((c) => ALPHABET.includes(c)) ? code : null;
}

/** ks 26 3, KS260003 ou KS-26-0003 -> KS-26-0003 */
export function normaliserMatricule(saisie: string): string | null {
  const m = saisie.toUpperCase().trim().match(/^KS[\s-]*(\d{2})[\s-]*(\d{1,4})$/);
  return m ? `KS-${m[1]}-${m[2]!.padStart(4, "0")}` : null;
}

const texte = (min: number, max: number, message: string) => z.string().trim().min(min, message).max(max);

export const demandeSchema = z.object({
  numero: z.string().transform((v, ctx) => {
    const code = normaliserCode(v);
    if (code) return code;
    ctx.addIssue({ code: "custom", message: "Numéro de dossier invalide." });
    return z.NEVER;
  }),
  etablissementId: z.string().uuid("Choisissez une école."),
  niveau: texte(2, 40, "Choisissez une classe."),
  nom: texte(2, 80, "Indiquez le nom de l'élève."),
  postnom: z.string().trim().max(80),
  prenom: texte(2, 80, "Indiquez le prénom de l'élève."),
  sexe: z.enum(["F", "M"], { message: "Choisissez le sexe." }),
  dateNaissance: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Indiquez la date de naissance.").refine(
    (d) => {
      // Le 31 février serait accepté par Date.parse, puis refusé par la base.
      const date = new Date(d);
      if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== d) return false;
      const age = (Date.now() - date.getTime()) / 31_557_600_000;
      return age >= 2 && age <= 30;
    },
    "Vérifiez la date de naissance.",
  ),
  adresse: texte(2, 240, "Indiquez l'adresse de l'élève."),
  details: detailsDemandeSchema,
  photo: photoSchema,
});
export type SaisieDemande = z.input<typeof demandeSchema>;

/** Contenu de la fiche, à l'écran comme dans le PDF. */
export interface Fiche {
  ecole: string;
  anneeScolaire: string;
  statut: "en_attente" | "acceptee" | "refusee" | "inscrit";
  motifRefus?: string;
  numero?: string;
  matricule?: string | null;
  classe: string;
  nom: string;
  postnom: string;
  prenom: string;
  sexe: "F" | "M" | null;
  dateNaissance: string | null;
  adresse: string;
  details: Details;
  date?: string;
}
