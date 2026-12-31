import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { ErreurMetier, chargerActeur, executer } from "./comptes.server";
import type { Plafond } from "./offres";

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
/** Compatibilité historique : la consultation du catalogue est désormais côté client via l'Edge Function. */
export const obtenirEspaceSaas = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EspaceSaas> => {
    await chargerActeur(context.supabase, context.userId);
    return espaceVide();
  });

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
