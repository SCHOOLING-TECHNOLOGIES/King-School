import { z } from "zod";

import { supabase } from "@/integrations/supabase/client";

const ecoleOuverteSchema = z.object({
  id: z.string().uuid(),
  nom: z.string().trim().min(1),
  ville: z.string(),
  anneeScolaire: z.string().trim().min(1),
  niveaux: z.array(z.string().trim().min(1)).min(1)
    .refine((niveaux) => new Set(niveaux).size === niveaux.length, "Les niveaux ne doivent pas être dupliqués."),
}).strict();

export const ecolesOuvertesSchema = z.array(ecoleOuverteSchema);
export type EcoleOuverte = z.infer<typeof ecoleOuverteSchema>;

/**
 * Lit uniquement le catalogue public des écoles via Supabase Edge Functions.
 * Aucun secret serveur n'est utilisé par le navigateur.
 */
export async function listerEcolesOuvertes(): Promise<EcoleOuverte[]> {
  const { data, error } = await supabase.functions.invoke<unknown>("inscriptions-public", {
    method: "GET",
  });

  if (error) {
    throw new Error("La liste des écoles ne peut pas être chargée.");
  }

  return ecolesOuvertesSchema.parse(data);
}
