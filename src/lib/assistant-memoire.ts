import type { ReponseAssistant } from "./assistant";

export interface Echange {
  id: string;
  question: string;
  reponse: ReponseAssistant;
}

const PREFIXE = "kin-school:assistant:";
const MAX = 20;

/** Une mémoire par école, rôle et compte : changer de rôle n'ouvre jamais les échanges d'un autre. */
export const cleMemoire = (ecoleId: string, role: string, userId: string) => `${PREFIXE}${ecoleId}:${role}:${userId}`;

export function lireMemoire(cle: string): Echange[] {
  try {
    const valeur: unknown = JSON.parse(window.localStorage.getItem(cle) ?? "[]");
    return Array.isArray(valeur) ? (valeur as Echange[]) : [];
  } catch {
    return [];
  }
}

export function ecrireMemoire(cle: string, echanges: Echange[]): void {
  try {
    window.localStorage.setItem(cle, JSON.stringify(echanges.slice(-MAX)));
  } catch {
    // Stockage plein ou refusé : la conversation reste seulement à l'écran.
  }
}

/** À la déconnexion : les réponses contiennent des noms d'élèves, l'appareil est parfois partagé. */
export function effacerMemoires(): void {
  try {
    for (const cle of Object.keys(window.localStorage)) if (cle.startsWith(PREFIXE)) window.localStorage.removeItem(cle);
  } catch {
    // Stockage indisponible : rien n'a pu y être conservé.
  }
}
