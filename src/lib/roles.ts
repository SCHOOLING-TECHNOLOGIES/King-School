export const ROLES = [
  "plateforme",
  "minedu_admin",
  "dir",
  "direction",
  "disc",
  "prof",
  "caisse",
  "surv",
  "parent",
] as const;

export type Role = (typeof ROLES)[number];

export const LIBELLE_ROLE: Record<Role, string> = {
  plateforme: "Plateforme",
  minedu_admin: "Ministère (MINEDU-NC)",
  dir: "Préfet",
  direction: "Direction",
  disc: "Directeur de discipline",
  prof: "Professeur",
  caisse: "Caisse",
  surv: "Surveillant",
  parent: "Parent",
};

export type Icone =
  | "accueil"
  | "eleves"
  | "classes"
  | "horloge"
  | "presence"
  | "document"
  | "finances"
  | "cloche"
  | "bouclier"
  | "crayon"
  | "alerte"
  | "ecole";

export interface Onglet {
  id: string;
  libelle: string;
  icone: Icone;
  /** Phase du plan qui remplit cet onglet. */
  phase: number;
  resume: string;
}

const o = (id: string, libelle: string, icone: Icone, phase: number, resume: string): Onglet => ({
  id,
  libelle,
  icone,
  phase,
  resume,
});

const R = {
  eleves: "Fiches des élèves, parents rattachés et historique de classe.",
  horaires: "Grille hebdomadaire des cours par classe.",
  presences: "Suivi des présences, retards et absences.",
  convocations: "Convocations des parents et leur suivi.",
};

/** Onglets du bas par rôle. Un rôle ne voit et n'ouvre que les onglets listés ici. */
export const ONGLETS: Record<Role, readonly Onglet[]> = {
  minedu_admin: [o("accueil", "MINEDU-NC", "ecole", 7, "Indicateurs agrégés autorisés, après validation des vues et du seuil de confidentialité.")],
  plateforme: [o("ecoles", "Écoles", "ecole", 1, "Écoles inscrites et leur Préfet.")],
  dir: [
    o("accueil", "Accueil", "accueil", 6, "Vue d'ensemble : statistiques, alertes et élèves à surveiller."),
    o("eleves", "Élèves", "eleves", 2, R.eleves),
    o("classes", "Classes", "classes", 2, "Classes, matières, coefficients et professeurs."),
    o("horaires", "Horaires", "horloge", 6, R.horaires),
    o("presences", "Présences", "presence", 4, R.presences),
    o("resultats", "Résultats", "document", 3, "Moyennes, rangs et bulletins par classe."),
    o("discipline", "Discipline", "alerte", 4, "Incidents et sanctions de l'école."),
    o("rapports", "Rapports", "document", 4, "Incidents signalés à examiner."),
    o("sanctions", "Sanctions", "alerte", 4, "Mesures prises après validation."),
    o("justificatifs", "Justificatifs", "document", 4, "Justificatifs d'absence à consulter."),
    o("finances", "Finances", "finances", 5, "Paiements, soldes et reçus."),
    o("convocations", "Convocations", "cloche", 6, R.convocations),
    o("abonnement", "Abonnement", "finances", 7, "Offres, quotas et historique SaaS."),
    o("plus", "Plus", "bouclier", 1, "Comptes de l'école et réglages."),
  ],
  direction: [
    o("accueil", "Accueil", "accueil", 6, "Vue d'ensemble en consultation."),
    o("eleves", "Élèves", "eleves", 2, R.eleves),
    o("classes", "Classes", "classes", 2, "Classes, matières, coefficients et professeurs."),
    o("resultats", "Résultats", "document", 3, "Moyennes, rangs et bulletins par classe."),
    o("discipline", "Discipline", "alerte", 4, "Incidents et sanctions de l'école."),
    o("rapports", "Rapports", "document", 4, "Incidents signalés à examiner."),
    o("sanctions", "Sanctions", "alerte", 4, "Mesures prises après validation."),
    o("justificatifs", "Justificatifs", "document", 4, "Justificatifs d'absence à consulter."),
    o("finances", "Finances", "finances", 5, "Paiements et soldes en consultation."),
    o("horaires", "Horaires", "horloge", 6, R.horaires),
    o("presences", "Présences", "presence", 4, R.presences),
    o("convocations", "Convocations", "cloche", 6, R.convocations),
  ],
  disc: [
    o("discipline", "Discipline", "accueil", 4, "Tableau de bord de la discipline."),
    o("eleves", "Élèves", "eleves", 2, R.eleves),
    o("horaires", "Horaires", "horloge", 6, R.horaires),
    o("rapports", "Rapports", "document", 4, "Incidents signalés par les professeurs, à valider."),
    o("presences", "Présences", "presence", 4, R.presences),
    o("convocations", "Convocations", "cloche", 6, R.convocations),
    o("sanctions", "Sanctions", "alerte", 4, "Observations, avertissements, retenues et exclusions."),
  ],
  prof: [
    o("horaire", "Mon horaire", "horloge", 6, "Vos cours de la semaine."),
    o("appel", "Appel", "presence", 4, "Appel de vos classes en un clic."),
    o("evaluations", "Évaluations", "crayon", 3, "Évaluations et saisie des notes de vos matières."),
    o("eleves", "Élèves", "eleves", 2, "Élèves de vos classes."),
    o("vie-scolaire", "Vie scolaire", "alerte", 4, "Signalement d'incidents dans vos classes."),
  ],
  caisse: [
    o("encaisser", "Encaisser", "finances", 5, "Saisie d'un paiement en USD ou CDF et reçu."),
    o("soldes", "Soldes", "classes", 5, "Soldes restants par classe et par élève."),
    o("historique", "Historique", "horloge", 5, "Paiements enregistrés."),
  ],
  surv: [
    o("eleves", "Élèves", "eleves", 2, R.eleves),
    o("horaires", "Horaires", "horloge", 6, R.horaires),
    o("discipline", "Discipline", "alerte", 4, "Incidents et sanctions."),
    o("justificatifs", "Justificatifs", "document", 4, "Justificatifs d'absence à valider."),
  ],
  parent: [
    o("accueil", "Accueil", "accueil", 6, "Résumé de la scolarité de vos enfants."),
    o("justifier", "Signaler une absence", "document", 4, "Transmettre un signalement d'absence à l'école."),
  ],
};

export function estRole(valeur: unknown): valeur is Role {
  return typeof valeur === "string" && (ROLES as readonly string[]).includes(valeur);
}

export function ongletsDe(role: Role): readonly Onglet[] {
  return ONGLETS[role];
}

export function ongletAutorise(role: Role, id: string): boolean {
  return ONGLETS[role].some((x) => x.id === id);
}

export function premierOnglet(role: Role): string {
  return ONGLETS[role][0]?.id ?? "accueil";
}
