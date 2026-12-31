import { z } from "zod";

import { supabase } from "@/integrations/supabase/client";
import type { Details } from "@/lib/dossier";
import type { Fiche } from "@/lib/inscription";

const operationSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true) }).passthrough(),
  z.object({ ok: z.literal(false), erreur: z.string().min(1) }).strict(),
]);

export type OperationResult<T extends object> =
  | ({ ok: true } & T)
  | { ok: false; erreur: string };

async function invoke<T extends object>(action: string, data: unknown): Promise<OperationResult<T>> {
  const { data: raw, error } = await supabase.functions.invoke<unknown>("scolarite-admin", {
    method: "POST",
    body: { action, data },
  });
  if (error) throw new Error("La demande n'a pas abouti. Vérifiez votre connexion puis réessayez.");
  const parsed = operationSchema.parse(raw);
  if (!parsed.ok) return { ok: false, erreur: parsed.erreur };
  const { ok: _ok, ...payload } = parsed;
  return { ok: true, ...(payload as T) };
}

export interface DocumentClasse {
  id: string;
  eleveId: string;
  type: "fiche" | "bulletin";
  date: string;
}
export interface DossierClasse {
  eleves: { id: string; nom: string; matricule: string; documents: DocumentClasse[] }[];
  sansFiche: string[];
}

export const obtenirDossier = ({ data }: { data: { eleveId: string } }) =>
  invoke<{ fiche: Fiche; details: Details; photo: string | null }>("read-dossier", data);

export const produireFiche = ({ data }: { data: { eleveId: string } }) =>
  invoke<{ pdf: string; rangee: boolean }>("produce-fiche", data);

export const enregistrerDossier = ({ data }: {
  data: { eleveId: string; details: Details; photo?: string | null };
}) => invoke<{ rangee: boolean }>("save-dossier", data);

export async function listerDossierClasse({ data }: { data: { classeId: string } }): Promise<DossierClasse> {
  const result = await invoke<DossierClasse>("list-class-documents", data);
  if (!result.ok) throw new Error(result.erreur);
  return { eleves: result.eleves, sansFiche: result.sansFiche };
}

export const genererFiches = ({ data }: { data: { eleveIds: string[] } }) =>
  invoke<{ rangees: number }>("generate-fiches", data);

export const lireDocument = ({ data }: { data: { documentId: string } }) =>
  invoke<{ pdf: string }>("read-document", data);
