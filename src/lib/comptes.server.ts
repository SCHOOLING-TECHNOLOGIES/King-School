// Aide serveur pour les comptes : jamais importé par un composant.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database, Json } from "@/integrations/supabase/types";

import { accesValide } from "./acces-compte";
import { baseAncienne, MESSAGE_BASE_ANCIENNE } from "./base-a-jour";
import { peutGererCompte, type Acteur, type CibleCompte } from "./permissions";
import { ROLES, estRole, type Role } from "./roles";
import { identifiantInterne } from "./telephone";

type Client = SupabaseClient<Database>;

/** Tables et fonctions absentes des types générés (voir docs/propositions-schema). */
const db = supabaseAdmin as unknown as SupabaseClient<any>;

/** Erreur attendue, dont le message peut être montré à l'utilisateur. */
export class ErreurMetier extends Error {}

export type Echec = { ok: false; erreur: string };

export async function executer<T extends object>(
  fn: () => Promise<T>,
): Promise<({ ok: true } & T) | Echec> {
  try {
    const resultat = await fn();
    return { ok: true, ...resultat };
  } catch (e) {
    if (e instanceof ErreurMetier) return { ok: false, erreur: e.message };
    console.error(e);
    if (baseAncienne(e)) return { ok: false, erreur: MESSAGE_BASE_ANCIENNE };
    return { ok: false, erreur: "Une erreur est survenue. Réessayez." };
  }
}

/** Transforme un refus « COMPTE: … » de la base en message lisible. */
export function erreurCompte(error: { message?: string }): never {
  const message = error.message ?? "";
  if (message.includes("COMPTE:")) throw new ErreurMetier(message.split("COMPTE:").at(-1)!.trim());
  throw error;
}

/** Rôles attribués, par compte. Le rôle de user_roles est toujours le rôle actif. */
export async function rolesAttribues(userIds: string[]): Promise<Map<string, Role[]>> {
  const roles = new Map<string, Role[]>();
  if (!userIds.length) return roles;
  const { data, error } = await db.from("roles_attribues").select("user_id, role").in("user_id", userIds);
  // Base pas encore mise à jour : chaque compte garde son rôle unique et peut se connecter.
  if (error && baseAncienne(error)) return roles;
  if (error) throw error;
  for (const ligne of data ?? []) {
    if (estRole(ligne.role)) roles.set(ligne.user_id, [...(roles.get(ligne.user_id) ?? []), ligne.role]);
  }
  for (const liste of roles.values()) liste.sort((a, b) => ROLES.indexOf(a) - ROLES.indexOf(b));
  return roles;
}

/** Dernière fois où la base a été trouvée à jour ; revérifié toutes les dix minutes, car un retour en arrière reste possible. */
let baseVerifieeLe = 0;

/** Faux tant que la dernière évolution de docs/propositions-schema ou l'une des migrations 0004 à 0006 manque. */
export async function baseAJour(): Promise<boolean> {
  if (Date.now() - baseVerifieeLe < 600_000) return true;
  const essais = await Promise.all(
    ["paiements", "convocations", "horaires_cours", "documents_eleves"].map((table) => db.from(table).select("id").limit(1)),
  );
  if (essais.some(({ error }) => baseAncienne(error))) return false;
  // Une panne de réseau ne dit rien de l'état de la base : on revérifiera.
  if (essais.every(({ error }) => !error)) baseVerifieeLe = Date.now();
  return true;
}

export interface ActeurVerifie extends Acteur {
  nom: string;
}

/** Only a current FlexMobile subscription with a verified successful payment grants persistent school writes. */
export async function etablissementAbonne(etablissementId: string): Promise<boolean> {
  return (await abonnementActif(etablissementId)) !== null;
}

/** Abonnement payé et en cours de l'école. Une simulation ou un essai n'en est jamais un. */
export async function abonnementActif(etablissementId: string): Promise<{ id: string; planId: string } | null> {
  const { data: abonnements, error } = await supabaseAdmin.from("ks3_subscriptions")
    .select("id, plan_id")
    .eq("school_id", etablissementId)
    .eq("status", "active")
    .eq("provider", "flexmobile")
    .gt("current_period_end", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  const abonnement = abonnements?.[0];
  if (!abonnement) return null;
  const { data: paiement, error: erreurPaiement } = await supabaseAdmin.from("ks3_flexmobile_transactions")
    .select("id")
    .eq("subscription_id", abonnement.id)
    .eq("provider", "flexmobile")
    .eq("status", "succeeded")
    .eq("signature_verified", true)
    .limit(1)
    .maybeSingle();
  if (erreurPaiement) throw erreurPaiement;
  return paiement ? { id: abonnement.id, planId: abonnement.plan_id } : null;
}

/** Charge le rôle du compte connecté et vérifie côté base qu'il est toujours valable. */
export async function chargerActeur(supabase: Client, userId: string): Promise<ActeurVerifie> {
  const [{ data: r }, { data: p }] = await Promise.all([
    supabase.from("user_roles").select("role, etablissement_id").eq("user_id", userId).maybeSingle(),
    supabase.from("profiles").select("nom, actif").eq("id", userId).maybeSingle(),
  ]);
  if (!r || !p || !estRole(r.role)) throw new ErreurMetier("Votre compte n'est pas configuré.");
  const valide = await accesValide(supabase, { role: r.role, actif: p.actif, etablissementId: r.etablissement_id });
  if (!valide) throw new ErreurMetier("Votre compte n'a plus accès à cette action.");
  return { userId, role: r.role, etablissementId: r.etablissement_id, nom: p.nom };
}

export interface Cible extends CibleCompte {
  userId: string;
  roles: readonly Role[];
  nom: string;
  telephone: string;
  actif: boolean;
}

export async function chargerCible(userId: string): Promise<Cible> {
  const [{ data: r }, { data: p }, attribues] = await Promise.all([
    supabaseAdmin
      .from("user_roles")
      .select("role, etablissement_id")
      .eq("user_id", userId)
      .maybeSingle(),
    supabaseAdmin.from("profiles").select("nom, telephone, actif").eq("id", userId).maybeSingle(),
    rolesAttribues([userId]),
  ]);
  if (!r || !p || !estRole(r.role)) throw new ErreurMetier("Compte introuvable.");
  return {
    userId,
    role: r.role,
    roles: attribues.get(userId) ?? [r.role],
    etablissementId: r.etablissement_id,
    nom: p.nom,
    telephone: p.telephone,
    actif: p.actif,
  };
}

export function exigerGestion(acteur: Acteur, cible: CibleCompte): void {
  if (!peutGererCompte(acteur, cible)) {
    throw new ErreurMetier("Action non autorisée pour votre profil.");
  }
}

export async function ecrireJournal(entree: {
  etablissementId: string | null;
  acteur: ActeurVerifie;
  action: string;
  cible?: string;
  avant?: Json;
  apres?: Json;
}): Promise<void> {
  const { error } = await supabaseAdmin.from("journal").insert({
    etablissement_id: entree.etablissementId,
    auteur_id: entree.acteur.userId,
    auteur_nom: entree.acteur.nom,
    action: entree.action,
    cible: entree.cible ?? null,
    avant: entree.avant ?? null,
    apres: entree.apres ?? null,
  });
  if (error) throw error;
}

/** Crée le compte de connexion, sa fiche et son rôle. Annule tout si une étape échoue. */
export async function creerCompteInterne(entree: {
  nom: string;
  telephone: string;
  role: Role;
  etablissementId: string | null;
  motDePasse: string;
}): Promise<string> {
  const { data: existant } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("telephone", entree.telephone)
    .maybeSingle();
  if (existant) throw new ErreurMetier("Ce numéro de téléphone est déjà utilisé par un compte.");

  const { data: cree, error: erreurAuth } = await supabaseAdmin.auth.admin.createUser({
    email: identifiantInterne(entree.telephone),
    password: entree.motDePasse,
    email_confirm: true,
  });
  if (erreurAuth || !cree.user) {
    console.error(erreurAuth);
    throw new ErreurMetier("Le compte n'a pas pu être créé. Vérifiez le numéro et le mot de passe.");
  }
  const id = cree.user.id;
  const { error: erreurProfil } = await supabaseAdmin
    .from("profiles")
    .insert({ id, nom: entree.nom, telephone: entree.telephone });
  const { error: erreurRole } = erreurProfil
    ? { error: erreurProfil }
    : await db
        .from("user_roles")
        .insert({ user_id: id, role: entree.role, etablissement_id: entree.etablissementId });
  if (erreurProfil || erreurRole) {
    await supabaseAdmin.auth.admin.deleteUser(id);
    throw erreurProfil ?? erreurRole;
  }
  return id;
}

/** Vérifie un mot de passe sans toucher à la session en cours. */
export async function motDePasseValide(telephone: string, motDePasse: string): Promise<boolean> {
  const url = process.env["SUPABASE_URL"];
  const cle = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !cle) throw new Error("Configuration du backend manquante");
  const client = createClient(url, cle, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (cle.startsWith("sb_") && h.get("Authorization") === `Bearer ${cle}`) {
          h.delete("Authorization");
        }
        h.set("apikey", cle);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email: identifiantInterne(telephone),
    password: motDePasse,
  });
  return !error && data.user !== null;
}

export async function definirMotDePasse(
  userId: string,
  motDePasse: string,
  provisoire: boolean,
): Promise<void> {
  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { password: motDePasse });
  if (error) {
    console.error(error);
    throw new ErreurMetier("Ce mot de passe n'a pas été accepté. Choisissez-en un autre.");
  }
  const { error: erreurProfil } = await supabaseAdmin
    .from("profiles")
    .update({ doit_changer_mdp: provisoire })
    .eq("id", userId);
  if (erreurProfil) throw erreurProfil;
}

export async function definirActif(userId: string, actif: boolean): Promise<void> {
  const { error: erreurAuth } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    ban_duration: actif ? "none" : "876000h",
  });
  if (erreurAuth) throw erreurAuth;
  const { error } = await supabaseAdmin.from("profiles").update({ actif }).eq("id", userId);
  if (error) throw error;
}

export { supabaseAdmin };
