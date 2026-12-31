import { z } from "zod";

import { supabase } from "@/integrations/supabase/client";

const operationSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true) }).passthrough(),
  z.object({ ok: z.literal(false), erreur: z.string().min(1) }).strict(),
]);

export interface Convocation {
  id: string;
  student_id: string;
  motif: string;
  message: string;
  date_convocation: string;
  statut: "nouvelle" | "consultee" | "cloturee";
  auteur_id: string;
  consultee_le: string | null;
  cloturee_le: string | null;
  cloturee_par: string | null;
  created_at: string;
}

export type OperationConvocation =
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

export async function listerConvocations(): Promise<Convocation[]> {
  const result = await call("list-convocations", {});
  if (!result.ok) throw new Error(String(result.erreur ?? "Convocations indisponibles."));
  return z.array(z.object({
    id: z.string().uuid(),
    student_id: z.string().uuid(),
    motif: z.string(),
    message: z.string(),
    date_convocation: z.string(),
    statut: z.enum(["nouvelle", "consultee", "cloturee"]),
    auteur_id: z.string().uuid(),
    consultee_le: z.string().nullable(),
    cloturee_le: z.string().nullable(),
    cloturee_par: z.string().uuid().nullable(),
    created_at: z.string(),
  }).strict()).parse(result.convocations);
}

export const creerConvocation = ({ data }: {
  data: { eleveId: string; motif: string; message: string; date: string };
}): Promise<OperationConvocation> =>
  call("create-convocation", data) as Promise<OperationConvocation>;

export const consulterConvocation = ({ data }: { data: { convocationId: string } }): Promise<OperationConvocation> =>
  call("consult-convocation", data) as Promise<OperationConvocation>;

export const cloturerConvocation = ({ data }: { data: { convocationId: string } }): Promise<OperationConvocation> =>
  call("close-convocation", data) as Promise<OperationConvocation>;
