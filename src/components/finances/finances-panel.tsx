import { Wallet } from "lucide-react";

import { EtatVide } from "@/components/ks/etat-vide";
import type { Contexte } from "@/lib/comptes.functions";

/**
 * Les frais scolaires ordinaires et leur encaissement sont hors périmètre.
 * Les abonnements SaaS établissement sont gérés dans le module SaaS distinct.
 */
export function FinancesPanel(_props: { compte: Contexte; onglet: string }) {
  return (
    <EtatVide icone={<Wallet />} titre="Frais scolaires hors périmètre">
      <p>
        KING SCHOOL ne collecte pas les minerval, frais scolaires ordinaires,
        paiements d'élèves ni reçus de scolarité. Les abonnements SaaS des
        établissements sont gérés séparément dans le module SaaS.
      </p>
    </EtatVide>
  );
}
