import { z } from "zod";

import { supabase } from "@/integrations/supabase/client";
import type { Fiche, SaisieDemande } from "@/lib/inscription";

const ecoleOuverteSchema = z.object({
  id: z.string().uuid(),
  nom: z.string().trim().min(1),
  ville: z.string(),
  anneeScolaire: z.string().trim().min(1),
  niveaux: z.array(z.string().trim().min(1)).min(1)
    .refine((niveaux) => new Set(niveaux).size === niveaux.length, "Les niveaux ne doivent pas être dupliqués."),
}).strict();

const ficheSchema = z.object({
  ecole: z.string(),
  anneeScolaire: z.string(),
  statut: z.enum(["en_attente", "acceptee", "refusee", "inscrit"]),
  motifRefus: z.string(),
  numero: z.string().optional(),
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

export const ecolesOuvertesSchema = z.array(ecoleOuverteSchema);
export const fichePubliqueSchema = ficheSchema;

const resultatPublicSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    fiche: ficheSchema,
    photo: z.string().nullable(),
    pdf: z.string().nullable(),
  }).strict(),
  z.object({
    ok: z.literal(false),
    erreur: z.string().min(1),
  }).strict(),
]);

export type EcoleOuverte = z.infer<typeof ecoleOuverteSchema>;
export type ResultatDemandePublique =
  | { ok: true; fiche: Fiche; photo: string | null; pdf: string | null }
  | { ok: false; erreur: string };

export async function listerEcolesOuvertes(): Promise<EcoleOuverte[]> {
  const { data, error } = await supabase.functions.invoke<unknown>("inscriptions-public", {
    method: "GET",
  });

  if (error) throw new Error("La liste des écoles ne peut pas être chargée.");
  return ecolesOuvertesSchema.parse(data);
}

async function appelerAction(
  action: "submit" | "follow",
  data: Record<string, unknown>,
): Promise<ResultatDemandePublique> {
  const { data: payload, error } = await supabase.functions.invoke<unknown>("inscriptions-public", {
    method: "POST",
    body: { action, data },
  });

  if (error) {
    throw new Error(
      action === "submit"
        ? "La demande n'est pas partie. Vérifiez votre connexion Internet, puis réessayez."
        : "La recherche n'a pas abouti. Vérifiez votre connexion Internet, puis réessayez.",
    );
  }
  return resultatPublicSchema.parse(payload) as ResultatDemandePublique;
}

export function deposerDemande(input: { data: SaisieDemande }): Promise<ResultatDemandePublique> {
  return appelerAction("submit", input.data as unknown as Record<string, unknown>);
}

export function suivreDemande(input: {
  data: { numero: string; dateNaissance: string };
}): Promise<ResultatDemandePublique> {
  return appelerAction("follow", input.data);
}
