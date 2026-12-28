import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { APPRECIATIONS, calculerBulletins, COLONNES, colonnesDe, DECISIONS, DOMAINES, type Appreciations, type Colonne, type Decision, type ResultatRdc } from "./bulletin-rdc";
import { chargerActeur, ecrireJournal, ErreurMetier, etablissementAbonne, executer, supabaseAdmin } from "./comptes.server";
import { rangerDocument, toutLire, versBase64 } from "./dossiers.server";
import { bulletinsPdf, type EcoleBulletin, type EleveBulletin } from "./pdf.server";

const db = supabaseAdmin as unknown as SupabaseClient<any>;
const id = z.string().uuid();

async function acteurBulletins(context: { supabase: any; userId: string }, prefetSeul = false) {
  const acteur = await chargerActeur(context.supabase, context.userId);
  if (!acteur.etablissementId || !(prefetSeul ? ["dir"] : ["dir", "direction"]).includes(acteur.role)) {
    throw new ErreurMetier(prefetSeul ? "Seul le Préfet modifie ces réglages." : "Seuls le Préfet et la Direction préparent les bulletins.");
  }
  if (!(await etablissementAbonne(acteur.etablissementId))) throw new ErreurMetier("Les points et les bulletins demandent un abonnement actif.");
  return { acteur, etablissementId: acteur.etablissementId };
}

async function chargerClasse(etablissementId: string, classeId: string) {
  const { data: classe, error } = await db.from("classes").select("id, niveau, section, annee_scolaire").eq("id", classeId).eq("etablissement_id", etablissementId).maybeSingle();
  if (error) throw error;
  if (!classe) throw new ErreurMetier("Cette classe est introuvable.");
  const [ecole, eleves, matieres, evaluations] = await Promise.all([
    db.from("etablissements").select("nom, ville, province, commune, code_ecole").eq("id", etablissementId).single(),
    db.from("students").select("id, matricule, nom, postnom, prenom, sexe, date_naissance, details").eq("etablissement_id", etablissementId).eq("classe_id", classeId).eq("archive", false).order("nom").order("prenom"),
    db.from("matieres").select("id, nom, coefficient, domaine").eq("etablissement_id", etablissementId).eq("classe_id", classeId),
    db.from("evaluations").select("id, matiere_id, titre, colonne, bareme, statut, date_evaluation").eq("etablissement_id", etablissementId).eq("classe_id", classeId).order("date_evaluation"),
  ]);
  for (const r of [ecole, eleves, matieres, evaluations]) if (r.error) throw r.error;
  const liste = eleves.data ?? [];
  const [notes, suivis] = await Promise.all([
    evaluations.data?.length
      ? toutLire((a, b) => db.from("notes").select("evaluation_id, student_id, valeur").eq("etablissement_id", etablissementId)
          .in("evaluation_id", evaluations.data!.map((e) => e.id)).order("evaluation_id").order("student_id").range(a, b))
      : [],
    liste.length
      ? db.from("bulletins_eleves").select("student_id, appreciations, decision").eq("annee_scolaire", classe.annee_scolaire).in("student_id", liste.map((e) => e.id))
      : { data: [], error: null },
  ]);
  if (suivis.error) throw suivis.error;
  const resultat = calculerBulletins({
    niveau: classe.niveau,
    matieres: (matieres.data ?? []).map((m) => ({ id: m.id, nom: m.nom, coefficient: Number(m.coefficient), domaine: m.domaine })),
    evaluations: (evaluations.data ?? []).map((e) => ({ id: e.id, matiereId: e.matiere_id, colonne: e.colonne, bareme: Number(e.bareme), validee: e.statut === "validee" })),
    notes: notes.map((n) => ({ evaluationId: n.evaluation_id, eleveId: n.student_id, valeur: Number(n.valeur) })),
    eleveIds: liste.map((e) => e.id),
  });
  const parEleve = new Map((suivis.data ?? []).map((s: any) => [s.student_id, s]));
  const e = ecole.data!;
  return {
    classe: { id: classe.id as string, nom: `${classe.niveau} ${classe.section}`, niveau: classe.niveau as string, annee: classe.annee_scolaire as string },
    ecole: { nom: e.nom, ville: e.ville, province: e.province, commune: e.commune, code: e.code_ecole } as EcoleBulletin,
    resultat,
    evaluations: evaluations.data ?? [],
    eleves: liste.map((x) => ({
      id: x.id as string, matricule: x.matricule as string, nom: [x.nom, x.postnom, x.prenom].filter(Boolean).join(" "), sexe: x.sexe as "F" | "M" | null,
      dateNaissance: x.date_naissance as string | null, lieuNaissance: (x.details?.lieuNaissance ?? "") as string, numeroPermanent: (x.details?.numeroPermanent ?? "") as string,
      appreciations: (parEleve.get(x.id)?.appreciations ?? {}) as Appreciations, decision: (parEleve.get(x.id)?.decision ?? "") as Decision,
    })),
  };
}

export interface PointsClasse {
  niveau: string;
  classe: string;
  annee: string;
  ecole: EcoleBulletin;
  resultat: ResultatRdc;
  eleves: { id: string; matricule: string; nom: string; appreciations: Appreciations; decision: Decision }[];
  aClasser: { id: string; titre: string; matiere: string; date: string }[];
}

export const obtenirPoints = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ classeId: id }).parse(d))
  .handler(({ context, data }) => executer(async (): Promise<{ points: PointsClasse }> => {
    const { etablissementId } = await acteurBulletins(context);
    const c = await chargerClasse(etablissementId, data.classeId);
    const noms = new Map(c.resultat.matieres.map((m) => [m.id, m.nom]));
    const colonnes: string[] = colonnesDe(c.classe.niveau);
    return { points: {
      niveau: c.classe.niveau, classe: c.classe.nom, annee: c.classe.annee, ecole: c.ecole, resultat: c.resultat,
      eleves: c.eleves.map(({ id: eleveId, matricule, nom, appreciations, decision }) => ({ id: eleveId, matricule, nom, appreciations, decision })),
      aClasser: c.evaluations.filter((e) => !colonnes.includes(e.colonne)).map((e) => ({ id: e.id, titre: e.titre, matiere: noms.get(e.matiere_id) ?? "Matière", date: e.date_evaluation })),
    } };
  }));

/** Un bulletin par élève, rangé dans le dossier de la classe. Dix au plus par appel. */
export const genererBulletins = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ classeId: id, eleveIds: z.array(id).min(1).max(10) }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const { acteur, etablissementId } = await acteurBulletins(context);
    const c = await chargerClasse(etablissementId, data.classeId);
    const demandes = c.eleves.filter((e) => data.eleveIds.includes(e.id));
    if (demandes.length !== data.eleveIds.length) throw new ErreurMetier("Un des élèves n'est plus dans cette classe. Actualisez la page.");
    // Un élève sans aucun point validé ne reçoit pas de bulletin vide.
    const choisis = demandes.filter((e) => Object.values(c.resultat.eleves[e.id]!.points).some((p) => Object.keys(p).length));
    if (!choisis.length) return { nombre: 0, pdf: null };
    const commun = { ecole: c.ecole, classe: c.classe.nom, niveau: c.classe.niveau, anneeScolaire: c.classe.annee, resultat: c.resultat, effectif: c.eleves.length };
    const versBulletin = (e: (typeof choisis)[number]): EleveBulletin => ({ ...e, bulletin: c.resultat.eleves[e.id]! });
    for (const e of choisis) {
      await rangerDocument({
        etablissementId, annee: c.classe.annee, classe: c.classe, eleve: e, type: "bulletin", auteurId: acteur.userId,
        pdf: await bulletinsPdf({ ...commun, eleves: [versBulletin(e)] }),
      });
    }
    await ecrireJournal({ etablissementId, acteur, action: "Bulletins créés", cible: c.classe.nom, apres: { annee: c.classe.annee, eleves: choisis.map((e) => e.matricule) } });
    return { nombre: choisis.length, pdf: versBase64(await bulletinsPdf({ ...commun, eleves: choisis.map(versBulletin) })) };
  }));

const mention = z.enum(["", ...Object.keys(APPRECIATIONS)] as [string, ...string[]]).optional();

export const enregistrerSuiviBulletin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    eleveId: id,
    decision: z.enum(Object.keys(DECISIONS) as [Decision, ...Decision[]]),
    appreciations: z.partialRecord(z.enum(COLONNES), z.object({ application: mention, conduite: mention })),
  }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const { acteur, etablissementId } = await acteurBulletins(context);
    const { data: e, error } = await db.from("students").select("nom, prenom, matricule, classe_id").eq("id", data.eleveId).eq("etablissement_id", etablissementId).eq("archive", false).maybeSingle();
    if (error) throw error;
    if (!e?.classe_id) throw new ErreurMetier("Élève introuvable.");
    const { data: classe, error: erreurClasse } = await db.from("classes").select("annee_scolaire").eq("id", e.classe_id).single();
    if (erreurClasse) throw erreurClasse;
    const { data: avant, error: erreurAvant } = await db.from("bulletins_eleves").select("appreciations, decision").eq("student_id", data.eleveId).eq("annee_scolaire", classe.annee_scolaire).maybeSingle();
    if (erreurAvant) throw erreurAvant;
    const valeurs = { appreciations: data.appreciations, decision: data.decision };
    const { error: erreurMaj } = await db.from("bulletins_eleves").upsert({
      student_id: data.eleveId, etablissement_id: etablissementId, annee_scolaire: classe.annee_scolaire, ...valeurs, updated_at: new Date().toISOString(),
    }, { onConflict: "student_id,annee_scolaire" });
    if (erreurMaj) throw erreurMaj;
    await ecrireJournal({ etablissementId, acteur, action: "Appréciations du bulletin modifiées", cible: `${e.nom} ${e.prenom} · ${e.matricule}`, avant, apres: valeurs });
    return {};
  }));

export const classerEvaluation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ evaluationId: id, colonne: z.enum(COLONNES) }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const { acteur, etablissementId } = await acteurBulletins(context, true);
    const { data: ev, error } = await db.from("evaluations").select("titre, colonne, classe_id").eq("id", data.evaluationId).eq("etablissement_id", etablissementId).maybeSingle();
    if (error) throw error;
    if (!ev) throw new ErreurMetier("Évaluation introuvable.");
    const { data: classe, error: erreurClasse } = await db.from("classes").select("niveau").eq("id", ev.classe_id).single();
    if (erreurClasse) throw erreurClasse;
    if (!(colonnesDe(classe.niveau) as Colonne[]).includes(data.colonne)) throw new ErreurMetier("Cette période n'existe pas pour cette classe.");
    const { error: erreurMaj } = await db.from("evaluations").update({ colonne: data.colonne }).eq("id", data.evaluationId).eq("etablissement_id", etablissementId);
    if (erreurMaj) throw erreurMaj;
    await ecrireJournal({ etablissementId, acteur, action: "Évaluation classée dans le bulletin", cible: ev.titre, avant: { colonne: ev.colonne }, apres: { colonne: data.colonne } });
    return {};
  }));

/** Domaine de chaque branche et identité de l'école, imprimés en tête du bulletin. */
export const reglerBulletin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    classeId: id,
    ecole: z.object({ province: z.string().trim().max(60), commune: z.string().trim().max(80), code: z.string().trim().max(40) }),
    domaines: z.record(id, z.enum(["", ...DOMAINES])),
  }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const { acteur, etablissementId } = await acteurBulletins(context, true);
    const { error } = await db.from("etablissements").update({ province: data.ecole.province, commune: data.ecole.commune, code_ecole: data.ecole.code }).eq("id", etablissementId);
    if (error) throw error;
    for (const [matiereId, domaine] of Object.entries(data.domaines)) {
      const { error: erreurMatiere } = await db.from("matieres").update({ domaine }).eq("id", matiereId).eq("classe_id", data.classeId).eq("etablissement_id", etablissementId);
      if (erreurMatiere) throw erreurMatiere;
    }
    await ecrireJournal({ etablissementId, acteur, action: "Réglages du bulletin modifiés", cible: "École", apres: { ...data.ecole, classeId: data.classeId } });
    return {};
  }));
