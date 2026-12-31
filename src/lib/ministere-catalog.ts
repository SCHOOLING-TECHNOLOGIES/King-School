import { createClientOnlyFn } from "@tanstack/react-start";

export interface GroupeAnonymeMinistere {
  nom: string;
  eleves: number | null;
  filles: number | null;
  garcons: number | null;
}

export interface StatistiquesMinistere {
  ecoles: number | null;
  classes: number | null;
  enseignants: number | null;
  total: GroupeAnonymeMinistere;
  presence: number | null;
  parVille: Array<GroupeAnonymeMinistere & { ecoles: number }>;
  parNiveau: GroupeAnonymeMinistere[];
}

/** Le serveur Edge contrôle l'identité MINEDU et valide le schéma anonymisé. */
export const obtenirStatistiquesMinistere = createClientOnlyFn(async (): Promise<StatistiquesMinistere> => {
  const { supabase } = await import("@/integrations/supabase/client");
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();

  if (sessionError || !sessionData.session) {
    throw new Error("Connectez-vous avec un compte Ministère autorisé.");
  }

  const { data, error } = await supabase.functions.invoke<{ statistiques?: StatistiquesMinistere }>(
    "ministere-statistiques",
    { body: {} },
  );

  if (error || !data?.statistiques) {
    throw new Error("Les statistiques Ministère ne sont pas activées ou ne sont pas disponibles.");
  }

  return data.statistiques;
});
