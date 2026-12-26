import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

import { ErreurMetier, chargerActeur, ecrireJournal, etablissementAbonne, executer } from "./comptes.server";
import type { Plafond } from "./offres";
import { FlexPayMock } from "./paiements-provider.server";
import { lirePlafonds } from "./plafonds.server";

// Table absente des types générés.
const db = supabaseAdmin as unknown as SupabaseClient<any>;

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
  /** Abonnement payé et en cours, établi côté serveur. */
  abonne: boolean;
}

export type ModeAccesProduit = { mode: "gratuit" | "abonne" };

/** Mode établi côté serveur. Une simulation ou un essai ne donne jamais le statut abonné. */
export const obtenirModeAccesProduit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ModeAccesProduit> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role === "parent" || !acteur.etablissementId) return { mode: "gratuit" };
    return { mode: (await etablissementAbonne(acteur.etablissementId)) ? "abonne" : "gratuit" };
  });

export const obtenirEspaceSaas = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EspaceSaas> => {
    const { supabase, userId } = context;
    const acteur = await chargerActeur(supabase, userId);

    if (acteur.role !== "dir" || !acteur.etablissementId) {
      return { offres: [], abonnement: null, historique: [], quotas: [], abonne: false };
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

    const etablissementId = acteur.etablissementId;
    const offresIds = (plans ?? []).map((p) => p.id);
    const [quotas, abonne, { data: limites, error: erreurLimites }] = await Promise.all([
      lirePlafonds(etablissementId),
      etablissementAbonne(etablissementId),
      offresIds.length
        ? db.from("ks3_subscription_plan_quotas").select("plan_id, limit_count, quota_id").in("plan_id", offresIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (erreurLimites) throw erreurLimites;
    const { data: quotaEleves, error: erreurQuota } = await db.from("ks3_quota_definitions")
      .select("id").eq("audience", "school").eq("code", "eleves_actifs").maybeSingle();
    if (erreurQuota) throw erreurQuota;
    const maxEleves = new Map((limites ?? []).filter((x) => x.quota_id === quotaEleves?.id)
      .map((x) => [x.plan_id as string, x.limit_count as number | null]));

    let transactions: {
      data: { id: string; provider: string; status: HistoriqueSaas["status"]; amount_minor: number; currency: string; created_at: string }[] | null;
      error: { message: string } | null;
    } = { data: [], error: null };
    // Tous les abonnements de l'école : un renouvellement ne masque pas les paiements précédents.
    const { data: tous, error: erreurTous } = await supabase
      .from("ks3_subscriptions").select("id").eq("school_id", etablissementId);
    if (erreurTous) throw erreurTous;
    if (tous.length) {
      transactions = await supabase
        .from("ks3_flexmobile_transactions")
        .select("id, provider, status, amount_minor, currency, created_at")
        .in("subscription_id", tous.map((x) => x.id))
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
        maxEleves: maxEleves.get(p.id) ?? null,
      })),
      abonnement,
      historique: (transactions.data ?? []).map((t) => ({
        id: t.id,
        status: t.status,
        amountMinor: t.amount_minor,
        currency: t.currency,
        createdAt: t.created_at,
        simulation: t.provider === "mock",
      })),
      quotas,
      abonne,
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
      const etablissementId = acteur.etablissementId;
      if (!etablissementId) throw new ErreurMetier("Aucun établissement n'est associé à ce compte.");

      const { data: plan, error } = await supabaseAdmin
        .from("ks3_subscription_plans")
        .select("id, name, audience, price_minor, currency, billing_period_months")
        .eq("id", data.planId)
        .eq("active", true)
        .maybeSingle();
      if (error) throw error;
      if (!plan) throw new ErreurMetier("Cette offre est indisponible.");
      if (plan.audience !== "school") {
        throw new ErreurMetier("Cette offre ne correspond pas à votre profil.");
      }

      if (await etablissementAbonne(etablissementId)) {
        throw new ErreurMetier("L'école a déjà un abonnement en cours.");
      }
      // Une nouvelle simulation remplace la précédente ; un abonnement réel n'est jamais touché.
      const { error: erreurAnciennes } = await supabaseAdmin.from("ks3_subscriptions").update({ status: "cancelled" })
        .eq("school_id", etablissementId).eq("provider", "mock").eq("status", "trial");
      if (erreurAnciennes) throw erreurAnciennes;
      // Un abonnement réel arrivé à échéance libère la place ; ses données restent en base.
      const { error: erreurEchues } = await supabaseAdmin.from("ks3_subscriptions").update({ status: "expired" })
        .eq("school_id", etablissementId).eq("status", "active").lte("current_period_end", new Date().toISOString());
      if (erreurEchues) throw erreurEchues;

      const now = new Date();
      const end = new Date(now);
      end.setUTCMonth(end.getUTCMonth() + plan.billing_period_months);
      const owner = { school_id: etablissementId, school_subscriber_user_id: context.userId, parent_user_id: null };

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

      await ecrireJournal({ etablissementId, acteur, action: "Souscription simulée", cible: plan.name,
        apres: { reference: checkout.reference, montant: plan.price_minor, devise: plan.currency } });
      return {
        message: "Simulation enregistrée. Rien n'a été débité et l'abonnement n'est pas activé.",
        reference: checkout.reference,
      };
    }),
  );
