import { z } from "zod";

import { supabase } from "@/integrations/supabase/client";

export const ficheAdminSchema = z.object({
  ecole: z.string(),
  anneeScolaire: z.string(),
  statut: z.enum(["en_attente", "acceptee", "refusee", "inscrit"]),
  motifRefus: z.string(),
  matricule: z.string().nullable(),
  classe: z.string(),
  nom: z.string(),
  postnom: z.string(),
  prenom: z.string(),
  sexe: z.enum(["F", "M"]).nullable(),
  dateNaissance: z.string().nullable(),
  adresse: z.string(),
  details: z.record(z.string(), z.string()),
  date: z.string().optional(),
}).strict();

const demandeSchema = z.object({
  id: z.string().uuid(),
  niveau: z.string(),
  fiche: ficheAdminSchema,
}).strict();

const classeSchema = z.object({
  id: z.string().uuid(),
  anneeScolaire: z.string(),
  niveau: z.string(),
  section: z.string(),
  archivee: z.boolean(),
  nombreEleves: z.number().int().nonnegative(),
}).strict();

export const listeInscriptionsSchema = z.object({
  ok: z.literal(true),
  inscriptionsOuvertes: z.boolean(),
  resultatsEnLigne: z.boolean(),
  abonne: z.boolean(),
  classes: z.array(classeSchema),
  demandes: z.array(demandeSchema),
}).strict();

export const ficheDetailSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), fiche: ficheAdminSchema, photo: z.string().nullable(), pdf: z.string().nullable() }).strict(),
  z.object({ ok: z.literal(false), erreur: z.string().min(1) }).strict(),
]);

export const resultatSimpleSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true) }).passthrough(),
  z.object({ ok: z.literal(false), erreur: z.string().min(1) }).strict(),
]);

export const acceptSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), matricule: z.string(), rangee: z.boolean() }).strict(),
  z.object({ ok: z.literal(false), erreur: z.string().min(1) }).strict(),
]);

export const codeSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), code: z.string().regex(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/) }).strict(),
  z.object({ ok: z.literal(false), erreur: z.string().min(1) }).strict(),
]);

export type DemandeListe = z.infer<typeof demandeSchema>;
export type ClasseInscription = z.infer<typeof classeSchema>;
export type FicheInscriptionAdmin = z.infer<typeof ficheAdminSchema>;
export type ListeInscriptions = z.infer<typeof listeInscriptionsSchema>;

async function appeler<T>(
  action: string,
  data: Record<string, unknown> = {},
  schema: z.ZodType<T>,
): Promise<T> {
  const { data: payload, error } = await supabase.functions.invoke<unknown>("inscriptions-admin", {
    method: "POST",
    body: { action, data },
  });
  if (error) throw new Error("L'opération d'inscription n'a pas abouti. Vérifiez votre connexion puis réessayez.");
  return schema.parse(payload);
}

export async function listerDemandes(): Promise<ListeInscriptions> {
  return await appeler("list", {}, listeInscriptionsSchema);
}

export async function lireDemande(input: { data: { demandeId: string } }) {
  return await appeler("read", input.data, ficheDetailSchema);
}

export async function accepterDemande(input: { data: { demandeId: string; classeId: string } }) {
  return await appeler("accept", input.data, acceptSchema);
}

export async function refuserDemande(input: { data: { demandeId: string; motif: string } }) {
  return await appeler("refuse", input.data, resultatSimpleSchema);
}

export async function definirServicesPublics(input: {
  data: { inscriptionsOuvertes: boolean; resultatsEnLigne: boolean };
}) {
  return await appeler("services", input.data, resultatSimpleSchema);
}

export async function creerCodeResultats(input: { data: { eleveId: string } }) {
  return await appeler("create-results-code", input.data, codeSchema);
}
