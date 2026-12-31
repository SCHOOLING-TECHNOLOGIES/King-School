import { createClientOnlyFn } from "@tanstack/react-start";

export interface OffreSaasCatalogue {
  id: string;
  code: string;
  name: string;
  priceMinor: number;
  currency: string;
  billingPeriodMonths: 3 | 6 | 12;
  minEleves: number;
  maxEleves: number | null;
}

export interface CatalogueSaasEcole {
  offres: OffreSaasCatalogue[];
  effectifActif: number;
}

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

export const obtenirCatalogueSaasEcole = createClientOnlyFn(async (): Promise<CatalogueSaasEcole> => {
  const { supabase } = await import("@/integrations/supabase/client");
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session) {
    throw new Error("Connectez-vous pour consulter le catalogue de votre établissement.");
  }

  const userId = sessionData.session.user.id;
  const [{ data: roleRow, error: roleError }, { data: profile, error: profileError }] = await Promise.all([
    supabase.from("user_roles").select("role, etablissement_id").eq("user_id", userId).maybeSingle(),
    supabase.from("profiles").select("actif").eq("id", userId).maybeSingle(),
  ]);

  if (roleError || profileError) {
    throw new Error("Impossible de vérifier votre accès à l’établissement.");
  }
  if (!profile?.actif) {
    throw new Error("Votre compte est inactif.");
  }
  if (!roleRow?.etablissement_id || !["dir", "admin"].includes(roleRow.role)) {
    return { offres: [], effectifActif: 0 };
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
      throw new Error("Le catalogue des tarifs est momentanément indisponible.");
    }

    const resultat = data as CatalogueResponse | null;
    if (!resultat || !Number.isSafeInteger(resultat.active_student_count) || resultat.active_student_count < 0) {
      throw new Error("La réponse du catalogue Supabase est invalide.");
    }
    if (resultat.pricing_available === false) {
      return { effectifActif: resultat.active_student_count, offre: null };
    }
    if (!resultat.plan) {
      throw new Error("Le catalogue n’a retourné aucun plan tarifaire.");
    }

    const plan = resultat.plan;
    if (
      !plan.plan_id ||
      !plan.plan_code ||
      ![3, 6, 12].includes(plan.billing_period_months) ||
      !Number.isSafeInteger(plan.price_minor) ||
      plan.price_minor < 0
    ) {
      throw new Error("Le plan retourné par Supabase est invalide.");
    }

    return {
      effectifActif: resultat.active_student_count,
      offre: {
        id: plan.plan_id,
        code: plan.plan_code,
        name: plan.plan_name,
        priceMinor: plan.price_minor,
        currency: plan.currency,
        billingPeriodMonths: plan.billing_period_months,
        minEleves: plan.student_min,
        maxEleves: plan.student_max,
      } satisfies OffreSaasCatalogue,
    };
  }));

  const effectifs = new Set(reponses.map((reponse) => reponse.effectifActif));
  if (effectifs.size !== 1) {
    throw new Error("L’effectif a changé pendant le calcul. Actualisez les tarifs.");
  }

  return {
    offres: reponses.flatMap((reponse) => reponse.offre ? [reponse.offre] : []),
    effectifActif: reponses[0]?.effectifActif ?? 0,
  };
});