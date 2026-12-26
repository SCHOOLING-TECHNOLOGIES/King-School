/** Plafonds d'une offre école. Une limite nulle signifie « sans limite ». */
export const PLAFONDS = {
  classes_actives: { libelle: "Classes actives", refus: "classe active" },
  eleves_actifs: { libelle: "Élèves actifs", refus: "élève actif" },
  recus_mois: { libelle: "Reçus ce mois-ci", refus: "reçu ce mois-ci" },
} as const;

export type CodePlafond = keyof typeof PLAFONDS;
export interface Plafond {
  code: CodePlafond;
  utilise: number;
  limite: number | null;
}

/** Message de refus si l'ajout dépasserait l'offre ; null si l'ajout est permis. */
export function refusPlafond({ code, utilise, limite }: Plafond, ajout = 1): string | null {
  if (limite === null || utilise + ajout <= limite) return null;
  const nombre = `${limite} ${PLAFONDS[code].refus}`.replace(/(classe active|élève actif|reçu)/, (m) =>
    limite > 1 ? m.split(" ").map((mot) => `${mot}s`).join(" ") : m,
  );
  return `Votre offre est limitée à ${nombre}. Changez d'offre pour continuer ; vos données restent accessibles.`;
}

export const STATUT_ABONNEMENT: Record<"trial" | "active" | "past_due" | "cancelled" | "expired", string> = {
  trial: "En attente de paiement",
  active: "Actif",
  past_due: "Paiement en retard",
  cancelled: "Annulé",
  expired: "Expiré",
};

export const STATUT_PAIEMENT: Record<"pending" | "succeeded" | "failed" | "refunded", string> = {
  pending: "En attente",
  succeeded: "Réussi",
  failed: "Échoué",
  refunded: "Remboursé",
};
