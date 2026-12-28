import { dehydrate, hydrate, type DehydratedState, type QueryClient } from "@tanstack/react-query";

import type { Contexte } from "./comptes.functions";
import { DUREE_HORS_LIGNE_MS } from "./mode-temporaire";

const CLE = "kin-school:hors-ligne";
const CLE_VU = "kin-school:hors-ligne-vu";
/** Seuls les écrans utilisables sans réseau. Ni finances, ni discipline, ni comptes. */
const GARDEES = new Set(["contexte", "mode-acces-produit", "scolarite", "resultats", "horaires"]);
const VIE_SCOLAIRE = new Set(["sessions", "session"]);

const aGarder = (cle: readonly unknown[]) =>
  GARDEES.has(String(cle[0])) || (cle[0] === "vie-scolaire" && VIE_SCOLAIRE.has(String(cle[1])));

export function effacerCacheHorsLigne(): void {
  try {
    window.localStorage.removeItem(CLE);
    window.localStorage.removeItem(CLE_VU);
  } catch {
    // Stockage indisponible : rien n'a pu y être conservé.
  }
}

/** Copie des écrans déjà ouverts, pour les abonnés, afin de rouvrir l'application sans réseau pendant une heure. */
export function garderCacheHorsLigne(queryClient: QueryClient): () => void {
  let attente: number | undefined;
  const ecrire = () => {
    if (!navigator.onLine) return;
    const mode = queryClient.getQueryData<{ mode: string }>(["mode-acces-produit"])?.mode;
    if (mode === "gratuit") return effacerCacheHorsLigne();
    if (mode !== "abonne") return;
    try {
      const etat = dehydrate(queryClient, {
        shouldDehydrateQuery: (q) => q.state.status === "success" && aGarder(q.queryKey),
        shouldDehydrateMutation: () => false,
      });
      window.localStorage.setItem(CLE, JSON.stringify(etat));
      window.localStorage.setItem(CLE_VU, String(Date.now()));
    } catch {
      effacerCacheHorsLigne();
    }
  };
  const desabonner = queryClient.getQueryCache().subscribe((e) => {
    if (e.type !== "updated" || e.action.type !== "success") return;
    window.clearTimeout(attente);
    attente = window.setTimeout(ecrire, 1500);
  });
  const presence = window.setInterval(() => {
    if (navigator.onLine && window.localStorage.getItem(CLE)) window.localStorage.setItem(CLE_VU, String(Date.now()));
  }, 60_000);
  return () => {
    desabonner();
    window.clearTimeout(attente);
    window.clearInterval(presence);
  };
}

/** Compte du dernier passage en ligne, si celui-ci date de moins d'une heure ; sinon null et la copie est effacée. */
export function restaurerCacheHorsLigne(queryClient: QueryClient, maintenant = Date.now()): Contexte | null {
  try {
    const texte = window.localStorage.getItem(CLE);
    const vu = Number(window.localStorage.getItem(CLE_VU));
    if (!texte || !vu) return null;
    if (maintenant - vu >= DUREE_HORS_LIGNE_MS || vu > maintenant + 60_000) {
      effacerCacheHorsLigne();
      return null;
    }
    const etat = JSON.parse(texte) as DehydratedState;
    const compte = etat.queries.find((q) => q.queryKey[0] === "contexte")?.state.data as Contexte | undefined;
    if (!compte || compte.statut !== "actif") return null;
    hydrate(queryClient, etat);
    return compte;
  } catch {
    return null;
  }
}
