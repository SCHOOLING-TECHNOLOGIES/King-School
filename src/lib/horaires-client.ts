import { z } from "zod";

import { supabase } from "@/integrations/supabase/client";

const operationSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true) }).passthrough(),
  z.object({ ok: z.literal(false), erreur: z.string().min(1) }).strict(),
]);

export interface Horaire {
  id: string;
  classeId: string;
  classe: { id: string; niveau: string; section: string; annee_scolaire: string } | null;
  matiereId: string;
  matiere: string;
  professeur: string | null;
  professeurId: string | null;
  jour: number;
  periode: number;
  heureDebut: string | null;
  heureFin: string | null;
}

export type OperationHoraire =
  | { ok: true; id?: string }
  | { ok: false; erreur: string };

async function call(action: string, data: unknown): Promise<Record<string, unknown> & { ok: boolean }> {
  const { data: raw, error } = await supabase.functions.invoke<unknown>("scolarite-admin", {
    method: "POST",
    body: { action, data },
  });
  if (error) throw new Error("La demande n'a pas abouti. Vérifiez votre connexion puis réessayez.");
  return operationSchema.parse(raw) as Record<string, unknown> & { ok: boolean };
}

export async function listerHoraires(): Promise<Horaire[]> {
  const result = await call("list-schedules", {});
  if (!result.ok) throw new Error(String(result.erreur ?? "Horaires indisponibles."));
  return z.array(z.object({
    id: z.string().uuid(),
    classeId: z.string().uuid(),
    classe: z.object({ id: z.string().uuid(), niveau: z.string(), section: z.string(), annee_scolaire: z.string() }).strict().nullable(),
    matiereId: z.string().uuid(),
    matiere: z.string(),
    professeur: z.string().nullable(),
    professeurId: z.string().uuid().nullable(),
    jour: z.number().int(),
    periode: z.number().int(),
    heureDebut: z.string().nullable(),
    heureFin: z.string().nullable(),
  }).strict()).parse(result.horaires);
}

export const definirHoraire = ({ data }: {
  data: { classeId: string; matiereId: string; jour: number; periode: number; heureDebut: string | null; heureFin: string | null };
}): Promise<OperationHoraire> =>
  call("set-schedule", data) as Promise<OperationHoraire>;

export const supprimerHoraire = ({ data }: { data: { horaireId: string } }): Promise<OperationHoraire> =>
  call("delete-schedule", data) as Promise<OperationHoraire>;
