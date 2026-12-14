import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

import { ErreurMetier, chargerActeur, executer } from "./comptes.server";
import { FlexPayMock } from "./paiements-provider.server";

export interface OffreSaas {
  id: string;
  code: string;
  audience: "school" | "parent";
  name: string;
  priceMinor: number;
  currency: string;
  billingPeriodMonths: number;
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
}

export interface EspaceSaas {
  offres: OffreSaas[];
  abonnement: AbonnementSaas | null;
  historique: HistoriqueSaas[];
  quotas: { code: string; used: number; limit: number | null }[];
}

export type ModeAccesProduit = { mode: "gratuit" | "abonne" };

/** Mode établi côté serveur. Une simulation ou un essai ne donne jamais le statut abonné. */
export const obtenirModeAccesProduit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ModeAccesProduit> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    let requete = supabaseAdmin.from("ks3_subscriptions")
      .select("id, status, current_period_end, provider")
      .order("created_at", { ascending: false })
      .limit(1);
    if (acteur.role === "parent") {
      requete = requete.eq("parent_user_id", acteur.userId);
    } else if (acteur.etablissementId) {
      requete = requete.eq("school_id", acteur.etablissementId);
    } else {
      return { mode: "gratuit" };
    }
    const { data: abonnement, error } = await requete.maybeSingle();
    if (error) throw error;
    if (!abonnement || abonnement.status !== "active" || abonnement.provider !== "flexmobile" ||
      new Date(abonnement.current_period_end).getTime() <= Date.now()) {
      return { mode: "gratuit" };
    }
    const { data: paiement, error: erreurPaiement } = await supabaseAdmin
      .from("ks3_flexmobile_transactions")
      .select("id")
      .eq("subscription_id", abonnement.id)
      .eq("provider", "flexmobile")
      .eq("status", "succeeded")
      .eq("signature_verified", true)
      .limit(1)
      .maybeSingle();
    if (erreurPaiement) throw erreurPaiement;
    return { mode: paiement ? "abonne" : "gratuit" };
  });

export const obtenirEspaceSaas = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EspaceSaas> => {
    const { supabase, userId } = context;
    const acteur = await chargerActeur(supabase, userId);

    if (acteur.role !== "dir") {
      return { offres: [], abonnement: null, historique: [], quotas: [] };
    }

    const audience = "school";
    const [{ data: plans, error: erreurPlans }, { data: subscriptions, error: erreurSubscriptions }] =
      await Promise.all([
        supabase
          .from("ks3_subscription_plans")
          .select("id, code, audience, name, price_minor, currency, billing_period_months")
          .eq("audience", audience)
          .eq("active", true)
          .order("price_minor"),
        supabase
          .from("ks3_subscriptions")
          .select("id, status, current_period_start, current_period_end, provider, plan_id")
          .order("created_at", { ascending: false })
          .limit(1),
      ]);
    if (erreurPlans) throw erreurPlans;
    if (erreurSubscriptions) throw erreurSubscriptions;

    const planIds = (subscriptions ?? []).map((s) => s.plan_id);
    const planNames = planIds.length
      ? await supabase.from("ks3_subscription_plans").select("id, name").in("id", planIds)
      : { data: [], error: null };
    if (planNames.error) throw planNames.error;
    const names = new Map((planNames.data ?? []).map((p) => [p.id, p.name]));

    const abonnement = subscriptions?.[0]
      ? {
          id: subscriptions[0].id,
          planName: names.get(subscriptions[0].plan_id) ?? "Offre",
          status: subscriptions[0].status,
          currentPeriodStart: subscriptions[0].current_period_start,
          currentPeriodEnd: subscriptions[0].current_period_end,
          provider: subscriptions[0].provider,
        }
      : null;

    const [{ data: definitions, error: erreurDefinitions }, { data: usage, error: erreurUsage }] =
      await Promise.all([
        supabase
          .from("ks3_quota_definitions")
          .select("id, code, free_limit")
          .eq("audience", audience)
          .eq("active", true)
          .order("code"),
        supabase
          .from("ks3_quota_usage")
          .select("quota_id, used")
          .order("period_start", { ascending: false })
          .limit(100),
      ]);
    if (erreurDefinitions) throw erreurDefinitions;
    if (erreurUsage) throw erreurUsage;
    const usedByQuota = new Map<string, number>();
    for (const row of usage ?? []) {
      usedByQuota.set(row.quota_id, (usedByQuota.get(row.quota_id) ?? 0) + row.used);
    }

    let transactions: {
      data: { id: string; status: HistoriqueSaas["status"]; amount_minor: number; currency: string; created_at: string }[] | null;
      error: { message: string } | null;
    } = { data: [], error: null };
    if (abonnement) {
      transactions = await supabase
        .from("ks3_flexmobile_transactions")
        .select("id, status, amount_minor, currency, created_at")
        .eq("subscription_id", abonnement.id)
        .order("created_at", { ascending: false })
        .limit(50);
    }
    if (transactions.error) throw transactions.error;

    return {
      offres: (plans ?? []).map((p) => ({
        id: p.id,
        code: p.code,
        audience: p.audience,
        name: p.name,
        priceMinor: p.price_minor,
        currency: p.currency,
        billingPeriodMonths: p.billing_period_months,
      })),
      abonnement,
      historique: (transactions.data ?? []).map((t) => ({
        id: t.id,
        status: t.status,
        amountMinor: t.amount_minor,
        currency: t.currency,
        createdAt: t.created_at,
      })),
      quotas: (definitions ?? []).map((d) => ({
        code: d.code,
        used: usedByQuota.get(d.id) ?? 0,
        limit: d.free_limit,
      })),
    };
  });

export const simulerSouscriptionSaas = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ planId: z.string().uuid() }).parse(d))
  .handler(({ context, data }) =>
    executer(async () => {
      const acteur = await chargerActeur(context.supabase, context.userId);
      if (acteur.role !== "dir") {
        throw new ErreurMetier("Seul le Préfet peut gérer l'abonnement de l'école.");
      }
      if (acteur.role === "dir" && !acteur.etablissementId) {
        throw new ErreurMetier("Aucun établissement n'est associé à ce compte.");
      }

      const { data: plan, error } = await supabaseAdmin
        .from("ks3_subscription_plans")
        .select("id, audience, price_minor, currency, billing_period_months")
        .eq("id", data.planId)
        .eq("active", true)
        .maybeSingle();
      if (error) throw error;
      if (!plan) throw new ErreurMetier("Cette offre est indisponible.");
      if (plan.audience !== "school") {
        throw new ErreurMetier("Cette offre ne correspond pas à votre profil.");
      }

      const now = new Date();
      const end = new Date(now);
      end.setUTCMonth(end.getUTCMonth() + plan.billing_period_months);
      const owner = { school_id: acteur.etablissementId, school_subscriber_user_id: context.userId, parent_user_id: null };

      const { data: subscription, error: erreurSubscription } = await supabaseAdmin
        .from("ks3_subscriptions")
        .insert({
          ...owner,
          plan_id: plan.id,
          status: "trial",
          current_period_start: now.toISOString(),
          current_period_end: end.toISOString(),
          provider: "mock",
        })
        .select("id")
        .single();
      if (erreurSubscription) throw erreurSubscription;

      const checkout = await new FlexPayMock().createCheckout({
        produit: { type: "abonnement_etablissement", abonnementId: subscription.id },
        montantUnitesMineures: plan.price_minor,
        devise: plan.currency as "USD" | "CDF",
      });

      const { error: erreurTransaction } = await supabaseAdmin
        .from("ks3_flexmobile_transactions")
        .insert({
          subscription_id: subscription.id,
          provider: "mock",
          idempotency_key: checkout.reference,
          amount_minor: plan.price_minor,
          currency: plan.currency,
          status: "pending",
          signature_verified: false,
        });
      if (erreurTransaction) throw erreurTransaction;

      return {
        message: "Simulation enregistrée. Aucun paiement réel ni activation d'abonnement.",
        reference: checkout.reference,
      };
    }),
  );
