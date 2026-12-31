export const ASSISTANT_SUJETS = {
  effectifs: { roles: ["dir", "direction", "admin", "disc", "surv", "prof"], exemple: "Combien d'élèves avons-nous ?" },
  eleve: { roles: ["dir", "direction", "admin", "disc", "surv", "prof", "caisse"], exemple: "Cherche l'élève Mbala" },
  absences: { roles: ["dir", "direction", "surv", "prof"], exemple: "Qui est absent aujourd'hui ?" },
  incidents: { roles: ["dir", "direction", "disc", "surv", "prof"], exemple: "Quels incidents attendent une validation ?" },
  justificatifs: { roles: ["dir", "direction", "surv"], exemple: "Combien de justificatifs à traiter ?" },
  convocations: { roles: ["dir", "direction", "disc"], exemple: "Quelles convocations sont prévues ?" },
  evaluations: { roles: ["dir", "direction", "prof"], exemple: "Quelles évaluations restent à valider ?" },
  horaire: { roles: ["prof"], exemple: "Quels sont mes cours aujourd'hui ?" },
  recettes: { roles: ["dir", "direction", "caisse"], exemple: "Combien avons-nous encaissé ce mois-ci ?" },
  regles: { roles: ["dir", "direction", "disc", "surv", "prof"], exemple: "Comment le rang est-il calculé ?" },
  aide: { roles: ["dir", "direction", "admin", "disc", "surv", "prof", "caisse"], exemple: "Que peux-tu faire ?" },
} as const;

export type SujetAssistant = keyof typeof ASSISTANT_SUJETS;

export interface ReponseAssistant {
  texte: string;
  lignes?: string[];
  onglet?: string;
}

const normaliser = (input: string) =>
  input.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim();

const REGLES: [SujetAssistant, RegExp][] = [
  ["regles", /\b(comment|pourquoi|regle)\b.*\b(rang|moyenne|note|bulletin|incident|impaye)|\b(rang|moyenne)s?\b.*\b(calcul\w*|manqu\w*)|note manquante/],
  ["justificatifs", /\bjustificatifs?\b|\bjustifi\w*/],
  ["absences", /\babsen\w*|\bretards?\b|\bpresen\w*|\bappels?\b/],
  ["convocations", /\bconvo\w*|\brendez vous\b/],
  ["incidents", /\bincidents?\b|\bdisciplin\w*|\bsanctions?\b|\bsignalements?\b/],
  ["evaluations", /\bevaluations?\b|\bnotes?\b|\bcompositions?\b|\binterrogations?\b|\bbulletins?\b|\bresultats?\b/],
  ["recettes", /\bencaiss\w*|\bpaiements?\b|\brecettes?\b|\brecus?\b|\bfrais\b|\bsoldes?\b|\bargent\b|\bimpayes?\b/],
  ["horaire", /\bhoraires?\b|\bcours\b|\bemploi du temps\b/],
  ["eleve", /\b(cherche|chercher|trouve|trouver|fiche|matricule|ou est|qui est)\b|\bks \d{2} \d{4}\b/],
  ["effectifs", /\bcombien\b.*\b(eleves?|classes?|inscrits?)\b|\beffectifs?\b|\b(nombre|liste)\b.*\b(eleves|classes)\b/],
  ["aide", /\baide\w*\b|\bque (peux|sais) tu\b|\bbonjour\b|\bsalut\b|\bquoi faire\b/],
];

export function reconnaitreSujet(question: string): SujetAssistant | null {
  const normalized = normaliser(question);
  return REGLES.find(([, pattern]) => pattern.test(normalized))?.[0] ?? null;
}

export function termesRecherche(question: string): string[] {
  const stop = new Set("cherche chercher trouve trouver moi fiche de du la le les l un une eleve eleves matricule ou est qui dans quelle classe quel s il te plait vous donne montre pour nomme appele".split(" "));
  const matricule = normaliser(question).match(/\bks (\d{2}) (\d{4})\b/);
  if (matricule) return [`ks-${matricule[1]}-${matricule[2]}`];
  return normaliser(question).split(" ").filter((word) => word.length > 1 && !stop.has(word)).slice(0, 4);
}

export function correspond(terms: readonly string[], ...fields: string[]): boolean {
  const target = fields.map((field) =>
    field.toLowerCase().startsWith("ks-") ? field.toLowerCase() : normaliser(field)
  ).join(" ");
  return terms.length > 0 && terms.every((term) => target.includes(term));
}

export function sujetAutorise(role: string, subject: string): boolean {
  if (!Object.prototype.hasOwnProperty.call(ASSISTANT_SUJETS, subject)) return false;
  return (ASSISTANT_SUJETS[subject as SujetAssistant].roles as readonly string[]).includes(role);
}

export function sujetsDe(role: string): SujetAssistant[] {
  return (Object.keys(ASSISTANT_SUJETS) as SujetAssistant[]).filter((subject) => sujetAutorise(role, subject));
}

export function reponseRegle(question: string): string {
  const normalized = normaliser(question);
  if (/impaye|bloqu/.test(normalized)) return "Un impayé ne bloque jamais l'accès aux notes ou aux bulletins.";
  if (/incident/.test(normalized)) return "Un incident compte seulement après sa validation par le Préfet ou le Directeur de discipline.";
  if (/rang/.test(normalized)) return "Le rang apparaît quand toutes les notes requises de la classe sont saisies et validées. À moyenne égale, les élèves partagent le même rang et le suivant est sauté : 1, 1, 3.";
  return "Une note manquante n'est jamais un zéro : la moyenne reste provisoire jusqu'à ce qu'elle soit saisie. Le bilan annuel fait la moyenne des trois trimestres, puis applique les coefficients.";
}
