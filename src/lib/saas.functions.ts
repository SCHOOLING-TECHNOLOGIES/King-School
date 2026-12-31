import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { ErreurMetier, chargerActeur, executer } from "./comptes.server";
import type { Plafond } from "./offres";
import { supabase } from "@/integrations/supabase/client";

export interface OffreSaas {
  id: string;
  code: string;
  audience: "school";
  name: string;
  priceMinor: number;
  currency: string;
  billingPeriodMonths: 3 | 6 | 12;
  minEleves: number;
  maxEleves: number | null;
}

export interface AbonnementSaas {
  id: string;
  planName: string;
  status: "trial" | "active" | "past_due" | "cancelled" | "expired";
  currentPeriodStart: string;
  currentPeriodEnd: string;
  provider: "mock" | "flexmobile" | "opt_gateway";
}

export interface HistoriqueSaas {
  id: string;
  status: "pending" | "succeeded" | "failed" | "refunded";
  amountMinor: number;
  currency: string;
  createdAt: string;
  simulation: boolean;
}

export interface EspaceSaas {
  offres: OffreSaas[];
  abonnement: AbonnementSaas | null;
  historique: HistoriqueSaas[];
  quotas: Plafond[];
  abonne: boolean;
  effectifActif: number | null;
}

export type ModeAccesProduit = { mode: "gratuit" | "abonne" };

type CatalogueResponse = {
  active_student_count: number;
  pricing_available?: boolean;
  plan?: {
    plan_id: string;
    plan_code: string;
    plan_name: string;
    price_minor: number;
    currency: string;
    billing_period_months: 3 | 6 | 12;
    student_min: number;
    student_max: number | null;
  };
};

const espaceVide = (): EspaceSaas => ({
  offres: [],
  abonnement: null,
  historique: [],
  quotas: [],
  abonne: false,
  effectifActif: null,
});

/** Le mode d'accès aux fonctions scolaires n'est pas conditionné au paiement SaaS. */
export const obtenirModeAccesProduit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ModeAccesProduit> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    return { mode: acteur.role === "parent" || !acteur.etablissementId ? "gratuit" : "abonne" };
  });

/** Lit les trois périodicités du catalogue en laissant Supabase compter l'effectif côté serveur. */
export async function obtenirEspaceSaas(): Promise<EspaceSaas> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session) {
    throw new ErreurMetier("Connectez-vous pour consulter le catalogue de votre établissement.");
  }

  const userId = sessionData.session.user.id;
  const [{ data: roleRow, error: roleError }, { data: profile, error: profileError }] = await Promise.all([
    supabase.from("user_roles").select("role, etablissement_id").eq("user_id", userId).maybeSingle(),
    supabase.from("profiles").select("actif").eq("id", userId).maybeSingle(),
  ]);
  if (roleError || profileError) {
    throw new ErreurMetier("Impossible de vérifier votre accès à l'établissement.");
  }
  if (!profile?.actif) {
    throw new ErreurMetier("Votre compte est inactif.");
  }
  if (!roleRow?.etablissement_id || !["dir", "admin"].includes(roleRow.role)) {
    return espaceVide();
  }

  const periodes = [3, 6, 12] as const;
  const reponses = await Promise.all(periodes.map(async (billingPeriodMonths) => {
    const { data, error } = await supabase.functions.invoke("saas-catalog", {
      body: {
        school_id: roleRow.etablissement_id,
        billing_period_months: billingPeriodMonths,
      },
    });
    if (error) {
      console.error("[SaaS] Impossible de lire le catalogue Supabase.", error);
      throw new ErreurMetier("Le catalogue des tarifs est momentanément indisponible.");
    }

    const resultat = data as CatalogueResponse | null;
    if (!resultat || !Number.isSafeInteger(resultat.active_student_count) || resultat.active_student_count < 0) {
      throw new ErreurMetier("La réponse du catalogue Supabase est invalide.");
    }
    if (resultat.pricing_available === false) {
      return { effectifActif: resultat.active_student_count, offre: null };
    }
    if (!resultat.plan) {
      throw new ErreurMetier("Le catalogue n'a retourné aucun plan tarifaire.");
    }

    const plan = resultat.plan;
    if (
      !plan.plan_id ||
      !plan.plan_code ||
      ![3, 6, 12].includes(plan.billing_period_months) ||
      !Number.isSafeInteger(plan.price_minor) ||
      plan.price_minor < 0
    ) {
      throw new ErreurMetier("Le plan retourné par Supabase est invalide.");
    }

    return {
      effectifActif: resultat.active_student_count,
      offre: {
        id: plan.plan_id,
        code: plan.plan_code,
        audience: "school" as const,
        name: plan.plan_name,
        priceMinor: plan.price_minor,
        currency: plan.currency,
        billingPeriodMonths: plan.billing_period_months,
        minEleves: plan.student_min,
        maxEleves: plan.student_max,
      } satisfies OffreSaas,
    };
  }));

  const effectifs = new Set(reponses.map((r) => r.effectifActif));
  if (effectifs.size !== 1) {
    throw new ErreurMetier("L'effectif a changé pendant le calcul. Actualisez les tarifs.");
  }

  return {
    offres: reponses.flatMap((r) => r.offre ? [r.offre] : []),
    abonnement: null,
    historique: [],
    quotas: [],
    abonne: false,
    effectifActif: reponses[0]?.effectifActif ?? 0,
  };
}

/** Le catalogue est consultable, mais le checkout reste fermé tant que OPT Gateway n'est pas prêt. */
export const simulerSouscriptionSaas = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ planId: z.string().uuid() }).parse(d))
  .handler(({ context }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (!acteur.etablissementId || !["dir", "admin"].includes(acteur.role)) {
      throw new ErreurMetier("Seul le Préfet ou le Directeur administratif peut préparer l'abonnement de l'école.");
    }
    throw new ErreurMetier("Le paiement en ligne n'est pas encore ouvert. Aucune souscription ni aucun paiement n'a été créé.");
  }));
