export interface GroupeAnonymeMinistere {
  nom: string;
  eleves: number | null;
  filles: number | null;
  garcons: number | null;
}

export interface StatistiquesMinistere {
  ecoles: number | null;
  classes: number | null;
  enseignants: number | null;
  total: GroupeAnonymeMinistere;
  presence: number | null;
  parVille: Array<GroupeAnonymeMinistere & { ecoles: number }>;
  parNiveau: GroupeAnonymeMinistere[];
}

function objet(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function compteMasque(value: unknown): value is number | null {
  return value === null || (Number.isSafeInteger(value) && Number(value) >= 5);
}

function repartitionValide(
  value: unknown,
  requireSchools: boolean,
): value is GroupeAnonymeMinistere & { ecoles?: number } {
  if (!objet(value)) return false;
  const keys = Object.keys(value);
  const allowed = requireSchools
    ? ["nom", "eleves", "filles", "garcons", "ecoles"]
    : ["nom", "eleves", "filles", "garcons"];
  if (keys.some((key) => !allowed.includes(key))) return false;
  if (typeof value.nom !== "string" || !value.nom.trim() || value.nom.length > 80) return false;
  if (!Number.isSafeInteger(value.eleves) || Number(value.eleves) < 5) return false;
  if (!compteMasque(value.filles) || !compteMasque(value.garcons)) return false;
  if ((value.filles === null) !== (value.garcons === null)) return false;
  if (requireSchools && (!Number.isSafeInteger(value.ecoles) || Number(value.ecoles) < 5)) return false;
  return true;
}

export function normaliserStatistiquesMinistere(value: unknown): StatistiquesMinistere | null {
  if (!objet(value)) return null;
  const expectedKeys = ["ecoles", "classes", "enseignants", "total", "presence", "parVille", "parNiveau"];
  if (Object.keys(value).some((key) => !expectedKeys.includes(key))) return null;

  if (!compteMasque(value.ecoles) || !compteMasque(value.classes) || !compteMasque(value.enseignants)) {
    return null;
  }
  if (value.presence !== null &&
      (typeof value.presence !== "number" || !Number.isFinite(value.presence) || value.presence < 0 || value.presence > 100)) {
    return null;
  }
  if (!objet(value.total)) return null;
  if (Object.keys(value.total).some((key) => !["nom", "eleves", "filles", "garcons"].includes(key))) return null;
  if (value.total.nom !== "Ensemble" || !compteMasque(value.total.eleves) ||
      !compteMasque(value.total.filles) || !compteMasque(value.total.garcons)) return null;
  if ((value.total.filles === null) !== (value.total.garcons === null)) return null;
  if (value.total.eleves === null && (value.total.filles !== null || value.total.garcons !== null)) return null;
  if (!Array.isArray(value.parVille) || !value.parVille.every((line) => repartitionValide(line, true))) return null;
  if (!Array.isArray(value.parNiveau) || !value.parNiveau.every((line) => repartitionValide(line, false))) return null;

  return value as unknown as StatistiquesMinistere;
}


/**
 * Release gate: keep Ministry statistics unavailable until an explicit reviewed
 * code change follows formal approval. Environment flags alone must never open
 * this endpoint.
 */
const MINISTERE_STATS_RELEASE_APPROVED = false;

export function ministereStatsFlagsApproved(
  enabledFlag: string | undefined,
  policyApprovedFlag: string | undefined,
): boolean {
  return enabledFlag === "true" && policyApprovedFlag === "true";
}

export function ministereStatsReleaseAllowed(
  enabledFlag: string | undefined,
  policyApprovedFlag: string | undefined,
): boolean {
  return MINISTERE_STATS_RELEASE_APPROVED &&
    ministereStatsFlagsApproved(enabledFlag, policyApprovedFlag);
}
