import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import { COLONNES, colonnesDe, type Colonne } from "./bulletin-rdc";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { chargerActeur, ecrireJournal, ErreurMetier, etablissementAbonne, executer, supabaseAdmin } from "@/lib/comptes.server";
import { normaliserCode, normaliserMatricule } from "./inscription";
import { empreinte, limiter } from "./public.server";

const db = supabaseAdmin as unknown as SupabaseClient<any>;
const id = z.string().uuid();
const typeEvaluation = z.enum(["interrogation", "devoir", "dictee", "composition", "travail_pratique", "autre"]);
const trimestre = z.union([z.literal(1), z.literal(2), z.literal(3)]);

export interface PeriodeListe {
  id: string;
  anneeScolaire: string;
  trimestre: 1 | 2 | 3;
  dateDebut: string | null;
  dateFin: string | null;
  publiee: boolean;
}

export interface EvaluationListe {
  id: string;
  classeId: string;
  periodeId: string;
  trimestre: 1 | 2 | 3;
  matiereId: string;
  matiere: string;
  titre: string;
  type: z.infer<typeof typeEvaluation>;
  bareme: number;
  date: string;
  statut: "saisie" | "a_valider" | "a_corriger" | "validee";
  motifRetour: string;
  periodePubliee: boolean;
  colonne: Colonne | null;
}

export interface LigneNote {
  eleveId: string;
  matricule: string;
  nom: string;
  valeur: number | null;
}

export interface MatiereBulletin {
  matiereId: string;
  nom: string;
  coefficient: number;
  moyenne: number | null;
  complet: boolean;
}

export interface LigneBulletin {
  eleveId: string;
  matricule: string;
  nom: string;
  moyenne: number | null;
  rang: number | null;
  complet: boolean;
  matieres: MatiereBulletin[];
}

export interface BulletinCalcule {
  anneeScolaire: string;
  trimestre: 1 | 2 | 3;
  publiee: boolean;
  completClasse: boolean;
  rangsDisponibles: boolean;
  lignes: LigneBulletin[];
}

async function anneeActive(etablissementId: string): Promise<string> {
  const { data, error } = await db.from("etablissements").select("annee_scolaire").eq("id", etablissementId).maybeSingle();
  if (error) throw error;
  if (!data) throw new ErreurMetier("École introuvable.");
  return data.annee_scolaire;
}

async function verifierAffectation(userId: string, classeId: string, matiereId: string, etablissementId: string) {
  const { data, error } = await db.from("matieres").select("id")
    .eq("id", matiereId).eq("classe_id", classeId).eq("etablissement_id", etablissementId)
    .eq("professeur_id", userId).maybeSingle();
  if (error) throw error;
  if (!data) throw new ErreurMetier("Vous n'êtes pas affecté à cette matière dans cette classe.");
}

export const listerPeriodes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<PeriodeListe[]> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role === "parent") throw new ErreurMetier("Les résultats ne sont pas disponibles dans l'espace Parent.");
    if (!acteur.etablissementId || !["dir", "direction", "prof"].includes(acteur.role)) return [];
    const anneeScolaire = await anneeActive(acteur.etablissementId);
    let requete = db.from("periodes_scolaires").select("id, annee_scolaire, trimestre, date_debut, date_fin, publiee")
      .eq("etablissement_id", acteur.etablissementId).eq("annee_scolaire", anneeScolaire).order("trimestre");
    const { data, error } = await requete;
    if (error) throw error;
    return (data ?? []).map((p: any) => ({
      id: p.id,
      anneeScolaire: p.annee_scolaire,
      trimestre: p.trimestre,
      dateDebut: p.date_debut,
      dateFin: p.date_fin,
      publiee: p.publiee,
    }));
  });

export const definirDatesPeriode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ trimestre, dateDebut: z.string().nullable(), dateFin: z.string().nullable() }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role !== "dir" || !acteur.etablissementId) throw new ErreurMetier("Seul le Préfet peut définir le calendrier scolaire.");
    if (Boolean(data.dateDebut) !== Boolean(data.dateFin)) throw new ErreurMetier("Indiquez les deux dates du trimestre.");
    if (data.dateDebut && data.dateFin && data.dateDebut >= data.dateFin) throw new ErreurMetier("La date de fin doit suivre la date de début.");
    const anneeScolaire = await anneeActive(acteur.etablissementId);
    const { data: periode, error } = await db.from("periodes_scolaires").select("id, publiee")
      .eq("etablissement_id", acteur.etablissementId).eq("annee_scolaire", anneeScolaire)
      .eq("trimestre", data.trimestre).maybeSingle();
    if (error) throw error;
    if (!periode) throw new ErreurMetier("La période n'existe pas. Vérifiez que les trois trimestres ont été initialisés.");
    if (periode.publiee) throw new ErreurMetier("Les dates d'un trimestre publié ne peuvent plus être modifiées.");
    if (data.dateDebut && data.dateFin) {
      const { data: autres, error: erreurAutres } = await db.from("periodes_scolaires")
        .select("trimestre, date_debut, date_fin").eq("etablissement_id", acteur.etablissementId)
        .eq("annee_scolaire", anneeScolaire).neq("id", periode.id);
      if (erreurAutres) throw erreurAutres;
      const chevauchement = (autres ?? []).some((x: any) => x.date_debut && x.date_fin && data.dateDebut! <= x.date_fin && data.dateFin! >= x.date_debut);
      if (chevauchement) throw new ErreurMetier("Les dates de ce trimestre chevauchent celles d'un autre trimestre.");
      const { data: evaluations, error: erreurEvaluations } = await db.from("evaluations")
        .select("date_evaluation").eq("periode_id", periode.id);
      if (erreurEvaluations) throw erreurEvaluations;
      const dateDebut = data.dateDebut;
      const dateFin = data.dateFin;
      if (dateDebut && dateFin && (evaluations ?? []).some((x: any) => x.date_evaluation < dateDebut || x.date_evaluation > dateFin)) {
        throw new ErreurMetier("Les nouvelles dates excluraient une évaluation déjà créée.");
      }
    }
    const { error: erreurMaj } = await db.from("periodes_scolaires")
      .update({ date_debut: data.dateDebut, date_fin: data.dateFin }).eq("id", periode.id);
    if (erreurMaj) throw erreurMaj;
    await ecrireJournal({ etablissementId: acteur.etablissementId, acteur, action: "Calendrier scolaire modifié",
      cible: `Trimestre ${data.trimestre}`, avant: {}, apres: { trimestre: data.trimestre, dateDebut: data.dateDebut, dateFin: data.dateFin } });
    return {};
  }));

export const listerEvaluations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ classeId: id, periodeId: id }).parse(d))
  .handler(async ({ context, data }): Promise<EvaluationListe[]> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role === "parent") throw new ErreurMetier("Les résultats ne sont pas disponibles dans l'espace Parent.");
    const etablissementId = acteur.etablissementId;
    if (!etablissementId || !["dir", "direction", "prof"].includes(acteur.role)) return [];
    const [{ data: classe, error: erreurClasse }, { data: periode, error: erreurPeriode }] = await Promise.all([
      db.from("classes").select("id").eq("id", data.classeId).eq("etablissement_id", etablissementId).maybeSingle(),
      db.from("periodes_scolaires").select("id, trimestre, publiee").eq("id", data.periodeId)
        .eq("etablissement_id", etablissementId).maybeSingle(),
    ]);
    if (erreurClasse) throw erreurClasse;
    if (erreurPeriode) throw erreurPeriode;
    if (!classe || !periode) return [];
    let requete = db.from("evaluations")
      .select("id, classe_id, periode_id, matiere_id, titre, type, bareme, date_evaluation, statut, motif_retour, colonne")
      .eq("etablissement_id", etablissementId).eq("classe_id", data.classeId).eq("periode_id", data.periodeId)
      .order("date_evaluation", { ascending: false });
    if (acteur.role === "prof") {
      const { data: affectations, error } = await db.from("matieres").select("id")
        .eq("etablissement_id", etablissementId).eq("classe_id", data.classeId).eq("professeur_id", acteur.userId);
      if (error) throw error;
      const matiereIds = (affectations ?? []).map((x: any) => x.id);
      if (!matiereIds.length) return [];
      requete = requete.in("matiere_id", matiereIds);
    }
    const { data: rows, error } = await requete;
    if (error) throw error;
    const matiereIds = [...new Set((rows ?? []).map((x: any) => x.matiere_id))];
    const { data: matieres, error: erreurMatieres } = matiereIds.length
      ? await db.from("matieres").select("id, nom").in("id", matiereIds)
      : { data: [], error: null };
    if (erreurMatieres) throw erreurMatieres;
    const noms = new Map((matieres ?? []).map((x: any) => [x.id, x.nom]));
    return (rows ?? []).map((x: any) => ({
      id: x.id,
      classeId: x.classe_id,
      periodeId: x.periode_id,
      trimestre: periode.trimestre,
      matiereId: x.matiere_id,
      matiere: noms.get(x.matiere_id) ?? "Matière",
      titre: x.titre,
      type: x.type,
      bareme: Number(x.bareme),
      date: x.date_evaluation,
      statut: x.statut,
      motifRetour: x.motif_retour,
      periodePubliee: periode.publiee,
      colonne: x.colonne,
    }));
  });

const creationSchema = z.object({
  classeId: id,
  periodeId: id,
  matiereId: id,
  titre: z.string().trim().min(2).max(120),
  type: typeEvaluation,
  bareme: z.number().positive().max(10000),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  colonne: z.enum(COLONNES),
});

export const creerEvaluation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => creationSchema.parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    const etablissementId = acteur.etablissementId;
    if (!etablissementId || !["dir", "prof"].includes(acteur.role)) throw new ErreurMetier("Seul le Préfet ou le professeur affecté peut créer une évaluation.");
    const [{ data: classe, error: erreurClasse }, { data: periode, error: erreurPeriode }] = await Promise.all([
      db.from("classes").select("id, annee_scolaire, archivee, niveau").eq("id", data.classeId)
        .eq("etablissement_id", etablissementId).maybeSingle(),
      db.from("periodes_scolaires").select("id, annee_scolaire, date_debut, date_fin, publiee")
        .eq("id", data.periodeId).eq("etablissement_id", etablissementId).maybeSingle(),
    ]);
    if (erreurClasse) throw erreurClasse;
    if (erreurPeriode) throw erreurPeriode;
    if (!classe || classe.archivee || !periode || classe.annee_scolaire !== periode.annee_scolaire) throw new ErreurMetier("La classe et le trimestre sélectionnés ne correspondent pas.");
    if (periode.publiee) throw new ErreurMetier("Ce trimestre a déjà été publié.");
    if (!colonnesDe(classe.niveau).includes(data.colonne)) throw new ErreurMetier("Cette période du bulletin n'existe pas pour cette classe.");
    if (!periode.date_debut || !periode.date_fin) throw new ErreurMetier("Le Préfet doit d'abord définir les dates du trimestre dans les paramètres.");
    if (data.date < periode.date_debut || data.date > periode.date_fin) throw new ErreurMetier("La date de l'évaluation doit être dans le trimestre choisi.");
    if (acteur.role === "prof") await verifierAffectation(acteur.userId, data.classeId, data.matiereId, etablissementId);
    else {
      const { data: matiere, error } = await db.from("matieres").select("id")
        .eq("id", data.matiereId).eq("classe_id", data.classeId).eq("etablissement_id", etablissementId).maybeSingle();
      if (error) throw error;
      if (!matiere) throw new ErreurMetier("Choisissez une matière de cette classe.");
    }
    const { data: evaluation, error } = await db.from("evaluations").insert({
      etablissement_id: etablissementId, classe_id: data.classeId, periode_id: data.periodeId,
      matiere_id: data.matiereId, titre: data.titre, type: data.type, bareme: data.bareme,
      date_evaluation: data.date, auteur_id: acteur.userId, colonne: data.colonne,
    }).select("id").single();
    if (error) throw error;
    await ecrireJournal({ etablissementId, acteur, action: "Évaluation créée", cible: data.titre,
      apres: { id: evaluation.id, classeId: data.classeId, periodeId: data.periodeId, matiereId: data.matiereId, bareme: data.bareme, date: data.date, colonne: data.colonne } });
    return { id: evaluation.id };
  }));

export const listerNotesEvaluation = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ evaluationId: id }).parse(d))
  .handler(async ({ context, data }): Promise<{ evaluation: EvaluationListe; eleves: LigneNote[] } | null> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role === "parent") throw new ErreurMetier("Les notes ne sont pas disponibles dans l'espace Parent.");
    const etablissementId = acteur.etablissementId;
    if (!etablissementId || !["dir", "direction", "prof"].includes(acteur.role)) return null;
    const { data: ev, error } = await db.from("evaluations")
      .select("id, classe_id, periode_id, matiere_id, titre, type, bareme, date_evaluation, statut, motif_retour, colonne")
      .eq("id", data.evaluationId).eq("etablissement_id", etablissementId).maybeSingle();
    if (error) throw error;
    if (!ev) return null;
    const { data: periode, error: erreurPeriode } = await db.from("periodes_scolaires")
      .select("trimestre, publiee").eq("id", ev.periode_id).maybeSingle();
    if (erreurPeriode) throw erreurPeriode;
    if (!periode) return null;
    if (acteur.role === "prof") await verifierAffectation(acteur.userId, ev.classe_id, ev.matiere_id, etablissementId);

    let elevesQuery = db.from("students").select("id, matricule, nom, postnom, prenom")
      .eq("etablissement_id", etablissementId).eq("classe_id", ev.classe_id).eq("archive", false).order("nom").order("prenom");
    const [{ data: eleves, error: erreurEleves }, { data: matiere, error: erreurMatiere }, { data: notes, error: erreurNotes }] = await Promise.all([
      elevesQuery,
      db.from("matieres").select("id, nom").eq("id", ev.matiere_id).maybeSingle(),
      db.from("notes").select("student_id, valeur").eq("evaluation_id", ev.id).eq("etablissement_id", etablissementId),
    ]);
    if (erreurEleves) throw erreurEleves;
    if (erreurMatiere) throw erreurMatiere;
    if (erreurNotes) throw erreurNotes;
    const valeurs = new Map((notes ?? []).map((x: any) => [x.student_id, Number(x.valeur)]));
    return {
      evaluation: { id: ev.id, classeId: ev.classe_id, periodeId: ev.periode_id, trimestre: periode.trimestre,
        matiereId: ev.matiere_id, matiere: matiere?.nom ?? "Matière", titre: ev.titre, type: ev.type,
        bareme: Number(ev.bareme), date: ev.date_evaluation, statut: ev.statut,
        motifRetour: ev.motif_retour, colonne: ev.colonne, periodePubliee: periode.publiee },
      eleves: (eleves ?? []).map((x: any) => ({
        eleveId: x.id, matricule: x.matricule,
        nom: [x.nom, x.postnom, x.prenom].filter(Boolean).join(" "),
        valeur: valeurs.get(x.id) ?? null,
      })),
    };
  });

export const enregistrerNotes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    evaluationId: id,
    notes: z.array(z.object({ eleveId: id, valeur: z.number().min(0).nullable() })).max(300),
  }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    const etablissementId = acteur.etablissementId;
    if (!etablissementId || !["dir", "prof"].includes(acteur.role)) throw new ErreurMetier("Vous ne pouvez pas saisir des notes.");
    if (!(await etablissementAbonne(etablissementId))) throw new ErreurMetier("Le mode gratuit conserve les notes uniquement en brouillon local.");
    if (new Set(data.notes.map((n) => n.eleveId)).size !== data.notes.length) throw new ErreurMetier("Une ligne élève est répétée.");
    const { data: ev, error: erreurEv } = await db.from("evaluations")
      .select("id, classe_id, periode_id, matiere_id, bareme, statut")
      .eq("id", data.evaluationId).eq("etablissement_id", etablissementId).maybeSingle();
    if (erreurEv) throw erreurEv;
    if (!ev) throw new ErreurMetier("Évaluation introuvable.");
    const { data: periode, error: erreurPeriode } = await db.from("periodes_scolaires")
      .select("publiee").eq("id", ev.periode_id).maybeSingle();
    if (erreurPeriode) throw erreurPeriode;
    if (periode?.publiee) throw new ErreurMetier("Ce trimestre est publié ; les notes sont verrouillées.");
    if (acteur.role === "prof") {
      if (!["saisie", "a_corriger"].includes(ev.statut)) throw new ErreurMetier("Cette évaluation est en cours de validation et ne peut plus être modifiée.");
      await verifierAffectation(acteur.userId, ev.classe_id, ev.matiere_id, etablissementId);
    }
    const ids = data.notes.map((n) => n.eleveId);
    const [{ data: eleves, error: erreurEleves }, { data: precedentes, error: erreurNotes }] = await Promise.all([
      ids.length ? db.from("students").select("id").eq("etablissement_id", etablissementId)
        .eq("classe_id", ev.classe_id).eq("archive", false).in("id", ids) : Promise.resolve({ data: [], error: null }),
      ids.length ? db.from("notes").select("student_id, valeur").eq("evaluation_id", ev.id).in("student_id", ids)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (erreurEleves) throw erreurEleves;
    if (erreurNotes) throw erreurNotes;
    if ((eleves ?? []).length !== ids.length) throw new ErreurMetier("Une ligne ne correspond pas à un élève actif de cette classe.");
    if (data.notes.some((n) => n.valeur !== null && n.valeur > Number(ev.bareme))) throw new ErreurMetier(`Une note dépasse le barème de ${ev.bareme}.`);
    const existantes = new Map((precedentes ?? []).map((x: any) => [x.student_id, Number(x.valeur)]));
    const modifiees = data.notes.filter((n) => existantes.get(n.eleveId) !== n.valeur);
    for (const note of modifiees) {
      if (note.valeur === null) {
        const { error } = await db.from("notes").delete().eq("evaluation_id", ev.id).eq("student_id", note.eleveId);
        if (error) throw error;
      } else {
        const { error } = await db.from("notes").upsert({ etablissement_id: etablissementId,
          evaluation_id: ev.id, student_id: note.eleveId, valeur: note.valeur }, { onConflict: "evaluation_id,student_id" });
        if (error) throw error;
      }
    }
    if (modifiees.length) {
      const { error } = await db.from("notes_log").insert(modifiees.map((n) => ({
        etablissement_id: etablissementId, evaluation_id: ev.id, student_id: n.eleveId,
        ancienne_valeur: existantes.get(n.eleveId) ?? null, nouvelle_valeur: n.valeur, auteur_id: acteur.userId,
      })));
      if (error) throw error;
      await ecrireJournal({ etablissementId, acteur, action: "Notes saisies ou modifiées",
        cible: `${modifiees.length} note(s) · ${ev.id}`,
        apres: { evaluationId: ev.id, eleves: modifiees.map((n) => n.eleveId) } });
    }
    return { nombre: modifiees.length };
  }));

export const soumettreEvaluation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ evaluationId: id }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (!acteur.etablissementId || !["dir", "prof"].includes(acteur.role)) throw new ErreurMetier("Vous ne pouvez pas soumettre cette évaluation.");
    const { data: ev, error } = await db.from("evaluations").select("id, classe_id, matiere_id, titre, periode_id, statut")
      .eq("id", data.evaluationId).eq("etablissement_id", acteur.etablissementId).maybeSingle();
    if (error) throw error;
    if (!ev) throw new ErreurMetier("Évaluation introuvable.");
    const { data: periode, error: erreurPeriode } = await db.from("periodes_scolaires").select("publiee")
      .eq("id", ev.periode_id).maybeSingle();
    if (erreurPeriode) throw erreurPeriode;
    if (periode?.publiee) throw new ErreurMetier("Ce trimestre est déjà publié.");
    if (!["saisie", "a_corriger"].includes(ev.statut)) throw new ErreurMetier("Cette évaluation a déjà été soumise.");
    if (acteur.role === "prof") await verifierAffectation(acteur.userId, ev.classe_id, ev.matiere_id, acteur.etablissementId);
    const { error: erreurMaj } = await db.from("evaluations")
      .update({ statut: "a_valider", motif_retour: "" }).eq("id", ev.id);
    if (erreurMaj) throw erreurMaj;
    await ecrireJournal({ etablissementId: acteur.etablissementId, acteur, action: "Évaluation soumise au Préfet", cible: ev.titre,
      avant: { statut: ev.statut }, apres: { statut: "a_valider" } });
    return {};
  }));

export const traiterEvaluation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ evaluationId: id, decision: z.enum(["valider", "retourner"]), motif: z.string().trim().max(500).default("") }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role !== "dir" || !acteur.etablissementId) throw new ErreurMetier("Seul le Préfet peut valider les notes.");
    if (data.decision === "retourner" && data.motif.length < 3) throw new ErreurMetier("Indiquez la correction demandée.");
    const { data: ev, error } = await db.from("evaluations").select("id, titre, periode_id, statut")
      .eq("id", data.evaluationId).eq("etablissement_id", acteur.etablissementId).maybeSingle();
    if (error) throw error;
    if (!ev) throw new ErreurMetier("Évaluation introuvable.");
    const { data: periode, error: erreurPeriode } = await db.from("periodes_scolaires").select("publiee")
      .eq("id", ev.periode_id).maybeSingle();
    if (erreurPeriode) throw erreurPeriode;
    if (periode?.publiee) throw new ErreurMetier("Le trimestre est publié ; cette évaluation est verrouillée.");
    if (ev.statut !== "a_valider") throw new ErreurMetier("Seule une évaluation soumise peut être traitée.");
    const statut = data.decision === "valider" ? "validee" : "a_corriger";
    const { error: erreurMaj } = await db.from("evaluations").update({
      statut,
      motif_retour: data.decision === "retourner" ? data.motif : "",
      validee_par: data.decision === "valider" ? acteur.userId : null,
      validee_le: data.decision === "valider" ? new Date().toISOString() : null,
    }).eq("id", ev.id);
    if (erreurMaj) throw erreurMaj;
    await ecrireJournal({ etablissementId: acteur.etablissementId, acteur,
      action: data.decision === "valider" ? "Notes validées par le Préfet" : "Notes renvoyées pour correction",
      cible: ev.titre, avant: { statut: ev.statut }, apres: { statut, motif: data.motif } });
    return {};
  }));

export const publierTrimestre = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ periodeId: id }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role !== "dir" || !acteur.etablissementId) throw new ErreurMetier("Seul le Préfet peut publier un trimestre.");
    const { data: periode, error } = await db.from("periodes_scolaires")
      .select("id, annee_scolaire, trimestre, publiee").eq("id", data.periodeId)
      .eq("etablissement_id", acteur.etablissementId).maybeSingle();
    if (error) throw error;
    if (!periode) throw new ErreurMetier("Trimestre introuvable.");
    if (periode.publiee) throw new ErreurMetier("Ce trimestre est déjà publié.");
    const { data: evaluations, error: erreurEvaluations } = await db.from("evaluations")
      .select("id, statut").eq("etablissement_id", acteur.etablissementId).eq("periode_id", periode.id);
    if (erreurEvaluations) throw erreurEvaluations;
    if (!evaluations?.length) throw new ErreurMetier("Ajoutez les évaluations avant de publier le trimestre.");
    if (evaluations.some((ev: any) => ev.statut !== "validee")) {
      throw new ErreurMetier("Toutes les évaluations doivent être validées par le Préfet avant la publication.");
    }
    const { error: erreurMaj } = await db.from("periodes_scolaires").update({
      publiee: true, publiee_par: acteur.userId, publiee_le: new Date().toISOString(),
    }).eq("id", periode.id);
    if (erreurMaj) throw erreurMaj;
    await ecrireJournal({ etablissementId: acteur.etablissementId, acteur,
      action: "Trimestre publié aux parents", cible: `${periode.annee_scolaire} · Trimestre ${periode.trimestre}`,
      avant: { publiee: false }, apres: { publiee: true } });
    return {};
  }));

async function calculerPeriode(etablissementId: string, classeId: string, periodeId: string) {
  const [{ data: periode, error: erreurPeriode }, { data: classe, error: erreurClasse }, { data: eleves, error: erreurEleves }, { data: matieres, error: erreurMatieres }, { data: evaluations, error: erreurEvaluations }] = await Promise.all([
    db.from("periodes_scolaires").select("id, annee_scolaire, trimestre, publiee")
      .eq("id", periodeId).eq("etablissement_id", etablissementId).maybeSingle(),
    db.from("classes").select("id").eq("id", classeId).eq("etablissement_id", etablissementId).maybeSingle(),
    db.from("students").select("id, matricule, nom, postnom, prenom")
      .eq("etablissement_id", etablissementId).eq("classe_id", classeId).eq("archive", false).order("nom").order("prenom"),
    db.from("matieres").select("id, nom, coefficient").eq("etablissement_id", etablissementId).eq("classe_id", classeId).order("nom"),
    db.from("evaluations").select("id, matiere_id, bareme, statut")
      .eq("etablissement_id", etablissementId).eq("classe_id", classeId).eq("periode_id", periodeId),
  ]);
  if (erreurPeriode) throw erreurPeriode;
  if (erreurClasse) throw erreurClasse;
  if (erreurEleves) throw erreurEleves;
  if (erreurMatieres) throw erreurMatieres;
  if (erreurEvaluations) throw erreurEvaluations;
  if (!periode || !classe) return null;
  const evaluationsListe = evaluations ?? [];
  const { data: notes, error: erreurNotes } = evaluationsListe.length
    ? await db.from("notes").select("evaluation_id, student_id, valeur")
        .eq("etablissement_id", etablissementId).in("evaluation_id", evaluationsListe.map((x: any) => x.id))
    : { data: [], error: null };
  if (erreurNotes) throw erreurNotes;
  const noteParCle = new Map((notes ?? []).map((n: any) => [`${n.evaluation_id}:${n.student_id}`, Number(n.valeur)]));
  const actifs = eleves ?? [];
  const lignes = actifs.map((eleve: any) => {
    const matieresLigne = (matieres ?? []).map((matiere: any) => {
      const evaluationsMatiere = evaluationsListe.filter((ev: any) => ev.matiere_id === matiere.id);
      const valeurs = evaluationsMatiere.map((ev: any) => {
        const valeur = noteParCle.get(`${ev.id}:${eleve.id}`);
        return valeur === undefined ? null : (valeur / Number(ev.bareme)) * 20;
      });
      const obtenues = valeurs.filter((v: number | null): v is number => v !== null);
      const moyenne = obtenues.length
        ? Math.round((obtenues.reduce((a, b) => a + b, 0) / obtenues.length) * 100) / 100
        : null;
      return {
        matiereId: matiere.id,
        nom: matiere.nom,
        coefficient: Number(matiere.coefficient),
        moyenne,
        complet: evaluationsMatiere.length > 0 && obtenues.length === evaluationsMatiere.length,
      };
    });
    const notesDisponibles = matieresLigne.filter((m: MatiereBulletin) => m.moyenne !== null);
    const poids = notesDisponibles.reduce((s: number, m: MatiereBulletin) => s + m.coefficient, 0);
    const moyenne = poids ? Math.round((notesDisponibles.reduce((s: number, m: MatiereBulletin) => s + m.moyenne! * m.coefficient, 0) / poids) * 100) / 100 : null;
    const complet = evaluationsListe.length > 0 && evaluationsListe.every((ev: any) => noteParCle.has(`${ev.id}:${eleve.id}`));
    return {
      eleveId: eleve.id,
      matricule: eleve.matricule,
      nom: [eleve.nom, eleve.postnom, eleve.prenom].filter(Boolean).join(" "),
      moyenne,
      rang: null as number | null,
      complet,
      matieres: matieresLigne,
    } satisfies LigneBulletin;
  });
  const completClasse = lignes.length > 0 && evaluationsListe.length > 0 && lignes.every((l: LigneBulletin) => l.complet);
  const toutesValidees = evaluationsListe.length > 0 && evaluationsListe.every((ev: any) => ev.statut === "validee");
  const rangsDisponibles = completClasse && toutesValidees;
  if (rangsDisponibles) {
    const tries = [...lignes].filter((l) => l.moyenne !== null).sort((a, b) => b.moyenne! - a.moyenne!);
    let rang = 0;
    let precedente: number | null = null;
    for (let i = 0; i < tries.length; i++) {
      const ligne = tries[i];
      if (!ligne) continue;
      if (ligne.moyenne !== precedente) rang = i + 1;
      ligne.rang = rang;
      precedente = ligne.moyenne;
    }
  }
  return {
    anneeScolaire: periode.annee_scolaire,
    trimestre: periode.trimestre as 1 | 2 | 3,
    publiee: periode.publiee,
    completClasse,
    rangsDisponibles,
    lignes,
  };
}

export interface BulletinParentListe {
  eleveId: string;
  nom: string;
  matricule: string;
  bulletins: { anneeScolaire: string; trimestre: 1 | 2 | 3; moyenne: number | null; rang: number | null; complet: boolean; matieres: MatiereBulletin[] }[];
}

/** Ne renvoie que les bulletins publiés des élèves reliés au parent connecté. */
export const listerBulletinsPubliesParent = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<BulletinParentListe[]> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role !== "parent" || !acteur.etablissementId) return [];
    const { data: liens, error: erreurLiens } = await db.from("student_parents")
      .select("student_id").eq("etablissement_id", acteur.etablissementId).eq("parent_user_id", acteur.userId);
    if (erreurLiens) throw erreurLiens;
    const idsEleves = [...new Set((liens ?? []).map((x: any) => x.student_id as string))];
    if (!idsEleves.length) return [];
    const [{ data: enfants, error: erreurEnfants }, anneeScolaire] = await Promise.all([
      db.from("students").select("id, nom, postnom, prenom, matricule, classe_id")
        .eq("etablissement_id", acteur.etablissementId).in("id", idsEleves).order("nom").order("prenom"),
      anneeActive(acteur.etablissementId),
    ]);
    if (erreurEnfants) throw erreurEnfants;
    const { data: periodes, error: erreurPeriodes } = await db.from("periodes_scolaires")
      .select("id, annee_scolaire, trimestre, publiee").eq("etablissement_id", acteur.etablissementId)
      .eq("annee_scolaire", anneeScolaire).eq("publiee", true).order("trimestre");
    if (erreurPeriodes) throw erreurPeriodes;
    const classesBulletins = new Map<string, Awaited<ReturnType<typeof calculerPeriode>>>();
    const sorties: BulletinParentListe[] = [];
    for (const enfant of enfants ?? []) {
      const bulletins: BulletinParentListe["bulletins"] = [];
      if (enfant.classe_id) {
        for (const periode of periodes ?? []) {
          const cle = `${enfant.classe_id}:${periode.id}`;
          let synthese = classesBulletins.get(cle);
          if (synthese === undefined) {
            synthese = await calculerPeriode(acteur.etablissementId, enfant.classe_id, periode.id);
            classesBulletins.set(cle, synthese);
          }
          if (!synthese?.publiee) continue;
          const ligne = synthese.lignes.find((x) => x.eleveId === enfant.id);
          if (!ligne) continue;
          bulletins.push({ anneeScolaire: synthese.anneeScolaire, trimestre: synthese.trimestre,
            moyenne: ligne.moyenne, rang: ligne.rang, complet: ligne.complet, matieres: ligne.matieres });
        }
      }
      sorties.push({ eleveId: enfant.id, nom: [enfant.nom, enfant.postnom, enfant.prenom].filter(Boolean).join(" "),
        matricule: enfant.matricule, bulletins });
    }
    return sorties;
  });

export const calculerBulletinTrimestre = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ classeId: id, periodeId: id }).parse(d))
  .handler(async ({ context, data }): Promise<BulletinCalcule | null> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role === "parent") throw new ErreurMetier("Les bulletins ne sont pas disponibles dans l'espace Parent.");
    if (!acteur.etablissementId || !["dir", "direction", "prof"].includes(acteur.role)) return null;
    const synthese = await calculerPeriode(acteur.etablissementId, data.classeId, data.periodeId);
    if (!synthese) return null;
    if (acteur.role === "prof") {
      const { data: affectation, error } = await db.from("matieres").select("id, nom, coefficient")
        .eq("etablissement_id", acteur.etablissementId).eq("classe_id", data.classeId).eq("professeur_id", acteur.userId);
      if (error) throw error;
      if (!affectation?.length) return null;
      const ids = new Set(affectation.map((x: any) => x.id));
      synthese.lignes = synthese.lignes.map((ligne) => {
        const matieres = ligne.matieres.filter((m) => ids.has(m.matiereId));
        const completes = matieres.filter((m) => m.moyenne !== null);
        const poids = completes.reduce((s, m) => s + m.coefficient, 0);
        return { ...ligne, matieres, moyenne: poids ? Math.round((completes.reduce((s, m) => s + m.moyenne! * m.coefficient, 0) / poids) * 100) / 100 : null,
          rang: null, complet: matieres.length > 0 && matieres.every((m) => m.complet) };
      });
      synthese.rangsDisponibles = false;
    }
    return synthese;
  });

async function calculerAnnee(etablissementId: string, classeId: string) {
  const anneeScolaire = await anneeActive(etablissementId);
  const { data: periodes, error } = await db.from("periodes_scolaires").select("id, trimestre, publiee")
    .eq("etablissement_id", etablissementId).eq("annee_scolaire", anneeScolaire).order("trimestre");
  if (error) throw error;
  if ((periodes ?? []).length !== 3) return null;
  const bulletins = await Promise.all((periodes ?? []).map((p: any) => calculerPeriode(etablissementId, classeId, p.id)));
  if (bulletins.some((b) => !b)) return null;
  const trimestres = bulletins as NonNullable<typeof bulletins[number]>[];
  const personnes = trimestres[0]?.lignes ?? [];
  const annuel = personnes.map((eleve) => {
    const matieresAnnuelles = eleve.matieres.map((matiere) => {
      const moyennes = trimestres.map((b) => b.lignes.find((l) => l.eleveId === eleve.eleveId)?.matieres.find((m) => m.matiereId === matiere.matiereId));
      const valeurs = moyennes.map((m) => m?.moyenne ?? null);
      const complet = valeurs.every((x) => x !== null) && moyennes.every((m) => m?.complet);
      const moyenne = complet
        ? Math.round((valeurs.reduce((s, x) => s + (x ?? 0), 0) / 3) * 100) / 100
        : null;
      return { ...matiere, moyenne, complet };
    });
    const valides = matieresAnnuelles.filter((m) => m.moyenne !== null);
    const poids = valides.reduce((s, m) => s + m.coefficient, 0);
    const moyenne = poids ? Math.round((valides.reduce((s, m) => s + m.moyenne! * m.coefficient, 0) / poids) * 100) / 100 : null;
    return { ...eleve, moyenne, rang: null as number | null, complet: matieresAnnuelles.length > 0 && matieresAnnuelles.every((m) => m.complet), matieres: matieresAnnuelles };
  });
  const complet = annuel.length > 0 && annuel.every((l) => l.complet) && trimestres.every((b) => b.completClasse);
  const rangsDisponibles = complet && trimestres.every((b) => b.rangsDisponibles);
  if (rangsDisponibles) {
    const tries = [...annuel].filter((l) => l.moyenne !== null).sort((a, b) => b.moyenne! - a.moyenne!);
    let rang = 0;
    let precedente: number | null = null;
    for (let i = 0; i < tries.length; i++) {
      const ligne = tries[i];
      if (!ligne) continue;
      if (ligne.moyenne !== precedente) rang = i + 1;
      ligne.rang = rang;
      precedente = ligne.moyenne;
    }
  }
  const publiee = trimestres.every((b) => b.publiee);
  return { anneeScolaire, complet, rangsDisponibles, publiee, lignes: annuel };
}

export const calculerBilanAnnuel = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ classeId: id }).parse(d))
  .handler(async ({ context, data }): Promise<{ anneeScolaire: string; complet: boolean; rangsDisponibles: boolean; lignes: LigneBulletin[] } | null> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role === "parent") throw new ErreurMetier("Les résultats annuels ne sont pas disponibles dans l'espace Parent.");
    if (!acteur.etablissementId || !["dir", "direction", "prof"].includes(acteur.role)) return null;
    if (acteur.role === "prof") {
      const { data: affectation, error: erreurAffectation } = await db.from("matieres").select("id")
        .eq("etablissement_id", acteur.etablissementId).eq("classe_id", data.classeId).eq("professeur_id", acteur.userId);
      if (erreurAffectation) throw erreurAffectation;
      if (!affectation?.length) return null;
    }
    const bilan = await calculerAnnee(acteur.etablissementId, data.classeId);
    if (!bilan) return null;
    const { anneeScolaire, complet, rangsDisponibles, lignes: annuel } = bilan;
    if (acteur.role === "prof") {
      const { data: affectation, error: erreurAffectation } = await db.from("matieres").select("id")
        .eq("etablissement_id", acteur.etablissementId).eq("classe_id", data.classeId).eq("professeur_id", acteur.userId);
      if (erreurAffectation) throw erreurAffectation;
      const ids = new Set((affectation ?? []).map((x: any) => x.id));
      for (const ligne of annuel) {
        ligne.matieres = ligne.matieres.filter((m) => ids.has(m.matiereId));
        const completes = ligne.matieres.filter((m) => m.moyenne !== null);
        const poids = completes.reduce((s, m) => s + m.coefficient, 0);
        ligne.moyenne = poids ? Math.round((completes.reduce((s, m) => s + m.moyenne! * m.coefficient, 0) / poids) * 100) / 100 : null;
        ligne.rang = null;
        ligne.complet = ligne.matieres.length > 0 && ligne.matieres.every((m) => m.complet);
      }
    }
    return { anneeScolaire, complet, rangsDisponibles: acteur.role === "prof" ? false : rangsDisponibles, lignes: annuel };
  });

export interface ResultatsEleve {
  ecole: string;
  anneeScolaire: string;
  nom: string;
  matricule: string;
  classe: string;
  trimestres: { titre: string; effectif: number; moyenne: number | null; rang: number | null; complet: boolean; matieres: MatiereBulletin[] }[];
}

/** Résultats publiés d'un seul élève, sans compte : matricule et code personnel sont tous deux nécessaires. */
export const consulterResultats = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ matricule: z.string().max(40), code: z.string().max(40) }).parse(d))
  .handler(({ data }) => executer(async (): Promise<{ resultats: ResultatsEleve }> => {
    await limiter("resultats", 30, 15);
    const matricule = normaliserMatricule(data.matricule);
    const code = normaliserCode(data.code);
    const refus = "Matricule ou code incorrect. Vérifiez la fiche remise par l'école.";
    if (!matricule || !code) throw new ErreurMetier(refus);
    const { data: acces, error } = await db.from("acces_resultats").select("student_id").eq("empreinte", await empreinte(code)).maybeSingle();
    if (error) throw error;
    const { data: eleve, error: erreurEleve } = acces
      ? await db.from("students").select("id, etablissement_id, classe_id, nom, postnom, prenom")
          .eq("id", acces.student_id).eq("matricule", matricule).eq("archive", false).maybeSingle()
      : { data: null, error: null };
    if (erreurEleve) throw erreurEleve;
    if (!eleve) throw new ErreurMetier(refus);
    const { data: ecole, error: erreurEcole } = await db.from("etablissements").select("nom, annee_scolaire, resultats_en_ligne")
      .eq("id", eleve.etablissement_id).eq("actif", true).maybeSingle();
    if (erreurEcole) throw erreurEcole;
    if (!ecole?.resultats_en_ligne) throw new ErreurMetier("Votre école ne publie pas les résultats en ligne pour le moment.");
    const resultats: ResultatsEleve = {
      ecole: ecole.nom, anneeScolaire: ecole.annee_scolaire, matricule,
      nom: [eleve.nom, eleve.postnom, eleve.prenom].filter(Boolean).join(" "), classe: "Sans classe", trimestres: [],
    };
    if (!eleve.classe_id) return { resultats };
    const [{ data: classe, error: erreurClasse }, { data: periodes, error: erreurPeriodes }] = await Promise.all([
      db.from("classes").select("niveau, section").eq("id", eleve.classe_id).single(),
      db.from("periodes_scolaires").select("id").eq("etablissement_id", eleve.etablissement_id)
        .eq("annee_scolaire", ecole.annee_scolaire).eq("publiee", true).order("trimestre"),
    ]);
    if (erreurClasse) throw erreurClasse;
    if (erreurPeriodes) throw erreurPeriodes;
    resultats.classe = `${classe.niveau} ${classe.section}`;
    // Seule la ligne de cet élève sort du serveur, jamais celles de ses camarades.
    const ajouter = (titre: string, bulletin: { lignes: LigneBulletin[]; rangsDisponibles: boolean } | null) => {
      const ligne = bulletin?.lignes.find((l) => l.eleveId === eleve.id);
      if (ligne) resultats.trimestres.push({ titre, effectif: bulletin!.lignes.length, moyenne: ligne.moyenne, rang: ligne.rang, complet: ligne.complet, matieres: ligne.matieres });
    };
    for (const p of periodes ?? []) {
      const b = await calculerPeriode(eleve.etablissement_id, eleve.classe_id, p.id);
      if (b?.publiee) ajouter(`${b.trimestre === 1 ? "1er" : `${b.trimestre}e`} trimestre`, b);
    }
    if ((periodes ?? []).length === 3) {
      const annee = await calculerAnnee(eleve.etablissement_id, eleve.classe_id);
      if (annee?.publiee) ajouter("Bilan annuel", annee);
    }
    return { resultats };
  }));
