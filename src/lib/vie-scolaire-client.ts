import { z } from "zod";

import { supabase } from "@/integrations/supabase/client";

export const sessionAppelSchema = z.object({
  id: z.string().uuid(),
  classeId: z.string().uuid(),
  date: z.string(),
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
    date: z.string(),
    periode: z.string(),
    statut: z.enum(["P", "R", "J", "A"]),
  }).strict()),
}).strict();

export const presenceHistoriqueSchema = z.object({
  date: z.string(),
  periode: z.string(),
  statut: z.enum(["P", "R", "J", "A"]),
  heureRetard: z.string().nullable(),
  motif: z.string(),
}).strict();

export const incidentSchema = z.object({
  id: z.string().uuid(),
  student_id: z.string().uuid(),
  date_incident: z.string(),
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
  date_sanction: z.string(),
  motif: z.string(),
  created_at: z.string(),
}).strict();

export const justificatifSchema = z.object({
  id: z.string().uuid(),
  student_id: z.string().uuid(),
  parent_user_id: z.string().uuid(),
  date_absence: z.string(),
  texte: z.string(),
  statut: z.enum(["a_traiter", "valide", "rejete"]),
  reponse: z.string(),
  created_at: z.string(),
}).strict();

export type SessionAppelListe = z.infer<typeof sessionAppelSchema>;
export type PresenceLigne = z.infer<typeof presenceLigneSchema>;
export type PresencePublieeParent = z.infer<typeof presenceParentSchema>;
export type PresenceHistorique = z.infer<typeof presenceHistoriqueSchema>;
export type IncidentListe = z.infer<typeof incidentSchema>;
export type SanctionListe = z.infer<typeof sanctionSchema>;
export type JustificatifListe = z.infer<typeof justificatifSchema>;

type Action =
  | "create-session" | "list-sessions" | "read-session" | "save-presences"
  | "student-history" | "parent-published" | "list-incidents" | "create-incident"
  | "treat-incident" | "add-sanction" | "list-sanctions"
  | "create-justification" | "list-justifications" | "treat-justification";

const wrapperSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), data: z.unknown() }).strict(),
  z.object({ ok: z.literal(false), erreur: z.string().min(1) }).strict(),
]);

async function appeler<T>(
  action: Action,
  schema: z.ZodType<T>,
  data: Record<string, unknown> = {},
): Promise<T> {
  const { data: payload, error } = await supabase.functions.invoke<unknown>("vie-scolaire", {
    method: "POST",
    body: { action, data },
  });
  if (error) throw new Error("L'opération Vie scolaire n'a pas abouti. Vérifiez votre connexion puis réessayez.");
  const wrapper = wrapperSchema.parse(payload);
  if (!wrapper.ok) throw new Error(wrapper.erreur);
  return schema.parse(wrapper.data);
}

export async function creerSessionAppel(input: {
  data: { classeId: string; date: string; periode?: string };
}) {
  return await appeler("create-session", z.object({ ok: z.literal(true), id: z.string().uuid() }).strict(),
    input.data).then((result) => ({ ok: true as const, ...result }));
}

export async function listerSessionsAppel(input: { data: { classeId: string } }): Promise<SessionAppelListe[]> {
  return await appeler("list-sessions", z.array(sessionAppelSchema), input.data);
}

export async function listerPresenceSession(input: { data: { sessionId: string } }): Promise<{
  session: SessionAppelListe; eleves: PresenceLigne[];
} | null> {
  return await appeler("read-session", z.object({
    session: sessionAppelSchema,
    eleves: z.array(presenceLigneSchema),
  }).strict().nullable(), input.data);
}

export async function enregistrerPresences(input: {
  data: { sessionId: string; presences: Array<{
    eleveId: string; statut: "P" | "R" | "J" | "A" | null; heureRetard: string | null; motif: string;
  }> };
}) {
  const value = await appeler("save-presences", z.object({
    nombre: z.number().int().nonnegative(),
    efface: z.number().int().nonnegative(),
  }).strict(), input.data);
  return { ok: true as const, ...value };
}

export async function listerPresencesEleve(input: { data: { eleveId: string } }): Promise<PresenceHistorique[]> {
  return await appeler("student-history", z.array(presenceHistoriqueSchema), input.data);
}

export async function listerPresencesPublieesParent(): Promise<PresencePublieeParent[]> {
  return await appeler("parent-published", z.array(presenceParentSchema));
}

export async function listerIncidents(): Promise<IncidentListe[]> {
  return await appeler("list-incidents", z.array(incidentSchema));
}

export async function creerIncident(input: { data: {
  eleveId: string; date: string;
  type: "retard_repetitif" | "absence_non_justifiee" | "perturbation" | "comportement" | "autre";
  motif: string;
} }) {
  return { ok: true as const, ...await appeler("create-incident", z.object({ id: z.string().uuid() }).strict(), input.data) };
}

export async function traiterIncident(input: { data: { incidentId: string; decision: "valide" | "rejete" } }) {
  await appeler("treat-incident", z.object({}).strict(), input.data);
  return { ok: true as const };
}

export async function ajouterSanction(input: { data: {
  incidentId: string; type: "observation" | "avertissement" | "retenue" | "exclusion"; date: string; motif: string;
} }) {
  return { ok: true as const, ...await appeler("add-sanction", z.object({ id: z.string().uuid() }).strict(), input.data) };
}

export async function listerSanctions(): Promise<SanctionListe[]> {
  return await appeler("list-sanctions", z.array(sanctionSchema));
}

export async function creerJustificatif(input: { data: {
  eleveId: string; dateAbsence: string; texte: string;
} }) {
  return { ok: true as const, ...await appeler("create-justification", z.object({ id: z.string().uuid() }).strict(), input.data) };
}

export async function listerJustificatifs(): Promise<JustificatifListe[]> {
  return await appeler("list-justifications", z.array(justificatifSchema));
}

export async function traiterJustificatif(input: { data: {
  justificatifId: string; decision: "valide" | "rejete"; reponse: string;
} }) {
  await appeler("treat-justification", z.object({}).strict(), input.data);
  return { ok: true as const };
}
