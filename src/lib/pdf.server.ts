// Documents PDF de l'école. Fonctionne sans navigateur et sans service extérieur.
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";

import { DECISIONS, maximum, unitesDe, type Appreciations, type BulletinRdc, type Cle, type Colonne, type Decision, type MatiereRdc, type ResultatRdc } from "./bulletin-rdc";
import { SECTIONS } from "./dossier";
import type { Fiche } from "./inscription";
import { formaterTelephone } from "./telephone";

const NOIR = rgb(0, 0, 0), GRIS = rgb(0.38, 0.4, 0.45), CLAIR = rgb(0.92, 0.93, 0.95), SOMBRE = rgb(0.35, 0.35, 0.37), BLEU = rgb(0.06, 0.17, 0.4), ROUGE = rgb(0.75, 0.05, 0.05), BLANC = rgb(1, 1, 1);
const HORS_LATIN1 = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const REMPLACES: Record<string, string> = { "ɛ": "e", "ɔ": "o", "Ɛ": "E", "Ɔ": "O", "ŋ": "n" };

/** Les polices du PDF ne connaissent que l'alphabet occidental : une lettre inconnue ne doit pas bloquer le document. */
export function texteSur(s: string): string {
  const connu = (c: string) => { const n = c.codePointAt(0)!; return (n >= 32 && n < 127) || (n >= 160 && n < 256) || HORS_LATIN1.includes(c); };
  return [...s.normalize("NFC").replace(/\s/g, " ")].map((c) => (connu(c) ? c : REMPLACES[c] ?? (connu(c.normalize("NFD")[0]!) ? c.normalize("NFD")[0]! : "?"))).join("");
}
const nombre = (n: number | undefined) => (n === undefined ? "" : String(n).replace(".", ","));
const jour = (d: string) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Kinshasa" }).format(new Date(d.length === 10 ? `${d}T12:00:00Z` : d));

interface Polices { n: PDFFont; g: PDFFont }
async function nouveau(titre: string) {
  const doc = await PDFDocument.create();
  doc.setTitle(texteSur(titre));
  doc.setCreator("KIN SCHOOL");
  return { doc, f: { n: await doc.embedFont(StandardFonts.Helvetica), g: await doc.embedFont(StandardFonts.HelveticaBold) } satisfies Polices };
}

/** Écrit sur une ligne, en réduisant puis en coupant le texte s'il dépasse la largeur. */
function ecrire(p: PDFPage, texte: string, x: number, y: number, o: { f: PDFFont; t: number; l?: number; c?: typeof NOIR; centre?: boolean }) {
  let s = texteSur(texte), t = o.t;
  if (o.l) {
    while (t > o.t * 0.72 && o.f.widthOfTextAtSize(s, t) > o.l) t -= 0.25;
    while (s.length > 1 && o.f.widthOfTextAtSize(s, t) > o.l) s = s.slice(0, -1);
  }
  p.drawText(s, { x: o.centre && o.l ? x + (o.l - o.f.widthOfTextAtSize(s, t)) / 2 : x, y, size: t, font: o.f, color: o.c ?? NOIR });
}

function lignesDe(texte: string, f: PDFFont, t: number, l: number): string[] {
  const lignes: string[] = [];
  let ligne = "";
  for (let mot of texteSur(texte).split(" ")) {
    while (f.widthOfTextAtSize(mot, t) > l) {
      let k = mot.length;
      while (k > 1 && f.widthOfTextAtSize(mot.slice(0, k), t) > l) k--;
      if (ligne) { lignes.push(ligne); ligne = ""; }
      lignes.push(mot.slice(0, k));
      mot = mot.slice(k);
    }
    const essai = ligne ? `${ligne} ${mot}` : mot;
    if (f.widthOfTextAtSize(essai, t) <= l) ligne = essai;
    else { lignes.push(ligne); ligne = mot; }
  }
  if (ligne) lignes.push(ligne);
  return lignes;
}

const STATUTS = { en_attente: "Demande en attente de validation", acceptee: "Inscription acceptée", refusee: "Demande refusée", inscrit: "Élève inscrit" };

export async function fichePdf(fiche: Fiche, photo: Uint8Array | null): Promise<Uint8Array> {
  const nom = [fiche.nom, fiche.postnom, fiche.prenom].filter(Boolean).join(" ");
  const { doc, f } = await nouveau(`Fiche d'inscription, ${nom}`);
  let p = doc.addPage([595.28, 841.89]);
  const G = 42, L = 595.28 - 2 * G;
  let y = 795;
  ecrire(p, fiche.ecole, G, y, { f: f.g, t: 15, l: L - 110, c: BLEU });
  ecrire(p, `Année scolaire ${fiche.anneeScolaire}`, G, y - 17, { f: f.n, t: 10, c: GRIS });
  ecrire(p, "FICHE D'INSCRIPTION", G, y - 50, { f: f.g, t: 20 });
  ecrire(p, STATUTS[fiche.statut], G, y - 68, { f: f.n, t: 10, c: GRIS });

  // Photo au format identité, ou silhouette quand elle n'a pas été fournie.
  const px = G + L - 88, py = y - 98, pl = 88, ph = 110;
  p.drawRectangle({ x: px, y: py, width: pl, height: ph, color: CLAIR, borderColor: GRIS, borderWidth: 0.7 });
  let image = null;
  try { image = photo ? await doc.embedJpg(photo) : null; } catch { image = null; }
  if (image) {
    const r = Math.min(pl / image.width, ph / image.height);
    p.drawImage(image, { x: px + (pl - image.width * r) / 2, y: py + (ph - image.height * r) / 2, width: image.width * r, height: image.height * r });
  } else {
    p.drawCircle({ x: px + pl / 2, y: py + 70, size: 19, color: GRIS });
    p.drawSvgPath("M 0 0 C 0 -46 60 -46 60 0 Z", { x: px + 14, y: py + 14, color: GRIS });
  }

  y -= 98;
  for (const [i, [libelle, valeur]] of ([["Matricule", fiche.matricule ?? (fiche.statut === "refusee" ? "Aucun" : "Après validation")], [fiche.matricule ? "Classe" : "Classe demandée", fiche.classe],
    ...(fiche.numero ? [["Numéro de dossier, à garder secret", fiche.numero] as const] : [])] as const).entries()) {
    const l = fiche.numero ? 132 : 200;
    const x = G + i * l;
    p.drawRectangle({ x, y, width: l - 8, height: 24, color: CLAIR });
    ecrire(p, libelle, x + 6, y + 15, { f: f.n, t: 7, c: GRIS, l: l - 18 });
    ecrire(p, valeur, x + 6, y + 4.5, { f: f.g, t: 10.5, l: l - 18 });
  }
  y -= 16;

  type Ligne = [string, string, (boolean | undefined)?];
  const groupes: { titre: string; champs: Ligne[] }[] = [
    { titre: "Élève", champs: [
      ["Nom", fiche.nom], ["Postnom", fiche.postnom], ["Prénom", fiche.prenom], ["Sexe", fiche.sexe === "F" ? "Féminin" : fiche.sexe === "M" ? "Masculin" : ""],
      ["Date de naissance", fiche.dateNaissance ? jour(fiche.dateNaissance) : ""], ["Adresse", fiche.adresse],
    ] },
    ...SECTIONS.map((s) => ({ titre: s.titre, champs: s.champs.map((c): Ligne => {
      const v = fiche.details[c.cle] ?? "";
      return [c.libelle, c.type === "tel" && v ? formaterTelephone(v) : c.type === "nombre" && v ? `${v.replace(".", ",")} %` : v, c.large];
    }) })),
  ];
  for (const g of groupes) {
    // Une ligne vide reste visible : l'école peut la compléter à la main.
    const rangees: Ligne[][] = [];
    for (const c of g.champs) {
      const derniere = rangees.at(-1);
      if (c[2] || !derniere || derniere.length === 2 || derniere[0]![2]) rangees.push([c]);
      else derniere.push(c);
    }
    const hauteurs = rangees.map((r) => Math.max(...r.map((c) => lignesDe(c[1], f.g, 9, c[2] ? L - 150 : L / 2 - 118).length), 1) * 10.5 + 4);
    if (y - 18 - (hauteurs[0] ?? 0) < 90) { p = doc.addPage([595.28, 841.89]); y = 800; }
    y -= 14;
    p.drawRectangle({ x: G, y: y - 3, width: L, height: 13, color: BLEU });
    ecrire(p, g.titre, G + 6, y + 0.5, { f: f.g, t: 8.5, c: BLANC });
    y -= 3;
    for (const [i, r] of rangees.entries()) {
      const h = hauteurs[i]!;
      if (y - h < 80) { p = doc.addPage([595.28, 841.89]); y = 800; }
      for (const [k, [libelle, valeur, large]] of r.entries()) {
        const x = G + k * (L / 2);
        const colonne = large ? 144 : 108;
        ecrire(p, libelle, x + 4, y - 11, { f: f.n, t: 7.8, l: colonne - 6, c: GRIS });
        for (const [j, l] of lignesDe(valeur, f.g, 9, large ? L - 150 : L / 2 - 118).entries()) ecrire(p, l, x + colonne + 4, y - 11 - j * 10.5, { f: f.g, t: 9 });
      }
      y -= h;
      p.drawLine({ start: { x: G, y }, end: { x: G + L, y }, thickness: 0.4, color: rgb(0.8, 0.82, 0.86) });
    }
  }
  if (y < 110) { p = doc.addPage([595.28, 841.89]); y = 800; }
  y -= 26;
  ecrire(p, "Signature du responsable", G, y, { f: f.n, t: 9 });
  ecrire(p, "Sceau et signature de l'école", G + L / 2, y, { f: f.n, t: 9 });
  if (fiche.date) ecrire(p, `Demande envoyée le ${jour(fiche.date)}`, G, 30, { f: f.n, t: 7.5, c: GRIS });
  ecrire(p, "Édité avec KIN SCHOOL", G + L - 90, 30, { f: f.n, t: 7.5, c: GRIS });
  return doc.save();
}

export interface EcoleBulletin { nom: string; ville: string; province: string; commune: string; code: string }
export interface EleveBulletin {
  nom: string; matricule: string; sexe: "F" | "M" | null; dateNaissance: string | null; lieuNaissance: string; numeroPermanent: string;
  bulletin: BulletinRdc; appreciations: Appreciations; decision: Decision;
}

/** Un bulletin par page : trimestres en paysage (primaire), semestres en portrait (secondaire). */
export async function bulletinsPdf(o: { ecole: EcoleBulletin; classe: string; niveau: string; anneeScolaire: string; resultat: ResultatRdc; effectif: number; eleves: EleveBulletin[] }): Promise<Uint8Array> {
  const { doc, f } = await nouveau(`Bulletins ${o.classe} ${o.anneeScolaire}`);
  for (const e of o.eleves) dessinerBulletin(doc.addPage(unitesDe(o.niveau).length === 3 ? [841.89, 595.28] : [595.28, 841.89]), f, o, e);
  return doc.save();
}

function dessinerBulletin(p: PDFPage, f: Polices, o: Parameters<typeof bulletinsPdf>[0], e: EleveBulletin) {
  const unites = unitesDe(o.niveau);
  const { width: W, height: H } = p.getSize();
  const G = 24, L = W - 2 * G;
  const trait = 0.5;
  const boite = (x: number, y: number, l: number, h: number, couleur?: typeof NOIR) =>
    p.drawRectangle({ x, y, width: l, height: h, borderColor: NOIR, borderWidth: trait, ...(couleur ? { color: couleur } : {}) });

  // En-tête
  let y = H - 22 - 40;
  boite(G, y, L, 40);
  p.drawRectangle({ x: G + 6, y: y + 6, width: 40, height: 28, color: rgb(0, 0.5, 1) });
  p.drawSvgPath("M 0 28 L 0 21 L 30 0 L 40 0 L 40 7 L 10 28 Z", { x: G + 6, y: y + 34, color: rgb(0.97, 0.84, 0.1) });
  p.drawSvgPath("M 0 28 L 0 23.4 L 33.4 0 L 40 0 L 40 4.6 L 6.6 28 Z", { x: G + 6, y: y + 34, color: rgb(0.81, 0.06, 0.13) });
  p.drawSvgPath("M 5 0 L 6.2 3.5 L 10 3.6 L 7 5.9 L 8.1 9.5 L 5 7.4 L 1.9 9.5 L 3 5.9 L 0 3.6 L 3.8 3.5 Z", { x: G + 8, y: y + 32, color: rgb(0.97, 0.84, 0.1) });
  ecrire(p, "RÉPUBLIQUE DÉMOCRATIQUE DU CONGO", G + 50, y + 24, { f: f.g, t: 11, l: L - 100, centre: true });
  ecrire(p, "MINISTÈRE DE L'ÉDUCATION NATIONALE ET NOUVELLE CITOYENNETÉ", G + 50, y + 10, { f: f.g, t: 8.5, l: L - 100, centre: true });
  y -= 14;
  boite(G, y, L, 14);
  ecrire(p, "N° ID.", G + 5, y + 4, { f: f.g, t: 8 });
  for (let i = 0; i < 20; i++) boite(G + 34 + i * 13, y + 1.5, 13, 11);
  ecrire(p, `PROVINCE : ${o.ecole.province}`, G + 306, y + 4, { f: f.g, t: 8, l: L - 312 });
  y -= 54;
  boite(G, y, L / 2, 54);
  boite(G + L / 2, y, L / 2, 54);
  const info = (x: number, i: number, libelle: string, valeur: string, l = L / 2 - 12) => {
    const t = `${libelle} : `;
    ecrire(p, t, x + 6, y + 42 - i * 12, { f: f.n, t: 8 });
    const d = f.n.widthOfTextAtSize(texteSur(t), 8);
    ecrire(p, valeur, x + 6 + d, y + 42 - i * 12, { f: f.g, t: 8.5, l: l - d });
  };
  info(G, 0, "VILLE", o.ecole.ville); info(G, 1, "COMMUNE / TERRITOIRE", o.ecole.commune); info(G, 2, "ÉCOLE", o.ecole.nom); info(G, 3, "CODE", o.ecole.code);
  const D = G + L / 2;
  info(D, 0, "ÉLÈVE", e.nom, L / 2 - 70); info(D + L / 2 - 62, 0, "SEXE", e.sexe ?? "", 56);
  info(D, 1, "NÉ(E) À", [e.lieuNaissance, e.dateNaissance ? `le ${jour(e.dateNaissance)}` : ""].filter(Boolean).join(", "));
  info(D, 2, "CLASSE", o.classe); info(D, 3, "N° PERM.", e.numeroPermanent, L / 4); info(D + L / 4, 3, "MATRICULE", e.matricule, L / 4 - 6);
  y -= 15;
  boite(G, y, L, 15, CLAIR);
  ecrire(p, `BULLETIN DE L'ÉLÈVE, ${o.classe.toUpperCase()}`, G + 6, y + 4.5, { f: f.g, t: 9, l: L - 180 });
  ecrire(p, `ANNÉE SCOLAIRE ${o.anneeScolaire}`, G + L - 160, y + 4.5, { f: f.g, t: 9, l: 154 });

  // Colonnes : branche, puis par trimestre ou semestre MAX, deux périodes, MAX, examen, MAX, total ; total général ; repêchage.
  const colonnes: { cle: Cle; max: boolean; libelle: string }[] = [];
  for (const u of unites) {
    const [a, b] = u.periodes;
    colonnes.push({ cle: a, max: true, libelle: "MAX" }, { cle: a, max: false, libelle: `${a[1]}${a === "P1" ? "re" : "e"} P` }, { cle: b, max: false, libelle: `${b[1]}e P` },
      { cle: u.examen, max: true, libelle: "MAX" }, { cle: u.examen, max: false, libelle: "EXAM" }, { cle: u.total, max: true, libelle: "MAX" }, { cle: u.total, max: false, libelle: "TOT" });
  }
  colonnes.push({ cle: "TG", max: true, libelle: "MAX" }, { cle: "TG", max: false, libelle: "T.G." });
  const lBranche = unites.length === 3 ? 128 : 112, lBande = 6, lRep = 66;
  const lc = (L - lBranche - lBande - lRep) / colonnes.length;
  const xc = (i: number) => G + lBranche + i * lc;
  const xBande = xc(colonnes.length), xRep = xBande + lBande;

  const lignes: ({ type: "domaine"; nom: string } | { type: "matiere"; m: MatiereRdc } | { type: "sous"; ms: MatiereRdc[] })[] = [];
  const domaines = [...new Set(o.resultat.matieres.map((m) => m.domaine))];
  const avecDomaines = domaines.some(Boolean);
  for (const d of domaines) {
    const ms = o.resultat.matieres.filter((m) => m.domaine === d);
    if (avecDomaines) lignes.push({ type: "domaine", nom: d || "Autres branches" });
    for (const m of ms) lignes.push({ type: "matiere", m });
    if (avecDomaines && ms.length > 1) lignes.push({ type: "sous", ms });
  }
  const PIED = 7, enTete = 26, basDePage = unites.length === 3 ? 66 : 92;
  const h = Math.min(14.5, (y - enTete - basDePage - 14) / (lignes.length + PIED));
  const t = Math.min(7.6, h * 0.66);
  const base = (h - t) / 2 + t * 0.14;

  y -= enTete;
  boite(G, y, lBranche, enTete);
  ecrire(p, "BRANCHES", G, y + 9, { f: f.g, t: 8, l: lBranche, centre: true });
  for (const [i, u] of unites.entries()) {
    boite(xc(i * 7), y + 13, lc * 7, 13);
    ecrire(p, u.libelle.toUpperCase(), xc(i * 7), y + 16.5, { f: f.g, t: 7.5, l: lc * 7, centre: true });
  }
  boite(xc(colonnes.length - 2), y + 13, lc * 2, 13);
  ecrire(p, "TOTAL GÉN.", xc(colonnes.length - 2) + 1, y + 16.5, { f: f.g, t: 7, l: lc * 2 - 2, centre: true });
  for (const [i, c] of colonnes.entries()) {
    boite(xc(i), y, lc, 13);
    ecrire(p, c.libelle, xc(i) + 1, y + 4, { f: f.g, t: 6.4, l: lc - 2, centre: true });
  }
  boite(xRep, y + 13, lRep, 13);
  ecrire(p, "REPÊCHAGE", xRep, y + 16.5, { f: f.g, t: 7, l: lRep, centre: true });
  boite(xRep, y, lRep * 0.35, 13); boite(xRep + lRep * 0.35, y, lRep * 0.65, 13);
  ecrire(p, "%", xRep, y + 4, { f: f.g, t: 6.4, l: lRep * 0.35, centre: true });
  ecrire(p, "Sign. prof.", xRep + lRep * 0.35, y + 4, { f: f.g, t: 6.4, l: lRep * 0.65, centre: true });
  p.drawRectangle({ x: xBande, y, width: lBande, height: enTete, color: SOMBRE });

  const cellule = (i: number, texte: string, gras: boolean, rouge = false) => {
    boite(xc(i), y, lc, h);
    if (texte) ecrire(p, texte, xc(i) + 0.8, y + base, { f: gras ? f.g : f.n, t, l: lc - 1.6, c: rouge ? ROUGE : NOIR, centre: true });
  };
  const suivante = () => { y -= h; p.drawRectangle({ x: xBande, y, width: lBande, height: h, color: SOMBRE }); };
  for (const ligne of lignes) {
    suivante();
    if (ligne.type === "domaine") {
      boite(G, y, xBande - G, h, CLAIR); boite(xRep, y, lRep, h, SOMBRE);
      ecrire(p, ligne.nom.toUpperCase(), G, y + base, { f: f.g, t, l: xBande - G, centre: true });
      continue;
    }
    const ms = ligne.type === "matiere" ? [ligne.m] : ligne.ms;
    const gras = ligne.type === "sous";
    boite(G, y, lBranche, h);
    ecrire(p, gras ? "Sous-total" : ligne.type === "matiere" ? ligne.m.nom : "", G + 4, y + base, { f: gras ? f.g : f.n, t, l: lBranche - 8 });
    for (const [i, c] of colonnes.entries()) {
      const max = Math.round(ms.reduce((s, m) => s + maximum(c.cle, m.coefficient, o.niveau), 0) * 10) / 10;
      const valeurs = ms.map((m) => e.bulletin.points[m.id]?.[c.cle]);
      const points = valeurs.some((v) => v === undefined) ? undefined : Math.round(valeurs.reduce<number>((s, v) => s + v!, 0) * 10) / 10;
      if (c.max) cellule(i, nombre(max), true);
      else cellule(i, nombre(points), gras, points !== undefined && points < max / 2);
    }
    boite(xRep, y, lRep * 0.35, h, ...(gras ? [SOMBRE] : [])); boite(xRep + lRep * 0.35, y, lRep * 0.65, h, ...(gras ? [SOMBRE] : []));
  }

  // Pied du tableau
  const total = (c: Cle) => e.bulletin.totaux[c];
  const pied: [string, (c: Cle) => string | null, boolean?][] = [
    ["MAXIMA GÉNÉRAUX", (c) => nombre(o.resultat.maxima[c]), true],
    ["TOTAUX", (c) => nombre(total(c)?.points)],
    ["POURCENTAGE", (c) => nombre(total(c)?.pourcentage)],
    ["PLACE / NBRE D'ÉLÈVES", (c) => (total(c)?.place ? `${total(c)!.place}/${o.effectif}` : "")],
    ["APPLICATION", (c) => (/^P/.test(c) ? e.appreciations[c as Colonne]?.application ?? "" : null)],
    ["CONDUITE", (c) => (/^P/.test(c) ? e.appreciations[c as Colonne]?.conduite ?? "" : null)],
    ["SIGN. DU RESPONSABLE", (c) => (/^P|^TOT/.test(c) ? "" : null)],
  ];
  const hautPied = y;
  for (const [libelle, valeur, maxima] of pied) {
    suivante();
    boite(G, y, lBranche, h);
    ecrire(p, libelle, G + 4, y + base, { f: f.g, t, l: lBranche - 8 });
    for (const [i, c] of colonnes.entries()) {
      const v = maxima ? (c.max ? valeur(c.cle) : null) : c.max ? null : valeur(c.cle);
      if (v === null) boite(xc(i), y, lc, h, maxima ? undefined : SOMBRE);
      else cellule(i, v, true, libelle === "POURCENTAGE" && (total(c.cle)?.pourcentage ?? 100) < 50);
    }
  }
  boite(xRep, y, lRep, hautPied - y);
  for (const [i, [cle, texte]] of ([["passe", "PASSE"], ["double", "DOUBLE"], ["echoue", "A ÉCHOUÉ"], ["repechage", "REPÊCHAGE"]] as const).entries()) {
    const cy = hautPied - 13 - i * 12;
    boite(xRep + 4, cy, 7, 7);
    if (e.decision === cle) { p.drawLine({ start: { x: xRep + 5, y: cy + 1 }, end: { x: xRep + 10, y: cy + 6 }, thickness: 1.2 }); p.drawLine({ start: { x: xRep + 5, y: cy + 6 }, end: { x: xRep + 10, y: cy + 1 }, thickness: 1.2 }); }
    ecrire(p, texte, xRep + 14, cy + 1, { f: f.g, t: 6.5, l: lRep - 16 });
  }

  // Décision et signatures
  y -= 14;
  if (e.decision) ecrire(p, `Décision : ${DECISIONS[e.decision]}.`, G, y, { f: f.g, t: 8.5 });
  ecrire(p, "Fait à ............................................, le ......../......../............", G + L - 230, y, { f: f.n, t: 8, l: 230 });
  y -= 14;
  ecrire(p, "Signature de l'élève", G, y, { f: f.n, t: 8 });
  ecrire(p, "Sceau de l'école", G, y, { f: f.n, t: 8, l: L, centre: true });
  ecrire(p, "Le Chef d'établissement, nom et signature", G + L - 160, y, { f: f.n, t: 8, l: 160 });
  ecrire(p, "Ce bulletin est sans valeur s'il est raturé, surchargé, ou sans la signature et le sceau de l'école. Édité avec KIN SCHOOL.", G, 14, { f: f.n, t: 6.5, c: GRIS });
}

