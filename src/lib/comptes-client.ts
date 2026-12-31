import { z } from "zod";

import { supabase } from "@/integrations/supabase/client";
import { ROLES, type Role } from "@/lib/roles";

const roleSchema = z.enum(ROLES);
const espaceSchema = z.object({
  role: roleSchema,
  etablissementId: z.string().uuid().nullable(),
  etablissementNom: z.string().nullable(),
}).strict();

export const contexteSchema = z.object({
  userId: z.string().uuid(),
  statut: z.enum(["actif", "desactive", "non_configure"]),
  nom: z.string(),
  telephone: z.string(),
  role: roleSchema.nullable(),
  roles: z.array(roleSchema),
  espaces: z.array(espaceSchema),
  doitChangerMdp: z.boolean(),
  baseAJour: z.boolean().optional(),
  etablissement: z.object({
    id: z.string().uuid(),
    nom: z.string(),
    ville: z.string(),
    anneeScolaire: z.string(),
  }).strict().nullable(),
}).strict();

export type Contexte = z.infer<typeof contexteSchema>;

export const compteListeSchema = z.object({
  id: z.string().uuid(),
  nom: z.string(),
  telephone: z.string(),
  role: roleSchema,
  roles: z.array(roleSchema),
  actif: z.boolean(),
  doitChangerMdp: z.boolean(),
  estMoi: z.boolean(),
}).strict();

export type CompteListe = z.infer<typeof compteListeSchema>;

export const ecoleListeSchema = z.object({
  id: z.string().uuid(),
  nom: z.string(),
  ville: z.string(),
  anneeScolaire: z.string(),
  actif: z.boolean(),
  prefets: z.array(z.object({
    id: z.string().uuid(),
    nom: z.string(),
    telephone: z.string(),
    actif: z.boolean(),
    doitChangerMdp: z.boolean(),
  }).strict()),
}).strict();

export type EcoleListe = z.infer<typeof ecoleListeSchema>;

export const compteMinistereSchema = z.object({
  id: z.string().uuid(),
  nom: z.string(),
  telephone: z.string(),
  actif: z.boolean(),
  doitChangerMdp: z.boolean(),
}).strict();

export type CompteMinistere = z.infer<typeof compteMinistereSchema>;

const operationSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true) }).passthrough(),
  z.object({ ok: z.literal(false), erreur: z.string().min(1) }).strict(),
]);

export type OperationResult<T extends object> =
  | ({ ok: true } & T)
  | { ok: false; erreur: string };

async function call<T>(action: string, data: unknown = {}): Promise<T> {
  const { data: raw, error } = await supabase.functions.invoke<unknown>("comptes-admin", {
    method: "POST",
    body: { action, data },
  });
  if (error) throw new Error("La demande n'a pas abouti. Vérifiez votre connexion puis réessayez.");
  return raw as T;
}

async function query<T>(action: string, schema: z.ZodType<T>): Promise<T> {
  return schema.parse(await call<unknown>(action));
}

async function mutate<T extends object>(action: string, schema: z.ZodType<T>, data: unknown): Promise<OperationResult<T>> {
  const raw = await call<unknown>(action, data);
  const parsed = operationSchema.parse(raw);
  if (!parsed.ok) return { ok: false, erreur: parsed.erreur };
  const { ok: _ok, ...value } = parsed;
  return { ok: true, ...schema.parse(value) };
}

export async function obtenirContexte(): Promise<Contexte> {
  return await query("get-context", contexteSchema);
}

export async function choisirRoleActif(input: { data: { role: Role; etablissementId: string | null } }) {
  return await mutate("choose-active-role", z.object({}).strict(), input.data);
}

export async function listerComptes(): Promise<CompteListe[]> {
  return await query("list-accounts", z.array(compteListeSchema));
}

export async function creerCompte(input: { data: {
  nom: string; telephone: string; roles: Role[]; motDePasse: string;
} }): Promise<OperationResult<{ id: string }>> {
  return await mutate("create-account", z.object({ id: z.string().uuid() }).strict(), input.data);
}

export async function definirRolesCompte(input: { data: { userId: string; roles: Role[] } }) {
  return await mutate("set-account-roles", z.object({}).strict(), input.data);
}

export async function voirTelephoneCompte(input: { data: { userId: string } }) {
  return await mutate("reveal-phone", z.object({ telephone: z.string() }).strict(), input.data);
}

export async function definirCompteActif(input: { data: { userId: string; actif: boolean } }) {
  return await mutate("set-account-active", z.object({}).strict(), input.data);
}

export async function reinitialiserMotDePasse(input: { data: { userId: string; motDePasse: string } }) {
  return await mutate("reset-account-password", z.object({}).strict(), input.data);
}

export async function changerMotDePasse(input: { data: { actuel: string; nouveau: string } }) {
  return await mutate("change-own-password", z.object({}).strict(), input.data);
}

export async function listerEcoles(): Promise<EcoleListe[]> {
  return await query("list-schools", z.array(ecoleListeSchema));
}

export async function creerEcole(input: { data: {
  nom: string; ville: string; anneeScolaire: string;
  prefetNom: string; prefetTelephone: string; motDePasse: string;
} }): Promise<OperationResult<{ id: string; prefetId: string }>> {
  return await mutate("create-school", z.object({
    id: z.string().uuid(), prefetId: z.string().uuid(),
  }).strict(), input.data);
}

export async function listerComptesMinistere(): Promise<CompteMinistere[]> {
  return await query("list-ministry-accounts", z.array(compteMinistereSchema));
}

export async function creerCompteMinistere(input: { data: {
  nom: string; telephone: string; motDePasse: string;
} }): Promise<OperationResult<{ id: string }>> {
  return await mutate("create-ministry-account", z.object({ id: z.string().uuid() }).strict(), input.data);
}
