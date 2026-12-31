import {
  PDFDocument,
  rgb,
  StandardFonts,
  type PDFFont,
  type PDFPage,
  type RGB,
} from "npm:pdf-lib@1.17.1";

export interface FichePdfSource {
  ecole: string;
  anneeScolaire: string;
  statut: "en_attente" | "acceptee" | "refusee" | "inscrit";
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

const BLACK = rgb(0, 0, 0);
const GREY = rgb(0.38, 0.4, 0.45);
const LIGHT = rgb(0.92, 0.93, 0.95);
const BLUE = rgb(0.06, 0.17, 0.4);
const WHITE = rgb(1, 1, 1);
const HORS_LATIN1 = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const REPLACEMENTS: Record<string, string> = { "ɛ": "e", "ɔ": "o", "Ɛ": "E", "Ɔ": "O", "ŋ": "n" };

export function texteFichePdf(input: string): string {
  const known = (char: string) => {
    const point = char.codePointAt(0)!;
    return (point >= 32 && point < 127) || (point >= 160 && point < 256) || HORS_LATIN1.includes(char);
  };
  return [...input.normalize("NFC").replace(/\s/g, " ")].map((char) =>
    known(char) ? char : REPLACEMENTS[char] ?? (known(char.normalize("NFD")[0]!) ? char.normalize("NFD")[0]! : "?")
  ).join("");
}

type Field = { key: string; label: string; kind?: "tel" | "number" | "large" };
const SECTIONS: Array<{ title: string; fields: Field[] }> = [
  { title: "Naissance et origine", fields: [
    { key: "lieuNaissance", label: "Lieu de naissance" },
    { key: "nationalite", label: "Nationalité" },
    { key: "provinceOrigine", label: "Province d'origine" },
    { key: "territoireOrigine", label: "Territoire ou ville d'origine" },
    { key: "langue", label: "Langue parlée à la maison" },
  ] },
  { title: "Domicile", fields: [
    { key: "quartier", label: "Quartier" },
    { key: "commune", label: "Commune ou territoire" },
    { key: "ville", label: "Ville" },
  ] },
  { title: "Parcours scolaire", fields: [
    { key: "ecoleProvenance", label: "École de provenance" },
    { key: "derniereClasse", label: "Dernière classe suivie" },
    { key: "derniereAnnee", label: "Année scolaire" },
    { key: "pourcentage", label: "Pourcentage obtenu", kind: "number" },
    { key: "numeroPermanent", label: "Numéro permanent de l'élève" },
  ] },
  { title: "Père", fields: [
    { key: "pereNom", label: "Nom complet du père" },
    { key: "pereProfession", label: "Profession du père" },
    { key: "pereTelephone", label: "Téléphone du père", kind: "tel" },
  ] },
  { title: "Mère", fields: [
    { key: "mereNom", label: "Nom complet de la mère" },
    { key: "mereProfession", label: "Profession de la mère" },
    { key: "mereTelephone", label: "Téléphone de la mère", kind: "tel" },
  ] },
  { title: "Responsable de l'élève", fields: [
    { key: "responsableNom", label: "Nom complet du responsable" },
    { key: "responsableLien", label: "Lien avec l'élève" },
    { key: "responsableTelephone", label: "Téléphone du responsable", kind: "tel" },
    { key: "responsableProfession", label: "Profession du responsable" },
    { key: "responsableAdresse", label: "Adresse du responsable, si différente", kind: "large" },
  ] },
  { title: "Urgence et santé", fields: [
    { key: "urgenceNom", label: "Personne à prévenir en cas d'urgence" },
    { key: "urgenceTelephone", label: "Téléphone d'urgence", kind: "tel" },
    { key: "groupeSanguin", label: "Groupe sanguin" },
    { key: "sante", label: "Allergie, maladie ou handicap à signaler", kind: "large" },
  ] },
];

interface Fonts { normal: PDFFont; bold: PDFFont }

function formatDay(value: string): string {
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Kinshasa" })
    .format(new Date(value.length === 10 ? `${value}T12:00:00Z` : value));
}

function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("243") && digits.length === 12) {
    return `+243 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`;
  }
  return `+${digits}`;
}

async function createDocument(title: string) {
  const doc = await PDFDocument.create();
  doc.setTitle(texteFichePdf(title));
  doc.setCreator("KIN SCHOOL");
  const fonts: Fonts = {
    normal: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
  };
  return { doc, fonts };
}

function drawText(
  page: PDFPage,
  raw: string,
  x: number,
  y: number,
  options: { font: PDFFont; size: number; width?: number; color?: RGB; center?: boolean },
): void {
  let text = texteFichePdf(raw);
  let size = options.size;
  if (options.width) {
    while (size > options.size * 0.72 && options.font.widthOfTextAtSize(text, size) > options.width) size -= 0.25;
    while (text.length > 1 && options.font.widthOfTextAtSize(text, size) > options.width) text = text.slice(0, -1);
  }
  page.drawText(text, {
    x: options.center && options.width
      ? x + (options.width - options.font.widthOfTextAtSize(text, size)) / 2
      : x,
    y,
    size,
    font: options.font,
    color: options.color ?? BLACK,
  });
}

function wrapText(value: string, font: PDFFont, size: number, width: number): string[] {
  const rows: string[] = [];
  let row = "";
  for (let word of texteFichePdf(value).split(" ")) {
    while (font.widthOfTextAtSize(word, size) > width) {
      let end = word.length;
      while (end > 1 && font.widthOfTextAtSize(word.slice(0, end), size) > width) end--;
      if (row) { rows.push(row); row = ""; }
      rows.push(word.slice(0, end));
      word = word.slice(end);
    }
    const candidate = row ? `${row} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= width) row = candidate;
    else { rows.push(row); row = word; }
  }
  if (row) rows.push(row);
  return rows;
}

export async function fichePdf(source: FichePdfSource, photo: Uint8Array | null): Promise<Uint8Array> {
  const fullName = [source.nom, source.postnom, source.prenom].filter(Boolean).join(" ");
  const { doc, fonts } = await createDocument(`Fiche d'inscription, ${fullName}`);
  let page = doc.addPage([595.28, 841.89]);
  const margin = 42;
  const width = 595.28 - 2 * margin;
  let y = 795;

  drawText(page, source.ecole, margin, y, { font: fonts.bold, size: 15, width: width - 110, color: BLUE });
  drawText(page, `Année scolaire ${source.anneeScolaire}`, margin, y - 17, { font: fonts.normal, size: 10, color: GREY });
  drawText(page, "FICHE D'INSCRIPTION", margin, y - 50, { font: fonts.bold, size: 20 });
  const statuses = {
    en_attente: "Demande en attente de validation",
    acceptee: "Inscription acceptée",
    refusee: "Demande refusée",
    inscrit: "Élève inscrit",
  };
  drawText(page, statuses[source.statut], margin, y - 68, { font: fonts.normal, size: 10, color: GREY });

  const px = margin + width - 88;
  const py = y - 98;
  const photoWidth = 88;
  const photoHeight = 110;
  page.drawRectangle({ x: px, y: py, width: photoWidth, height: photoHeight, color: LIGHT, borderColor: GREY, borderWidth: 0.7 });
  let image = null;
  try { image = photo ? await doc.embedJpg(photo) : null; } catch { image = null; }
  if (image) {
    const ratio = Math.min(photoWidth / image.width, photoHeight / image.height);
    page.drawImage(image, {
      x: px + (photoWidth - image.width * ratio) / 2,
      y: py + (photoHeight - image.height * ratio) / 2,
      width: image.width * ratio,
      height: image.height * ratio,
    });
  } else {
    page.drawCircle({ x: px + photoWidth / 2, y: py + 70, size: 19, color: GREY });
    page.drawSvgPath("M 0 0 C 0 -46 60 -46 60 0 Z", { x: px + 14, y: py + 14, color: GREY });
  }

  y -= 98;
  const summary: Array<[string, string]> = [
    ["Matricule", source.matricule ?? (source.statut === "refusee" ? "Aucun" : "Après validation")],
    [source.matricule ? "Classe" : "Classe demandée", source.classe],
  ];
  for (const [index, [label, value]] of summary.entries()) {
    const boxWidth = 200;
    const x = margin + index * boxWidth;
    page.drawRectangle({ x, y, width: boxWidth - 8, height: 24, color: LIGHT });
    drawText(page, label, x + 6, y + 15, { font: fonts.normal, size: 7, width: boxWidth - 18, color: GREY });
    drawText(page, value, x + 6, y + 4.5, { font: fonts.bold, size: 10.5, width: boxWidth - 18 });
  }
  y -= 16;

  type Line = [string, string, boolean?];
  const groups: { title: string; fields: Line[] }[] = [
    {
      title: "Élève",
      fields: [
        ["Nom", source.nom], ["Postnom", source.postnom], ["Prénom", source.prenom],
        ["Sexe", source.sexe === "F" ? "Féminin" : source.sexe === "M" ? "Masculin" : ""],
        ["Date de naissance", source.dateNaissance ? formatDay(source.dateNaissance) : ""],
        ["Adresse", source.adresse],
      ],
    },
    ...SECTIONS.map((section) => ({
      title: section.title,
      fields: section.fields.map((field): Line => {
        const value = source.details[field.key] ?? "";
        const formatted = field.kind === "tel" && value
          ? formatPhone(value)
          : field.kind === "number" && value
          ? `${value.replace(".", ",")} %`
          : value;
        return [field.label, formatted, field.kind === "large"];
      }),
    })),
  ];

  for (const group of groups) {
    const rows: Line[][] = [];
    for (const field of group.fields) {
      const last = rows.at(-1);
      if (field[2] || !last || last.length === 2 || last[0]![2]) rows.push([field]);
      else last.push(field);
    }
    const heights = rows.map((row) =>
      Math.max(...row.map((field) => wrapText(field[1], fonts.bold, 9, field[2] ? width - 150 : width / 2 - 118).length), 1) * 10.5 + 4
    );
    if (y - 18 - (heights[0] ?? 0) < 90) { page = doc.addPage([595.28, 841.89]); y = 800; }
    y -= 14;
    page.drawRectangle({ x: margin, y: y - 3, width, height: 13, color: BLUE });
    drawText(page, group.title, margin + 6, y + 0.5, { font: fonts.bold, size: 8.5, color: WHITE });
    y -= 3;
    for (const [index, row] of rows.entries()) {
      const height = heights[index]!;
      if (y - height < 80) { page = doc.addPage([595.28, 841.89]); y = 800; }
      for (const [column, [label, value, large]] of row.entries()) {
        const x = margin + column * (width / 2);
        const labelWidth = large ? 144 : 108;
        drawText(page, label, x + 4, y - 11, { font: fonts.normal, size: 7.8, width: labelWidth - 6, color: GREY });
        for (const [lineIndex, line] of wrapText(value, fonts.bold, 9, large ? width - 150 : width / 2 - 118).entries()) {
          drawText(page, line, x + labelWidth + 4, y - 11 - lineIndex * 10.5, { font: fonts.bold, size: 9 });
        }
      }
      y -= height;
      page.drawLine({ start: { x: margin, y }, end: { x: margin + width, y }, thickness: 0.4, color: rgb(0.8, 0.82, 0.86) });
    }
  }

  if (y < 110) { page = doc.addPage([595.28, 841.89]); y = 800; }
  y -= 26;
  drawText(page, "Signature du responsable", margin, y, { font: fonts.normal, size: 9 });
  drawText(page, "Sceau et signature de l'école", margin + width / 2, y, { font: fonts.normal, size: 9 });
  if (source.date) drawText(page, `Fiche créée le ${formatDay(source.date)}`, margin, 30, { font: fonts.normal, size: 7.5, color: GREY });
  drawText(page, "Édité avec KIN SCHOOL", margin + width - 90, 30, { font: fonts.normal, size: 7.5, color: GREY });
  return await doc.save();
}
