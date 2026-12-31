export const ROLES_COMPTE = [
  "plateforme", "dir", "direction", "admin", "disc", "prof", "caisse", "surv", "parent", "minedu_admin",
] as const;
export type RoleCompte = typeof ROLES_COMPTE[number];

export const LIBELLES_COMPTE: Record<RoleCompte, string> = {
  plateforme: "Plateforme",
  dir: "Préfet",
  direction: "Direction des études",
  admin: "Directeur administratif",
  disc: "Directeur de discipline",
  prof: "Enseignant",
  caisse: "Caisse",
  surv: "Surveillant",
  parent: "Parent",
  minedu_admin: "Ministère",
};

export const ROLES_GERES_PREFET: readonly RoleCompte[] = [
  "direction", "admin", "disc", "prof", "surv", "parent",
];
const ROLES_ETABLISSEMENT: readonly RoleCompte[] = [
  "dir", "direction", "admin", "disc", "prof", "caisse", "surv",
];

export function estRoleCompte(value: unknown): value is RoleCompte {
  return typeof value === "string" && (ROLES_COMPTE as readonly string[]).includes(value);
}

export function rolesCompatiblesCompte(roles: readonly RoleCompte[]): boolean {
  if (!roles.length || new Set(roles).size !== roles.length) return false;
  if (roles.length === 1) return true;
  if (roles.some((role) => role === "plateforme" || role === "minedu_admin")) return false;
  const professionnels = roles.filter((role) => role !== "parent");
  if (professionnels.length === 1) return ROLES_ETABLISSEMENT.includes(professionnels[0]);
  return professionnels.length === 2 && professionnels.includes("admin") && professionnels.includes("direction");
}

export interface ActeurCompte {
  userId: string;
  role: RoleCompte;
  etablissementId: string | null;
}

export interface CibleCompte {
  userId?: string;
  role: RoleCompte;
  roles?: readonly RoleCompte[];
  etablissementId: string | null;
}

export function peutGererCompte(actor: ActeurCompte, target: CibleCompte): boolean {
  if (target.userId !== undefined && target.userId === actor.userId) return false;
  const roles = target.roles ?? [target.role];
  if (!rolesCompatiblesCompte(roles)) return false;
  if (actor.role === "plateforme") {
    if (target.role === "minedu_admin") return target.etablissementId === null;
    return target.role === "dir" && target.etablissementId !== null;
  }
  if (actor.role === "dir") {
    return actor.etablissementId !== null &&
      target.etablissementId === actor.etablissementId &&
      roles.every((role) => ROLES_GERES_PREFET.includes(role));
  }
  return false;
}

export function normaliserTelephoneCompte(input: string): string | null {
  const original = input.trim();
  let digits = original.replace(/\D/g, "");
  if (!digits) return null;
  if (original.startsWith("+")) {
    // International format already supplied.
  } else if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0") && digits.length === 10) {
    digits = `243${digits.slice(1)}`;
  } else if (digits.length === 9) {
    digits = `243${digits}`;
  }
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
  return `+${digits}`;
}

export function identifiantInterneCompte(phone: string): string {
  return `${phone.replace(/\D/g, "")}@tel.scolink.local`;
}

export function masquerTelephoneCompte(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("243") && digits.length === 12) {
    return `+243 ${digits.slice(3, 6)} ••• •${digits.slice(-2)}`;
  }
  return `+${digits.slice(0, 3)} ••• •${digits.slice(-2)}`;
}

export function nomCompteValide(value: unknown): value is string {
  return typeof value === "string" && value.trim().length >= 2 && value.trim().length <= 120;
}

export function motDePasseCompteValide(value: unknown): value is string {
  return typeof value === "string" && value.length >= 8 && value.length <= 72;
}

export function uuidCompteValide(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function rolesPrefetValides(value: unknown): value is RoleCompte[] {
  return Array.isArray(value) && value.length > 0 &&
    value.every((role) => ROLES_GERES_PREFET.includes(role)) &&
    rolesCompatiblesCompte(value as RoleCompte[]);
}

export function trierRolesCompte(roles: readonly RoleCompte[]): RoleCompte[] {
  return [...roles].sort((a, b) => ROLES_COMPTE.indexOf(a) - ROLES_COMPTE.indexOf(b));
}
