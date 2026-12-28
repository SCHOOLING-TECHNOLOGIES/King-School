import {
  lireEspaceTemporaire, modifierActionTemporaire, supprimerActionTemporaire,
  type ActionTemporaire, type EspaceTemporaire,
} from "./mode-temporaire";
import type { Role } from "./roles";

type Resultat = { ok: true } | { ok: false; erreur: string };
export interface DonneesEleve {
  nom: string; postnom: string; prenom: string; classeId: string; dateNaissance: string | null;
  sexe: "F" | "M" | null; adresse: string; parents: string[];
  details?: Record<string, string>; photo?: string | null;
}
export interface DonneesNotes {
  evaluationId: string;
  notes: { eleveId: string; valeur: number | null }[];
}
export interface DonneesPresence {
  sessionId: string; classeId: string; date: string; periode: string; finalisee: boolean;
  presences: { eleveId: string; statut: "P" | "R" | "J" | "A" | null; heureRetard: string | null; motif: string }[];
}

/** Fonctions serveur nécessaires à l'envoi ; elles revérifient tous les droits. */
export interface ServeurSync {
  creerEleve: (d: DonneesEleve) => Promise<Resultat>;
  enregistrerNotes: (d: DonneesNotes) => Promise<Resultat>;
  creerAppel: (d: { classeId: string; date: string; periode: string }) => Promise<({ ok: true; id: string }) | { ok: false; erreur: string }>;
  listerAppels: (classeId: string) => Promise<{ id: string; date: string; periode: string }[]>;
  enregistrerPresences: (d: { sessionId: string; presences: DonneesPresence["presences"] }) => Promise<Resultat>;
}

/** Rôles dont au moins un écran accepte une saisie sans réseau. */
export const ROLES_SAISIE_HORS_LIGNE: readonly Role[] = ["dir", "direction", "admin", "prof", "surv"];

const appartient = (a: ActionTemporaire, role: Role) => !a.role || a.role === role;

/** Saisies terminées du rôle actif : un appel seulement ouvert n'est pas encore à envoyer. */
export function saisiesEnAttente(espace: EspaceTemporaire | null, role: Role): ActionTemporaire[] {
  if (espace?.mode !== "hors_ligne_abonne") return [];
  const prets = espace.actions.filter((a) => appartient(a, role) && (a.type !== "presence" || (a.donnees as DonneesPresence).finalisee));
  // Une saisie reprise plusieurs fois compte une fois : seule la plus récente est envoyée.
  const cible = (a: ActionTemporaire) =>
    a.type === "presence" ? `p:${(a.donnees as DonneesPresence).sessionId}`
    : a.type === "notes" ? `n:${(a.donnees as DonneesNotes).evaluationId}` : a.id;
  return prets.filter((a, i) => !prets.slice(i + 1).some((b) => cible(b) === cible(a)));
}

export function decrireSaisie(a: ActionTemporaire): string {
  if (a.type === "eleve") {
    const d = a.donnees as DonneesEleve;
    return `Inscription de ${[d.nom, d.postnom, d.prenom].filter(Boolean).join(" ")}`;
  }
  if (a.type === "presence") {
    const d = a.donnees as DonneesPresence;
    return `Appel du ${d.date.split("-").reverse().join("/")}, ${d.periode.toLowerCase()}`;
  }
  return "Notes d'une évaluation";
}

/** Retire une saisie et ses versions précédentes. */
export function retirerSaisie(userId: string, action: ActionTemporaire): void {
  for (const a of lireEspaceTemporaire(userId)?.actions ?? []) {
    const memeAppel = a.type === "presence" && action.type === "presence" &&
      (a.donnees as DonneesPresence).sessionId === (action.donnees as DonneesPresence).sessionId;
    const memesNotes = a.type === "notes" && action.type === "notes" &&
      (a.donnees as DonneesNotes).evaluationId === (action.donnees as DonneesNotes).evaluationId;
    // Une version plus récente, saisie pendant l'envoi, reste à envoyer.
    if (a.id === action.id || ((memeAppel || memesNotes) && a.creeeLe <= action.creeeLe)) supprimerActionTemporaire(userId, a.id);
  }
}

async function envoyer(a: ActionTemporaire, serveur: ServeurSync): Promise<Resultat> {
  if (a.type === "eleve") {
    const r = await serveur.creerEleve(a.donnees as DonneesEleve);
    // La réponse du premier envoi a pu se perdre alors que l'élève était bien inscrit.
    return !r.ok && a.essayee && r.erreur.startsWith("Doublon probable") ? { ok: true } : r;
  }
  if (a.type === "notes") return serveur.enregistrerNotes(a.donnees as DonneesNotes);
  const d = a.donnees as DonneesPresence;
  let sessionId = d.sessionId;
  if (sessionId.startsWith("local:")) {
    const appel = await serveur.creerAppel({ classeId: d.classeId, date: d.date, periode: d.periode });
    if (appel.ok) sessionId = appel.id;
    else {
      const existant = (await serveur.listerAppels(d.classeId)).find((x) => x.date === d.date && x.periode === d.periode);
      if (!existant) return appel;
      sessionId = existant.id;
    }
  }
  return serveur.enregistrerPresences({ sessionId, presences: d.presences });
}

/**
 * Envoie les saisies du rôle actif. Un refus est conservé avec son motif et n'arrête pas les autres ;
 * une panne de réseau arrête l'envoi et laisse la file intacte.
 */
export async function synchroniserSaisies(userId: string, role: Role, serveur: ServeurSync): Promise<{ envoyees: number; refusees: number }> {
  const bilan = { envoyees: 0, refusees: 0 };
  for (const action of saisiesEnAttente(lireEspaceTemporaire(userId), role)) {
    if (action.refus) continue;
    try {
      const promesse = envoyer(action, serveur);
      if (!action.essayee) modifierActionTemporaire(userId, action.id, { essayee: true });
      const r = await promesse;
      if (r.ok) {
        retirerSaisie(userId, action);
        bilan.envoyees++;
      } else {
        modifierActionTemporaire(userId, action.id, { refus: r.erreur });
        bilan.refusees++;
      }
    } catch {
      break;
    }
  }
  return bilan;
}
