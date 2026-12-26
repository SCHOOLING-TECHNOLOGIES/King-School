// Points et totaux du bulletin en usage en RDC.
// Par branche : chaque période vaut 10 points par coefficient et l'examen vaut le double.

export const COLONNES = ["P1", "P2", "P3", "P4", "P5", "P6", "EX1", "EX2", "EX3"] as const;
export type Colonne = (typeof COLONNES)[number];
export type Cle = Colonne | "TOT1" | "TOT2" | "TOT3" | "TG";

export interface Unite { libelle: string; periodes: [Colonne, Colonne]; examen: Colonne; total: Cle }
const unite = (n: 1 | 2 | 3, libelle: string): Unite => ({
  libelle, periodes: [`P${n * 2 - 1}` as Colonne, `P${n * 2}` as Colonne], examen: `EX${n}`, total: `TOT${n}`,
});

/** Trois trimestres à la maternelle et au primaire, deux semestres à partir de la 7e année. */
export function unitesDe(niveau: string): Unite[] {
  return /primaire|maternelle/i.test(niveau)
    ? [unite(1, "Premier trimestre"), unite(2, "Deuxième trimestre"), unite(3, "Troisième trimestre")]
    : [unite(1, "Premier semestre"), unite(2, "Second semestre")];
}
export const colonnesDe = (niveau: string): Colonne[] => unitesDe(niveau).flatMap((u) => [...u.periodes, u.examen]);
export const clesDe = (niveau: string): Cle[] => [...unitesDe(niveau).flatMap((u) => [...u.periodes, u.examen, u.total]), "TG"];

export function libelleCle(cle: Cle, niveau = ""): string {
  const n = Number(cle.at(-1));
  if (cle === "TG") return "Total général";
  if (cle.startsWith("P")) return `${n === 1 ? "1re" : `${n}e`} période`;
  const u = unitesDe(niveau)[n - 1]?.libelle.toLowerCase() ?? String(n);
  return cle.startsWith("EX") ? `Examen, ${u}` : `Total, ${u}`;
}

/** Colonne proposée à la création d'une évaluation ; le professeur peut en choisir une autre. */
export function colonneProposee(niveau: string, trimestre: number, type: string, date: string, debut: string, fin: string): Colonne {
  const unites = unitesDe(niveau);
  if (unites.length === 3) {
    const u = unites[trimestre - 1] ?? unites[0]!;
    if (type === "composition") return u.examen;
    const milieu = (Date.parse(debut) + Date.parse(fin)) / 2;
    return Date.parse(date) <= milieu ? u.periodes[0] : u.periodes[1];
  }
  if (type === "composition") return trimestre === 1 ? "EX1" : trimestre === 3 ? "EX2" : "EX1";
  const milieu = (Date.parse(debut) + Date.parse(fin)) / 2;
  if (trimestre === 1) return Date.parse(date) <= milieu ? "P1" : "P2";
  return trimestre === 2 ? "P3" : "P4";
}

export const DOMAINES = [
  "Domaine des langues", "Domaine des mathématiques", "Domaine des sciences", "Domaine de l'univers social et environnement",
  "Domaine des arts", "Domaine du développement personnel", "Cours techniques et professionnels", "Autres branches",
] as const;

const dixieme = (n: number) => Math.round((n + Number.EPSILON) * 10) / 10;

export interface MatiereRdc { id: string; nom: string; coefficient: number; domaine: string }
export interface EntreeBulletin {
  niveau: string;
  matieres: MatiereRdc[];
  evaluations: { id: string; matiereId: string; colonne: Colonne | null; bareme: number; validee: boolean }[];
  notes: { evaluationId: string; eleveId: string; valeur: number }[];
  eleveIds: string[];
}
export interface TotalRdc { points: number; pourcentage: number; place: number | null }
export interface BulletinRdc { points: Record<string, Partial<Record<Cle, number>>>; totaux: Partial<Record<Cle, TotalRdc>> }
export interface Manque { matiere: string; colonne: Colonne; raison: "aucune" | "a_valider" | "notes"; eleves: number }
export interface ResultatRdc { matieres: MatiereRdc[]; maxima: Record<Cle, number>; eleves: Record<string, BulletinRdc>; manques: Manque[]; nonClassees: number }

export function maximum(cle: Cle, coefficient: number, niveau: string): number {
  const periode = coefficient * 10;
  if (cle === "TG") return dixieme(periode * 4 * unitesDe(niveau).length);
  return dixieme(cle.startsWith("TOT") ? periode * 4 : cle.startsWith("EX") ? periode * 2 : periode);
}

export function calculerBulletins(e: EntreeBulletin): ResultatRdc {
  const unites = unitesDe(e.niveau);
  const colonnes = colonnesDe(e.niveau);
  const cles = clesDe(e.niveau);
  const rang = (d: string) => { const i = (DOMAINES as readonly string[]).indexOf(d); return i < 0 ? DOMAINES.length : i; };
  const matieres = [...e.matieres].sort((a, b) => rang(a.domaine) - rang(b.domaine) || a.domaine.localeCompare(b.domaine, "fr") || a.nom.localeCompare(b.nom, "fr"));
  const notes = new Map(e.notes.map((n) => [`${n.evaluationId}:${n.eleveId}`, n.valeur]));
  const eleves: Record<string, BulletinRdc> = Object.fromEntries(e.eleveIds.map((id) => [id, { points: {}, totaux: {} }]));
  const commencees = new Set(e.evaluations.map((x) => x.colonne));
  const manques: Manque[] = [];

  for (const m of matieres) {
    for (const id of e.eleveIds) eleves[id]!.points[m.id] = {};
    for (const colonne of colonnes) {
      const evaluations = e.evaluations.filter((x) => x.matiereId === m.id && x.colonne === colonne);
      if (!evaluations.length || evaluations.some((x) => !x.validee)) {
        if (commencees.has(colonne)) manques.push({ matiere: m.nom, colonne, raison: evaluations.length ? "a_valider" : "aucune", eleves: 0 });
        continue;
      }
      const bareme = evaluations.reduce((s, x) => s + x.bareme, 0);
      let sansNote = 0;
      for (const id of e.eleveIds) {
        const valeurs = evaluations.map((x) => notes.get(`${x.id}:${id}`));
        // Une note absente n'est jamais un zéro : la case reste vide.
        if (valeurs.some((v) => v === undefined)) { sansNote++; continue; }
        eleves[id]!.points[m.id]![colonne] = dixieme((valeurs.reduce<number>((s, v) => s + v!, 0) / bareme) * maximum(colonne, m.coefficient, e.niveau));
      }
      if (sansNote) manques.push({ matiere: m.nom, colonne, raison: "notes", eleves: sansNote });
    }
    // Les totaux additionnent les cases imprimées, pour que la famille puisse refaire le calcul.
    const somme = (p: Partial<Record<Cle, number>>, de: Cle[]) => de.every((c) => p[c] !== undefined) ? dixieme(de.reduce((s, c) => s + p[c]!, 0)) : undefined;
    for (const id of e.eleveIds) {
      const p = eleves[id]!.points[m.id]!;
      for (const u of unites) { const t = somme(p, [...u.periodes, u.examen]); if (t !== undefined) p[u.total] = t; }
      const tg = somme(p, unites.map((u) => u.total));
      if (tg !== undefined) p.TG = tg;
    }
  }

  const maxima = Object.fromEntries(cles.map((c) => [c, dixieme(matieres.reduce((s, m) => s + maximum(c, m.coefficient, e.niveau), 0))])) as Record<Cle, number>;
  for (const cle of cles) {
    const obtenus: { id: string; points: number }[] = [];
    for (const id of e.eleveIds) {
      const valeurs = matieres.map((m) => eleves[id]!.points[m.id]![cle]);
      if (!valeurs.length || valeurs.some((v) => v === undefined)) continue;
      obtenus.push({ id, points: dixieme(valeurs.reduce<number>((s, v) => s + v!, 0)) });
    }
    // La place attend que toute la classe soit complète ; les ex æquo partagent la même place (1, 1, 3).
    const classer = obtenus.length === e.eleveIds.length;
    for (const { id, points } of obtenus) {
      eleves[id]!.totaux[cle] = {
        points, pourcentage: dixieme((points / maxima[cle]) * 100),
        place: classer ? 1 + obtenus.filter((o) => o.points > points).length : null,
      };
    }
  }
  return { matieres, maxima, eleves, manques, nonClassees: e.evaluations.filter((x) => !x.colonne || !colonnes.includes(x.colonne)).length };
}

export const APPRECIATIONS = { E: "Élite", TB: "Très bien", B: "Bien", AB: "Assez bien", M: "Médiocre", MA: "Mauvais" } as const;
export const DECISIONS = {
  "": "À décider", passe: "Passe dans la classe supérieure", double: "Double la classe", echoue: "A échoué", repechage: "Examen de repêchage",
} as const;
export type Decision = keyof typeof DECISIONS;
export type Appreciations = Partial<Record<Colonne, { application?: string | undefined; conduite?: string | undefined }>>;
