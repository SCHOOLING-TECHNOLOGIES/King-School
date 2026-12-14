export type StatutPresence = "P" | "R" | "J" | "A";

export interface ValeurPresence {
  statut: string;
  heure: string;
  motif: string;
}

export function compterAbsencesNonJustifiees(presences: readonly { statut: string }[]): number {
  return presences.filter((presence) => presence.statut === "A").length;
}

export function alerteAbsencesNonJustifiees(presences: readonly { statut: string }[]): boolean {
  return compterAbsencesNonJustifiees(presences) >= 3;
}

export function normaliserStatutPresence(statut: string | undefined): StatutPresence | null {
  return statut === "P" || statut === "R" || statut === "J" || statut === "A" ? statut : null;
}

export function marquerNonRenseignesPresents(
  eleveIds: readonly string[],
  valeurs: Readonly<Record<string, ValeurPresence>>,
): Record<string, ValeurPresence> {
  return Object.fromEntries(eleveIds.map((eleveId) => [
    eleveId,
    valeurs[eleveId]?.statut
      ? valeurs[eleveId]
      : { statut: "P", heure: "", motif: "" },
  ]));
}
