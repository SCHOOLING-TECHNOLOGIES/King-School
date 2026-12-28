import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { ErreurMetier, chargerActeur, executer } from "./comptes.server";
import type { Plafond } from "./offres";

export interface OffreSaas {
  id: string;
  code: string;
  audience: "school" | "parent";
  name: string;
  priceMinor: number;
  currency: string;
  billingPeriodMonths: number;
  maxEleves: number | null;
}

export interface AbonnementSaas {
  id: string;
  planName: string;
  status: "trial" | "active" | "past_due" | "cancelled" | "expired";
  currentPeriodStart: string;
  currentPeriodEnd: string;
  provider: "mock" | "flexmobile";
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
}

export type ModeAccesProduit = { mode: "gratuit" | "abonne" };

/** V2: aucun plan SaaS. Les écoles pilotes gardent l'accès sans abonnement. */
export const obtenirModeAccesProduit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ModeAccesProduit> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    return { mode: acteur.role === "parent" || !acteur.etablissementId ? "gratuit" : "abonne" };
  });

/** Ancienne API conservée sans données commerciales; le moteur de contribution est distinct. */
export const obtenirEspaceSaas = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EspaceSaas> => {
    await chargerActeur(context.supabase, context.userId);
    return { offres: [], abonnement: null, historique: [], quotas: [], abonne: false };
  });

/** Bloque explicitement toute nouvelle simulation d'abonnement SaaS. */
export const simulerSouscriptionSaas = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ planId: z.string().uuid() }).parse(d))
  .handler(({ context }) => executer(async () => {
    await chargerActeur(context.supabase, context.userId);
    throw new ErreurMetier("Les abonnements SaaS ont été supprimés. La contribution numérique sera un module distinct.");
  }));
