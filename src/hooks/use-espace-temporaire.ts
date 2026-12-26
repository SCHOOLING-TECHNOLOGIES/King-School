import { useEffect, useState } from "react";

import { EVENEMENT_FILE, lireEspaceTemporaire, type EspaceTemporaire } from "@/lib/mode-temporaire";

/** Saisies gardées sur l'appareil, à jour après chaque ajout, envoi ou expiration. */
export function useEspaceTemporaire(userId: string): EspaceTemporaire | null {
  const [espace, setEspace] = useState<EspaceTemporaire | null>(() => lireEspaceTemporaire(userId));
  useEffect(() => {
    const actualiser = () => setEspace(lireEspaceTemporaire(userId));
    actualiser();
    window.addEventListener(EVENEMENT_FILE, actualiser);
    window.addEventListener("storage", actualiser);
    const minuterie = window.setInterval(actualiser, 15_000);
    return () => {
      window.removeEventListener(EVENEMENT_FILE, actualiser);
      window.removeEventListener("storage", actualiser);
      window.clearInterval(minuterie);
    };
  }, [userId]);
  return espace;
}
