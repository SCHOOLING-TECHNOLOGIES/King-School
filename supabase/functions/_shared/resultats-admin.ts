export type RoleResultats = "dir" | "direction" | "prof" | "parent";
export type ActionResultats =
  | "list-periods"
  | "set-period-dates"
  | "list-classes"
  | "list-subjects"
  | "list-evaluations"
  | "create-evaluation"
  | "read-notes"
  | "save-notes"
  | "submit-evaluation"
  | "treat-evaluation"
  | "publish-term"
  | "read-quarter"
  | "read-annual"
  | "parent-published"
  | "read-bulletin-points"
  | "generate-bulletins"
  | "save-bulletin-followup"
  | "classify-evaluation"
  | "bulletin-settings";

const STAFF_READ: readonly ActionResultats[] = [
  "list-periods",
  "list-classes",
  "list-subjects",
  "list-evaluations",
  "read-notes",
  "read-quarter",
  "read-annual",
];
const STAFF_WRITE: readonly ActionResultats[] = [
  "create-evaluation",
  "save-notes",
  "submit-evaluation",
];

export function actionResultatsAutorisee(role: string, action: string): boolean {
  if (role === "parent") return action === "parent-published";
  if (role === "dir") {
    return [...STAFF_READ, ...STAFF_WRITE, "set-period-dates", "treat-evaluation", "publish-term", "read-bulletin-points", "generate-bulletins", "save-bulletin-followup", "classify-evaluation", "bulletin-settings"].includes(action as ActionResultats);
  }
  if (role === "direction") return [...STAFF_READ, "read-bulletin-points", "generate-bulletins", "save-bulletin-followup"].includes(action as ActionResultats);
  if (role === "prof") return [...STAFF_READ, ...STAFF_WRITE].includes(action as ActionResultats);
  return false;
}

export function uuidResultatsValide(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function notesResultatsValides(
  notes: unknown,
  bareme: number,
): notes is { eleveId: string; valeur: number | null }[] {
  if (!Array.isArray(notes) || notes.length > 300) return false;
  const ids = new Set<string>();
  for (const value of notes) {
    if (!value || typeof value !== "object") return false;
    const row = value as Record<string, unknown>;
    if (!uuidResultatsValide(row.eleveId) || ids.has(row.eleveId)) return false;
    ids.add(row.eleveId);
    if (row.valeur !== null &&
      (typeof row.valeur !== "number" || !Number.isFinite(row.valeur) || row.valeur < 0 || row.valeur > bareme)) {
      return false;
    }
  }
  return true;
}

export function datesPeriodeValides(debut: unknown, fin: unknown): boolean {
  if ((debut === null) !== (fin === null)) return false;
  if (debut === null && fin === null) return true;
  if (typeof debut !== "string" || typeof fin !== "string") return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(debut) || !/^\d{4}-\d{2}-\d{2}$/.test(fin)) return false;
  const a = new Date(`${debut}T00:00:00Z`);
  const b = new Date(`${fin}T00:00:00Z`);
  return !Number.isNaN(a.getTime()) &&
    !Number.isNaN(b.getTime()) &&
    a.toISOString().slice(0, 10) === debut &&
    b.toISOString().slice(0, 10) === fin &&
    debut < fin;
}

export function colonnesResultatsPourNiveau(niveau: string): string[] {
  return /primaire|maternelle/i.test(niveau)
    ? ["P1", "P2", "P3", "P4", "P5", "P6", "EX1", "EX2", "EX3"]
    : ["P1", "P2", "P3", "P4", "EX1", "EX2"];
}

export function moyennePondereeResultats(
  matieres: { coefficient: number; moyenne: number | null }[],
): number | null {
  const disponibles = matieres.filter((matiere) => matiere.moyenne !== null);
  const poids = disponibles.reduce((sum, matiere) => sum + matiere.coefficient, 0);
  if (!poids) return null;
  return Math.round((
    disponibles.reduce((sum, matiere) => sum + matiere.moyenne! * matiere.coefficient, 0) / poids
  ) * 100) / 100;
}
