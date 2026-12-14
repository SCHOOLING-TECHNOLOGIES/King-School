import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { chargerActeur, ErreurMetier, ecrireJournal, executer, supabaseAdmin } from "@/lib/comptes.server";

const db = supabaseAdmin as unknown as SupabaseClient<any>;
const uuid = z.string().uuid();
const heure = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable();

export const listerHoraires = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (!acteur.etablissementId || !["dir", "direction", "disc", "prof", "surv"].includes(acteur.role)) return [];
    let classeIds: string[] | null = null;
    if (acteur.role === "prof") {
      const { data, error } = await db.from("matieres").select("classe_id")
        .eq("etablissement_id", acteur.etablissementId).eq("professeur_id", acteur.userId);
      if (error) throw error;
      classeIds = [...new Set((data ?? []).map((x: any) => x.classe_id))];
    } else if (acteur.role === "parent") {
      const { data: liens, error } = await db.from("student_parents").select("student_id")
        .eq("etablissement_id", acteur.etablissementId).eq("parent_user_id", acteur.userId);
      if (error) throw error;
      const ids = [...new Set((liens ?? []).map((x: any) => x.student_id))];
      if (!ids.length) return [];
      const { data: eleves, error: erreurEleves } = await db.from("students").select("classe_id")
        .eq("etablissement_id", acteur.etablissementId).in("id", ids);
      if (erreurEleves) throw erreurEleves;
      classeIds = [...new Set((eleves ?? []).map((x: any) => x.classe_id).filter(Boolean))];
    }
    if (classeIds && !classeIds.length) return [];
    let requete = db.from("horaires_cours")
      .select("id, classe_id, matiere_id, professeur_id, jour, periode, heure_debut, heure_fin")
      .eq("etablissement_id", acteur.etablissementId).order("jour").order("periode");
    if (classeIds) requete = requete.in("classe_id", classeIds);
    if (acteur.role === "prof") requete = requete.eq("professeur_id", acteur.userId);
    const { data: lignes, error } = await requete.limit(1500);
    if (error) throw error;
    const entries = lignes ?? [];
    if (!entries.length) return [];
    const classIds = [...new Set(entries.map((x: any) => x.classe_id))];
    const subjectIds = [...new Set(entries.map((x: any) => x.matiere_id))];
    const teacherIds = [...new Set(entries.map((x: any) => x.professeur_id).filter(Boolean))];
    const [{ data: classes, error: erreurClasses }, { data: matieres, error: erreurMatieres }, { data: profs, error: erreurProfs }] = await Promise.all([
      db.from("classes").select("id, niveau, section, annee_scolaire").eq("etablissement_id", acteur.etablissementId).in("id", classIds),
      db.from("matieres").select("id, nom").eq("etablissement_id", acteur.etablissementId).in("id", subjectIds),
      teacherIds.length ? db.from("profiles").select("id, nom").in("id", teacherIds) : Promise.resolve({ data: [], error: null }),
    ]);
    if (erreurClasses) throw erreurClasses;
    if (erreurMatieres) throw erreurMatieres;
    if (erreurProfs) throw erreurProfs;
    const classeMap = new Map((classes ?? []).map((x: any) => [x.id, x]));
    const matiereMap = new Map((matieres ?? []).map((x: any) => [x.id, x]));
    const profMap = new Map((profs ?? []).map((x: any) => [x.id, x.nom]));
    return entries.map((x: any) => ({
      id: x.id, classeId: x.classe_id, classe: classeMap.get(x.classe_id), matiereId: x.matiere_id,
      matiere: matiereMap.get(x.matiere_id)?.nom ?? "Matière", professeur: profMap.get(x.professeur_id) ?? null,
      professeurId: x.professeur_id, jour: Number(x.jour), periode: Number(x.periode),
      heureDebut: x.heure_debut?.slice(0, 5) ?? null, heureFin: x.heure_fin?.slice(0, 5) ?? null,
    }));
  });

export const definirHoraire = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    classeId: uuid, matiereId: uuid, jour: z.number().int().min(1).max(7), periode: z.number().int().positive().max(24),
    heureDebut: heure, heureFin: heure,
  }).refine((x) => (x.heureDebut === null) === (x.heureFin === null), { message: "Renseignez les deux heures ou laissez-les vides." })
    .refine((x) => !x.heureDebut || !x.heureFin || x.heureFin > x.heureDebut, { message: "L'heure de fin doit suivre l'heure de début." }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role !== "dir" || !acteur.etablissementId) throw new ErreurMetier("Seul le Préfet peut modifier les horaires.");
    const { data: matiere, error: erreurMatiere } = await db.from("matieres").select("id, professeur_id")
      .eq("id", data.matiereId).eq("classe_id", data.classeId).eq("etablissement_id", acteur.etablissementId).maybeSingle();
    if (erreurMatiere) throw erreurMatiere;
    if (!matiere) throw new ErreurMetier("Cette matière n'appartient pas à la classe choisie.");
    const { data: avant, error: erreurAvant } = await db.from("horaires_cours")
      .select("id, matiere_id, professeur_id, jour, periode, heure_debut, heure_fin")
      .eq("etablissement_id", acteur.etablissementId).eq("classe_id", data.classeId)
      .eq("jour", data.jour).eq("periode", data.periode).maybeSingle();
    if (erreurAvant) throw erreurAvant;
    const { data: horaire, error } = await db.from("horaires_cours").upsert({
      etablissement_id: acteur.etablissementId, classe_id: data.classeId, matiere_id: data.matiereId,
      professeur_id: matiere.professeur_id, jour: data.jour, periode: data.periode,
      heure_debut: data.heureDebut, heure_fin: data.heureFin,
    }, { onConflict: "classe_id,jour,periode" }).select("id").single();
    if (error?.code === "23505") throw new ErreurMetier("Ce professeur a déjà cours sur cette période.");
    if (error) throw error;
    await ecrireJournal({ etablissementId: acteur.etablissementId, acteur,
      action: avant ? "Horaire modifié" : "Horaire créé", cible: data.classeId,
      ...(avant ? { avant: { jour: avant.jour, periode: avant.periode, matiereId: avant.matiere_id } } : {}),
      apres: { horaireId: horaire.id, jour: data.jour, periode: data.periode, matiereId: data.matiereId } });
    return { id: horaire.id };
  }));

export const supprimerHoraire = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ horaireId: uuid }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role !== "dir" || !acteur.etablissementId) throw new ErreurMetier("Seul le Préfet peut supprimer un horaire.");
    const { data: horaire, error } = await db.from("horaires_cours")
      .select("id, classe_id, jour, periode, matiere_id").eq("id", data.horaireId)
      .eq("etablissement_id", acteur.etablissementId).maybeSingle();
    if (error) throw error;
    if (!horaire) throw new ErreurMetier("Horaire introuvable.");
    const { error: erreurSuppression } = await db.from("horaires_cours").delete().eq("id", horaire.id);
    if (erreurSuppression) throw erreurSuppression;
    await ecrireJournal({ etablissementId: acteur.etablissementId, acteur, action: "Horaire supprimé",
      cible: horaire.classe_id, avant: { horaireId: horaire.id, jour: horaire.jour, periode: horaire.periode, matiereId: horaire.matiere_id } });
    return {};
  }));
