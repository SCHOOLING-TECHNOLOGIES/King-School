export type ProduitAbonnement =
  | { type: "abonnement_etablissement"; abonnementId: string }
  | { type: "abonnement_parent"; abonnementId: string };

export interface DemandePaiement {
  produit: ProduitAbonnement;
  montantUnitesMineures: number;
  devise: "USD" | "CDF";
}

export type ResultatCheckout =
  | {
      mode: "simulation";
      fournisseur: "flexpay";
      statut: "simule";
      reference: string;
      montantUnitesMineures: number;
      devise: "USD" | "CDF";
    }
  | {
      mode: "reel";
      fournisseur: "flexpay";
      statut: "en_attente";
      reference: string;
      urlPaiement: string;
      montantUnitesMineures: number;
      devise: "USD" | "CDF";
    };

export interface PaymentProvider {
  createCheckout(demande: DemandePaiement): Promise<ResultatCheckout>;
}

export class FlexPayMock implements PaymentProvider {
  async createCheckout(demande: DemandePaiement): Promise<ResultatCheckout> {
    if (
      demande.produit.type !== "abonnement_etablissement" &&
      demande.produit.type !== "abonnement_parent"
    ) {
      throw new Error("FlexPay est réservé aux abonnements de la plateforme.");
    }
    if (!demande.produit.abonnementId.trim()) {
      throw new Error("Un identifiant d'abonnement est requis.");
    }
    if (!Number.isSafeInteger(demande.montantUnitesMineures) || demande.montantUnitesMineures <= 0) {
      throw new Error("Le montant doit être un entier positif en unités mineures.");
    }
    if (demande.devise !== "USD" && demande.devise !== "CDF") {
      throw new Error("La devise de paiement n'est pas prise en charge.");
    }

    return {
      mode: "simulation",
      fournisseur: "flexpay",
      statut: "simule",
      reference: `SIM-FLEXPAY-${crypto.randomUUID()}`,
      montantUnitesMineures: demande.montantUnitesMineures,
      devise: demande.devise,
    };
  }
}
