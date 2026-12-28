import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { chargerActeur, ErreurMetier, executer, supabaseAdmin } from "@/lib/comptes.server";
import { exigerCapacite } from "@/lib/plafonds.server";

const db = supabaseAdmin as unknown as SupabaseClient<any>;
/** V2: les frais scolaires ordinaires et leur encaissement sont hors périmètre. */
const SCHOOL_FEES_ENABLED = false;
const uuid = z.string().uuid();
const devise = z.enum(["USD", "CDF"]);
const modePaiement = z.enum(["especes", "mobile_money", "banque", "cheque", "autre"]);

function erreurFinance(error: { message?: string } | null): never {
  const message = error?.message ?? "";
  if (message.includes("FINANCE:")) throw new ErreurMetier(message.split("FINANCE:").at(-1)?.trim() ?? "Action financière refusée.");
  throw error ?? new Error("Une erreur financière est survenue.");
}

export const listerFinances = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!SCHOOL_FEES_ENABLED) return { taux: null, tauxDate: null, eleves: [] };
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role === "parent") return { taux: null, tauxDate: null, eleves: [] };
    if (!acteur.etablissementId || !["dir", "direction", "caisse"].includes(acteur.role)) {
      return { taux: null, tauxDate: null, eleves: [] };
    }
    const { data: etablissement, error: erreurEcole } = await db.from("etablissements")
      .select("taux_usd_cdf, taux_date").eq("id", acteur.etablissementId).maybeSingle();
    if (erreurEcole) throw erreurEcole;

    const requeteEleves = db.from("students")
      .select("id, matricule, nom, postnom, prenom, classe_id, archive")
      .eq("etablissement_id", acteur.etablissementId).order("nom").order("prenom");
    const { data: eleves, error: erreurEleves } = await requeteEleves;
    if (erreurEleves) throw erreurEleves;
    const lignes = eleves ?? [];
    const classeIds = [...new Set(lignes.map((x: any) => x.classe_id).filter(Boolean))];
    const eleveIds = lignes.map((x: any) => x.id);
    const [{ data: classes, error: erreurClasses }, { data: ajustements, error: erreurAjustements }] = await Promise.all([
      classeIds.length
        ? db.from("classes").select("id, niveau, section, annee_scolaire, frais_usd").eq("etablissement_id", acteur.etablissementId).in("id", classeIds)
        : Promise.resolve({ data: [], error: null }),
      eleveIds.length
        ? db.from("ajustements_frais").select("student_id, annee_scolaire, montant_usd, motif").eq("etablissement_id", acteur.etablissementId).in("student_id", eleveIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (erreurClasses) throw erreurClasses;
    if (erreurAjustements) throw erreurAjustements;
    const paiements: any[] = [];
    for (let debut = 0; eleveIds.length; debut += 1000) {
      const { data: page, error } = await db.from("paiements")
        .select("id, student_id, annee_scolaire, numero_recu, montant, devise, taux_applique, taux_date, montant_usd, mode, reference, date_paiement, motif, created_at")
        .eq("etablissement_id", acteur.etablissementId).in("student_id", eleveIds)
        .order("date_paiement", { ascending: false }).order("id").range(debut, debut + 999);
      if (error) throw error;
      paiements.push(...(page ?? []));
      if ((page ?? []).length < 1000) break;
    }
    const classeParId = new Map((classes ?? []).map((c: any) => [c.id, c]));
    const ajustementParCle = new Map((ajustements ?? []).map((a: any) => [`${a.student_id}:${a.annee_scolaire}`, a]));
    const paiementsParEleve = new Map<string, any[]>();
    for (const p of paiements ?? []) {
      const liste = paiementsParEleve.get(p.student_id) ?? [];
      liste.push(p);
      paiementsParEleve.set(p.student_id, liste);
    }
    return {
      taux: etablissement?.taux_usd_cdf == null ? null : Number(etablissement.taux_usd_cdf),
      tauxDate: etablissement?.taux_date ?? null,
      eleves: lignes.map((e: any) => {
        const classe: any = e.classe_id ? classeParId.get(e.classe_id) : null;
        const annee = classe?.annee_scolaire ?? null;
        const ajustement: any = annee ? ajustementParCle.get(`${e.id}:${annee}`) : null;
        const historique = (paiementsParEleve.get(e.id) ?? []).filter((p) => !annee || p.annee_scolaire === annee);
        const fraisUsd = ajustement ? Number(ajustement.montant_usd) : Number(classe?.frais_usd ?? 0);
        const payeUsd = Number(historique.reduce((total, p) => total + Number(p.montant_usd), 0).toFixed(2));
        return {
          id: e.id,
          matricule: e.matricule,
          nom: [e.nom, e.postnom, e.prenom].filter(Boolean).join(" "),
          classe: classe ? `${classe.niveau} ${classe.section}` : "Sans classe",
          anneeScolaire: annee,
          archive: e.archive,
          tarifClasseUsd: Number(classe?.frais_usd ?? 0),
          fraisUsd,
          fraisAjuste: Boolean(ajustement),
          motifAjustement: ajustement?.motif ?? "",
          payeUsd,
          soldeUsd: Math.max(0, Number((fraisUsd - payeUsd).toFixed(2))),
          paiements: historique,
        };
      }),
    };
  });

export const modifierTauxFinancier = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ taux: z.number().positive().max(1000000).refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-7, "Deux décimales au maximum.") }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    if (!SCHOOL_FEES_ENABLED) throw new ErreurMetier("Les frais scolaires ordinaires ne sont pas gérés par KING SCHOOL.");
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role !== "dir" || !acteur.etablissementId) throw new ErreurMetier("Seul le Préfet peut modifier le taux de son école.");
    const { error } = await db.rpc("definir_taux_usd_cdf", {
      _acteur_id: acteur.userId, _etablissement_id: acteur.etablissementId, _nouveau_taux: data.taux,
    });
    if (error) erreurFinance(error);
    return {};
  }));

export const modifierFraisEleve = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ eleveId: uuid, montantUsd: z.number().min(0).max(100000).refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-7, "Deux décimales au maximum.").nullable(), motif: z.string().trim().max(500).default("") }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    if (!SCHOOL_FEES_ENABLED) throw new ErreurMetier("Les frais scolaires ordinaires ne sont pas gérés par KING SCHOOL.");
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role !== "dir" || !acteur.etablissementId) throw new ErreurMetier("Seul le Préfet peut ajuster les frais scolaires.");
    if (data.montantUsd !== null && data.motif.length < 3) throw new ErreurMetier("Ajoutez un motif d'au moins 3 caractères.");
    const { error } = await db.rpc("definir_ajustement_frais", {
      _acteur_id: acteur.userId, _eleve_id: data.eleveId, _montant_usd: data.montantUsd, _motif: data.motif,
    });
    if (error) erreurFinance(error);
    return {};
  }));

export const enregistrerPaiement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    eleveId: uuid,
    montant: z.number().positive().max(100000000).refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-7, "Deux décimales au maximum."),
    devise,
    mode: modePaiement,
    reference: z.string().trim().max(100).default(""),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    motif: z.string().trim().min(3).max(240),
  }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    if (!SCHOOL_FEES_ENABLED) throw new ErreurMetier("Les frais scolaires ordinaires ne sont pas gérés par KING SCHOOL.");
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (!acteur.etablissementId || !["dir", "caisse"].includes(acteur.role)) {
      throw new ErreurMetier("L'enregistrement d'un paiement est réservé à la Caisse et au Préfet.");
    }
    await exigerCapacite(acteur.etablissementId, "receipts_issued");
    const { data: resultat, error } = await db.rpc("enregistrer_paiement", {
      _acteur_id: acteur.userId,
      _eleve_id: data.eleveId,
      _montant: data.montant,
      _devise: data.devise,
      _mode: data.mode,
      _reference: data.reference,
      _date: data.date,
      _motif: data.motif,
    });
    if (error) erreurFinance(error);
    const paiement = Array.isArray(resultat) ? resultat[0] : resultat;
    if (!paiement) throw new ErreurMetier("Le paiement a été enregistré, mais son reçu n'a pas pu être chargé.");
    return { paiement };
  }));
