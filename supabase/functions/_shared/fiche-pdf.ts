import {
  PDFDocument,
  rgb,
  StandardFonts,
  type PDFFont,
  type PDFPage,
} from "npm:pdf-lib@1.17.1";

export interface FichePdfSource {
  ecole: string;
  anneeScolaire: string;
  statut: "en_attente" | "acceptee" | "refusee" | "inscrit";
  motifRefus: string;
  numero?: string;
  matricule: string | null;
  classe: string;
  nom: string;
  postnom: string;
  prenom: string;
  sexe: "F" | "M" | null;
  dateNaissance: string | null;
  adresse: string;
  details: Record<string, string>;
  date?: string;
}

const NOIR = rgb(0, 0, 0);
const GRIS = rgb(0.38, 0.4, 0.45);
const CLAIR = rgb(0.92, 0.93, 0.95);
const BLEU = rgb(0.06, 0.17, 0.4);
const BLANC = rgb(1, 1, 1);
const HORS_LATIN1 = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const REMPLACES: Record<string, string> = { "ɛ": "e", "ɔ": "o", "Ɛ": "E", "Ɔ": "O", "ŋ": "n" };

export function texteFichePdf(saisie: string): string {
  const connu = (character: string) => {
    const point = character.codePointAt(0)!;
    return (point >= 32 && point < 127) || (point >= 160 && point < 256) || HORS_LATIN1.includes(character);
  };
  return [...saisie.normalize("NFC").replace(/\s/g, " ")].map((character) =>
    connu(character)
      ? character
      : REMPLACES[character] ??
        (connu(character.normalize("NFD")[0]!) ? character.normalize("NFD")[0]! : "?")
  ).join("");
}

const jour = (value: string) => new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "long",
  timeZone: "Africa/Kinshasa",
}).format(new Date(value.length === 10 ? `${value}T12:00:00Z` : value));

const sections = [
  { titre: "Naissance et origine", champs: [
    ["lieuNaissance", "Lieu de naissance"], ["nationalite", "Nationalité"],
    ["provinceOrigine", "Province d'origine"], ["territoireOrigine", "Territoire ou ville d'origine"],
    ["langue", "Langue parlée à la maison"],
  ] },
  { titre: "Domicile", champs: [
    ["quartier", "Quartier"], ["commune", "Commune ou territoire"], ["ville", "Ville"],
  ] },
  { titre: "Parcours scolaire", champs: [
    ["ecoleProvenance", "École de provenance"], ["derniereClasse", "Dernière classe suivie"],
    ["derniereAnnee", "Année scolaire"], ["pourcentage", "Pourcentage obtenu", "nombre"],
    ["numeroPermanent", "Numéro permanent de l'élève"],
  ] },
  { titre: "Père", champs: [
    ["pereNom", "Nom complet du père"], ["pereProfession", "Profession du père"],
    ["pereTelephone", "Téléphone du père", "tel"],
  ] },
  { titre: "Mère", champs: [
    ["mereNom", "Nom complet de la mère"], ["mereProfession", "Profession de la mère"],
    ["mereTelephone", "Téléphone de la mère", "tel"],
  ] },
  { titre: "Responsable de l'élève", champs: [
    ["responsableNom", "Nom complet du responsable"],
    ["responsableLien", "Lien avec l'élève"],
    ["responsableTelephone", "Téléphone du responsable", "tel"],
    ["responsableProfession", "Profession du responsable"],
    ["responsableAdresse", "Adresse du responsable, si différente", "large"],
  ] },
  { titre: "Urgence et santé", champs: [
    ["urgenceNom", "Personne à prévenir en cas d'urgence"],
    ["urgenceTelephone", "Téléphone d'urgence", "tel"],
    ["groupeSanguin", "Groupe sanguin"],
    ["sante", "Allergie, maladie ou handicap à signaler", "large"],
  ] },
] as const;

interface Polices { normal: PDFFont; gras: PDFFont }

async function nouveauDocument(titre: string) {
  const doc = await PDFDocument.create();
  doc.setTitle(texteFichePdf(titre));
  doc.setCreator("KIN SCHOOL");
  return {
    doc,
    fonts: {
      normal: await doc.embedFont(StandardFonts.Helvetica),
      gras: await doc.embedFont(StandardFonts.HelveticaBold),
    } satisfies Polices,
  };
}

function ecrire(
  page: PDFPage,
  value: string,
  x: number,
  y: number,
  options: { font: PDFFont; size: number; maxWidth?: number; color?: typeof NOIR; center?: boolean },
) {
  let text = texteFichePdf(value);
  let size = options.size;
  if (options.maxWidth) {
    while (size > options.size * 0.72 && options.font.widthOfTextAtSize(text, size) > options.maxWidth) size -= 0.25;
    while (text.length > 1 && options.font.widthOfTextAtSize(text, size) > options.maxWidth) text = text.slice(0, -1);
  }
  page.drawText(text, {
    x: options.center && options.maxWidth
      ? x + (options.maxWidth - options.font.widthOfTextAtSize(text, size)) / 2
      : x,
    y,
    size,
    font: options.font,
    color: options.color ?? NOIR,
  });
}

function lignesDe(value: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let current = "";
  for (let word of texteFichePdf(value).split(" ")) {
    while (font.widthOfTextAtSize(word, size) > width) {
      let count = word.length;
      while (count > 1 && font.widthOfTextAtSize(word.slice(0, count), size) > width) count--;
      if (current) { lines.push(current); current = ""; }
      lines.push(word.slice(0, count));
      word = word.slice(count);
    }
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= width) current = candidate;
    else { lines.push(current); current = word; }
  }
  if (current) lines.push(current);
  return lines;
}

function formaterTelephone(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("243") && digits.length === 12) {
    return `+243 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`;
  }
  return `+${digits}`;
}

const STATUTS = {
  en_attente: "Demande en attente de validation",
  acceptee: "Inscription acceptée",
  refusee: "Demande refusée",
  inscrit: "Élève inscrit",
};

export async function fichePdf(source: FichePdfSource, photo: Uint8Array | null): Promise<Uint8Array> {
  const fullName = [source.nom, source.postnom, source.prenom].filter(Boolean).join(" ");
  const { doc, fonts } = await nouveauDocument(`Fiche d'inscription, ${fullName}`);
  let page = doc.addPage([595.28, 841.89]);
  const margin = 42;
  const width = 595.28 - 2 * margin;
  let y = 795;

  ecrire(page, source.ecole, margin, y, { font: fonts.gras, size: 15, maxWidth: width - 110, color: BLEU });
  ecrire(page, `Année scolaire ${source.anneeScolaire}`, margin, y - 17, { font: fonts.normal, size: 10, color: GRIS });
  ecrire(page, "FICHE D'INSCRIPTION", margin, y - 50, { font: fonts.gras, size: 20 });
  ecrire(page, STATUTS[source.statut], margin, y - 68, { font: fonts.normal, size: 10, color: GRIS });

  const photoX = margin + width - 88;
  const photoY = y - 98;
  const photoWidth = 88;
  const photoHeight = 110;
  page.drawRectangle({
    x: photoX, y: photoY, width: photoWidth, height: photoHeight,
    color: CLAIR, borderColor: GRIS, borderWidth: 0.7,
  });
  let image = null;
  try { image = photo ? await doc.embedJpg(photo) : null; } catch { image = null; }
  if (image) {
    const scale = Math.min(photoWidth / image.width, photoHeight / image.height);
    page.drawImage(image, {
      x: photoX + (photoWidth - image.width * scale) / 2,
      y: photoY + (photoHeight - image.height * scale) / 2,
      width: image.width * scale,
      height: image.height * scale,
    });
  } else {
    page.drawCircle({ x: photoX + photoWidth / 2, y: photoY + 70, size: 19, color: GRIS });
    page.drawSvgPath("M 0 0 C 0 -46 60 -46 60 0 Z", { x: photoX + 14, y: photoY + 14, color: GRIS });
  }

  y -= 98;
  const summary = [
    ["Matricule", source.matricule ?? (source.statut === "refusee" ? "Aucun" : "Après validation")],
    [source.matricule ? "Classe" : "Classe demandée", source.classe],
    ...(source.numero ? [["Numéro de dossier, à garder secret", source.numero] as const] : []),
  ] as const;
  for (const [index, [label, value]] of summary.entries()) {
    const boxWidth = source.numero ? 132 : 200;
    const x = margin + index * boxWidth;
    page.drawRectangle({ x, y, width: boxWidth - 8, height: 24, color: CLAIR });
    ecrire(page, label, x + 6, y + 15, { font: fonts.normal, size: 7, color: GRIS, maxWidth: boxWidth - 18 });
    ecrire(page, value, x + 6, y + 4.5, { font: fonts.gras, size: 10.5, maxWidth: boxWidth - 18 });
  }
  y -= 16;

  type FieldLine = [string, string, boolean?];
  const groups: { title: string; fields: FieldLine[] }[] = [
    {
      title: "Élève",
      fields: [
        ["Nom", source.nom], ["Postnom", source.postnom], ["Prénom", source.prenom],
        ["Sexe", source.sexe === "F" ? "Féminin" : source.sexe === "M" ? "Masculin" : ""],
        ["Date de naissance", source.dateNaissance ? jour(source.dateNaissance) : ""],
        ["Adresse", source.adresse],
      ],
    },
    ...sections.map((section) => ({
      title: section.titre,
      fields: section.champs.map(([key, label, kind]): FieldLine => {
        const value = source.details[key] ?? "";
        const formatted = kind === "tel" && value
          ? formaterTelephone(value)
          : kind === "nombre" && value
          ? `${value.replace(".", ",")} %`
          : value;
        return [label, formatted, kind === "large"];
      }),
    })),
  ];

  for (const group of groups) {
    const rows: FieldLine[][] = [];
    for (const field of group.fields) {
      const last = rows.at(-1);
      if (field[2] || !last || last.length === 2 || last[0]![2]) rows.push([field]);
      else last.push(field);
    }
    const heights = rows.map((row) =>
      Math.max(...row.map((field) =>
        lignesDe(field[1], fonts.gras, 9, field[2] ? width - 150 : width / 2 - 118).length
      ), 1) * 10.5 + 4
    );
    if (y - 18 - (heights[0] ?? 0) < 90) { page = doc.addPage([595.28, 841.89]); y = 800; }
    y -= 14;
    page.drawRectangle({ x: margin, y: y - 3, width, height: 13, color: BLEU });
    ecrire(page, group.title, margin + 6, y + 0.5, { font: fonts.gras, size: 8.5, color: BLANC });
    y -= 3;
    for (const [index, row] of rows.entries()) {
      const height = heights[index]!;
      if (y - height < 80) { page = doc.addPage([595.28, 841.89]); y = 800; }
      for (const [column, [label, value, large]] of row.entries()) {
        const x = margin + column * (width / 2);
        const labelWidth = large ? 144 : 108;
        ecrire(page, label, x + 4, y - 11, {
          font: fonts.normal, size: 7.8, maxWidth: labelWidth - 6, color: GRIS,
        });
        for (const [lineIndex, line] of lignesDe(value, fonts.gras, 9, large ? width - 150 : width / 2 - 118).entries()) {
          ecrire(page, line, x + labelWidth + 4, y - 11 - lineIndex * 10.5, { font: fonts.gras, size: 9 });
        }
      }
      y -= height;
      page.drawLine({
        start: { x: margin, y },
        end: { x: margin + width, y },
        thickness: 0.4,
        color: rgb(0.8, 0.82, 0.86),
      });
    }
  }

  if (y < 110) { page = doc.addPage([595.28, 841.89]); y = 800; }
  y -= 26;
  ecrire(page, "Signature du responsable", margin, y, { font: fonts.normal, size: 9 });
  ecrire(page, "Sceau et signature de l'école", margin + width / 2, y, { font: fonts.normal, size: 9 });
  if (source.date) ecrire(page, `Demande envoyée le ${jour(source.date)}`, margin, 30, { font: fonts.normal, size: 7.5, color: GRIS });
  ecrire(page, "Édité avec KIN SCHOOL", margin + width - 90, 30, { font: fonts.normal, size: 7.5, color: GRIS });
  return await doc.save();
}
