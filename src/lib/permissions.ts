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
  /** Tous les rôles attribués au compte ; à défaut, son seul rôle. */
  roles?: readonly Role[];
  etablissementId: string | null;
}

/** La V2 n'autorise qu'un cumul : Directeur administratif et Direction des études. */
export const ROLES_CUMULABLES: readonly Role[] = ["direction", "admin"];

/** Un seul rôle, ou plusieurs rôles métier différents. */
export function rolesCompatibles(roles: readonly Role[]): boolean {
  if (new Set(roles).size !== roles.length || !roles.length) return false;
  return roles.length === 1 || roles.every((r) => ROLES_CUMULABLES.includes(r));
}

/** Rôles que le Préfet peut créer et gérer dans sa propre école. */
export const ROLES_GERES_PAR_PREFET: readonly Role[] = ["direction", "admin", "disc", "prof", "surv", "parent"];

/**
 * Qui peut créer, désactiver ou réinitialiser un compte :
 * - la Plateforme gère uniquement les Préfets des écoles et les comptes du Ministère ;
 * - le Préfet gère les autres comptes de sa propre école, jamais le sien ;
 * - les autres rôles ne gèrent aucun compte.
 */
export function peutGererCompte(acteur: Acteur, cible: CibleCompte): boolean {
  if (cible.userId !== undefined && cible.userId === acteur.userId) return false;
  const roles = cible.roles ?? [cible.role];
  if (!rolesCompatibles(roles)) return false;
  if (acteur.role === "plateforme") {
    if (cible.role === "minedu_admin") return cible.etablissementId === null;
    return cible.role === "dir" && cible.etablissementId !== null;
  }
  if (acteur.role === "dir") {
    return (
      acteur.etablissementId !== null &&
      cible.etablissementId === acteur.etablissementId &&
      roles.every((r) => ROLES_GERES_PAR_PREFET.includes(r))
    );
  }
  return false;
}
