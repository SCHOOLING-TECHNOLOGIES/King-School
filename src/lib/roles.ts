export const ROLES = [
  "plateforme",
  "dir",
  "direction",
  "admin",
  "disc",
  "prof",
  "caisse",
  "surv",
  "parent",
  "minedu_admin",
] as const;

export type Role = (typeof ROLES)[number];

export const LIBELLE_ROLE: Record<Role, string> = {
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
  | "ecole"
  | "statistiques"
  | "assistant"
  | "inscription";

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

const INSCRIPTIONS = o("inscriptions", "Inscriptions", "inscription", 2, "Demandes d'inscription reçues en ligne.");
const ASSISTANT = o("assistant", "Kin Assistant", "assistant", 5, "Réponses sur les données de votre rôle.");

/** Onglets du bas par rôle. Un rôle ne voit et n'ouvre que les onglets listés ici. */
export const ONGLETS: Record<Role, readonly Onglet[]> = {
  plateforme: [
    o("ecoles", "Écoles", "ecole", 1, "Écoles inscrites et leur Préfet."),
    o("comptes-ministere", "Ministère", "bouclier", 5, "Comptes de l'espace Ministère."),
  ],
  dir: [
    o("accueil", "Accueil", "accueil", 6, "Vue d'ensemble : statistiques, alertes et élèves à surveiller."),
    o("eleves", "Élèves", "eleves", 2, R.eleves),
    INSCRIPTIONS,
    o("classes", "Classes", "classes", 2, "Classes, matières, coefficients et professeurs."),
    o("horaires", "Horaires", "horloge", 6, R.horaires),
    o("presences", "Présences", "presence", 4, R.presences),
    o("resultats", "Résultats", "document", 3, "Moyennes, rangs et bulletins par classe."),
    o("discipline", "Discipline", "alerte", 4, "Incidents et sanctions de l'école."),
    o("rapports", "Rapports", "document", 4, "Incidents signalés à examiner."),
    o("sanctions", "Sanctions", "alerte", 4, "Mesures prises après validation."),
    o("justificatifs", "Justificatifs", "document", 4, "Justificatifs d'absence à consulter."),
    o("convocations", "Convocations", "cloche", 6, R.convocations),
    ASSISTANT,
    o("contribution", "Contribution numérique", "document", 5, "Statut annuel de contribution par élève."),
    o("plus", "Plus", "bouclier", 1, "Comptes de l'école et réglages."),
  ],
  direction: [
    o("accueil", "Accueil", "accueil", 6, "Vue d'ensemble en consultation."),
    o("eleves", "Élèves", "eleves", 2, R.eleves),
    INSCRIPTIONS,
    o("classes", "Classes", "classes", 2, "Classes, matières, coefficients et professeurs."),
    o("resultats", "Résultats", "document", 3, "Moyennes, rangs et bulletins par classe."),
    o("discipline", "Discipline", "alerte", 4, "Incidents et sanctions de l'école."),
    o("rapports", "Rapports", "document", 4, "Incidents signalés à examiner."),
    o("sanctions", "Sanctions", "alerte", 4, "Mesures prises après validation."),
    o("justificatifs", "Justificatifs", "document", 4, "Justificatifs d'absence à consulter."),
    o("horaires", "Horaires", "horloge", 6, R.horaires),
    o("presences", "Présences", "presence", 4, R.presences),
    o("convocations", "Convocations", "cloche", 6, R.convocations),
    ASSISTANT,
  ],
  admin: [
    o("eleves", "Élèves", "eleves", 2, R.eleves),
    INSCRIPTIONS,
    o("classes", "Classes", "classes", 2, "Classes de l'école en consultation."),
    o("contribution", "Contribution numérique", "document", 5, "Statut annuel de contribution par élève."),
    ASSISTANT,
  ],
  disc: [
    o("discipline", "Discipline", "accueil", 4, "Tableau de bord de la discipline."),
    o("eleves", "Élèves", "eleves", 2, R.eleves),
    o("horaires", "Horaires", "horloge", 6, R.horaires),
    o("rapports", "Rapports", "document", 4, "Incidents signalés par les professeurs, à valider."),
    o("presences", "Présences", "presence", 4, R.presences),
    o("convocations", "Convocations", "cloche", 6, R.convocations),
    o("sanctions", "Sanctions", "alerte", 4, "Observations, avertissements, retenues et exclusions."),
    ASSISTANT,
  ],
  prof: [
    o("horaire", "Mon horaire", "horloge", 6, "Vos cours de la semaine."),
    o("appel", "Appel", "presence", 4, "Appel de vos classes en un clic."),
    o("evaluations", "Évaluations", "crayon", 3, "Évaluations et saisie des notes de vos matières."),
    o("eleves", "Élèves", "eleves", 2, "Élèves de vos classes."),
    o("vie-scolaire", "Vie scolaire", "alerte", 4, "Signalement d'incidents dans vos classes."),
    ASSISTANT,
  ],
  caisse: [o("accueil", "Accès suspendu", "bouclier", 5, "Le module de frais scolaires ordinaires est hors périmètre produit.")],
  surv: [
    o("eleves", "Élèves", "eleves", 2, R.eleves),
    o("horaires", "Horaires", "horloge", 6, R.horaires),
    o("discipline", "Discipline", "alerte", 4, "Incidents et sanctions."),
    o("justificatifs", "Justificatifs", "document", 4, "Justificatifs d'absence à valider."),
    ASSISTANT,
  ],
  parent: [
    o("accueil", "Accueil", "accueil", 6, "Résumé de la scolarité de vos enfants."),
    o("resultats", "Résultats", "document", 3, "Consulter les bulletins publiés de vos enfants."),
    o("presences", "Présences", "presence", 4, "Consulter les appels complets de vos enfants."),
    o("justifier", "Signaler une absence", "document", 4, "Transmettre un signalement d'absence à l'école."),
    o("contribution", "Contribution numérique", "document", 5, "Consulter le statut de contribution de vos enfants."),
  ],
  minedu_admin: [o("statistiques", "Statistiques", "statistiques", 5, "Chiffres d'ensemble anonymes.")],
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
