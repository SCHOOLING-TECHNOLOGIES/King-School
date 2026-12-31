import { z } from "zod";

import { supabase } from "@/integrations/supabase/client";

const matiereSchema = z.object({
  matiereId: z.string().uuid(),
  nom: z.string(),
  coefficient: z.number().nonnegative(),
  moyenne: z.number().nullable(),
  complet: z.boolean(),
}).strict();

export const resultatsEleveSchema = z.object({
  ecole: z.string(),
  anneeScolaire: z.string(),
  nom: z.string(),
  matricule: z.string(),
  classe: z.string(),
  trimestres: z.array(z.object({
    titre: z.string(),
    effectif: z.number().int().nonnegative(),
    moyenne: z.number().nullable(),
    rang: z.number().int().positive().nullable(),
    complet: z.boolean(),
    matieres: z.array(matiereSchema),
  }).strict()),
}).strict();

export const resultatPublicSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), resultats: resultatsEleveSchema }).strict(),
  z.object({ ok: z.literal(false), erreur: z.string().min(1) }).strict(),
]);

export type ResultatsEleve = z.infer<typeof resultatsEleveSchema>;
export type ResultatConsultation = z.infer<typeof resultatPublicSchema>;

export async function consulterResultats(input: {
  data: { matricule: string; code: string };
}): Promise<ResultatConsultation> {
  const { data, error } = await supabase.functions.invoke<unknown>("resultats-public", {
    method: "POST",
    body: input.data,
  });
  if (error) {
    throw new Error("Les résultats ne se sont pas chargés. Vérifiez votre connexion Internet, puis réessayez.");
  }
  return resultatPublicSchema.parse(data);
}
