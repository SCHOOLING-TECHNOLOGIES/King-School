import { z } from "zod";

import { supabase } from "@/integrations/supabase/client";

const responseSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), data: z.unknown() }).strict(),
  z.object({ ok: z.literal(false), erreur: z.string().min(1) }).strict(),
]);

export const sessionAppelSchema = z.object({
  id: z.string().uuid(),
  classeId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  periode: z.string(),
  nombreSaisis: z.number().int().nonnegative(),
  presents: z.number().int().nonnegative(),
  retards: z.number().int().nonnegative(),
  justifies: z.number().int().nonnegative(),
  absents: z.number().int().nonnegative(),
}).strict();

export const presenceLigneSchema = z.object({
  eleveId: z.string().uuid(),
  nom: z.string(),
  matricule: z.string(),
  statut: z.enum(["P", "R", "J", "A"]).nullable(),
  heureRetard: z.string().nullable(),
  motif: z.string(),
}).strict();

export const presenceParentSchema = z.object({
  eleveId: z.string().uuid(),
  nom: z.string(),
  matricule: z.string(),
  lignes: z.array(z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    periode: z.string(),
    statut: z.enum(["P", "R", "J", "A"]),
  }).strict()),
}).strict();

export const incidentSchema = z.object({
  id: z.string().uuid(),
  student_id: z.string().uuid(),
  date_incident: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  type: z.enum(["retard_repetitif", "absence_non_justifiee", "perturbation", "comportement", "autre"]),
  motif: z.string(),
  statut: z.enum(["a_valider", "valide", "rejete"]),
  auteur_id: z.string().uuid().nullable(),
  valide_par: z.string().uuid().nullable(),
}).strict();

export const sanctionSchema = z.object({
  id: z.string().uuid(),
  incident_id: z.string().uuid(),
  student_id: z.string().uuid(),
  type: z.enum(["observation", "avertissement", "retenue", "exclusion"]),
  date_sanction: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  motif: z.string(),
  created_at: z.string().datetime(),
}).strict();

export const justificatifSchema = z.object({
  id: z.string().uuid(),
  student_id: z.string().uuid(),
  parent_user_id: z.string().uuid(),
  date_absence: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  texte: z.string(),
  statut: z.enum(["a_traiter", "valide", "rejete"]),
  reponse: z.string(),
  created_at: z.string().datetime(),
}).strict();

type Input<T> = { data: T };
async function invoke<T>(action: string, data: unknown): Promise<T> {
  const { data: raw, error } = await supabase.functions.invoke<unknown>("vie-scolaire", {
    method: "POST",
    body: { action, data },
  });
  if (error) throw new Error("La demande n'a pas pu aboutir. Vérifiez votre connexion puis réessayez.");
  const parsed = responseSchema.parse(raw);
  if (!parsed.ok) throw new Error(parsed.erreur);
  return parsed.data as T;
}

export type OperationResult<T extends object> =
  | ({ ok: true } & T)
  | { ok: false; erreur: string };

async function invokeOperation<T extends object>(
  action: string,
  data: unknown,
): Promise<OperationResult<T>> {
  const { data: raw, error } = await supabase.functions.invoke<unknown>("vie-scolaire", {
    method: "POST",
    body: { action, data },
  });
  if (error) throw new Error("La demande n'a pas pu aboutir. Vérifiez votre connexion puis réessayez.");
  const parsed = responseSchema.parse(raw);
  if (!parsed.ok) return { ok: false, erreur: parsed.erreur };
  if (!parsed.data || typeof parsed.data !== "object" || Array.isArray(parsed.data)) {
    throw new Error("La réponse du serveur est invalide.");
  }
  return { ok: true, ...(parsed.data as T) };
}


export interface SessionAppelListe {
  id: string;
  classeId: string;
  date: string;
  periode: string;
  nombreSaisis: number;
  presents: number;
  retards: number;
  justifies: number;
  absents: number;
}
export interface PresenceLigne {
  eleveId: string;
  nom: string;
  matricule: string;
  statut: "P" | "R" | "J" | "A" | null;
  heureRetard: string | null;
  motif: string;
}
export interface PresencePublieeParent {
  eleveId: string;
  nom: string;
  matricule: string;
  lignes: { date: string; periode: string; statut: "P" | "R" | "J" | "A" }[];
}
export type PresenceSaisie = {
  eleveId: string;
  statut: "P" | "R" | "J" | "A" | null;
  heureRetard: string | null;
  motif: string;
};

export const creerSessionAppel = ({ data }: Input<{
  classeId: string; date: string; periode?: string;
}>) => invokeOperation<{ id: string }>("create-session", data);

export const listerSessionsAppel = ({ data }: Input<{ classeId: string }>) =>
  invoke<SessionAppelListe[]>("list-sessions", data);

export const listerPresenceSession = ({ data }: Input<{ sessionId: string }>) =>
  invoke<{ session: SessionAppelListe; eleves: PresenceLigne[] } | null>("read-session", data);

export const enregistrerPresences = ({ data }: Input<{
  sessionId: string; presences: PresenceSaisie[];
}>) => invokeOperation<{ nombre: number; efface: number }>("save-presences", data);

export const listerPresencesEleve = ({ data }: Input<{ eleveId: string }>) =>
  invoke<{ date: string; periode: string; statut: string; heureRetard: string | null; motif: string }[]>(
    "student-history", data,
  );

export const listerPresencesPublieesParent = () =>
  invoke<PresencePublieeParent[]>("parent-published", {});

export const listerIncidents = () =>
  invoke<{
    id: string; student_id: string; date_incident: string; type: string; motif: string;
    statut: string; auteur_id: string | null; valide_par: string | null;
  }[]>("list-incidents", {});

export const creerIncident = ({ data }: Input<{
  eleveId: string; date: string;
  type: "retard_repetitif" | "absence_non_justifiee" | "perturbation" | "comportement" | "autre";
  motif: string;
}>) => invokeOperation<{ id: string }>("create-incident", data);

export const traiterIncident = ({ data }: Input<{
  incidentId: string; decision: "valide" | "rejete";
}>) => invokeOperation<Record<string, never>>("treat-incident", data);

export const ajouterSanction = async ({ data }: Input<{
  incidentId: string; type: "observation" | "avertissement" | "retenue" | "exclusion";
  date: string; motif?: string;
}>) => invokeOperation<{ id: string }>("add-sanction", data);

export const listerSanctions = () =>
  invoke<{
    id: string; incident_id: string; student_id: string; type: string;
    date_sanction: string; motif: string; created_at: string;
  }[]>("list-sanctions", {});

export const creerJustificatif = async ({ data }: Input<{
  eleveId: string; dateAbsence: string; texte: string;
}>) => invokeOperation<{ id: string }>("create-justification", data);

export const listerJustificatifs = () =>
  invoke<{
    id: string; student_id: string; parent_user_id: string; date_absence: string;
    texte: string; statut: string; reponse: string; created_at: string;
  }[]>("list-justifications", {});

export const traiterJustificatif = ({ data }: Input<{
  justificatifId: string; decision: "valide" | "rejete"; reponse?: string;
}>) => invokeOperation<Record<string, never>>("treat-justification", data);
