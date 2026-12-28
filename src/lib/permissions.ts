import type { Role } from "./roles";

export interface Acteur {
  userId: string;
  role: Role;
  etablissementId: string | null;
}

export interface CibleCompte {
  /** Absent pour un compte à créer. */
  userId?: string;
  role: Role;
  etablissementId: string | null;
}

/** Rôles que le Préfet peut créer et gérer dans sa propre école. */
export const ROLES_GERES_PAR_PREFET: readonly Role[] = [
  "direction",
  "disc",
  "prof",
  "caisse",
  "surv",
  "parent",
];

/**
 * Qui peut créer, désactiver ou réinitialiser un compte :
 * - la Plateforme gère uniquement les Préfets des écoles ;
 * - le Préfet gère les autres comptes de sa propre école, jamais le sien ;
 * - les autres rôles ne gèrent aucun compte.
 */
export function peutGererCompte(acteur: Acteur, cible: CibleCompte): boolean {
  if (cible.userId !== undefined && cible.userId === acteur.userId) return false;
  if (acteur.role === "plateforme") {
    return (cible.role === "dir" && cible.etablissementId !== null) ||
      (cible.role === "minedu_admin" && cible.etablissementId === null);
  }
  if (acteur.role === "dir") {
    return (
      acteur.etablissementId !== null &&
      cible.etablissementId === acteur.etablissementId &&
      ROLES_GERES_PAR_PREFET.includes(cible.role)
    );
  }
  return false;
}
