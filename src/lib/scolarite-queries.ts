import { z } from "zod";

import { supabase } from "@/integrations/supabase/client";

export const classeListeSchema = z.object({
  id: z.string().uuid(),
  anneeScolaire: z.string(),
  niveau: z.string(),
  section: z.string(),
  fraisUsd: z.number().nonnegative(),
  archivee: z.boolean(),
  nombreEleves: z.number().int().nonnegative(),
}).strict();

export const eleveListeSchema = z.object({
  id: z.string().uuid(),
  matricule: z.string(),
  nom: z.string(),
  postnom: z.string(),
  prenom: z.string(),
  dateNaissance: z.string().nullable(),
  sexe: z.enum(["F", "M"]).nullable(),
  adresse: z.string(),
  classeId: z.string().uuid().nullable(),
  classe: z.string(),
  archive: z.boolean(),
  parents: z.array(z.object({
    id: z.string().uuid(),
    nom: z.string(),
    lien: z.string(),
  }).strict()),
  historique: z.array(z.object({
    ancienneClasse: z.string(),
    nouvelleClasse: z.string(),
    date: z.string(),
    motif: z.string(),
  }).strict()),
}).strict();

export const matiereListeSchema = z.object({
  id: z.string().uuid(),
  nom: z.string(),
  coefficient: z.number().nonnegative(),
  professeurId: z.string().uuid().nullable(),
  professeurNom: z.string().nullable(),
  domaine: z.string(),
}).strict();

export const parentDisponibleSchema = z.object({
  id: z.string().uuid(),
  nom: z.string(),
}).strict();

export type ClasseListe = z.infer<typeof classeListeSchema>;
export type EleveListe = z.infer<typeof eleveListeSchema>;
export type MatiereListe = z.infer<typeof matiereListeSchema>;
export type ParentDisponible = z.infer<typeof parentDisponibleSchema>;

async function appeler<T>(
  action: "list-classes" | "list-students" | "list-parents" | "list-subjects",
  schema: z.ZodType<T>,
  data: Record<string, unknown> = {},
): Promise<T> {
  const { data: payload, error } = await supabase.functions.invoke<unknown>("scolarite-queries", {
    method: "POST",
    body: { action, data },
  });
  if (error) throw new Error("Les données scolaires ne sont pas disponibles. Vérifiez votre connexion puis réessayez.");
  return schema.parse(payload);
}

export async function listerClasses(): Promise<ClasseListe[]> {
  return await appeler("list-classes", z.array(classeListeSchema));
}

export async function listerEleves(): Promise<EleveListe[]> {
  return await appeler("list-students", z.array(eleveListeSchema));
}

export async function listerParentsDisponibles(): Promise<ParentDisponible[]> {
  return await appeler("list-parents", z.array(parentDisponibleSchema));
}

export async function listerMatieres(input: { data: { classeId: string } }): Promise<MatiereListe[]> {
  return await appeler("list-subjects", z.array(matiereListeSchema), { classId: input.data.classeId });
}
