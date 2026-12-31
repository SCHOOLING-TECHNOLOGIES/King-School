import { Bell } from "lucide-react";

import { EtatVide } from "@/components/ks/etat-vide";
import type { Contexte } from "@/lib/comptes-client";

/**
 * The Convocations database table is not provisioned in the current Supabase
 * environments. Keep the route visible but do not expose server handlers that
 * would fail against a missing table.
 */
export function ConvocationsPanel({ compte }: { compte: Contexte }) {
  const roleAutorise = ["dir", "direction", "disc", "parent"].includes(compte.role ?? "");
  return (
    <div className="flex flex-col gap-3">
      <div>
        <h1 className="text-xl">Convocations</h1>
        <p className="text-xs text-muted-foreground">Consultation et suivi dans KIN SCHOOL.</p>
      </div>
      <EtatVide icone={<Bell />} titre="Module non provisionné">
        <p>
          Le module Convocations est temporairement indisponible : sa table métier
          n'existe pas encore dans la base de cet environnement.
          {roleAutorise
            ? " Les consultations et les actions de création ou de clôture seront réactivées après validation du schéma SQL."
            : " Il sera accessible lorsque le schéma et les droits de votre rôle auront été validés."}
        </p>
      </EtatVide>
    </div>
  );
}
