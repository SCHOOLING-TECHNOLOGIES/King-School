export const ROLES = [
  "plateforme", "dir", "direction", "admin", "disc", "prof", "caisse", "surv", "parent", "minedu_admin",
] as const;
export type Role = typeof ROLES[number];

export const ROLES_GERES_PAR_PREFET = ["direction", "admin", "disc", "prof", "surv", "parent"] as const;
export const LIBELLES: Record<Role, string> = {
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

export function estRoleCompte(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function normaliserTelephoneCompte(input: string): string | null {
  const raw = input.trim();
  let digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  if (!raw.startsWith("+")) {
    if (digits.startsWith("00")) digits = digits.slice(2);
    else if (digits.startsWith("0") && digits.length === 10) digits = `243${digits.slice(1)}`;
    else if (digits.length === 9) digits = `243${digits}`;
  }
  return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
}

export function identifiantTelephoneCompte(telephone: string): string {
  return `${telephone.replace(/\D/g, "")}@tel.scolink.local`;
}

export function masquerTelephoneCompte(telephone: string): string {
  const digits = telephone.replace(/\D/g, "");
  if (digits.startsWith("243") && digits.length === 12) {
    return `+243 ${digits.slice(3, 6)} ••• •${digits.slice(-2)}`;
  }
  return `+${digits.slice(0, 3)} ••• •${digits.slice(-2)}`;
}

export function formaterTelephoneCompte(telephone: string): string {
  const digits = telephone.replace(/\D/g, "");
  if (digits.startsWith("243") && digits.length === 12) {
    return `+243 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`;
  }
  return `+${digits}`;
}

export function rolesCompatiblesCompte(input: readonly string[]): boolean {
  if (!input.length || new Set(input).size !== input.length || !input.every(estRoleCompte)) return false;
  if (input.length === 1) return true;
  if (input.some((role) => role === "plateforme" || role === "minedu_admin")) return false;
  const professionals = input.filter((role) => role !== "parent");
  if (professionals.length === 1) {
    return ["dir", "direction", "admin", "disc", "prof", "caisse", "surv"].includes(professionals[0]!);
  }
  return professionals.length === 2 && professionals.includes("admin") && professionals.includes("direction");
}

export function rolesOrdonnesCompte(input: readonly Role[]): Role[] {
  return [...input].sort((a, b) => ROLES.indexOf(a) - ROLES.indexOf(b));
}

export interface ActeurCompte {
  userId: string;
  role: Role;
  schoolId: string | null;
}
export interface CibleCompte {
  userId: string;
  role: Role;
  roles: readonly Role[];
  schoolId: string | null;
}

export function peutGererCompteEdge(actor: ActeurCompte, target: CibleCompte): boolean {
  if (actor.userId === target.userId || !rolesCompatiblesCompte(target.roles)) return false;
  if (actor.role === "plateforme") {
    if (target.role === "minedu_admin") return target.schoolId === null;
    return target.role === "dir" && target.schoolId !== null;
  }
  if (actor.role === "dir") {
    return actor.schoolId !== null &&
      target.schoolId === actor.schoolId &&
      target.roles.every((role) => (ROLES_GERES_PAR_PREFET as readonly string[]).includes(role));
  }
  return false;
}

export function validerCompteCreate(input: Record<string, unknown>):
  | { ok: true; value: { name: string; phone: string; roles: Role[]; password: string } }
  | { ok: false; error: string } {
  if (typeof input.nom !== "string" || input.nom.trim().length < 2 || input.nom.trim().length > 120) {
    return { ok: false, error: "Nom trop court ou trop long." };
  }
  if (typeof input.telephone !== "string" || input.telephone.length > 30) {
    return { ok: false, error: "Numéro de téléphone invalide." };
  }
  const phone = normaliserTelephoneCompte(input.telephone);
  if (!phone) return { ok: false, error: "Numéro de téléphone invalide." };
  if (!Array.isArray(input.roles) || input.roles.length < 1 || !input.roles.every(estRoleCompte) ||
      !input.roles.every((role) => (ROLES_GERES_PAR_PREFET as readonly string[]).includes(role)) ||
      !rolesCompatiblesCompte(input.roles)) {
    return { ok: false, error: "Ces rôles ne peuvent pas être réunis sur un même compte." };
  }
  if (typeof input.motDePasse !== "string" || input.motDePasse.length < 8 || input.motDePasse.length > 72) {
    return { ok: false, error: "Le mot de passe doit compter de 8 à 72 caractères." };
  }
  return {
    ok: true,
    value: {
      name: input.nom.trim(),
      phone,
      roles: rolesOrdonnesCompte(input.roles as Role[]),
      password: input.motDePasse,
    },
  };
}

export function validerCompteEcole(input: Record<string, unknown>):
  | { ok: true; value: { name: string; city: string; year: string; prefectName: string; prefectPhone: string; password: string } }
  | { ok: false; error: string } {
  const name = typeof input.nom === "string" ? input.nom.trim() : "";
  const city = typeof input.ville === "string" ? input.ville.trim() : "";
  const year = typeof input.anneeScolaire === "string" ? input.anneeScolaire.trim() : "";
  const prefectName = typeof input.prefetNom === "string" ? input.prefetNom.trim() : "";
  const prefectPhone = typeof input.prefetTelephone === "string" ? normaliserTelephoneCompte(input.prefetTelephone) : null;
  const password = typeof input.motDePasse === "string" ? input.motDePasse : "";
  if (name.length < 2 || name.length > 120 || city.length > 80 || year.length < 4 || year.length > 20 ||
      prefectName.length < 2 || prefectName.length > 120 || !prefectPhone || password.length < 8 || password.length > 72) {
    return { ok: false, error: "Vérifiez le nom, la ville, l'année scolaire et les informations du Préfet." };
  }
  return { ok: true, value: { name, city, year, prefectName, prefectPhone, password } };
}

export function validerNouveauMdp(input: unknown): input is string {
  return typeof input === "string" && input.length >= 8 && input.length <= 72;
}

export function validerNomCompte(input: unknown): input is string {
  return typeof input === "string" && input.trim().length >= 2 && input.trim().length <= 120;
}
