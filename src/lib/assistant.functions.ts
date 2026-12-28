import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import {
  SUJETS, correspond, reconnaitreSujet, reponseRegle, sujetAutorise, sujetsDe, termesRecherche,
  type ReponseAssistant, type Sujet,
} from "./assistant";
import { chargerActeur, ErreurMetier, etablissementAbonne, executer, supabaseAdmin, type ActeurVerifie } from "./comptes.server";
import { ongletAutorise } from "./roles";

const db = supabaseAdmin as unknown as SupabaseClient<any>;
const MAX = 8;
const pluriel = (n: number, mot: string) => `${n} ${n > 1 ? mot.split(" ").map((m) => `${m}s`).join(" ") : mot}`;
const jour = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" });
/** Date du jour à Kinshasa, quel que soit le fuseau du serveur. */
const aujourdhui = () => new Intl.DateTimeFormat("fr-CA", { timeZone: "Africa/Kinshasa" }).format(new Date());

interface Eleve { id: string; nom: string; postnom: string; prenom: string; matricule: string; classe_id: string | null }
const nomComplet = (e: Eleve) => [e.nom, e.postnom, e.prenom].filter(Boolean).join(" ");

/** Élèves et classes que le rôle actif peut voir ; un professeur est limité à ses classes. */
async function perimetre(acteur: ActeurVerifie, ecole: string) {
  let ids: string[] | null = null;
  if (acteur.role === "prof") {
    const { data, error } = await db.from("matieres").select("classe_id").eq("etablissement_id", ecole).eq("professeur_id", acteur.userId);
    if (error) throw error;
    ids = [...new Set((data ?? []).map((x) => x.classe_id as string))];
  }
  let classes = db.from("classes").select("id, niveau, section").eq("etablissement_id", ecole).eq("archivee", false).order("niveau").order("section");
  let eleves = db.from("students").select("id, nom, postnom, prenom, matricule, classe_id").eq("etablissement_id", ecole).eq("archive", false).order("nom").order("prenom");
  if (ids) {
    classes = classes.in("id", ids);
    eleves = eleves.in("classe_id", ids);
  }
  const [c, e] = await Promise.all([classes, eleves]);
  if (c.error) throw c.error;
  if (e.error) throw e.error;
  const noms = new Map((c.data ?? []).map((x) => [x.id as string, `${x.niveau} ${x.section}`]));
  const liste = (e.data ?? []) as Eleve[];
  return { classes: noms, eleves: liste, parId: new Map(liste.map((x) => [x.id, x])) };
}

type Traitement = (acteur: ActeurVerifie, ecole: string, question: string) => Promise<ReponseAssistant>;

const TRAITEMENTS: Record<Sujet, Traitement> = {
  async effectifs(acteur, ecole) {
    const p = await perimetre(acteur, ecole);
    return {
      texte: `${pluriel(p.eleves.length, "élève actif")} dans ${pluriel(p.classes.size, "classe active")}${acteur.role === "prof" ? " où vous enseignez" : ""}.`,
      lignes: [...p.classes].slice(0, 20).map(([id, nom]) => `${nom} : ${p.eleves.filter((e) => e.classe_id === id).length}`),
      onglet: "eleves",
    };
  },
  async eleve(acteur, ecole, question) {
    const termes = termesRecherche(question);
    if (!termes.length) return { texte: "Indiquez un nom ou un matricule, par exemple « Cherche l'élève Mbala »." };
    const p = await perimetre(acteur, ecole);
    const trouves = p.eleves.filter((e) => correspond(termes, nomComplet(e), e.matricule));
    if (!trouves.length) return { texte: "Aucun élève actif ne correspond parmi ceux que votre rôle peut voir.", onglet: acteur.role === "caisse" ? "soldes" : "eleves" };
    return {
      texte: `${pluriel(trouves.length, "élève trouvé")}${trouves.length > MAX ? `, voici les ${MAX} premiers` : ""} :`,
      lignes: trouves.slice(0, MAX).map((e) => `${nomComplet(e)}, ${e.matricule}, ${(e.classe_id && p.classes.get(e.classe_id)) || "sans classe"}`),
      onglet: acteur.role === "caisse" ? "soldes" : "eleves",
    };
  },
  async absences(acteur, ecole) {
    const p = await perimetre(acteur, ecole);
    const onglet = acteur.role === "prof" ? "appel" : ongletAutorise(acteur.role, "presences") ? "presences" : undefined;
    const { data: sessions, error } = await db.from("sessions_appel").select("id, classe_id, periode").eq("etablissement_id", ecole).eq("date_appel", aujourdhui());
    if (error) throw error;
    const miennes = (sessions ?? []).filter((s) => p.classes.has(s.classe_id));
    if (!miennes.length) return { texte: "Aucun appel n'a encore été enregistré aujourd'hui.", ...(onglet ? { onglet } : {}) };
    const { data: marques, error: erreurMarques } = await db.from("presences").select("student_id, statut").in("session_id", miennes.map((s) => s.id)).in("statut", ["A", "J", "R"]);
    if (erreurMarques) throw erreurMarques;
    const libelle = { A: "absent, non justifié", J: "absent, justifié", R: "en retard" } as Record<string, string>;
    const lignes = (marques ?? []).flatMap((m) => {
      const e = p.parId.get(m.student_id);
      return e ? [`${nomComplet(e)} : ${libelle[m.statut]}`] : [];
    });
    return {
      texte: `${pluriel(miennes.length, "appel")} aujourd'hui. ${lignes.length ? `${lignes.length === 1 ? "Un élève absent ou en retard" : `${lignes.length} élèves absents ou en retard`} :` : "Aucune absence ni retard."}`,
      lignes: lignes.slice(0, 20),
      ...(onglet ? { onglet } : {}),
    };
  },
  async incidents(acteur, ecole) {
    const p = await perimetre(acteur, ecole);
    const { data, error } = await db.from("incidents").select("student_id, date_incident, motif").eq("etablissement_id", ecole).eq("statut", "a_valider").order("date_incident", { ascending: false }).limit(200);
    if (error) throw error;
    const visibles = (data ?? []).filter((i) => p.parId.has(i.student_id));
    return {
      texte: visibles.length ? `${pluriel(visibles.length, "incident")} en attente de validation :` : "Aucun incident n'attend de validation.",
      lignes: visibles.slice(0, MAX).map((i) => `${nomComplet(p.parId.get(i.student_id)!)}, ${jour(i.date_incident)} : ${i.motif}`),
      onglet: acteur.role === "prof" ? "vie-scolaire" : acteur.role === "surv" ? "discipline" : "rapports",
    };
  },
  async justificatifs(acteur, ecole) {
    const p = await perimetre(acteur, ecole);
    const { data, error } = await db.from("justificatifs").select("student_id, date_absence").eq("etablissement_id", ecole).eq("statut", "a_traiter").order("date_absence", { ascending: false }).limit(200);
    if (error) throw error;
    const visibles = (data ?? []).filter((j) => p.parId.has(j.student_id));
    return {
      texte: visibles.length ? `${pluriel(visibles.length, "justificatif")} à traiter :` : "Aucun justificatif à traiter.",
      lignes: visibles.slice(0, MAX).map((j) => `${nomComplet(p.parId.get(j.student_id)!)}, absence du ${jour(j.date_absence)}`),
      onglet: "justificatifs",
    };
  },
  async convocations(acteur, ecole) {
    const p = await perimetre(acteur, ecole);
    const { data, error } = await db.from("convocations").select("student_id, motif, date_convocation").eq("etablissement_id", ecole).neq("statut", "cloturee").gte("date_convocation", aujourdhui()).order("date_convocation").limit(200);
    if (error) throw error;
    const visibles = (data ?? []).filter((c) => p.parId.has(c.student_id));
    return {
      texte: visibles.length ? `${pluriel(visibles.length, "convocation")} à venir :` : "Aucune convocation à venir.",
      lignes: visibles.slice(0, MAX).map((c) => `${jour(c.date_convocation)}, ${nomComplet(p.parId.get(c.student_id)!)} : ${c.motif}`),
      onglet: "convocations",
    };
  },
  async evaluations(acteur, ecole) {
    const p = await perimetre(acteur, ecole);
    const prof = acteur.role === "prof";
    let matieres = db.from("matieres").select("id, nom").eq("etablissement_id", ecole);
    if (prof) matieres = matieres.eq("professeur_id", acteur.userId);
    const { data: m, error: erreurMatieres } = await matieres;
    if (erreurMatieres) throw erreurMatieres;
    const noms = new Map((m ?? []).map((x) => [x.id as string, x.nom as string]));
    const { data, error } = await db.from("evaluations").select("titre, classe_id, matiere_id, statut").eq("etablissement_id", ecole)
      .in("statut", prof ? ["saisie", "a_corriger"] : ["a_valider"]).order("date_evaluation").limit(300);
    if (error) throw error;
    const visibles = (data ?? []).filter((e) => noms.has(e.matiere_id) && p.classes.has(e.classe_id));
    const etat = prof ? "à compléter ou à corriger" : "à valider";
    return {
      texte: visibles.length ? `${pluriel(visibles.length, "évaluation")} ${etat} :` : `Aucune évaluation ${etat}.`,
      lignes: visibles.slice(0, MAX).map((e) => `${p.classes.get(e.classe_id)}, ${noms.get(e.matiere_id)} : ${e.titre}${e.statut === "a_corriger" ? " (à corriger)" : ""}`),
      onglet: prof ? "evaluations" : "resultats",
    };
  },
  async horaire(acteur, ecole) {
    const numero = new Date(`${aujourdhui()}T00:00:00Z`).getUTCDay();
    const { data, error } = await db.from("horaires_cours").select("classe_id, matiere_id, periode, heure_debut, heure_fin")
      .eq("etablissement_id", ecole).eq("professeur_id", acteur.userId).eq("jour", numero).order("periode");
    if (error) throw error;
    if (!data?.length) return { texte: "Vous n'avez aucun cours prévu aujourd'hui.", onglet: "horaire" };
    const [p, { data: matieres, error: erreurMatieres }] = await Promise.all([
      perimetre(acteur, ecole),
      db.from("matieres").select("id, nom").in("id", data.map((x) => x.matiere_id)),
    ]);
    if (erreurMatieres) throw erreurMatieres;
    const noms = new Map((matieres ?? []).map((x) => [x.id as string, x.nom as string]));
    return {
      texte: `${data.length} cours aujourd'hui :`,
      lignes: data.map((c) => `${c.heure_debut ? c.heure_debut.slice(0, 5) : `Période ${c.periode}`}, ${noms.get(c.matiere_id) ?? "Matière"}, ${p.classes.get(c.classe_id) ?? "classe"}`),
      onglet: "horaire",
    };
  },
  async recettes(acteur, ecole) {
    const date = aujourdhui();
    const paiements: { montant_usd: number; date_paiement: string }[] = [];
    for (let debut = 0; ; debut += 1000) {
      const { data, error } = await db.from("paiements").select("montant_usd, date_paiement").eq("etablissement_id", ecole)
        .gte("date_paiement", `${date.slice(0, 8)}01`).lte("date_paiement", date).order("id").range(debut, debut + 999);
      if (error) throw error;
      paiements.push(...((data ?? []) as typeof paiements));
      if ((data ?? []).length < 1000) break;
    }
    const usd = (l: typeof paiements) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "USD" }).format(l.reduce((t, p) => t + Number(p.montant_usd), 0));
    const duJour = paiements.filter((p) => p.date_paiement === date);
    return {
      texte: `Ce mois-ci : ${usd(paiements)} en ${pluriel(paiements.length, "paiement")}. Aujourd'hui : ${usd(duJour)} en ${pluriel(duJour.length, "paiement")}.`,
      onglet: acteur.role === "caisse" ? "soldes" : "finances",
    };
  },
  async regles(_acteur, _ecole, question) {
    return { texte: reponseRegle(question) };
  },
  async aide(acteur) {
    return { texte: "Je réponds à partir des données que votre rôle peut consulter. Par exemple :", lignes: sujetsDe(acteur.role).filter((s) => s !== "aide").map((s) => SUJETS[s].exemple) };
  },
};

export const interrogerAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ question: z.string().trim().min(2, "Écrivez votre question.").max(300) }).parse(d))
  .handler(({ context, data }) =>
    executer(async (): Promise<{ reponse: ReponseAssistant }> => {
      const acteur = await chargerActeur(context.supabase, context.userId);
      if (!acteur.etablissementId || !sujetAutorise(acteur.role, "aide")) {
        throw new ErreurMetier("Kin Assistant n'est pas disponible pour votre profil.");
      }
      if (!(await etablissementAbonne(acteur.etablissementId))) {
        throw new ErreurMetier("Kin Assistant est inclus dans les offres payantes de l'école.");
      }
      const sujet = reconnaitreSujet(data.question);
      if (!sujet) {
        return { reponse: { texte: "Je n'ai pas compris cette question. Essayez par exemple :", lignes: sujetsDe(acteur.role).slice(0, 4).map((s) => SUJETS[s].exemple) } };
      }
      if (!sujetAutorise(acteur.role, sujet)) {
        return { reponse: { texte: "Votre rôle ne donne pas accès à cette information." } };
      }
      return { reponse: await TRAITEMENTS[sujet](acteur, acteur.etablissementId, data.question) };
    }),
  );
