export const STATUTS_PRESENCE = ["P", "R", "J", "A"] as const;
export const TYPES_INCIDENT = [
  "retard_repetitif", "absence_non_justifiee", "perturbation", "comportement", "autre",
] as const;
export const TYPES_SANCTION = ["observation", "avertissement", "retenue", "exclusion"] as const;
export const DECISIONS = ["valide", "rejete"] as const;

export function roleVieAutorise(role: string, action: string): boolean {
  switch (action) {
    case "create-session":
    case "save-presences":
      return ["dir", "prof", "surv"].includes(role);
    case "list-sessions":
    case "read-session":
    case "student-history":
      return ["dir", "direction", "prof", "surv"].includes(role);
    case "parent-published":
    case "create-justification":
      return role === "parent";
    case "list-incidents":
      return ["dir", "direction", "disc", "prof", "surv"].includes(role);
    case "create-incident":
      return ["dir", "prof", "surv"].includes(role);
    case "treat-incident":
    case "add-sanction":
      return ["dir", "disc"].includes(role);
    case "list-sanctions":
      return ["dir", "direction", "disc"].includes(role);
    case "list-justifications":
      return ["dir", "direction", "surv", "parent"].includes(role);
    case "treat-justification":
      return ["dir", "surv"].includes(role);
    default:
      return false;
  }
}

export function uuidVieValide(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function dateISOValide(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function plagePresencesValide(value: unknown): value is Array<{
  eleveId: string; statut: "P" | "R" | "J" | "A" | null; heureRetard: string | null; motif: string;
}> {
  if (!Array.isArray(value) || value.length > 300) return false;
  const ids = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object") return false;
    const row = item as Record<string, unknown>;
    if (!uuidVieValide(row.eleveId) || ids.has(row.eleveId)) return false;
    ids.add(row.eleveId);
    if (row.statut !== null && !(STATUTS_PRESENCE as readonly unknown[]).includes(row.statut)) return false;
    if (row.heureRetard !== null && (typeof row.heureRetard !== "string" || !/^\d{2}:\d{2}(:\d{2})?$/.test(row.heureRetard))) return false;
    if (typeof row.motif !== "string" || row.motif.trim().length > 240) return false;
    if (row.statut === "R" && (!row.heureRetard || row.motif.trim().length < 1)) return false;
    if (row.statut !== "R" && (row.heureRetard !== null || row.motif.trim() !== "")) return false;
  }
  return true;
}

export function tousAppelRenseignes(rosterIds: readonly string[], presenceByStudent: ReadonlyMap<string, string>): boolean {
  return rosterIds.length > 0 && rosterIds.every((id) => presenceByStudent.has(id));
}
