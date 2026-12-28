import { Landmark } from "lucide-react";

import { EtatVide } from "@/components/ks/etat-vide";

export function MineduAdminPanel() {
  return (
    <>
      <div>
        <h1 className="text-xl">MINEDU-NC</h1>
        <p className="text-xs text-muted-foreground">Portail institutionnel</p>
      </div>
      <EtatVide icone={<Landmark />} titre="Indicateurs non activés">
        Les vues agrégées et le seuil de confidentialité doivent être validés avant d'afficher les statistiques.
      </EtatVide>
    </>
  );
}
