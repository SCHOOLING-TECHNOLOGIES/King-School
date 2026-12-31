import { z } from "zod";

import { supabase } from "@/integrations/supabase/client";
import type { Appreciations, Decision, ResultatRdc } from "@/lib/bulletin-rdc";

const id = z.string().uuid();
const failure = z.object({ ok: z.literal(false), erreur: z.string().min(1) }).strict();
const resultRecord = z.record(z.string(), z.unknown());

export interface EcoleBulletinClient {
  nom: string;
  ville: string;
  province: string;
  commune: string;
  code: string;
}

export interface PointsClasse {
  niveau: string;
  classe: string;
  annee: string;
  ecole: EcoleBulletinClient;
  resultat: ResultatRdc;
  eleves: {
    id: string;
    matricule: string;
    nom: string;
    appreciations: Appreciations;
    decision: Decision;
  }[];
  aClasser: { id: string; titre: string; matiere: string; date: string }[];
}

const ecoleSchema = z.object({
  nom: z.string(),
  ville: z.string(),
  province: z.string(),
  commune: z.string(),
  code: z.string(),
}).strict();

const pointsSchema = z.object({
  niveau: z.string(),
  classe: z.string(),
  annee: z.string(),
  ecole: ecoleSchema,
  resultat: resultRecord,
  eleves: z.array(z.object({
    id,
    matricule: z.string(),
    nom: z.string(),
    appreciations: z.record(z.string(), z.unknown()),
    decision: z.string(),
  }).strict()),
  aClasser: z.array(z.object({
    id, titre: z.string(), matiere: z.string(), date: z.string(),
  }).strict()),
}).strict();

type Result<T> = { ok: true } & T | { ok: false; erreur: string };

async function invoke<T>(
  action: string,
  data: Record<string, unknown>,
  schema: z.ZodType<T>,
): Promise<Result<T>> {
  const { data: payload, error } = await supabase.functions.invoke<unknown>("resultats-admin", {
    method: "POST",
    body: { action, data },
  });
  if (error) {
    return { ok: false, erreur: "L'opération sur les bulletins n'a pas abouti. Vérifiez votre connexion puis réessayez." };
  }
  const parsed = z.union([schema, failure]).parse(payload);
  if ("ok" in parsed && parsed.ok === false) return parsed;
  return { ok: true, ...(parsed as T extends Record<string, unknown> ? T : never) };
}

export async function obtenirPoints(input: { data: { classeId: string } }): Promise<Result<{ points: PointsClasse }>> {
  const response = await invoke("read-bulletin-points", input.data, z.object({ points: pointsSchema }).strict());
  if (!response.ok) return response;
  return {
    ok: true,
    points: {
      ...response.points,
      resultat: response.points.resultat as unknown as ResultatRdc,
      eleves: response.points.eleves as PointsClasse["eleves"],
    },
  };
}

export async function genererBulletins(input: {
  data: { classeId: string; eleveIds: string[] };
}): Promise<Result<{ nombre: number; pdf: string | null }>> {
  return await invoke("generate-bulletins", input.data, z.object({
    nombre: z.number().int().nonnegative(),
    pdf: z.string().nullable(),
  }).strict());
}

export async function enregistrerSuiviBulletin(input: {
  data: { eleveId: string; decision: string; appreciations: Record<string, unknown> };
}): Promise<Result<Record<string, never>>> {
  return await invoke("save-bulletin-followup", input.data, z.object({}).strict());
}

export async function classerEvaluation(input: {
  data: { evaluationId: string; colonne: string };
}): Promise<Result<Record<string, never>>> {
  return await invoke("classify-evaluation", input.data, z.object({}).strict());
}

export async function reglerBulletin(input: {
  data: {
    classeId: string;
    ecole: { province: string; commune: string; code: string };
    domaines: Record<string, string>;
  };
}): Promise<Result<Record<string, never>>> {
  return await invoke("bulletin-settings", input.data, z.object({}).strict());
}
