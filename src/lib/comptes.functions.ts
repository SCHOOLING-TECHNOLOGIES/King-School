import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import {
  ErreurMetier,
  chargerActeur,
  chargerCible,
  creerCompteInterne,
  definirActif,
  definirMotDePasse,
  ecrireJournal,
  executer,
  exigerGestion,
  motDePasseValide,
  supabaseAdmin,
} from "./comptes.server";
import { ROLES_GERES_PAR_PREFET } from "./permissions";
import { LIBELLE_ROLE, estRole, type Role } from "./roles";
import { normaliserTelephone } from "./telephone";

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

export interface Contexte {
  userId: string;
  statut: "actif" | "desactive" | "non_configure";
  nom: string;
  telephone: string;
  role: Role | null;
  doitChangerMdp: boolean;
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
      return { ...base, statut: "non_configure", role: null, etablissement: null };
    }
    const { data: valide } = await supabase.rpc("has_role", { _user_id: userId, _role: r.role });
    if (valide !== true) {
      return { ...base, statut: "desactive", role: r.role, etablissement: null };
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
    return { ...base, statut: "actif", role: r.role, etablissement };
  });

export interface CompteListe {
  id: string;
  nom: string;
  telephone: string;
  role: Role;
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
    const { data: roles, error } = await supabase
      .from("user_roles")
      .select("user_id, role")
      .eq("etablissement_id", acteur.etablissementId);
    if (error) throw error;
    const ids = roles.map((x) => x.user_id);
    if (ids.length === 0) return [];
    const { data: profils, error: erreurProfils } = await supabase
      .from("profiles")
      .select("id, nom, telephone, actif, doit_changer_mdp")
      .in("id", ids);
    if (erreurProfils) throw erreurProfils;
    const roleDe = new Map(roles.map((x) => [x.user_id, x.role]));
    return profils
      .flatMap((p): CompteListe[] => {
        const role = roleDe.get(p.id);
        if (!estRole(role)) return [];
        return [
          {
            id: p.id,
            nom: p.nom,
            telephone: p.telephone,
            role,
            actif: p.actif,
            doitChangerMdp: p.doit_changer_mdp,
            estMoi: p.id === userId,
          },
        ];
      })
      .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  });

/** Comptes institutionnels du Ministère, visibles uniquement par la Plateforme. */
export const listerComptesMinistere = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CompteListe[]> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role !== "plateforme") return [];
    const { data: roles, error } = await supabaseAdmin.from("user_roles")
      .select("user_id, role").eq("role", "minedu_admin").is("etablissement_id", null);
    if (error) throw error;
    const ids = roles.map((x) => x.user_id);
    if (!ids.length) return [];
    const { data: profils, error: erreurProfils } = await supabaseAdmin.from("profiles")
      .select("id, nom, telephone, actif, doit_changer_mdp").in("id", ids);
    if (erreurProfils) throw erreurProfils;
    return (profils ?? []).map((profil) => ({
      id: profil.id, nom: profil.nom, telephone: profil.telephone, role: "minedu_admin",
      actif: profil.actif, doitChangerMdp: profil.doit_changer_mdp, estMoi: profil.id === acteur.userId,
    })).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  });

/** La Plateforme crée un compte Ministère isolé, sans établissement. */
export const creerCompteMinistere = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ nom: nomSchema, telephone: telephoneSchema, motDePasse: motDePasseSchema }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    exigerGestion(acteur, { role: "minedu_admin", etablissementId: null });
    const id = await creerCompteInterne({
      nom: data.nom, telephone: data.telephone, role: "minedu_admin", etablissementId: null, motDePasse: data.motDePasse,
    });
    await ecrireJournal({ etablissementId: null, acteur, action: "Compte Ministère créé",
      cible: `${data.nom} · ${LIBELLE_ROLE.minedu_admin}`,
      apres: { nom: data.nom, telephone: data.telephone, role: "minedu_admin" } });
    return { id };
  }));

/** Le Préfet crée un compte dans sa propre école. */
export const creerCompte = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        nom: nomSchema,
        telephone: telephoneSchema,
        role: z.enum(ROLES_GERES_PAR_PREFET as [Role, ...Role[]]),
        motDePasse: motDePasseSchema,
      })
      .parse(d),
  )
  .handler(({ context, data }) =>
    executer(async () => {
      const acteur = await chargerActeur(context.supabase, context.userId);
      const cible = { role: data.role, etablissementId: acteur.etablissementId };
      exigerGestion(acteur, cible);
      const id = await creerCompteInterne({ ...data, etablissementId: acteur.etablissementId });
      await ecrireJournal({
        etablissementId: acteur.etablissementId,
        acteur,
        action: "Compte créé",
        cible: `${data.nom} · ${LIBELLE_ROLE[data.role]}`,
        apres: { nom: data.nom, telephone: data.telephone, role: data.role },
      });
      return { id };
    }),
  );

/** Désactive ou réactive un compte (Préfet : son école ; Plateforme : les Préfets). */
export const definirCompteActif = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: idSchema, actif: z.boolean() }).parse(d))
  .handler(({ context, data }) =>
    executer(async () => {
      const acteur = await chargerActeur(context.supabase, context.userId);
      const cible = await chargerCible(data.userId);
      exigerGestion(acteur, cible);
      await definirActif(cible.userId, data.actif);
      await ecrireJournal({
        etablissementId: cible.etablissementId,
        acteur,
        action: data.actif ? "Compte réactivé" : "Compte désactivé",
        cible: `${cible.nom} · ${LIBELLE_ROLE[cible.role]}`,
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
      const cible = await chargerCible(data.userId);
      exigerGestion(acteur, cible);
      await definirMotDePasse(cible.userId, data.motDePasse, true);
      await ecrireJournal({
        etablissementId: cible.etablissementId,
        acteur,
        action: "Mot de passe réinitialisé",
        cible: `${cible.nom} · ${LIBELLE_ROLE[cible.role]}`,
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
      ? await supabase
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
          telephone: p.telephone,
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
