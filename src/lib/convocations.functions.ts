import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { chargerActeur, ErreurMetier, ecrireJournal, executer, supabaseAdmin } from "@/lib/comptes.server";

const db = supabaseAdmin as unknown as SupabaseClient<any>;
const uuid = z.string().uuid();

export const listerConvocations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role === "parent") throw new ErreurMetier("Les convocations ne sont pas disponibles dans l'espace Parent.");
    if (!acteur.etablissementId) return [];
    if (!["dir", "direction", "disc"].includes(acteur.role)) return [];
    let requete = db.from("convocations")
      .select("id, student_id, motif, message, date_convocation, statut, auteur_id, consultee_le, cloturee_le, cloturee_par, created_at")
      .eq("etablissement_id", acteur.etablissementId)
      .order("date_convocation", { ascending: false }).limit(300);
    const { data, error } = await requete;
    if (error) throw error;
    return data ?? [];
  });

export const creerConvocation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    eleveId: uuid,
    motif: z.string().trim().min(3).max(160),
    message: z.string().trim().min(3).max(1200),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (!acteur.etablissementId || !["dir", "disc"].includes(acteur.role)) {
      throw new ErreurMetier("La création des convocations est réservée au Préfet et au Directeur de discipline.");
    }
    const { data: eleve, error: erreurEleve } = await db.from("students")
      .select("id, archive").eq("id", data.eleveId).eq("etablissement_id", acteur.etablissementId).maybeSingle();
    if (erreurEleve) throw erreurEleve;
    if (!eleve || eleve.archive) throw new ErreurMetier("Choisissez un élève actif de votre école.");
    const { data: convocation, error } = await db.from("convocations").insert({
      etablissement_id: acteur.etablissementId,
      student_id: data.eleveId,
      motif: data.motif,
      message: data.message,
      date_convocation: data.date,
      statut: "nouvelle",
      auteur_id: acteur.userId,
    }).select("id").single();
    if (error) throw error;
    await ecrireJournal({ etablissementId: acteur.etablissementId, acteur, action: "Convocation créée",
      cible: data.eleveId, apres: { convocationId: convocation.id, date: data.date, motif: data.motif } });
    return { id: convocation.id };
  }));

export const consulterConvocation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ convocationId: uuid }).parse(d))
  .handler(({ context }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role === "parent") {
      throw new ErreurMetier("Les convocations ne sont pas disponibles dans l'espace Parent.");
    }
    throw new ErreurMetier("Cette action n'est pas disponible.");
  }));

export const cloturerConvocation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ convocationId: uuid }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (!acteur.etablissementId || !["dir", "disc"].includes(acteur.role)) {
      throw new ErreurMetier("Seul le Préfet ou le Directeur de discipline peut clôturer une convocation.");
    }
    const { data: convocation, error } = await db.from("convocations")
      .select("id, student_id, statut").eq("id", data.convocationId)
      .eq("etablissement_id", acteur.etablissementId).maybeSingle();
    if (error) throw error;
    if (!convocation) throw new ErreurMetier("Convocation introuvable.");
    if (convocation.statut === "cloturee") throw new ErreurMetier("Cette convocation est déjà clôturée.");
    const maintenant = new Date().toISOString();
    const { error: erreurMaj } = await db.from("convocations").update({
      statut: "cloturee", cloturee_le: maintenant, cloturee_par: acteur.userId,
    }).eq("id", convocation.id).neq("statut", "cloturee");
    if (erreurMaj) throw erreurMaj;
    await ecrireJournal({ etablissementId: acteur.etablissementId, acteur, action: "Convocation clôturée",
      cible: convocation.student_id, avant: { statut: convocation.statut }, apres: { convocationId: convocation.id, statut: "cloturee" } });
    return {};
  }));
