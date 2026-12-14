export const DUREE_MODE_GRATUIT_MS = 72 * 60 * 60 * 1000;
export const DUREE_HORS_LIGNE_MS = 60 * 60 * 1000;

export type AccesTemporaire = "gratuit" | "hors_ligne_abonne";
export interface ActionTemporaire {
  id: string;
  type: string;
  donnees: unknown;
  creeeLe: number;
}
export interface EspaceTemporaire {
  version: 1;
  mode: AccesTemporaire;
  commenceLe: number;
  expireLe: number;
  actions: ActionTemporaire[];
}

/** First free action starts a fixed 72-hour window; later actions never extend it. */
export function ajouterActionTemporaire(
  espace: EspaceTemporaire | null,
  mode: AccesTemporaire,
  action: Omit<ActionTemporaire, "id" | "creeeLe">,
  maintenant = Date.now(),
): EspaceTemporaire {
  const actif = espace && espace.expireLe > maintenant && espace.mode === mode ? espace : null;
  const commenceLe = actif?.commenceLe ?? maintenant;
  const duree = mode === "gratuit" ? DUREE_MODE_GRATUIT_MS : DUREE_HORS_LIGNE_MS;
  return {
    version: 1,
    mode,
    commenceLe,
    expireLe: actif?.expireLe ?? commenceLe + duree,
    actions: [...(actif?.actions ?? []), {
      ...action,
      id: globalThis.crypto?.randomUUID?.() ?? `${maintenant}-${Math.random().toString(36).slice(2)}`,
      creeeLe: maintenant,
    }],
  };
}

export function espaceTemporaireActif(espace: EspaceTemporaire | null, maintenant = Date.now()): EspaceTemporaire | null {
  return espace && espace.version === 1 && espace.expireLe > maintenant ? espace : null;
}

export function actionsHorsLigneSynchronisables(
  espace: EspaceTemporaire | null,
  type: string,
  maintenant = Date.now(),
): ActionTemporaire[] {
  const actif = espaceTemporaireActif(espace, maintenant);
  return actif?.mode === "hors_ligne_abonne" ? actif.actions.filter((action) => action.type === type) : [];
}

function cleStockage(userId: string) {
  return `kin-school:actions-temporaires:${userId}`;
}

export function lireEspaceTemporaire(userId: string, maintenant = Date.now()): EspaceTemporaire | null {
  if (typeof window === "undefined") return null;
  try {
    const texte = window.localStorage.getItem(cleStockage(userId));
    if (!texte) return null;
    const espace = espaceTemporaireActif(JSON.parse(texte) as EspaceTemporaire, maintenant);
    if (!espace) window.localStorage.removeItem(cleStockage(userId));
    return espace;
  } catch {
    window.localStorage.removeItem(cleStockage(userId));
    return null;
  }
}

export function enregistrerActionTemporaire(
  userId: string,
  mode: AccesTemporaire,
  type: string,
  donnees: unknown,
  maintenant = Date.now(),
): EspaceTemporaire | null {
  if (typeof window === "undefined") return null;
  const prochaine = ajouterActionTemporaire(lireEspaceTemporaire(userId, maintenant), mode, { type, donnees }, maintenant);
  try {
    window.localStorage.setItem(cleStockage(userId), JSON.stringify(prochaine));
    return prochaine;
  } catch {
    return null;
  }
}

export function supprimerActionTemporaire(userId: string, actionId: string): void {
  const espace = lireEspaceTemporaire(userId);
  if (!espace || typeof window === "undefined") return;
  const actions = espace.actions.filter((action) => action.id !== actionId);
  if (!actions.length) window.localStorage.removeItem(cleStockage(userId));
  else window.localStorage.setItem(cleStockage(userId), JSON.stringify({ ...espace, actions }));
}

export function viderEspaceTemporaire(userId: string): void {
  if (typeof window !== "undefined") window.localStorage.removeItem(cleStockage(userId));
}
