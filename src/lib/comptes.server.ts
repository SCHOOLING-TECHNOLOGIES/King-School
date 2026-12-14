// Aide serveur pour les comptes : jamais importé par un composant.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database, Json } from "@/integrations/supabase/types";

import { peutGererCompte, type Acteur, type CibleCompte } from "./permissions";
import { estRole, type Role } from "./roles";
import { identifiantInterne } from "./telephone";

type Client = SupabaseClient<Database>;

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
    return { ok: false, erreur: "Une erreur est survenue. Réessayez." };
  }
}

export interface ActeurVerifie extends Acteur {
  nom: string;
}

/** Only a current FlexMobile subscription with a verified successful payment grants persistent school writes. */
export async function etablissementAbonne(etablissementId: string): Promise<boolean> {
  const { data: abonnements, error } = await supabaseAdmin.from("ks3_subscriptions")
    .select("id, status, current_period_end, provider")
    .eq("school_id", etablissementId)
    .eq("status", "active")
    .eq("provider", "flexmobile")
    .gt("current_period_end", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  const abonnement = abonnements?.[0];
  if (!abonnement) return false;
  const { data: paiement, error: erreurPaiement } = await supabaseAdmin.from("ks3_flexmobile_transactions")
    .select("id")
    .eq("subscription_id", abonnement.id)
    .eq("provider", "flexmobile")
    .eq("status", "succeeded")
    .eq("signature_verified", true)
    .limit(1)
    .maybeSingle();
  if (erreurPaiement) throw erreurPaiement;
  return Boolean(paiement);
}

/** Charge le rôle du compte connecté et vérifie côté base qu'il est toujours valable. */
export async function chargerActeur(supabase: Client, userId: string): Promise<ActeurVerifie> {
  const [{ data: r }, { data: p }] = await Promise.all([
    supabase.from("user_roles").select("role, etablissement_id").eq("user_id", userId).maybeSingle(),
    supabase.from("profiles").select("nom").eq("id", userId).maybeSingle(),
  ]);
  if (!r || !p || !estRole(r.role)) throw new ErreurMetier("Votre compte n'est pas configuré.");
  const { data: valide } = await supabase.rpc("has_role", { _user_id: userId, _role: r.role });
  if (valide !== true) throw new ErreurMetier("Votre compte n'a plus accès à cette action.");
  return { userId, role: r.role, etablissementId: r.etablissement_id, nom: p.nom };
}

export interface Cible extends CibleCompte {
  userId: string;
  nom: string;
  telephone: string;
  actif: boolean;
}

export async function chargerCible(userId: string): Promise<Cible> {
  const [{ data: r }, { data: p }] = await Promise.all([
    supabaseAdmin
      .from("user_roles")
      .select("role, etablissement_id")
      .eq("user_id", userId)
      .maybeSingle(),
    supabaseAdmin.from("profiles").select("nom, telephone, actif").eq("id", userId).maybeSingle(),
  ]);
  if (!r || !p || !estRole(r.role)) throw new ErreurMetier("Compte introuvable.");
  return {
    userId,
    role: r.role,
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
    : await supabaseAdmin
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
