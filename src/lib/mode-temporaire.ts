export const DUREE_MODE_GRATUIT_MS = 72 * 60 * 60 * 1000;
export const DUREE_HORS_LIGNE_MS = 60 * 60 * 1000;

export type AccesTemporaire = "gratuit" | "hors_ligne_abonne";
export interface ActionTemporaire {
  id: string;
  type: string;
  donnees: unknown;
  creeeLe: number;
  /** Rôle actif au moment de la saisie : elle n'est envoyée que sous ce rôle. */
  role?: string;
  /** Un premier envoi a commencé ; sa réponse a pu se perdre. */
  essayee?: boolean;
  /** Motif du refus par le serveur ; la saisie attend une décision. */
  refus?: string | undefined;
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
  const actif = espace && espace.mode === mode && (mode === "hors_ligne_abonne" || espace.expireLe > maintenant) ? espace : null;
  const commenceLe = actif?.commenceLe ?? maintenant;
  return {
    version: 1,
    mode,
    commenceLe,
    // La V2 conserve la file hors ligne jusqu'à sa synchronisation; seul l'ancien brouillon gratuit expire.
    expireLe: actif?.expireLe ?? (mode === "gratuit" ? commenceLe + DUREE_MODE_GRATUIT_MS : Number.MAX_SAFE_INTEGER),
    actions: [...(actif?.actions ?? []), {
      ...action,
      id: globalThis.crypto?.randomUUID?.() ?? `${maintenant}-${Math.random().toString(36).slice(2)}`,
      creeeLe: maintenant,
    }],
  };
}

export function espaceTemporaireActif(espace: EspaceTemporaire | null, maintenant = Date.now()): EspaceTemporaire | null {
  return espace && espace.version === 1 && (espace.mode === "hors_ligne_abonne" || espace.expireLe > maintenant) ? espace : null;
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

/** Émis après chaque changement de la file, pour que tous les écrans affichent le même état. */
export const EVENEMENT_FILE = "kin-school:file";
const signaler = () => window.dispatchEvent(new Event(EVENEMENT_FILE));

/** Saisies d'abonné perdues parce que le délai s'est écoulé application fermée. À lire avant la file. */
export function compterSaisiesExpirees(userId: string, maintenant = Date.now()): number {
  if (typeof window === "undefined") return 0;
  try {
    const espace = JSON.parse(window.localStorage.getItem(cleStockage(userId)) ?? "null") as EspaceTemporaire | null;
    // Les saisies hors ligne ne sont plus supprimées après une heure; elles restent jusqu'au retour réseau.
    return 0;
  } catch {
    return 0;
  }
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
  role?: string | null,
  maintenant = Date.now(),
): EspaceTemporaire | null {
  if (typeof window === "undefined") return null;
  const prochaine = ajouterActionTemporaire(lireEspaceTemporaire(userId, maintenant), mode, { type, donnees, ...(role ? { role } : {}) }, maintenant);
  try {
    window.localStorage.setItem(cleStockage(userId), JSON.stringify(prochaine));
    signaler();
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
  signaler();
}

export function modifierActionTemporaire(userId: string, actionId: string, changements: Pick<ActionTemporaire, "essayee" | "refus">): void {
  const espace = lireEspaceTemporaire(userId);
  if (!espace) return;
  const actions = espace.actions.map((a) => (a.id === actionId ? { ...a, ...changements } : a));
  window.localStorage.setItem(cleStockage(userId), JSON.stringify({ ...espace, actions }));
  signaler();
}

export function viderEspaceTemporaire(userId: string): void {
  if (typeof window !== "undefined") window.localStorage.removeItem(cleStockage(userId));
}
