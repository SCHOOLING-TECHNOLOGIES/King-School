import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { accesValide } from "./acces-compte";
import {
  ErreurMetier,
  chargerActeur,
  chargerCible,
  creerCompteInterne,
  definirActif,
  definirMotDePasse,
  ecrireJournal,
  erreurCompte,
  executer,
  exigerGestion,
  motDePasseValide,
  rolesAttribues,
  espacesAttribues,
  baseAJour,
  supabaseAdmin,
} from "./comptes.server";
import { ROLES_GERES_PAR_PREFET, rolesCompatibles } from "./permissions";
import { LIBELLE_ROLE, ROLES, estRole, type Role } from "./roles";
import { masquerTelephone, normaliserTelephone } from "./telephone";

const db = supabaseAdmin as unknown as SupabaseClient<any>;
const libelles = (roles: readonly Role[]) => roles.map((r) => LIBELLE_ROLE[r]).join(", ");

const nomSchema = z.string().trim().min(2, "Nom trop court").max(120);
const motDePasseSchema = z.string().min(8, "8 caractères au minimum").max(72);
const telephoneSchema = z
  .string()
  .max(30)
  .transform((valeur, ctx) => {
    const telephone = normaliserTelephone(valeur);
    if (!telephone) {
      ctx.addIssue({ code: "custom", message: "Numéro de téléphone invalide" });
      return z.NEVER;
    }
    return telephone;
  });
const idSchema = z.string().uuid();
const rolesSchema = z
  .array(z.enum(ROLES_GERES_PAR_PREFET as [Role, ...Role[]]))
  .min(1, "Choisissez au moins un rôle")
  .refine(rolesCompatibles, "Ces rôles ne peuvent pas être réunis sur un même compte");

export interface Contexte {
  userId: string;
  statut: "actif" | "desactive" | "non_configure";
  nom: string;
  telephone: string;
  /** Rôle actif : le seul utilisé pour les écrans et les contrôles d'accès. */
  role: Role | null;
  /** Rôles présents dans les espaces attribués (compatibilité d'affichage). */
  roles: Role[];
  /** Espaces précis : même rôle possible dans plusieurs écoles. */
  espaces: { role: Role; etablissementId: string | null; etablissementNom: string | null }[];
  doitChangerMdp: boolean;
  /** Faux si la base en ligne attend encore une mise à jour : certaines pages ne peuvent pas répondre. */
  baseAJour?: boolean;
  etablissement: { id: string; nom: string; ville: string; anneeScolaire: string } | null;
}

/** Compte connecté : identité, rôle et école. Lu avec les droits du compte lui-même. */
export const obtenirContexte = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<Contexte> => {
    const { supabase, userId } = context;
    const [{ data: p }, { data: r }] = await Promise.all([
      supabase
        .from("profiles")
        .select("nom, telephone, actif, doit_changer_mdp")
        .eq("id", userId)
        .maybeSingle(),
      supabase.from("user_roles").select("role, etablissement_id").eq("user_id", userId).maybeSingle(),
    ]);
    const base = {
      userId,
      nom: p?.nom ?? "",
      telephone: p?.telephone ?? "",
      doitChangerMdp: p?.doit_changer_mdp ?? false,
    };
    if (!p || !r || !estRole(r.role)) {
      return { ...base, statut: "non_configure", role: null, roles: [], espaces: [], etablissement: null };
    }
    const valide = await accesValide(supabase, { role: r.role, actif: p.actif, etablissementId: r.etablissement_id });
    if (!valide) {
      return { ...base, statut: "desactive", role: r.role, roles: [r.role], espaces: [], etablissement: null };
    }
    let etablissement: Contexte["etablissement"] = null;
    if (r.etablissement_id) {
      const { data: e } = await supabase
        .from("etablissements")
        .select("id, nom, ville, annee_scolaire")
        .eq("id", r.etablissement_id)
        .maybeSingle();
      if (e) {
        etablissement = { id: e.id, nom: e.nom, ville: e.ville, anneeScolaire: e.annee_scolaire };
      }
    }
    const [espacesAttribuesListe, aJour] = await Promise.all([espacesAttribues(userId), baseAJour()]);
    const espaces = espacesAttribuesListe.length ? espacesAttribuesListe : [{
      role: r.role, etablissementId: r.etablissement_id, etablissementNom: etablissement?.nom ?? null,
    }];
    const roles = [...new Set(espaces.map((x) => x.role))];
    return { ...base, statut: "actif", role: r.role, roles, espaces, baseAJour: aJour, etablissement };
  });

/** Change le rôle actif du compte connecté, parmi ceux que le Préfet lui a attribués. */
export const choisirRoleActif = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ role: z.enum(ROLES), etablissementId: idSchema.nullable() }).parse(d))
  .handler(({ context, data }) =>
    executer(async () => {
      await chargerActeur(context.supabase, context.userId);
      const { error } = await db.rpc("choisir_role_actif", {
        _user_id: context.userId, _role: data.role, _etablissement_id: data.etablissementId,
      });
      if (error) erreurCompte(error);
      return {};
    }),
  );

export interface CompteListe {
  id: string;
  nom: string;
  /** Numéro masqué ; le numéro complet se demande avec voirTelephoneCompte. */
  telephone: string;
  role: Role;
  roles: Role[];
  actif: boolean;
  doitChangerMdp: boolean;
  estMoi: boolean;
}

/** Comptes de l'école du Préfet connecté (les droits d'accès de la base filtrent le reste). */
export const listerComptes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CompteListe[]> => {
    const { supabase, userId } = context;
    const acteur = await chargerActeur(supabase, userId);
    if (acteur.role !== "dir" || !acteur.etablissementId) return [];
    const { data: lignes, error } = await db.from("roles_attribues")
      .select("user_id").eq("etablissement_id", acteur.etablissementId);
    if (error) throw error;
    const ids = [...new Set((lignes ?? []).map((x: any) => x.user_id as string))];
    if (ids.length === 0) return [];
    // La base ne laisse chacun lire que sa propre fiche : rôle et école sont vérifiés ci-dessus.
    const { data: profils, error: erreurProfils } = await supabaseAdmin
      .from("profiles")
      .select("id, nom, telephone, actif, doit_changer_mdp")
      .in("id", ids);
    if (erreurProfils) throw erreurProfils;
    const attribues = await rolesAttribues(ids, acteur.etablissementId);
    return profils
      .flatMap((p): CompteListe[] => {
        const rolesCompte = attribues.get(p.id) ?? [];
        const role = rolesCompte[0];
        if (!estRole(role) || !rolesCompte.length) return [];
        return [
          {
            id: p.id,
            nom: p.nom,
            telephone: masquerTelephone(p.telephone),
            role,
            roles: rolesCompte,
            actif: p.actif,
            doitChangerMdp: p.doit_changer_mdp,
            estMoi: p.id === userId,
          },
        ];
      })
      .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  });

/** Tableau d'énumération PostgreSQL, tel que l'API l'attend. */
const listeSql = (roles: readonly Role[]) => `{${roles.join(",")}}`;

/** Le Préfet crée un compte dans sa propre école. */
export const creerCompte = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        nom: nomSchema,
        telephone: telephoneSchema,
        roles: rolesSchema,
        motDePasse: motDePasseSchema,
      })
      .parse(d),
  )
  .handler(({ context, data }) =>
    executer(async () => {
      const acteur = await chargerActeur(context.supabase, context.userId);
      // Par défaut, démarrer dans l'espace établissement ; Parent est un espace complémentaire.
      const rolesOrdonnes = [...data.roles].sort((a, b) => ROLES.indexOf(a) - ROLES.indexOf(b));
      const role = rolesOrdonnes.find((r) => r !== "parent") ?? "parent";
      exigerGestion(acteur, { role, roles: rolesOrdonnes, etablissementId: acteur.etablissementId });
      const id = await creerCompteInterne({ ...data, role, etablissementId: acteur.etablissementId });
      if (rolesOrdonnes.length > 1) {
        const { error } = await db.rpc("definir_roles_compte", { _acteur_id: acteur.userId, _cible_id: id, _roles: listeSql(rolesOrdonnes) });
        if (error) {
          await supabaseAdmin.auth.admin.deleteUser(id);
          erreurCompte(error);
        }
      }
      await ecrireJournal({
        etablissementId: acteur.etablissementId,
        acteur,
        action: "Compte créé",
        cible: `${data.nom} · ${libelles(rolesOrdonnes)}`,
        apres: { nom: data.nom, telephone: masquerTelephone(data.telephone), roles: rolesOrdonnes },
      });
      return { id };
    }),
  );

/** Le Préfet définit les rôles métier d'un compte de son école. */
export const definirRolesCompte = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: idSchema, roles: rolesSchema }).parse(d))
  .handler(({ context, data }) =>
    executer(async () => {
      const acteur = await chargerActeur(context.supabase, context.userId);
      const rolesOrdonnes = [...data.roles].sort((a, b) => ROLES.indexOf(a) - ROLES.indexOf(b));
      exigerGestion(acteur, await chargerCible(data.userId, acteur.role === "dir" ? acteur.etablissementId : undefined));
      const { error } = await db.rpc("definir_roles_compte", {
        _acteur_id: acteur.userId, _cible_id: data.userId, _roles: listeSql(rolesOrdonnes),
      });
      if (error) erreurCompte(error);
      return {};
    }),
  );

/** Numéro complet d'un compte géré. Chaque consultation est inscrite au journal. */
export const voirTelephoneCompte = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: idSchema }).parse(d))
  .handler(({ context, data }) =>
    executer(async () => {
      const acteur = await chargerActeur(context.supabase, context.userId);
      const cible = await chargerCible(data.userId, acteur.role === "dir" ? acteur.etablissementId : undefined);
      exigerGestion(acteur, cible);
      await ecrireJournal({
        etablissementId: cible.etablissementId,
        acteur,
        action: "Numéro de téléphone consulté",
        cible: cible.nom,
      });
      return { telephone: cible.telephone };
    }),
  );

/** Désactive ou réactive un compte (Préfet : son école ; Plateforme : les Préfets). */
export const definirCompteActif = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: idSchema, actif: z.boolean() }).parse(d))
  .handler(({ context, data }) =>
    executer(async () => {
      const acteur = await chargerActeur(context.supabase, context.userId);
      const cible = await chargerCible(data.userId, acteur.role === "dir" ? acteur.etablissementId : undefined);
      exigerGestion(acteur, cible);
      await definirActif(cible.userId, data.actif);
      await ecrireJournal({
        etablissementId: cible.etablissementId,
        acteur,
        action: data.actif ? "Compte réactivé" : "Compte désactivé",
        cible: `${cible.nom} · ${libelles(cible.roles)}`,
        avant: { actif: cible.actif },
        apres: { actif: data.actif },
      });
      return {};
    }),
  );

/** Donne un nouveau mot de passe provisoire, à changer à la prochaine connexion. */
export const reinitialiserMotDePasse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: idSchema, motDePasse: motDePasseSchema }).parse(d))
  .handler(({ context, data }) =>
    executer(async () => {
      const acteur = await chargerActeur(context.supabase, context.userId);
      const cible = await chargerCible(data.userId, acteur.role === "dir" ? acteur.etablissementId : undefined);
      exigerGestion(acteur, cible);
      await definirMotDePasse(cible.userId, data.motDePasse, true);
      await ecrireJournal({
        etablissementId: cible.etablissementId,
        acteur,
        action: "Mot de passe réinitialisé",
        cible: `${cible.nom} · ${libelles(cible.roles)}`,
      });
      return {};
    }),
  );

/** Chacun change son propre mot de passe, en prouvant qu'il connaît l'actuel. */
export const changerMotDePasse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ actuel: z.string().min(1).max(72), nouveau: motDePasseSchema }).parse(d),
  )
  .handler(({ context, data }) =>
    executer(async () => {
      const { data: p } = await context.supabase
        .from("profiles")
        .select("nom, telephone")
        .eq("id", context.userId)
        .maybeSingle();
      if (!p) throw new ErreurMetier("Votre compte n'est pas configuré.");
      if (data.actuel === data.nouveau) {
        throw new ErreurMetier("Le nouveau mot de passe doit être différent de l'actuel.");
      }
      if (!(await motDePasseValide(p.telephone, data.actuel))) {
        throw new ErreurMetier("Le mot de passe actuel est incorrect.");
      }
      await definirMotDePasse(context.userId, data.nouveau, false);
      return {};
    }),
  );

export interface EcoleListe {
  id: string;
  nom: string;
  ville: string;
  anneeScolaire: string;
  actif: boolean;
  prefets: { id: string; nom: string; telephone: string; actif: boolean; doitChangerMdp: boolean }[];
}

/** Écoles et leurs Préfets, pour la Plateforme. */
export const listerEcoles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EcoleListe[]> => {
    const { supabase, userId } = context;
    const acteur = await chargerActeur(supabase, userId);
    if (acteur.role !== "plateforme") return [];
    const [{ data: ecoles, error }, { data: roles, error: erreurRoles }] = await Promise.all([
      supabase.from("etablissements").select("id, nom, ville, annee_scolaire, actif").order("nom"),
      supabase.from("user_roles").select("user_id, etablissement_id").eq("role", "dir"),
    ]);
    if (error) throw error;
    if (erreurRoles) throw erreurRoles;
    const ids = roles.map((x) => x.user_id);
    const { data: profils, error: erreurProfils } = ids.length
      ? await supabaseAdmin
          .from("profiles")
          .select("id, nom, telephone, actif, doit_changer_mdp")
          .in("id", ids)
      : { data: [], error: null };
    if (erreurProfils) throw erreurProfils;
    const ecoleDe = new Map(roles.map((x) => [x.user_id, x.etablissement_id]));
    return ecoles.map((e) => ({
      id: e.id,
      nom: e.nom,
      ville: e.ville,
      anneeScolaire: e.annee_scolaire,
      actif: e.actif,
      prefets: (profils ?? [])
        .filter((p) => ecoleDe.get(p.id) === e.id)
        .map((p) => ({
          id: p.id,
          nom: p.nom,
          telephone: masquerTelephone(p.telephone),
          actif: p.actif,
          doitChangerMdp: p.doit_changer_mdp,
        })),
    }));
  });

/** La Plateforme crée une école et son premier Préfet. */
export const creerEcole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        nom: nomSchema,
        ville: z.string().trim().max(80),
        anneeScolaire: z.string().trim().min(4).max(20),
        prefetNom: nomSchema,
        prefetTelephone: telephoneSchema,
        motDePasse: motDePasseSchema,
      })
      .parse(d),
  )
  .handler(({ context, data }) =>
    executer(async () => {
      const acteur = await chargerActeur(context.supabase, context.userId);
      if (acteur.role !== "plateforme") {
        throw new ErreurMetier("Action non autorisée pour votre profil.");
      }
      const { data: ecole, error } = await supabaseAdmin
        .from("etablissements")
        .insert({ nom: data.nom, ville: data.ville, annee_scolaire: data.anneeScolaire })
        .select("id")
        .single();
      if (error) throw error;
      try {
        exigerGestion(acteur, { role: "dir", etablissementId: ecole.id });
        await creerCompteInterne({
          nom: data.prefetNom,
          telephone: data.prefetTelephone,
          role: "dir",
          etablissementId: ecole.id,
          motDePasse: data.motDePasse,
        });
      } catch (e) {
        await supabaseAdmin.from("etablissements").delete().eq("id", ecole.id);
        throw e;
      }
      await ecrireJournal({
        etablissementId: ecole.id,
        acteur,
        action: "École créée",
        cible: data.nom,
        apres: { nom: data.nom, ville: data.ville, prefet: data.prefetNom },
      });
      return { id: ecole.id };
    }),
  );

export type CompteMinistere = Pick<CompteListe, "id" | "nom" | "telephone" | "actif" | "doitChangerMdp">;

/** Comptes de l'espace Ministère, pour la Plateforme. */
export const listerComptesMinistere = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CompteMinistere[]> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role !== "plateforme") return [];
    const { data: roles, error } = await db.from("user_roles").select("user_id").eq("role", "minedu_admin");
    if (error) throw error;
    const ids = (roles ?? []).map((x) => x.user_id as string);
    if (!ids.length) return [];
    const { data: profils, error: erreurProfils } = await supabaseAdmin
      .from("profiles")
      .select("id, nom, telephone, actif, doit_changer_mdp")
      .in("id", ids)
      .order("nom");
    if (erreurProfils) throw erreurProfils;
    return profils.map((p) => ({
      id: p.id,
      nom: p.nom,
      telephone: masquerTelephone(p.telephone),
      actif: p.actif,
      doitChangerMdp: p.doit_changer_mdp,
    }));
  });

export const creerCompteMinistere = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ nom: nomSchema, telephone: telephoneSchema, motDePasse: motDePasseSchema }).parse(d),
  )
  .handler(({ context, data }) =>
    executer(async () => {
      const acteur = await chargerActeur(context.supabase, context.userId);
      exigerGestion(acteur, { role: "minedu_admin", etablissementId: null });
      const id = await creerCompteInterne({ ...data, role: "minedu_admin", etablissementId: null });
      await ecrireJournal({
        etablissementId: null,
        acteur,
        action: "Compte créé",
        cible: `${data.nom} · ${LIBELLE_ROLE.minedu_admin}`,
        apres: { nom: data.nom, telephone: masquerTelephone(data.telephone), roles: ["minedu_admin"] },
      });
      return { id };
    }),
  );
