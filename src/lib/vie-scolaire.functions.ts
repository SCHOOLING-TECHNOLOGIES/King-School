import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { chargerActeur, ecrireJournal, ErreurMetier, etablissementAbonne, executer, supabaseAdmin } from "@/lib/comptes.server";

const db = supabaseAdmin as unknown as SupabaseClient<any>;
const id = z.string().uuid();
const statutsPresence = z.enum(["P", "R", "J", "A"]);

async function verifierAffectation(userId: string, classeId: string, etablissementId: string) {
  const { data, error } = await db.from("matieres").select("id").eq("professeur_id", userId)
    .eq("classe_id", classeId).eq("etablissement_id", etablissementId).limit(1);
  if (error) throw error;
  if (!data?.length) throw new ErreurMetier("Vous n'êtes pas affecté à cette classe.");
}

export interface SessionAppelListe {
  id: string;
  classeId: string;
  date: string;
  periode: string;
  nombreSaisis: number;
  presents: number;
  retards: number;
  justifies: number;
  absents: number;
}

export interface PresenceLigne {
  eleveId: string;
  nom: string;
  matricule: string;
  statut: "P" | "R" | "J" | "A" | null;
  heureRetard: string | null;
  motif: string;
}

export interface PresencePublieeParent {
  eleveId: string;
  nom: string;
  matricule: string;
  lignes: { date: string; periode: string; statut: "P" | "R" | "J" | "A" }[];
}

async function verifierClasseActeur(userId: string, role: string, etablissementId: string, classeId: string) {
  const { data: classe, error } = await db.from("classes").select("id, archivee")
    .eq("id", classeId).eq("etablissement_id", etablissementId).maybeSingle();
  if (error) throw error;
  if (!classe || classe.archivee) throw new ErreurMetier("Choisissez une classe active de votre école.");
  if (role === "prof") await verifierAffectation(userId, classeId, etablissementId);
}

export const creerSessionAppel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ classeId: id, date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), periode: z.string().trim().min(2).max(40).default("Matin") }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (!acteur.etablissementId || !["dir", "prof", "surv"].includes(acteur.role)) throw new ErreurMetier("Vous ne pouvez pas créer un appel.");
    if (!(await etablissementAbonne(acteur.etablissementId))) throw new ErreurMetier("En mode gratuit, les appels restent des brouillons temporaires sur cet appareil.");
    await verifierClasseActeur(acteur.userId, acteur.role, acteur.etablissementId, data.classeId);
    const { data: session, error } = await db.from("sessions_appel").insert({
      etablissement_id: acteur.etablissementId, classe_id: data.classeId,
      date_appel: data.date, periode: data.periode, auteur_id: acteur.userId,
    }).select("id").single();
    if (error) {
      if (error.code === "23505") throw new ErreurMetier("Un appel existe déjà pour cette classe, cette date et cette période.");
      throw error;
    }
    await ecrireJournal({ etablissementId: acteur.etablissementId, acteur, action: "Appel créé",
      cible: `Classe ${data.classeId} · ${data.date} · ${data.periode}`, apres: { sessionId: session.id } });
    return { id: session.id };
  }));

export const listerSessionsAppel = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ classeId: id }).parse(d))
  .handler(async ({ context, data }): Promise<SessionAppelListe[]> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role === "parent") throw new ErreurMetier("L'accès aux appels n'est pas disponible dans l'espace Parent.");
    if (!acteur.etablissementId || !["dir", "direction", "prof", "surv"].includes(acteur.role)) return [];
    await verifierClasseActeur(acteur.userId, acteur.role, acteur.etablissementId, data.classeId);
    const { data: sessions, error } = await db.from("sessions_appel")
      .select("id, classe_id, date_appel, periode").eq("etablissement_id", acteur.etablissementId)
      .eq("classe_id", data.classeId).order("date_appel", { ascending: false }).limit(30);
    if (error) throw error;
    const ids = (sessions ?? []).map((x: any) => x.id);
    const { data: lignes, error: erreurLignes } = ids.length
      ? await db.from("presences").select("session_id, statut").in("session_id", ids)
      : { data: [], error: null };
    if (erreurLignes) throw erreurLignes;
    type StatutAppel = "P" | "R" | "J" | "A";
    type StatistiquesAppel = Record<StatutAppel, number>;
    const stats = new Map<string, StatistiquesAppel>();
    for (const ligne of lignes ?? []) {
      if (!(["P", "R", "J", "A"] as const).includes(ligne.statut)) continue;
      const statut = ligne.statut as StatutAppel;
      const v = stats.get(ligne.session_id) ?? { P: 0, R: 0, J: 0, A: 0 };
      v[statut] = v[statut] + 1;
      stats.set(ligne.session_id, v);
    }
    return (sessions ?? []).map((x: any) => {
      const v = stats.get(x.id) ?? { P: 0, R: 0, J: 0, A: 0 };
      return { id: x.id, classeId: x.classe_id, date: x.date_appel, periode: x.periode,
        nombreSaisis: v["P"] + v["R"] + v["J"] + v["A"], presents: v["P"] ?? 0, retards: v["R"] ?? 0, justifies: v["J"] ?? 0, absents: v["A"] ?? 0 };
    });
  });

export const listerPresenceSession = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ sessionId: id }).parse(d))
  .handler(async ({ context, data }): Promise<{ session: SessionAppelListe; eleves: PresenceLigne[] } | null> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role === "parent") throw new ErreurMetier("L'accès aux présences n'est pas disponible dans l'espace Parent.");
    if (!acteur.etablissementId || !["dir", "direction", "prof", "surv"].includes(acteur.role)) return null;
    const { data: session, error } = await db.from("sessions_appel")
      .select("id, classe_id, date_appel, periode").eq("id", data.sessionId)
      .eq("etablissement_id", acteur.etablissementId).maybeSingle();
    if (error) throw error;
    if (!session) return null;
    await verifierClasseActeur(acteur.userId, acteur.role, acteur.etablissementId, session.classe_id);
    const [{ data: eleves, error: erreurEleves }, { data: marques, error: erreurMarques }] = await Promise.all([
      db.from("students").select("id, nom, postnom, prenom, matricule").eq("etablissement_id", acteur.etablissementId)
        .eq("classe_id", session.classe_id).eq("archive", false).order("nom").order("prenom"),
      db.from("presences").select("student_id, statut, heure_retard, motif").eq("session_id", session.id),
    ]);
    if (erreurEleves) throw erreurEleves;
    if (erreurMarques) throw erreurMarques;
    const parEleve = new Map((marques ?? []).map((x: any) => [x.student_id, x]));
    const stats = { P: 0, R: 0, J: 0, A: 0 };
    const lignes = (eleves ?? []).map((x: any) => {
      const marque = parEleve.get(x.id);
      if (marque) stats[marque.statut as keyof typeof stats]++;
      return { eleveId: x.id, nom: [x.nom, x.postnom, x.prenom].filter(Boolean).join(" "), matricule: x.matricule,
        statut: marque?.statut ?? null, heureRetard: marque?.heure_retard ?? null, motif: marque?.motif ?? "" };
    });
    return { session: { id: session.id, classeId: session.classe_id, date: session.date_appel, periode: session.periode,
      nombreSaisis: Object.values(stats).reduce((a, b) => a + b, 0), presents: stats.P, retards: stats.R, justifies: stats.J, absents: stats.A }, eleves: lignes };
  });

export const enregistrerPresences = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    sessionId: id,
    presences: z.array(z.object({ eleveId: id, statut: statutsPresence.nullable(), heureRetard: z.string().nullable(), motif: z.string().trim().max(240) })).max(300),
  }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (!acteur.etablissementId || !["dir", "prof", "surv"].includes(acteur.role)) throw new ErreurMetier("Vous ne pouvez pas enregistrer l'appel.");
    if (!(await etablissementAbonne(acteur.etablissementId))) throw new ErreurMetier("En mode gratuit, les présences restent des brouillons temporaires sur cet appareil.");
    if (new Set(data.presences.map((x) => x.eleveId)).size !== data.presences.length) throw new ErreurMetier("Un élève apparaît plusieurs fois.");
    const { data: session, error } = await db.from("sessions_appel").select("id, classe_id, date_appel, periode")
      .eq("id", data.sessionId).eq("etablissement_id", acteur.etablissementId).maybeSingle();
    if (error) throw error;
    if (!session) throw new ErreurMetier("Cet appel n'existe pas.");
    await verifierClasseActeur(acteur.userId, acteur.role, acteur.etablissementId, session.classe_id);
    if (data.presences.some((x) => x.statut === "R" && (!x.heureRetard || !x.motif.trim()))) throw new ErreurMetier("Pour chaque retard, indiquez l'heure et le motif.");
    const ids = data.presences.map((x) => x.eleveId);
    const { data: eleves, error: erreurEleves } = ids.length
      ? await db.from("students").select("id").eq("etablissement_id", acteur.etablissementId)
          .eq("classe_id", session.classe_id).eq("archive", false).in("id", ids)
      : { data: [], error: null };
    if (erreurEleves) throw erreurEleves;
    if ((eleves ?? []).length !== ids.length) throw new ErreurMetier("Un élève ne fait pas partie de cette classe active.");
    let nombreEnregistre = 0;
    let nombreEfface = 0;
    if (data.presences.length) {
      const { data: precedentes, error: erreurPrecedentes } = await db.from("presences")
        .select("student_id, statut, heure_retard, motif")
        .eq("session_id", session.id).in("student_id", ids);
      if (erreurPrecedentes) throw erreurPrecedentes;
      const avantParEleve = new Map((precedentes ?? []).map((x: any) => [x.student_id, {
        statut: x.statut, heureRetard: x.heure_retard, motif: x.motif,
      }]));
      const aSupprimer = data.presences.filter((x) => x.statut === null).map((x) => x.eleveId);
      const aEnregistrer = data.presences.filter((x) => x.statut !== null);
      const { error: erreurMaj } = aEnregistrer.length ? await db.from("presences").upsert(aEnregistrer.map((x) => ({
        etablissement_id: acteur.etablissementId, session_id: session.id, student_id: x.eleveId,
        statut: x.statut!, heure_retard: x.statut === "R" ? x.heureRetard : null,
        motif: x.statut === "R" ? x.motif : "", auteur_id: acteur.userId,
      })), { onConflict: "session_id,student_id" }) : { error: null };
      if (erreurMaj) throw erreurMaj;
      nombreEnregistre = aEnregistrer.length;
      if (aSupprimer.length) {
        const { error: erreurSuppression } = await db.from("presences").delete()
          .eq("session_id", session.id).in("student_id", aSupprimer);
        if (erreurSuppression) throw erreurSuppression;
        nombreEfface = aSupprimer.length;
      }
      const avant = Object.fromEntries(data.presences.map((x) => [x.eleveId, avantParEleve.get(x.eleveId) ?? null]));
      const apres = Object.fromEntries(data.presences.map((x) => [x.eleveId, {
        statut: x.statut, heureRetard: x.statut === "R" ? x.heureRetard : null,
        motif: x.statut === "R" ? x.motif : "",
      }]));
      await ecrireJournal({ etablissementId: acteur.etablissementId, acteur, action: "Appel enregistré",
        cible: `${session.date_appel} · ${session.periode}`, avant: { sessionId: session.id, presences: avant },
        apres: { sessionId: session.id, presences: apres } });
    }
    return { nombre: nombreEnregistre, efface: nombreEfface };
  }));

export const listerPresencesEleve = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ eleveId: id }).parse(d))
  .handler(async ({ context, data }) => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role === "parent") throw new ErreurMetier("L'accès aux présences n'est pas disponible dans l'espace Parent.");
    if (!acteur.etablissementId || !["dir", "direction", "prof", "surv"].includes(acteur.role)) return [];
    const { data: eleve, error } = await db.from("students").select("id, classe_id")
      .eq("id", data.eleveId).eq("etablissement_id", acteur.etablissementId).maybeSingle();
    if (error) throw error;
    if (!eleve) return [];
    if (acteur.role === "prof") {
      await verifierClasseActeur(acteur.userId, acteur.role, acteur.etablissementId, eleve.classe_id);
    }
    const { data: sessions, error: erreurSessions } = await db.from("sessions_appel")
      .select("id, date_appel, periode").eq("etablissement_id", acteur.etablissementId)
      .eq("classe_id", eleve.classe_id).order("date_appel", { ascending: false }).limit(60);
    if (erreurSessions) throw erreurSessions;
    const ids = (sessions ?? []).map((x: any) => x.id);
    const { data: lignes, error: erreurLignes } = ids.length
      ? await db.from("presences").select("session_id, statut, heure_retard, motif").eq("student_id", eleve.id).in("session_id", ids)
      : { data: [], error: null };
    if (erreurLignes) throw erreurLignes;
    const parSession = new Map((lignes ?? []).map((x: any) => [x.session_id, x]));
    return (sessions ?? []).flatMap((s: any) => {
      const p = parSession.get(s.id);
      return p ? [{ date: s.date_appel, periode: s.periode, statut: p.statut, heureRetard: p.heure_retard, motif: p.motif }] : [];
    });
  });

/** Présences complètes des enfants liés au parent connecté. Une session n'est montrée
 * qu'une fois qu'un statut existe pour chaque élève actif de la classe. */
export const listerPresencesPublieesParent = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<PresencePublieeParent[]> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role !== "parent" || !acteur.etablissementId) return [];
    const { data: liens, error: erreurLiens } = await db.from("student_parents")
      .select("student_id").eq("etablissement_id", acteur.etablissementId).eq("parent_user_id", acteur.userId);
    if (erreurLiens) throw erreurLiens;
    const idsEleves = [...new Set((liens ?? []).map((x: any) => x.student_id as string))];
    if (!idsEleves.length) return [];
    const { data: enfants, error: erreurEnfants } = await db.from("students")
      .select("id, nom, postnom, prenom, matricule, classe_id")
      .eq("etablissement_id", acteur.etablissementId).in("id", idsEleves).order("nom").order("prenom");
    if (erreurEnfants) throw erreurEnfants;
    const parClasse = new Map<string, any[]>();
    for (const enfant of enfants ?? []) {
      if (!enfant.classe_id) continue;
      const groupe = parClasse.get(enfant.classe_id) ?? [];
      groupe.push(enfant);
      parClasse.set(enfant.classe_id, groupe);
    }
    const sorties = new Map<string, PresencePublieeParent>();
    for (const [classeId, elevesParents] of parClasse) {
      const { data: roster, error: erreurRoster } = await db.from("students").select("id")
        .eq("etablissement_id", acteur.etablissementId).eq("classe_id", classeId).eq("archive", false);
      if (erreurRoster) throw erreurRoster;
      const rosterIds = (roster ?? []).map((x: any) => x.id as string);
      if (!rosterIds.length) continue;
      const { data: sessions, error: erreurSessions } = await db.from("sessions_appel")
        .select("id, date_appel, periode").eq("etablissement_id", acteur.etablissementId)
        .eq("classe_id", classeId).order("date_appel", { ascending: false }).limit(60);
      if (erreurSessions) throw erreurSessions;
      const idsSessions = (sessions ?? []).map((x: any) => x.id as string);
      if (!idsSessions.length) continue;
      const { data: marques, error: erreurMarques } = await db.from("presences")
        .select("session_id, student_id, statut").eq("etablissement_id", acteur.etablissementId).in("session_id", idsSessions);
      if (erreurMarques) throw erreurMarques;
      const parSession = new Map<string, Map<string, string>>();
      for (const marque of marques ?? []) {
        const ligne = parSession.get(marque.session_id) ?? new Map<string, string>();
        ligne.set(marque.student_id, marque.statut);
        parSession.set(marque.session_id, ligne);
      }
      for (const enfant of elevesParents) {
        const lignes = (sessions ?? []).flatMap((session: any) => {
          const marquesSession = parSession.get(session.id);
          if (!marquesSession || !rosterIds.every((rosterId) => marquesSession.has(rosterId))) return [];
          const statut = marquesSession.get(enfant.id);
          return statut && ["P", "R", "J", "A"].includes(statut)
            ? [{ date: session.date_appel, periode: session.periode, statut: statut as "P" | "R" | "J" | "A" }]
            : [];
        });
        sorties.set(enfant.id, {
          eleveId: enfant.id,
          nom: [enfant.nom, enfant.postnom, enfant.prenom].filter(Boolean).join(" "),
          matricule: enfant.matricule,
          lignes,
        });
      }
    }
    return (enfants ?? []).map((enfant: any) => sorties.get(enfant.id) ?? {
      eleveId: enfant.id,
      nom: [enfant.nom, enfant.postnom, enfant.prenom].filter(Boolean).join(" "),
      matricule: enfant.matricule,
      lignes: [],
    });
  });

export const listerIncidents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role === "parent") throw new ErreurMetier("L'accès aux incidents n'est pas disponible dans l'espace Parent.");
    if (!acteur.etablissementId || !["dir", "direction", "disc", "prof", "surv"].includes(acteur.role)) return [];
    let requete = db.from("incidents").select("id, student_id, date_incident, type, motif, statut, auteur_id, valide_par")
      .eq("etablissement_id", acteur.etablissementId).order("date_incident", { ascending: false }).limit(100);
    if (acteur.role === "prof") {
      const { data: affectations, error } = await db.from("matieres").select("classe_id")
        .eq("etablissement_id", acteur.etablissementId).eq("professeur_id", acteur.userId);
      if (error) throw error;
      const classes = [...new Set((affectations ?? []).map((x: any) => x.classe_id))];
      if (!classes.length) return [];
      const { data: eleves, error: erreurEleves } = await db.from("students").select("id")
        .eq("etablissement_id", acteur.etablissementId).in("classe_id", classes);
      if (erreurEleves) throw erreurEleves;
      const ids = (eleves ?? []).map((x: any) => x.id);
      if (!ids.length) return [];
      requete = requete.in("student_id", ids);
    }
    const { data, error } = await requete;
    if (error) throw error;
    return data ?? [];
  });

export const creerIncident = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ eleveId: id, date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), type: z.enum(["retard_repetitif","absence_non_justifiee","perturbation","comportement","autre"]), motif: z.string().trim().min(3).max(1000) }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (!acteur.etablissementId || !["dir", "prof", "surv"].includes(acteur.role)) throw new ErreurMetier("Vous ne pouvez pas signaler un incident.");
    const { data: eleve, error } = await db.from("students").select("id, classe_id")
      .eq("id", data.eleveId).eq("etablissement_id", acteur.etablissementId).eq("archive", false).maybeSingle();
    if (error) throw error;
    if (!eleve) throw new ErreurMetier("Élève introuvable.");
    if (acteur.role === "prof") await verifierClasseActeur(acteur.userId, acteur.role, acteur.etablissementId, eleve.classe_id);
    const { data: incident, error: erreurInsert } = await db.from("incidents").insert({
      etablissement_id: acteur.etablissementId, student_id: eleve.id, date_incident: data.date,
      type: data.type, motif: data.motif, auteur_id: acteur.userId, statut: "a_valider",
    }).select("id").single();
    if (erreurInsert) throw erreurInsert;
    await ecrireJournal({ etablissementId: acteur.etablissementId, acteur, action: "Incident signalé",
      cible: `${data.type} · ${eleve.id}`, apres: { incidentId: incident.id, statut: "a_valider" } });
    return { id: incident.id };
  }));

export const traiterIncident = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ incidentId: id, decision: z.enum(["valide", "rejete"]) }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (!acteur.etablissementId || !["dir", "disc"].includes(acteur.role)) throw new ErreurMetier("Seul le Préfet ou le Directeur de discipline peut valider un incident.");
    const { data: incident, error } = await db.from("incidents").select("id, statut, student_id, motif")
      .eq("id", data.incidentId).eq("etablissement_id", acteur.etablissementId).maybeSingle();
    if (error) throw error;
    if (!incident) throw new ErreurMetier("Incident introuvable.");
    if (incident.statut !== "a_valider") throw new ErreurMetier("Cet incident a déjà été traité.");
    const { error: erreurMaj } = await db.from("incidents").update({ statut: data.decision, valide_par: acteur.userId, valide_le: new Date().toISOString() }).eq("id", incident.id);
    if (erreurMaj) throw erreurMaj;
    await ecrireJournal({ etablissementId: acteur.etablissementId, acteur, action: data.decision === "valide" ? "Incident validé" : "Incident rejeté",
      cible: incident.student_id, avant: { statut: incident.statut }, apres: { statut: data.decision, incidentId: incident.id } });
    return {};
  }));

export const ajouterSanction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ incidentId: id, type: z.enum(["observation","avertissement","retenue","exclusion"]), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), motif: z.string().trim().max(1000).default("") }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (!acteur.etablissementId || !["dir", "disc"].includes(acteur.role)) throw new ErreurMetier("Seul le Préfet ou le Directeur de discipline peut créer une sanction.");
    const { data: incident, error } = await db.from("incidents").select("id, student_id, statut")
      .eq("id", data.incidentId).eq("etablissement_id", acteur.etablissementId).maybeSingle();
    if (error) throw error;
    if (!incident || incident.statut !== "valide") throw new ErreurMetier("Une sanction ne peut suivre qu'un incident validé.");
    const { data: sanction, error: erreurInsert } = await db.from("sanctions").insert({
      etablissement_id: acteur.etablissementId, incident_id: incident.id, student_id: incident.student_id,
      type: data.type, date_sanction: data.date, motif: data.motif, auteur_id: acteur.userId,
    }).select("id").single();
    if (erreurInsert) throw erreurInsert;
    await ecrireJournal({ etablissementId: acteur.etablissementId, acteur, action: "Sanction créée",
      cible: incident.student_id, apres: { sanctionId: sanction.id, incidentId: incident.id, type: data.type } });
    return { id: sanction.id };
  }));

export const listerSanctions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role === "parent") throw new ErreurMetier("L'accès aux sanctions n'est pas disponible dans l'espace Parent.");
    if (!acteur.etablissementId || !["dir", "direction", "disc"].includes(acteur.role)) return [];
    let requete = db.from("sanctions").select("id, incident_id, student_id, type, date_sanction, motif, created_at")
      .eq("etablissement_id", acteur.etablissementId).order("date_sanction", { ascending: false }).limit(100);
    const { data, error } = await requete;
    if (error) throw error;
    return data ?? [];
  });

export const creerJustificatif = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ eleveId: id, dateAbsence: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), texte: z.string().trim().min(3).max(1000) }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role !== "parent" || !acteur.etablissementId) throw new ErreurMetier("Seul le parent peut soumettre un justificatif.");
    const { data: lien, error } = await db.from("student_parents").select("student_id")
      .eq("student_id", data.eleveId).eq("parent_user_id", acteur.userId).eq("etablissement_id", acteur.etablissementId).maybeSingle();
    if (error) throw error;
    if (!lien) throw new ErreurMetier("Cet élève n'est pas rattaché à votre compte parent.");
    const { data: justificatif, error: erreurInsert } = await db.from("justificatifs").insert({
      etablissement_id: acteur.etablissementId, student_id: data.eleveId, parent_user_id: acteur.userId,
      date_absence: data.dateAbsence, texte: data.texte,
    }).select("id").single();
    if (erreurInsert) throw erreurInsert;
    await ecrireJournal({ etablissementId: acteur.etablissementId, acteur, action: "Justificatif soumis",
      cible: `${data.eleveId} · ${data.dateAbsence}`, apres: { justificatifId: justificatif.id } });
    return { id: justificatif.id };
  }));

export const listerJustificatifs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (!acteur.etablissementId || !["dir", "direction", "surv", "parent"].includes(acteur.role)) return [];
    let requete = db.from("justificatifs").select("id, student_id, parent_user_id, date_absence, texte, statut, reponse, created_at")
      .eq("etablissement_id", acteur.etablissementId).order("created_at", { ascending: false }).limit(100);
    if (acteur.role === "parent") requete = requete.eq("parent_user_id", acteur.userId);
    const { data, error } = await requete;
    if (error) throw error;
    return acteur.role === "parent" ? (data ?? []).map((x) => ({ ...x, reponse: "" })) : data ?? [];
  });

export const traiterJustificatif = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ justificatifId: id, decision: z.enum(["valide", "rejete"]), reponse: z.string().trim().max(500).default("") }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (!acteur.etablissementId || !["dir", "surv"].includes(acteur.role)) throw new ErreurMetier("Seul le Préfet ou le Surveillant peut traiter un justificatif.");
    const { data: justificatif, error } = await db.from("justificatifs").select("id, statut, student_id, date_absence, texte")
      .eq("id", data.justificatifId).eq("etablissement_id", acteur.etablissementId).maybeSingle();
    if (error) throw error;
    if (!justificatif) throw new ErreurMetier("Justificatif introuvable.");
    if (justificatif.statut !== "a_traiter") throw new ErreurMetier("Ce justificatif a déjà été traité.");
    let sessionId: string | null = null;
    let presenceAvant: any = null;
    if (data.decision === "valide") {
      const { data: eleve, error: erreurEleve } = await db.from("students").select("classe_id")
        .eq("id", justificatif.student_id).eq("etablissement_id", acteur.etablissementId).maybeSingle();
      if (erreurEleve) throw erreurEleve;
      if (eleve?.classe_id) {
        const { data: session, error: erreurSession } = await db.from("sessions_appel").select("id")
          .eq("etablissement_id", acteur.etablissementId).eq("classe_id", eleve.classe_id)
          .eq("date_appel", justificatif.date_absence).order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (erreurSession) throw erreurSession;
        if (session) {
          sessionId = session.id;
          const { data: existante, error: erreurExistante } = await db.from("presences")
            .select("statut, heure_retard, motif, auteur_id").eq("session_id", session.id)
            .eq("student_id", justificatif.student_id).maybeSingle();
          if (erreurExistante) throw erreurExistante;
          presenceAvant = existante;
          const { error: erreurPresence } = await db.from("presences").upsert({
            etablissement_id: acteur.etablissementId, session_id: session.id, student_id: justificatif.student_id,
            statut: "J", heure_retard: null, motif: "", auteur_id: acteur.userId,
          }, { onConflict: "session_id,student_id" });
          if (erreurPresence) throw erreurPresence;
        }
      }
    }
    const { data: modifie, error: erreurMaj } = await db.from("justificatifs").update({
      statut: data.decision, reponse: data.reponse, traite_par: acteur.userId, traite_le: new Date().toISOString(),
    }).eq("id", justificatif.id).eq("statut", "a_traiter").select("id").maybeSingle();
    if (erreurMaj || !modifie) {
      if (sessionId) {
        if (presenceAvant) {
          await db.from("presences").update({ ...presenceAvant, auteur_id: presenceAvant.auteur_id })
            .eq("session_id", sessionId).eq("student_id", justificatif.student_id);
        } else {
          await db.from("presences").delete().eq("session_id", sessionId).eq("student_id", justificatif.student_id);
        }
      }
      if (erreurMaj) throw erreurMaj;
      throw new ErreurMetier("Ce justificatif vient d'être traité par une autre personne. Actualisez la liste.");
    }
    await ecrireJournal({ etablissementId: acteur.etablissementId, acteur,
      action: data.decision === "valide" ? "Justificatif validé" : "Justificatif rejeté",
      cible: `${justificatif.student_id} · ${justificatif.date_absence}`,
      avant: { statut: justificatif.statut }, apres: { statut: data.decision, reponse: data.reponse } });
    return {};
  }));
