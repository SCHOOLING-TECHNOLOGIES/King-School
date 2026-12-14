import { describe, expect, it } from "vitest";

import { FlexPayMock } from "@/lib/paiements-provider.server";

describe("simulation FlexPay des abonnements", () => {
  const provider = new FlexPayMock();

  it.each(["abonnement_etablissement", "abonnement_parent"] as const)(
    "simule un checkout pour %s sans créer d'URL ni appeler un réseau",
    async (type) => {
      const resultat = await provider.createCheckout({
        produit: { type, abonnementId: "sub-123" },
        montantUnitesMineures: 2500,
        devise: "USD",
      });

      expect(resultat).toMatchObject({
        mode: "simulation",
        fournisseur: "flexpay",
        statut: "simule",
        montantUnitesMineures: 2500,
        devise: "USD",
      });
      expect(resultat.reference).toMatch(/^SIM-FLEXPAY-/);
      expect("urlPaiement" in resultat).toBe(false);
    },
  );

  it("refuse les montants invalides", async () => {
    await expect(
      provider.createCheckout({
        produit: { type: "abonnement_parent", abonnementId: "sub-123" },
        montantUnitesMineures: 0,
        devise: "USD",
      }),
    ).rejects.toThrow("Le montant doit être un entier positif en unités mineures.");
  });
});
