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

export interface AbonnementSaasActif {
  statut: "trial" | "active" | "past_due";
  finPeriode: string;
  nomFormule: string;
  periodeMois: number;
}

export interface DerniereTentativeSaas {
  statut: "created" | "checkout_created" | "succeeded" | "failed" | "expired" | "cancelled" | "review_required";
  periodeMois: number;
  creeLe: string;
  expireLe: string | null;
}

export interface CatalogueSaasEcole {
  offres: OffreSaasCatalogue[];
  effectifActif: number;
  checkoutAvailable: boolean;
  checkoutBlocked: boolean;
  abonnementActif: AbonnementSaasActif | null;
  derniereTentative: DerniereTentativeSaas | null;
}

export function estCheckoutBloque(
  catalogue: Pick<CatalogueSaasEcole, "checkoutBlocked" | "abonnementActif" | "derniereTentative">,
  nowMs = Date.now(),
): boolean {
  if (catalogue.checkoutBlocked || catalogue.abonnementActif) return true;

  const tentative = catalogue.derniereTentative;
  if (!tentative) return false;
  if (tentative.statut === "review_required") return true;

  if (tentative.statut === "created" || tentative.statut === "checkout_created") {
    if (!tentative.expireLe) return true;
    return Date.parse(tentative.expireLe) > nowMs;
  }

  return false;
}

export type CatalogueResponse = {
  active_student_count: number;
  checkout_available?: boolean;
  checkout_blocked?: boolean;
  pricing_available?: boolean;
  current_subscription?: {
    status: "trial" | "active" | "past_due";
    current_period_end: string;
    plan_name: string;
    billing_period_months: number;
  } | null;
  last_checkout?: {
    status: DerniereTentativeSaas["statut"];
    billing_period_months: number;
    created_at: string;
    expires_at: string | null;
  } | null;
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

const STATUTS_ABONNEMENT = new Set(["trial", "active", "past_due"]);
const STATUTS_TENTATIVE = new Set([
  "created",
  "checkout_created",
  "succeeded",
  "failed",
  "expired",
  "cancelled",
  "review_required",
]);

export function lireEtatFacturation(resultat: CatalogueResponse): Pick<CatalogueSaasEcole, "abonnementActif" | "derniereTentative"> {
  let abonnementActif: AbonnementSaasActif | null = null;
  if (resultat.current_subscription) {
    const item = resultat.current_subscription;
    if (
      !STATUTS_ABONNEMENT.has(item.status) ||
      typeof item.current_period_end !== "string" ||
      Number.isNaN(Date.parse(item.current_period_end)) ||
      typeof item.plan_name !== "string" ||
      !item.plan_name.trim() ||
      ![3, 6, 12].includes(item.billing_period_months)
    ) {
      throw new Error("L’état de l’abonnement retourné par Supabase est invalide.");
    }
    abonnementActif = {
      statut: item.status,
      finPeriode: item.current_period_end,
      nomFormule: item.plan_name,
      periodeMois: item.billing_period_months,
    };
  }

  let derniereTentative: DerniereTentativeSaas | null = null;
  if (resultat.last_checkout) {
    const item = resultat.last_checkout;
    if (
      !STATUTS_TENTATIVE.has(item.status) ||
      ![3, 6, 12].includes(item.billing_period_months) ||
      typeof item.created_at !== "string" ||
      Number.isNaN(Date.parse(item.created_at)) ||
      (item.expires_at !== null &&
        (typeof item.expires_at !== "string" || Number.isNaN(Date.parse(item.expires_at))))
    ) {
      throw new Error("L’état de la dernière tentative de paiement est invalide.");
    }
    derniereTentative = {
      statut: item.status,
      periodeMois: item.billing_period_months,
      creeLe: item.created_at,
      expireLe: item.expires_at,
    };
  }

  return { abonnementActif, derniereTentative };
}

export const obtenirCatalogueSaasEcole = createClientOnlyFn(async (schoolId: string): Promise<CatalogueSaasEcole> => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(schoolId)) {
    throw new Error("Aucun établissement actif n’est sélectionné.");
  }

  const { supabase } = await import("@/integrations/supabase/client");
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session) {
    throw new Error("Connectez-vous pour consulter le catalogue de votre établissement.");
  }

  // schoolId is only a requested scope. The Edge Function validates the JWT,
  // active profile, active establishment and current dir/admin role server-side.
  const periodes = [3, 6, 12] as const;
  const reponses = await Promise.all(periodes.map(async (billingPeriodMonths) => {
    const { data, error } = await supabase.functions.invoke("saas-catalog", {
      body: {
        school_id: schoolId,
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
      return {
        effectifActif: resultat.active_student_count,
        checkoutAvailable: resultat.checkout_available === true,
        checkoutBlocked: resultat.checkout_blocked === true,
        ...lireEtatFacturation(resultat),
        offre: null,
      };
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
      checkoutAvailable: resultat.checkout_available === true,
      checkoutBlocked: resultat.checkout_blocked === true,
      ...lireEtatFacturation(resultat),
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
  const checkoutFlags = new Set(reponses.map((reponse) => reponse.checkoutAvailable));
  const billingSnapshots = new Set(reponses.map((reponse) =>
    JSON.stringify([reponse.abonnementActif, reponse.derniereTentative])
  ));
  if (effectifs.size !== 1 || checkoutFlags.size !== 1 || billingSnapshots.size !== 1) {
    throw new Error("L’effectif ou l’état du paiement a changé pendant le calcul. Actualisez les tarifs.");
  }

  return {
    offres: reponses.flatMap((reponse) => reponse.offre ? [reponse.offre] : []),
    effectifActif: reponses[0]?.effectifActif ?? 0,
    checkoutAvailable: reponses[0]?.checkoutAvailable ?? false,
    checkoutBlocked: reponses[0]?.checkoutBlocked ?? false,
    abonnementActif: reponses[0]?.abonnementActif ?? null,
    derniereTentative: reponses[0]?.derniereTentative ?? null,
  };
});

export const creerCheckoutSaasEcole = createClientOnlyFn(async (
  schoolId: string,
  billingPeriodMonths: 3 | 6 | 12,
  requestId: string,
): Promise<string> => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(schoolId) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId) ||
      ![3, 6, 12].includes(billingPeriodMonths)) {
    throw new Error("La demande de paiement est invalide.");
  }

  const { supabase } = await import("@/integrations/supabase/client");
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session) {
    throw new Error("Connectez-vous avant de préparer le paiement.");
  }

  const { data, error } = await supabase.functions.invoke("saas-checkout", {
    body: {
      school_id: schoolId,
      billing_period_months: billingPeriodMonths,
      request_id: requestId,
    },
  });
  if (error) throw new Error("Le service de paiement test n'est pas disponible.");

  const response = data as { checkout_url?: unknown } | null;
  if (typeof response?.checkout_url !== "string") {
    throw new Error("OPT Gateway n'a retourné aucune page de paiement valide.");
  }

  let url: URL;
  try { url = new URL(response.checkout_url); } catch { throw new Error("URL de paiement invalide."); }
  if (url.origin !== "https://pay.optgateway.com" || !url.pathname.startsWith("/pay/")) {
    throw new Error("La destination du paiement n'est pas reconnue.");
  }
  return url.toString();
});