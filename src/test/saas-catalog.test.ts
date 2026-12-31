import { describe, expect, it } from "vitest";

import { estCheckoutBloque, lireEtatFacturation, type CatalogueResponse, type CatalogueSaasEcole } from "@/lib/saas-catalog";

describe("état de facturation SaaS", () => {
  it("mappe l'abonnement actif et la dernière tentative en revue", () => {
    const source: CatalogueResponse = {
      active_student_count: 720,
      current_subscription: {
        status: "active",
        current_period_end: "2027-03-31T23:59:59.000Z",
        plan_name: "Pro — Trimestre",
        billing_period_months: 3,
      },
      last_checkout: {
        status: "review_required",
        billing_period_months: 3,
        created_at: "2026-12-31T10:00:00.000Z",
        expires_at: "2026-12-31T11:00:00.000Z",
      },
    };

    expect(lireEtatFacturation(source)).toEqual({
      abonnementActif: {
        statut: "active",
        finPeriode: "2027-03-31T23:59:59.000Z",
        nomFormule: "Pro — Trimestre",
        periodeMois: 3,
      },
      derniereTentative: {
        statut: "review_required",
        periodeMois: 3,
        creeLe: "2026-12-31T10:00:00.000Z",
        expireLe: "2026-12-31T11:00:00.000Z",
      },
    });
  });

  it("retourne null lorsque l'école n'a ni abonnement ni tentative", () => {
    expect(lireEtatFacturation({ active_student_count: 0 })).toEqual({
      abonnementActif: null,
      derniereTentative: null,
    });
  });

  it("rejette un statut d'abonnement inconnu", () => {
    const source = {
      active_student_count: 1,
      current_subscription: {
        status: "succeeded",
        current_period_end: "2027-03-31T23:59:59.000Z",
        plan_name: "Pro",
        billing_period_months: 3,
      },
    } as unknown as CatalogueResponse;

    expect(() => lireEtatFacturation(source)).toThrow(
      "L’état de l’abonnement retourné par Supabase est invalide.",
    );
  });

  it("rejette une date d'expiration de paiement invalide", () => {
    const source = {
      active_student_count: 1,
      last_checkout: {
        status: "checkout_created",
        billing_period_months: 3,
        created_at: "not-a-date",
        expires_at: "also-not-a-date",
      },
    } as unknown as CatalogueResponse;

    expect(() => lireEtatFacturation(source)).toThrow(
      "L’état de la dernière tentative de paiement est invalide.",
    );
  });
});

describe("blocage du checkout de l'établissement", () => {
  const empty: CatalogueSaasEcole = {
    offres: [],
    effectifActif: 700,
    checkoutAvailable: true,
    checkoutBlocked: false,
    abonnementActif: null,
    derniereTentative: null,
  };

  it("bloque le checkout lorsqu'un abonnement existe", () => {
    expect(estCheckoutBloque({
      ...empty,
      abonnementActif: {
        statut: "active",
        finPeriode: "2027-03-31T23:59:59.000Z",
        nomFormule: "Pro — Trimestre",
        periodeMois: 3,
      },
    }, Date.parse("2027-01-01T00:00:00Z"))).toBe(true);
  });

  it("bloque une demande ouverte avant son expiration", () => {
    expect(estCheckoutBloque({
      ...empty,
      derniereTentative: {
        statut: "checkout_created",
        periodeMois: 3,
        creeLe: "2026-12-31T10:00:00.000Z",
        expireLe: "2026-12-31T11:00:00.000Z",
      },
    }, Date.parse("2026-12-31T10:30:00Z"))).toBe(true);
  });

  it("bloque une demande ouverte sans date d'expiration connue", () => {
    expect(estCheckoutBloque({
      ...empty,
      derniereTentative: {
        statut: "created",
        periodeMois: 3,
        creeLe: "2026-12-31T10:00:00.000Z",
        expireLe: null,
      },
    }, Date.parse("2026-12-31T10:30:00Z"))).toBe(true);
  });

  it("bloque une demande en revue manuelle même après expiration", () => {
    expect(estCheckoutBloque({
      ...empty,
      derniereTentative: {
        statut: "review_required",
        periodeMois: 3,
        creeLe: "2026-12-31T10:00:00.000Z",
        expireLe: "2026-12-31T10:01:00.000Z",
      },
    }, Date.parse("2026-12-31T12:00:00Z"))).toBe(true);
  });

  it("libère le checkout après une tentative échouée, annulée ou expirée", () => {
    for (const statut of ["failed", "cancelled", "expired", "succeeded"] as const) {
      expect(estCheckoutBloque({
        ...empty,
        derniereTentative: {
          statut,
          periodeMois: 3,
          creeLe: "2026-12-31T10:00:00.000Z",
          expireLe: "2026-12-31T11:00:00.000Z",
        },
      })).toBe(false);
    }
  });

  it("respecte le verrou global calculé côté serveur même sans détails de paiement", () => {
    expect(estCheckoutBloque({ ...empty, checkoutBlocked: true })).toBe(true);
  });
});
