/** Montré quand l'application demande une table, une colonne ou une fonction que la base n'a pas encore. */
export const MESSAGE_BASE_ANCIENNE =
  "Cette action attend la mise à jour de la base de données. Prévenez l'équipe technique de KIN SCHOOL.";

// 42P01, 42703, 42883 : PostgreSQL. PGRST2xx : la même absence, vue par l'API de Supabase.
const ABSENCES = ["42P01", "42703", "42883", "PGRST200", "PGRST202", "PGRST204", "PGRST205"];

/** Vrai si l'erreur vient d'une base en retard sur l'application (voir docs/propositions-schema). */
export function baseAncienne(erreur: unknown): boolean {
  if (!erreur || typeof erreur !== "object") return false;
  const { code, message } = erreur as { code?: unknown; message?: unknown };
  if (typeof code === "string" && ABSENCES.includes(code)) return true;
  const texte = typeof message === "string" ? message : "";
  return /invalid input value for enum app_role/.test(texte) || /^bucket not found$/i.test(texte);
}
