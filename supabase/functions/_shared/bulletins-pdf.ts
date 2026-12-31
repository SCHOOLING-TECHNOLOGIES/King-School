import { PDFDocument, rgb, StandardFonts, type PDFPage, type PDFFont } from "npm:pdf-lib@1.17.1";
import {
  APPRECIATIONS,
  clesDe,
  libelleCle,
  maximum,
  unitesDe,
  type Appreciations,
  type BulletinRdc,
  type Cle,
  type Decision,
  type ResultatRdc,
} from "./bulletin-rdc.ts";

export interface EcoleBulletin {
  nom: string;
  ville: string;
  province: string;
  commune: string;
  code: string;
}
export interface EleveBulletin {
  id: string;
  matricule: string;
  nom: string;
  sexe: "F" | "M" | null;
  dateNaissance: string | null;
  lieuNaissance: string;
  numeroPermanent: string;
  appreciations: Appreciations;
  decision: Decision;
}
export interface BulletinPdfInput {
  ecole: EcoleBulletin;
  classe: string;
  niveau: string;
  anneeScolaire: string;
  resultat: ResultatRdc;
  effectif: number;
  eleves: EleveBulletin[];
}

const BLEU = rgb(0.07, 0.18, 0.40);
const BLEU_CLAIR = rgb(0.91, 0.94, 0.98);
const GRIS = rgb(0.38, 0.42, 0.49);
const LIGNE = rgb(0.80, 0.83, 0.88);
const TEXTE = rgb(0.08, 0.10, 0.14);
const BLANC = rgb(1, 1, 1);
const VERT = rgb(0.08, 0.39, 0.26);
const ROUGE = rgb(0.62, 0.12, 0.12);

function cleanText(raw: unknown): string {
  return String(raw ?? "")
    .replace(/œ/g, "oe").replace(/Œ/g, "OE")
    .replace(/[’‘]/g, "'").replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-").replace(/…/g, "...")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ").trim();
}

function fitText(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  width: number,
  font: PDFFont,
  size: number,
  color = TEXTE,
): void {
  const content = cleanText(text);
  if (!content) return;
  let actualSize = size;
  while (actualSize > 5 && font.widthOfTextAtSize(content, actualSize) > width) actualSize -= 0.25;
  let truncated = content;
  while (truncated.length > 2 && font.widthOfTextAtSize(truncated, actualSize) > width) {
    truncated = truncated.slice(0, -2) + "…";
  }
  page.drawText(truncated, { x, y, size: actualSize, font, color });
}

function cell(
  page: PDFPage, x: number, y: number, width: number, height: number,
  text: string, font: PDFFont, size = 7, color = TEXTE, fill?: ReturnType<typeof rgb>,
  align: "left" | "center" | "right" = "center",
): void {
  page.drawRectangle({
    x, y, width, height,
    borderColor: LIGNE, borderWidth: 0.45,
    ...(fill ? { color: fill } : {}),
  });
  const content = cleanText(text);
  if (!content) return;
  let actualSize = size;
  while (actualSize > 5 && font.widthOfTextAtSize(content, actualSize) > width - 6) actualSize -= 0.25;
  const textWidth = font.widthOfTextAtSize(content, actualSize);
  const px = align === "left" ? x + 4 : align === "right" ? x + width - textWidth - 4 : x + (width - textWidth) / 2;
  page.drawText(content, { x: Math.max(x + 2, px), y: y + (height - actualSize) / 2 + 1.5, size: actualSize, font, color });
}

function newPage(doc: PDFDocument): PDFPage {
  return doc.addPage([842, 595]);
}

function header(
  page: PDFPage,
  fonts: { regular: PDFFont; bold: PDFFont },
  input: BulletinPdfInput,
  student: EleveBulletin,
  pageNumber: number,
): number {
  const x = 28;
  const width = 786;
  page.drawRectangle({ x, y: 548, width, height: 6, color: BLEU });
  fitText(page, input.ecole.nom, x, 530, width * 0.68, fonts.bold, 14, BLEU);
  fitText(page,
    [input.ecole.ville, input.ecole.commune, input.ecole.province].filter(Boolean).join(" · "),
    x, 515, width * 0.68, fonts.regular, 8, GRIS);
  fitText(page, input.ecole.code ? `Code école : ${input.ecole.code}` : "",
    x, 502, width * 0.68, fonts.regular, 7, GRIS);

  page.drawRectangle({ x: 610, y: 500, width: 204, height: 43, color: BLEU_CLAIR, borderColor: LIGNE, borderWidth: 0.5 });
  fitText(page, "BULLETIN SCOLAIRE", 620, 527, 184, fonts.bold, 10, BLEU);
  fitText(page, `Année scolaire ${input.anneeScolaire}`, 620, 512, 184, fonts.regular, 8, TEXTE);
  fitText(page, `Classe : ${input.classe}`, 620, 500, 184, fonts.regular, 8, TEXTE);

  page.drawRectangle({ x, y: 452, width, height: 38, color: rgb(0.97, 0.98, 0.99), borderColor: LIGNE, borderWidth: 0.5 });
  fitText(page, student.nom, x + 10, 475, 330, fonts.bold, 11, TEXTE);
  fitText(page, `Matricule : ${student.matricule}`, x + 10, 461, 190, fonts.regular, 8, GRIS);
  fitText(page, student.sexe ? `Sexe : ${student.sexe === "F" ? "Féminin" : "Masculin"}` : "", x + 365, 475, 120, fonts.regular, 8, GRIS);
  fitText(page, student.dateNaissance ? `Né(e) le : ${student.dateNaissance}` : "", x + 365, 461, 140, fonts.regular, 8, GRIS);
  fitText(page, `Page ${pageNumber}`, x + width - 55, 461, 45, fonts.regular, 7, GRIS);
  return 442;
}

function footer(page: PDFPage, fonts: { regular: PDFFont }): void {
  page.drawLine({ start: { x: 28, y: 31 }, end: { x: 814, y: 31 }, thickness: 0.5, color: LIGNE });
  fitText(page, "Document généré par KING SCHOOL · Les résultats restent soumis à la validation de l'établissement.",
    28, 19, 690, fonts.regular, 6.5, GRIS);
}

function renderStudent(
  doc: PDFDocument,
  fonts: { regular: PDFFont; bold: PDFFont },
  input: BulletinPdfInput,
  student: EleveBulletin,
): void {
  const bulletin: BulletinRdc = input.resultat.eleves[student.id] ?? { points: {}, totaux: {} };
  const keys = clesDe(input.niveau);
  const matières = input.resultat.matieres;
  let pageNumber = 1;
  let page = newPage(doc);
  let y = header(page, fonts, input, student, pageNumber);
  const labelWidth = 174;
  const availableWidth = 786 - labelWidth;
  const keyWidth = availableWidth / keys.length;
  const colHeaders = keys.map((key) => {
    const short = key === "TG" ? "T.G." : key.startsWith("TOT") ? `Total ${key[3]}` : key;
    return { key, short };
  });

  const drawTableHeader = () => {
    cell(page, 28, y - 22, labelWidth, 22, "BRANCHES / DOMAINES", fonts.bold, 7, BLANC, BLEU, "left");
    colHeaders.forEach((column, index) => {
      const max = maximum(column.key, 1, input.niveau);
      cell(page, 28 + labelWidth + index * keyWidth, y - 22, keyWidth, 22,
        column.short, fonts.bold, 6.5, BLANC, BLEU);
      fitText(page, max ? `/ ${max}` : "", 28 + labelWidth + index * keyWidth + 2,
        y - 30, keyWidth - 4, fonts.regular, 5.2, GRIS);
    });
    y -= 22;
  };
  drawTableHeader();

  const domainGroups = new Map<string, typeof matières>();
  for (const subject of matières) {
    const domain = subject.domaine || "Autres branches";
    const list = domainGroups.get(domain) ?? [];
    list.push(subject);
    domainGroups.set(domain, list);
  }

  for (const [domain, subjects] of domainGroups.entries()) {
    if (y < 95) {
      footer(page, fonts);
      pageNumber++;
      page = newPage(doc);
      y = header(page, fonts, input, student, pageNumber);
      drawTableHeader();
    }
    cell(page, 28, y - 15, 786, 15, domain.toUpperCase(), fonts.bold, 7, BLEU, BLEU_CLAIR, "left");
    y -= 15;
    for (const subject of subjects) {
      if (y < 90) {
        footer(page, fonts);
        pageNumber++;
        page = newPage(doc);
        y = header(page, fonts, input, student, pageNumber);
        drawTableHeader();
      }
      const points = bulletin.points[subject.id] ?? {};
      cell(page, 28, y - 17, labelWidth, 17, subject.nom, fonts.bold, 7, TEXTE, undefined, "left");
      keys.forEach((key, index) => {
        const value = points[key];
        const max = maximum(key, subject.coefficient, input.niveau);
        const text = value === undefined ? "" : `${value}/${max}`;
        cell(page, 28 + labelWidth + index * keyWidth, y - 17, keyWidth, 17,
          text, fonts.regular, 6.2, value !== undefined && value < max / 2 ? ROUGE : TEXTE);
      });
      y -= 17;
    }
  }

  if (y < 130) {
    footer(page, fonts);
    pageNumber++;
    page = newPage(doc);
    y = header(page, fonts, input, student, pageNumber);
  }

  const totalRows: [string, (key: Cle) => string][] = [
    ["TOTAL DES POINTS", (key) => bulletin.totaux[key] ? String(bulletin.totaux[key]!.points) : ""],
    ["POURCENTAGE", (key) => bulletin.totaux[key] ? `${bulletin.totaux[key]!.pourcentage}%` : ""],
    ["PLACE", (key) => bulletin.totaux[key]?.place ? `${bulletin.totaux[key]!.place}/${input.effectif}` : ""],
  ];
  for (const [label, value] of totalRows) {
    cell(page, 28, y - 18, labelWidth, 18, label, fonts.bold, 7, BLEU, BLEU_CLAIR, "left");
    keys.forEach((key, index) => {
      cell(page, 28 + labelWidth + index * keyWidth, y - 18, keyWidth, 18,
        value(key), fonts.bold, 6.5, TEXTE);
    });
    y -= 18;
  }

  if (y < 85) {
    footer(page, fonts);
    pageNumber++;
    page = newPage(doc);
    y = header(page, fonts, input, student, pageNumber);
  }
  y -= 10;
  fitText(page, "APPRÉCIATIONS ET DÉCISION", 28, y, 786, fonts.bold, 8, BLEU);
  y -= 17;
  for (const unit of unitesDe(input.niveau)) {
    for (const column of unit.periodes) {
      if (y < 55) {
        footer(page, fonts);
        pageNumber++;
        page = newPage(doc);
        y = header(page, fonts, input, student, pageNumber) - 20;
      }
      const appreciation = student.appreciations[column] ?? {};
      const application = appreciation.application ? APPRECIATIONS[appreciation.application as keyof typeof APPRECIATIONS] ?? "" : "";
      const conduite = appreciation.conduite ? APPRECIATIONS[appreciation.conduite as keyof typeof APPRECIATIONS] ?? "" : "";
      fitText(page, `${libelleCle(column, input.niveau)} · Application : ${application || "—"} · Conduite : ${conduite || "—"}`,
        32, y, 780, fonts.regular, 7.2, TEXTE);
      y -= 12;
    }
  }
  fitText(page, `Décision de fin d'année : ${student.decision || "À décider"}`, 32, y - 1, 780, fonts.bold, 8, BLEU);
  y -= 24;
  if (y > 55) {
    page.drawLine({ start: { x: 28, y }, end: { x: 814, y }, thickness: 0.5, color: LIGNE });
    fitText(page, "Signature du responsable", 35, y - 22, 210, fonts.regular, 7, GRIS);
    fitText(page, "Sceau et signature de l'école", 600, y - 22, 210, fonts.regular, 7, GRIS);
  }
  footer(page, fonts);
}

export async function bulletinsPdf(input: BulletinPdfInput): Promise<Uint8Array> {
  if (!input.eleves.length) throw new Error("no_students_for_pdf");
  const doc = await PDFDocument.create();
  doc.setTitle(cleanText(`Bulletins ${input.classe} ${input.anneeScolaire}`));
  doc.setCreator("KING SCHOOL");
  doc.setSubject("Bulletins scolaires");
  const fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
  };
  for (const student of input.eleves) renderStudent(doc, fonts, input, student);
  return await doc.save();
}
