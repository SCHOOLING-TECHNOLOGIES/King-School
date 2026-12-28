import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import { calculerBulletins, clesDe, colonneProposee, colonnesDe, maximum, type Colonne, type EntreeBulletin } from "@/lib/bulletin-rdc";
import { detailsDemandeSchema, detailsSchema, photoSchema, SECTIONS } from "@/lib/dossier";
import { bulletinsPdf, fichePdf, texteSur } from "@/lib/pdf.server";

const matieres = [
  { id: "f", nom: "Français", coefficient: 2, domaine: "Domaine des langues" },
  { id: "m", nom: "Maths", coefficient: 1, domaine: "Domaine des mathématiques" },
];
/** Une classe notée partout ; notes[eleve] = note sur 20 donnée à chaque évaluation. */
function classe(niveau: string, notes: Record<string, number>, colonnes: Colonne[] = colonnesDe(niveau)): EntreeBulletin {
  const evaluations = matieres.flatMap((m) => colonnes.map((colonne) => ({ id: `${m.id}${colonne}`, matiereId: m.id, colonne, bareme: 20, validee: true })));
  return { niveau, matieres, evaluations, eleveIds: Object.keys(notes), notes: evaluations.flatMap((e) => Object.entries(notes).map(([eleveId, valeur]) => ({ evaluationId: e.id, eleveId, valeur }))) };
}

describe("points du bulletin", () => {
  it("compte 10 points par période et 20 par examen, multipliés par le coefficient", () => {
    expect([maximum("P1", 4, "1re Humanités"), maximum("EX1", 4, "1re Humanités"), maximum("TOT1", 4, "1re Humanités"), maximum("TG", 4, "1re Humanités")]).toEqual([40, 80, 160, 320]);
    expect(maximum("TG", 1, "5e primaire")).toBe(120);
  });
  it("suit les trimestres au primaire et les semestres ensuite", () => {
    expect(clesDe("6e Primaire")).toEqual(["P1", "P2", "EX1", "TOT1", "P3", "P4", "EX2", "TOT2", "P5", "P6", "EX3", "TOT3", "TG"]);
    expect(colonnesDe("7e EB")).toEqual(["P1", "P2", "EX1", "P3", "P4", "EX2"]);
  });
  it("calcule totaux, maxima, pourcentage et places avec ex æquo", () => {
    const r = calculerBulletins(classe("8e EB", { a: 15, b: 15, c: 10 }));
    expect(r.maxima.TG).toBe(240);
    expect(r.eleves["a"]!.points["f"]).toMatchObject({ P1: 15, EX1: 30, TOT1: 60, TG: 120 });
    expect(r.eleves["a"]!.totaux.TG).toEqual({ points: 180, pourcentage: 75, place: 1 });
    expect([r.eleves["b"]!.totaux.TG!.place, r.eleves["c"]!.totaux.TG!.place]).toEqual([1, 3]);
    expect(r.manques).toEqual([]);
  });
  it("laisse une note absente vide, sans zéro, et retire les places de la classe", () => {
    const e = classe("8e EB", { a: 15, b: 12 });
    e.notes = e.notes.filter((n) => !(n.eleveId === "b" && n.evaluationId === "mP1"));
    const r = calculerBulletins(e);
    expect(r.eleves["b"]!.points["m"]!.P1).toBeUndefined();
    expect(r.eleves["b"]!.points["m"]!.TG).toBeUndefined();
    expect(r.eleves["b"]!.totaux.P1).toBeUndefined();
    expect(r.eleves["a"]!.totaux.P1).toEqual({ points: 22.5, pourcentage: 75, place: null });
    expect(r.eleves["a"]!.totaux.P2!.place).toBe(1);
    expect(r.manques).toContainEqual({ matiere: "Maths", colonne: "P1", raison: "notes", eleves: 1 });
  });
  it("garde un vrai zéro", () => {
    expect(calculerBulletins(classe("8e EB", { a: 0 })).eleves["a"]!.totaux.TG).toEqual({ points: 0, pourcentage: 0, place: 1 });
  });
  it("ignore les évaluations non validées et signale celles qui ne sont pas classées", () => {
    const e = classe("8e EB", { a: 15 }, ["P1"]);
    e.evaluations[0]!.validee = false;
    e.evaluations.push({ id: "x", matiereId: "f", colonne: null, bareme: 20, validee: true });
    const r = calculerBulletins(e);
    expect(r.eleves["a"]!.points["f"]!.P1).toBeUndefined();
    expect(r.manques).toEqual([{ matiere: "Français", colonne: "P1", raison: "a_valider", eleves: 0 }]);
    expect(r.nonClassees).toBe(1);
  });
  it("additionne plusieurs évaluations d'une même période selon leur barème", () => {
    const r = calculerBulletins({ niveau: "8e EB", matieres: [matieres[1]!], eleveIds: ["a"],
      evaluations: [{ id: "1", matiereId: "m", colonne: "P1", bareme: 10, validee: true }, { id: "2", matiereId: "m", colonne: "P1", bareme: 30, validee: true }],
      notes: [{ evaluationId: "1", eleveId: "a", valeur: 10 }, { evaluationId: "2", eleveId: "a", valeur: 10 }] });
    expect(r.eleves["a"]!.points["m"]!.P1).toBe(5);
  });
  it("propose la colonne selon le type et la date", () => {
    const p = (type: string, date: string, t = 2, n = "5e primaire") => colonneProposee(n, t, type, date, "2026-12-07", "2027-03-20");
    expect([p("devoir", "2026-12-14"), p("devoir", "2027-03-01"), p("composition", "2027-03-01")]).toEqual(["P3", "P4", "EX2"]);
    for (const t of [1, 2, 3]) for (const type of ["devoir", "composition"]) expect(colonnesDe("7e EB")).toContain(p(type, "2027-01-01", t, "7e EB"));
  });
});

describe("dossier de l'élève", () => {
  const minimum = { lieuNaissance: "Matadi", nationalite: "Congolaise", provinceOrigine: "Kinshasa", commune: "Lemba", ville: "Kinshasa", responsableNom: "Paul", responsableLien: "Père", responsableTelephone: "0812345678" };
  it("normalise les valeurs et retire les champs inconnus", () => {
    expect(detailsSchema.parse({ pereTelephone: "0812345678", pourcentage: "65,5 %", inconnu: "x", commune: " " })).toEqual({ pereTelephone: "+243812345678", pourcentage: "65.5" });
    expect(detailsSchema.parse(undefined)).toEqual({});
  });
  it("signale le champ fautif", () => {
    const r = detailsDemandeSchema.safeParse({ ...minimum, commune: "", pereTelephone: "12", groupeSanguin: "Z", pourcentage: "150" });
    expect(r.error!.issues.map((i) => i.path[0]).sort()).toEqual(["commune", "groupeSanguin", "pereTelephone", "pourcentage"]);
  });
  it("accepte seulement une photo JPEG de taille raisonnable", () => {
    expect(photoSchema.safeParse("/9j/AAAA").success).toBe(true);
    for (const x of ["iVBORw0KGgo=", "/9j/<script>", `/9j/${"A".repeat(600_000)}`]) expect(photoSchema.safeParse(x).success).toBe(false);
  });
});

describe("documents PDF", () => {
  const long = "Très long texte avec des accents éèçœ ".repeat(7).slice(0, 238);
  const fiche = { ecole: "C.S. Les Élites", anneeScolaire: "2026-2027", statut: "inscrit" as const, matricule: "KS-26-0001", classe: "6e Primaire A", nom: "Mɔlɔ", postnom: "Ƙ😀", prenom: "Zoé", sexe: "F" as const, dateNaissance: "2015-02-03", adresse: long };
  it("remplace les lettres absentes des polices au lieu d'échouer", () => {
    expect(texteSur("Mɔlɔ ŋ Œuvre’s ế\n中")).toBe("Molo n Œuvre’s e ?");
  });
  it("produit une fiche vide, complète ou avec une photo abîmée", async () => {
    const plein = Object.fromEntries(SECTIONS.flatMap((s) => s.champs).map((c) => [c.cle, c.type === "tel" ? "+243812345678" : c.choix?.[0] ?? long.slice(0, c.max ?? 80)]));
    for (const [details, photo] of [[{}, null], [plein, null], [{}, new Uint8Array([255, 216, 255, 0])]] as const) {
      const doc = await PDFDocument.load(await fichePdf({ ...fiche, details }, photo));
      expect(doc.getPageCount()).toBeLessThanOrEqual(2);
    }
  });
  it("produit une page par bulletin : paysage au primaire, portrait ensuite", async () => {
    for (const [niveau, paysage] of [["6e Primaire", true], ["1re Humanités", false]] as const) {
      const resultat = calculerBulletins(classe(niveau, { a: 15, b: 9 }));
      const eleve = (id: string) => ({ nom: "Mbala Ngoma", matricule: "KS-26-0001", sexe: "F" as const, dateNaissance: null, lieuNaissance: "", numeroPermanent: "", bulletin: resultat.eleves[id]!, appreciations: { P1: { application: "TB" } }, decision: "passe" as const });
      const doc = await PDFDocument.load(await bulletinsPdf({ ecole: { nom: "É", ville: "", province: "", commune: "", code: "" }, classe: niveau, niveau, anneeScolaire: "2026-2027", resultat, effectif: 2, eleves: [eleve("a"), eleve("b")] }));
      expect(doc.getPageCount()).toBe(2);
      const { width, height } = doc.getPage(0).getSize();
      expect(width > height).toBe(paysage);
    }
  });
});
