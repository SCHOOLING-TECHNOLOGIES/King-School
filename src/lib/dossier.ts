import { z } from "zod";

import { normaliserTelephone } from "./telephone";

export const PROVINCES = [
  "Kinshasa", "Kongo Central", "Kwango", "Kwilu", "Mai-Ndombe", "Kasaï", "Kasaï Central", "Kasaï Oriental", "Lomami", "Sankuru",
  "Maniema", "Sud-Kivu", "Nord-Kivu", "Ituri", "Haut-Uele", "Tshopo", "Bas-Uele", "Nord-Ubangi", "Mongala", "Sud-Ubangi", "Équateur",
  "Tshuapa", "Tanganyika", "Haut-Lomami", "Lualaba", "Haut-Katanga",
] as const;

export interface ChampDossier {
  cle: string;
  libelle: string;
  max?: number;
  type?: "tel" | "nombre";
  choix?: readonly string[];
  exemple?: string;
  large?: boolean;
}

/** Une seule définition pour le formulaire, la vérification, la fiche affichée et le PDF. */
export const SECTIONS: readonly { titre: string; champs: readonly ChampDossier[] }[] = [
  { titre: "Naissance et origine", champs: [
    { cle: "lieuNaissance", libelle: "Lieu de naissance" },
    { cle: "nationalite", libelle: "Nationalité", max: 60 },
    { cle: "provinceOrigine", libelle: "Province d'origine", choix: [...PROVINCES, "Hors RDC"] },
    { cle: "territoireOrigine", libelle: "Territoire ou ville d'origine" },
    { cle: "langue", libelle: "Langue parlée à la maison", max: 60 },
  ] },
  { titre: "Domicile", champs: [
    { cle: "quartier", libelle: "Quartier" },
    { cle: "commune", libelle: "Commune ou territoire" },
    { cle: "ville", libelle: "Ville" },
  ] },
  { titre: "Parcours scolaire", champs: [
    { cle: "ecoleProvenance", libelle: "École de provenance", max: 120 },
    { cle: "derniereClasse", libelle: "Dernière classe suivie", exemple: "4e primaire" },
    { cle: "derniereAnnee", libelle: "Année scolaire", max: 20, exemple: "2025-2026" },
    { cle: "pourcentage", libelle: "Pourcentage obtenu", type: "nombre", max: 8, exemple: "65" },
    { cle: "numeroPermanent", libelle: "Numéro permanent de l'élève", max: 40 },
  ] },
  { titre: "Père", champs: [
    { cle: "pereNom", libelle: "Nom complet du père", max: 120 },
    { cle: "pereProfession", libelle: "Profession du père" },
    { cle: "pereTelephone", libelle: "Téléphone du père", type: "tel" },
  ] },
  { titre: "Mère", champs: [
    { cle: "mereNom", libelle: "Nom complet de la mère", max: 120 },
    { cle: "mereProfession", libelle: "Profession de la mère" },
    { cle: "mereTelephone", libelle: "Téléphone de la mère", type: "tel" },
  ] },
  { titre: "Responsable de l'élève", champs: [
    { cle: "responsableNom", libelle: "Nom complet du responsable", max: 120 },
    { cle: "responsableLien", libelle: "Lien avec l'élève", choix: ["Père", "Mère", "Tuteur ou tutrice"] },
    { cle: "responsableTelephone", libelle: "Téléphone du responsable", type: "tel" },
    { cle: "responsableProfession", libelle: "Profession du responsable" },
    { cle: "responsableAdresse", libelle: "Adresse du responsable, si différente", max: 240, large: true },
  ] },
  { titre: "Urgence et santé", champs: [
    { cle: "urgenceNom", libelle: "Personne à prévenir en cas d'urgence", max: 120 },
    { cle: "urgenceTelephone", libelle: "Téléphone d'urgence", type: "tel" },
    { cle: "groupeSanguin", libelle: "Groupe sanguin", choix: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] },
    { cle: "sante", libelle: "Allergie, maladie ou handicap à signaler", max: 300, large: true },
  ] },
];

export type Details = Record<string, string>;
const CHAMPS = SECTIONS.flatMap((s) => s.champs);

/** Renseignements exigés d'une famille. L'école, elle, peut compléter un dossier en plusieurs fois. */
export const OBLIGATOIRES: readonly string[] = [
  "lieuNaissance", "nationalite", "provinceOrigine", "commune", "ville", "responsableNom", "responsableLien", "responsableTelephone",
];

/** Garde seulement les champs connus et remplis. Un champ faux est signalé avec son nom. */
const verifier = (exiges: readonly string[]) => z.record(z.string(), z.string()).default({}).transform((saisie, ctx) => {
  const propre: Details = {};
  for (const c of CHAMPS) {
    let valeur = (saisie[c.cle] ?? "").trim();
    const refuser = (message: string) => ctx.addIssue({ code: "custom", message, path: [c.cle] });
    if (!valeur) {
      if (exiges.includes(c.cle)) refuser(`Champ obligatoire : ${c.libelle.toLowerCase()}.`);
      continue;
    }
    if (valeur.length > (c.max ?? 80)) refuser(`${c.libelle} : texte trop long.`);
    else if (c.choix && !c.choix.includes(valeur)) refuser(`${c.libelle} : choix invalide.`);
    else if (c.type === "tel") {
      const numero = normaliserTelephone(valeur);
      if (numero) valeur = numero;
      else refuser("Numéro de téléphone invalide. Exemple : 081 234 5678.");
    } else if (c.type === "nombre") {
      const n = Number(valeur.replace(",", ".").replace("%", ""));
      if (n >= 0 && n <= 100) valeur = String(n);
      else refuser("Indiquez un pourcentage entre 0 et 100.");
    }
    propre[c.cle] = valeur;
  }
  return propre;
});
export const detailsSchema = verifier([]);
export const detailsDemandeSchema = verifier(OBLIGATOIRES);

export const TAILLE_PHOTO_MAX = 400_000;
/** Photo déjà réduite en JPEG par le navigateur, encodée en base64. */
export const photoSchema = z.string().max(Math.ceil(TAILLE_PHOTO_MAX / 3) * 4).regex(/^\/9j\/[A-Za-z0-9+/]+={0,2}$/, "La photo doit être une image JPEG.").nullable().default(null);
