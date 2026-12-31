export const ROLES_LECTURE_CLASSE = [
  "dir", "direction", "admin", "disc", "surv", "caisse", "prof", "parent",
] as const;

export const ROLES_LECTURE_ELEVE = ROLES_LECTURE_CLASSE;

export const ROLES_LECTURE_MATIERE = ["dir", "direction", "prof", "parent"] as const;
export const ROLES_INSCRIPTION = ["dir", "direction", "admin"] as const;

export function roleAutorise(role: string, action: string): boolean {
  switch (action) {
    case "list-classes":
      return (ROLES_LECTURE_CLASSE as readonly string[]).includes(role);
    case "list-students":
      return (ROLES_LECTURE_ELEVE as readonly string[]).includes(role);
    case "list-subjects":
      return (ROLES_LECTURE_MATIERE as readonly string[]).includes(role);
    case "list-parents":
      return (ROLES_INSCRIPTION as readonly string[]).includes(role);
    default:
      return false;
  }
}

export function peutInscrireScolarite(role: string): boolean {
  return (ROLES_INSCRIPTION as readonly string[]).includes(role);
}

export function peutVoirDetailsEleve(role: string): boolean {
  return ["dir", "direction", "admin", "parent"].includes(role);
}

export function peutVoirParentsEleve(role: string): boolean {
  return peutVoirDetailsEleve(role);
}

export function peutVoirHistoriqueEleve(role: string): boolean {
  return peutInscrireScolarite(role);
}

export function classeEtElevePermis(
  role: string,
  classId: string,
  assignedClassIds: readonly string[] | null,
  linkedStudentIds: readonly string[] | null,
  studentId?: string,
): boolean {
  if (role === "prof") return Boolean(assignedClassIds?.includes(classId));
  if (role === "parent") return Boolean(studentId && linkedStudentIds?.includes(studentId));
  return true;
}

export function inFilter(ids: readonly string[]): string {
  if (!ids.length) throw new Error("An empty IN filter must never be generated");
  return `in.(${ids.join(",")})`;
}
