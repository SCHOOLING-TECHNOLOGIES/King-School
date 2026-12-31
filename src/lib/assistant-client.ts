import { z } from "zod";

import { supabase } from "@/integrations/supabase/client";

const reponseSchema = z.object({
  texte: z.string(),
  lignes: z.array(z.string()).optional(),
  onglet: z.string().optional(),
}).strict();

export const assistantResultatSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), reponse: reponseSchema }).strict(),
  z.object({ ok: z.literal(false), erreur: z.string().min(1) }).strict(),
]);

export type AssistantResultat = z.infer<typeof assistantResultatSchema>;

export async function interrogerAssistant(input: {
  data: { question: string };
}): Promise<AssistantResultat> {
  const { data, error } = await supabase.functions.invoke<unknown>("assistant", {
    method: "POST",
    body: input.data,
  });
  if (error) {
    throw new Error("La réponse n'a pas pu être préparée. Vérifiez votre connexion puis réessayez.");
  }
  return assistantResultatSchema.parse(data);
}
