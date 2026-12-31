const FEATURE_DISABLED = "Les frais scolaires ordinaires ne sont pas gérés par KING SCHOOL.";

export interface FinancesVides {
  taux: null;
  tauxDate: null;
  eleves: [];
}

export interface OperationFinanceDesactivee {
  ok: false;
  erreur: string;
}

/**
 * Les frais scolaires ordinaires, la caisse et les reçus ne font pas partie du
 * périmètre KING SCHOOL. L'ancienne implémentation TanStack était déjà coupée
 * par SCHOOL_FEES_ENABLED=false ; on garde explicitement ce comportement côté client.
 */
export async function listerFinances(): Promise<FinancesVides> {
  return { taux: null, tauxDate: null, eleves: [] };
}

export async function modifierTauxFinancier(_input: { data: { taux: number } }): Promise<OperationFinanceDesactivee> {
  return { ok: false, erreur: FEATURE_DISABLED };
}

export async function modifierFraisEleve(_input: {
  data: { eleveId: string; montantUsd: number | null; motif: string };
}): Promise<OperationFinanceDesactivee> {
  return { ok: false, erreur: FEATURE_DISABLED };
}

export async function enregistrerPaiement(_input: {
  data: {
    eleveId: string;
    montant: number;
    devise: "USD" | "CDF";
    mode: "especes" | "mobile_money" | "banque" | "cheque" | "autre";
    reference: string;
    date: string;
    motif: string;
  };
}): Promise<OperationFinanceDesactivee> {
  return { ok: false, erreur: FEATURE_DISABLED };
}
