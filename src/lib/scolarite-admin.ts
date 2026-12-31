import { z } from "zod";

import { supabase } from "@/integrations/supabase/client";

const echecSchema = z.object({
  ok: z.literal(false),
  erreur: z.string().min(1),
}).strict();

const succesSimple = z.object({ ok: z.literal(true) }).strict();
const resultatId = z.object({
  ok: z.literal(true),
  id: z.string().uuid(),
}).strict();
const resultatEleve = z.object({
  ok: z.literal(true),
  id: z.string().uuid(),
  matricule: z.string().regex(/^KS-\d{2}-\d{4}$/),
  rangee: z.boolean(),
}).strict();
const resultatRangee = z.object({
  ok: z.literal(true),
  rangee: z.boolean(),
}).strict();

const schema = <T extends z.ZodTypeAny>(success: T) => z.discriminatedUnion("ok", [
  success,
  echecSchema,
]);

async function appeler<T>(
  action: string,
  data: Record<string, unknown>,
  responseSchema: z.ZodType<T>,
): Promise<T> {
  const { data: payload, error } = await supabase.functions.invoke<unknown>("scolarite-admin", {
    method: "POST",
    body: { action, data },
  });
  if (error) {
    throw new Error("L'opération Scolarité n'a pas abouti. Vérifiez votre connexion puis réessayez.");
  }
  return responseSchema.parse(payload);
}

export async function creerClasse(input: {
  data: { niveau: string; section: string; fraisUsd: number };
}) {
  return await appeler("create-class", input.data, schema(resultatId));
}

export async function definirArchiveClasse(input: {
  data: { classeId: string; archivee: boolean };
}) {
  return await appeler("archive-class", input.data, schema(succesSimple));
}

export async function creerEleve(input: {
  data: {
    nom: string; postnom: string; prenom: string; classeId: string;
    dateNaissance: string | null; sexe: "F" | "M" | null; adresse: string;
    parents: string[]; details: Record<string, string>; photo: string | null;
  };
}) {
  return await appeler("create-student", input.data, schema(resultatEleve));
}

export async function creerMatiere(input: {
  data: { classeId: string; nom: string; coefficient: number; professeurId: string | null; domaine: string };
}) {
  return await appeler("create-subject", input.data, schema(resultatId));
}

export async function definirArchiveEleve(input: {
  data: { eleveId: string; archive: boolean };
}) {
  return await appeler("archive-student", input.data, schema(succesSimple));
}

export async function modifierEleve(input: {
  data: {
    eleveId: string; nom: string; postnom: string; prenom: string;
    dateNaissance: string | null; sexe: "F" | "M" | null; adresse: string;
  };
}) {
  return await appeler("edit-student", input.data, schema(resultatRangee));
}

export async function changerClasseEleve(input: {
  data: { eleveId: string; nouvelleClasseId: string; motif: string };
}) {
  return await appeler("change-class", input.data, schema(resultatRangee));
}
