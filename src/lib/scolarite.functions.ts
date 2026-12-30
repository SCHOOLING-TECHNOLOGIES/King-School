import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { chargerActeur, ErreurMetier, etablissementAbonne, ecrireJournal, executer, supabaseAdmin } from "@/lib/comptes.server";
import { detailsSchema, photoSchema } from "@/lib/dossier";
import { effacerFichiers, enregistrerPhoto, rangerFiche } from "@/lib/dossiers.server";
import { refuserDoublon } from "@/lib/doublons.server";
import { exigerCapacite } from "@/lib/plafonds.server";
import type { Role } from "@/lib/roles";
import { DOMAINES } from "@/lib/bulletin-rdc";

const db = supabaseAdmin as unknown as SupabaseClient<any>;
const idSchema = z.string().uuid();
const texteNom = z.string().trim().min(2, "Saisissez au moins 2 caractères.").max(80);

export interface ClasseListe {
  id: string;
  anneeScolaire: string;
  niveau: string;
  section: string;
  fraisUsd: number;
  archivee: boolean;
  nombreEleves: number;
}

export interface EleveListe {
  id: string;
  matricule: string;
  nom: string;
  postnom: string;
  prenom: string;
  dateNaissance: string | null;
  sexe: "F" | "M" | null;
  adresse: string;
  classeId: string | null;
  classe: string;
  archive: boolean;
  parents: { id: string; nom: string; lien: string }[];
  historique: { ancienneClasse: string; nouvelleClasse: string; date: string; motif: string }[];
}

function exigerEcole(etablissementId: string | null): string {
  if (!etablissementId) throw new ErreurMetier("Cette action nécessite un compte rattaché à une école.");
  return etablissementId;
}

async function classesDeEcole(etablissementId: string) {
  const { data, error } = await db
    .from("classes")
    .select("id, annee_scolaire, niveau, section, frais_usd, archivee")
    .eq("etablissement_id", etablissementId)
    .order("niveau")
    .order("section");
  if (error) throw error;
  return data ?? [];
}

/** Rôles autorisés à inscrire un élève, tenir sa fiche et l'archiver. */
const peutInscrire = (role: Role) => role === "dir" || role === "direction" || role === "admin";

export const listerClasses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ClasseListe[]> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role === "plateforme" || !acteur.etablissementId) return [];
    let classeIds: string[] | null = null;
    if (acteur.role === "prof") {
      const { data, error } = await db.from("matieres").select("classe_id")
        .eq("etablissement_id", acteur.etablissementId).eq("professeur_id", acteur.userId);
      if (error) throw error;
      classeIds = [...new Set((data ?? []).map((x: any) => x.classe_id))];
      if (!classeIds.length) return [];
    } else if (acteur.role === "parent") {
      const { data, error } = await db.from("student_parents").select("student_id")
        .eq("etablissement_id", acteur.etablissementId).eq("parent_user_id", acteur.userId);
      if (error) throw error;
      const eleveIds = (data ?? []).map((x: any) => x.student_id);
      if (!eleveIds.length) return [];
      const { data: elevesParents, error: erreurEleves } = await db.from("students").select("classe_id")
        .eq("etablissement_id", acteur.etablissementId).in("id", eleveIds);
      if (erreurEleves) throw erreurEleves;
      classeIds = [...new Set((elevesParents ?? []).map((x: any) => x.classe_id).filter(Boolean))];
      if (!classeIds.length) return [];
    } else if (!["dir", "direction", "admin", "disc", "surv", "caisse"].includes(acteur.role)) {
      return [];
    }
    const [classes, { data: eleves, error }] = await Promise.all([
      classesDeEcole(acteur.etablissementId),
      db.from("students").select("classe_id").eq("etablissement_id", acteur.etablissementId).eq("archive", false),
    ]);
    if (error) throw error;
    const effectifs = new Map<string, number>();
    for (const eleve of eleves ?? []) {
      if (eleve.classe_id) effectifs.set(eleve.classe_id, (effectifs.get(eleve.classe_id) ?? 0) + 1);
    }
    return classes.filter((c: any) => !classeIds || classeIds.includes(c.id)).map((c: any) => ({
      id: c.id,
      anneeScolaire: c.annee_scolaire,
      niveau: c.niveau,
      section: c.section,
      fraisUsd: acteur.role === "dir" || acteur.role === "caisse" ? Number(c.frais_usd) : 0,
      archivee: c.archivee,
      nombreEleves: peutInscrire(acteur.role) ? (effectifs.get(c.id) ?? 0) : 0,
    }));
  });

export const listerEleves = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EleveListe[]> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role === "plateforme" || !acteur.etablissementId) return [];

    let classesAutorisees: string[] | null = null;
    let elevesParent: string[] | null = null;
    if (acteur.role === "prof") {
      const { data, error } = await db
        .from("matieres")
        .select("classe_id")
        .eq("etablissement_id", acteur.etablissementId)
        .eq("professeur_id", acteur.userId);
      if (error) throw error;
      classesAutorisees = [...new Set((data ?? []).map((x: any) => x.classe_id))];
      if (!classesAutorisees.length) return [];
    } else if (acteur.role === "parent") {
      const { data, error } = await db
        .from("student_parents")
        .select("student_id")
        .eq("etablissement_id", acteur.etablissementId)
        .eq("parent_user_id", acteur.userId);
      if (error) throw error;
      elevesParent = (data ?? []).map((x: any) => x.student_id);
      if (!elevesParent.length) return [];
    } else if (!["dir", "direction", "admin", "disc", "surv", "caisse"].includes(acteur.role)) {
      return [];
    }

    let requete = db
      .from("students")
      .select("id, matricule, nom, postnom, prenom, date_naissance, sexe, adresse, classe_id, archive")
      .eq("etablissement_id", acteur.etablissementId)
      .order("nom")
      .order("prenom");
    if (classesAutorisees) requete = requete.in("classe_id", classesAutorisees);
    if (elevesParent) requete = requete.in("id", elevesParent);
    const { data, error } = await requete;
    if (error) throw error;
    const rows = data ?? [];
    if (!rows.length) return [];

    const ids = rows.map((x: any) => x.id);
    const classeIds = [...new Set(rows.map((x: any) => x.classe_id).filter(Boolean))];
    const voirParents = ["dir", "direction", "admin", "parent"].includes(acteur.role);
    let requeteLiens = db.from("student_parents").select("student_id, parent_user_id, lien")
      .eq("etablissement_id", acteur.etablissementId).in("student_id", ids);
    if (acteur.role === "parent") requeteLiens = requeteLiens.eq("parent_user_id", acteur.userId);
    const [{ data: liens, error: erreurLiens }, { data: classes, error: erreurClasses }, historiqueResultat] = await Promise.all([
      voirParents ? requeteLiens : Promise.resolve({ data: [], error: null }),
      classeIds.length
        ? db.from("classes").select("id, niveau, section").in("id", classeIds)
        : Promise.resolve({ data: [], error: null }),
      peutInscrire(acteur.role)
        ? db.from("student_changements").select("student_id, ancienne_classe_id, nouvelle_classe_id, created_at, motif")
            .eq("etablissement_id", acteur.etablissementId).in("student_id", ids).order("created_at")
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (erreurLiens) throw erreurLiens;
    if (erreurClasses) throw erreurClasses;
    if (historiqueResultat.error) throw historiqueResultat.error;
    const toutesClassesIds = [...new Set((historiqueResultat.data ?? [])
      .flatMap((x: any) => [x.ancienne_classe_id, x.nouvelle_classe_id]).filter(Boolean))];
    const { data: toutesClasses, error: erreurToutesClasses } = toutesClassesIds.length
      ? await db.from("classes").select("id, niveau, section").in("id", toutesClassesIds)
      : { data: [], error: null };
    if (erreurToutesClasses) throw erreurToutesClasses;
    const parentIds = [...new Set((liens ?? []).map((x: any) => x.parent_user_id))];
    const { data: profils, error: erreurProfils } = parentIds.length
      ? await db.from("profiles").select("id, nom").in("id", parentIds)
      : { data: [], error: null };
    if (erreurProfils) throw erreurProfils;
    const classeParId = new Map((classes ?? []).map((x: any) => [x.id, `${x.niveau} ${x.section}`]));
    const toutesClassesParId = new Map((toutesClasses ?? []).map((x: any) => [x.id, `${x.niveau} ${x.section}`]));
    const profilParId = new Map((profils ?? []).map((x: any) => [x.id, x.nom]));
    const liensParEleve = new Map<string, EleveListe["parents"]>();
    for (const lien of liens ?? []) {
      const liste = liensParEleve.get(lien.student_id) ?? [];
      liste.push({ id: lien.parent_user_id, nom: profilParId.get(lien.parent_user_id) ?? "Parent", lien: lien.lien });
      liensParEleve.set(lien.student_id, liste);
    }
    const historiqueParEleve = new Map<string, EleveListe["historique"]>();
    for (const mouvement of historiqueResultat.data ?? []) {
      const liste = historiqueParEleve.get(mouvement.student_id) ?? [];
      liste.push({
        ancienneClasse: toutesClassesParId.get(mouvement.ancienne_classe_id) ?? "Sans classe",
        nouvelleClasse: toutesClassesParId.get(mouvement.nouvelle_classe_id) ?? "Classe supprimée",
        date: mouvement.created_at,
        motif: mouvement.motif,
      });
      historiqueParEleve.set(mouvement.student_id, liste);
    }
    const detailsAutorisés = ["dir", "direction", "admin", "parent"].includes(acteur.role);
    return rows.map((x: any) => ({
      id: x.id,
      matricule: x.matricule,
      nom: x.nom,
      postnom: x.postnom,
      prenom: x.prenom,
      dateNaissance: detailsAutorisés ? x.date_naissance : null,
      sexe: detailsAutorisés ? x.sexe : null,
      adresse: detailsAutorisés ? x.adresse : "",
      classeId: x.classe_id,
      classe: (x.classe_id && classeParId.get(x.classe_id)) || "Sans classe",
      archive: x.archive,
      parents: liensParEleve.get(x.id) ?? [],
      historique: historiqueParEleve.get(x.id) ?? [],
    }));
  });

/** Parents de l'école à rattacher à un élève : le nom seulement, jamais le numéro. */
export const listerParentsDisponibles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ id: string; nom: string }[]> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (!acteur.etablissementId || !peutInscrire(acteur.role)) return [];
    const { data: roles, error } = await db.from("roles_attribues").select("user_id")
      .eq("etablissement_id", acteur.etablissementId).eq("role", "parent");
    if (error) throw error;
    const ids = (roles ?? []).map((x: any) => x.user_id);
    if (!ids.length) return [];
    const { data, error: erreurProfils } = await db.from("profiles").select("id, nom")
      .in("id", ids).eq("actif", true).order("nom");
    if (erreurProfils) throw erreurProfils;
    return data ?? [];
  });

const classeSchema = z.object({
  niveau: z.enum([
    "Maternelle",
    "1re Primaire",
    "2e Primaire",
    "3e Primaire",
    "4e Primaire",
    "5e Primaire",
    "6e Primaire",
    "7e CTEB",
    "8e CTEB",
    "1re Humanités",
    "2e Humanités",
    "3e Humanités",
    "4e Humanités",
  ]),
  section: z.string().trim().min(1).max(8).transform((x) => x.toUpperCase()),
  fraisUsd: z.number().min(0).max(100000),
});

export const creerClasse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => classeSchema.parse(d))
  .handler(({ context, data }) =>
    executer(async () => {
      const acteur = await chargerActeur(context.supabase, context.userId);
      if (acteur.role !== "dir") throw new ErreurMetier("Seul le Préfet peut créer une classe.");
      const etablissementId = exigerEcole(acteur.etablissementId);
      await exigerCapacite(etablissementId, "active_classes");
      const { data: ecole, error: erreurEcole } = await db
        .from("etablissements")
        .select("annee_scolaire")
        .eq("id", etablissementId)
        .single();
      if (erreurEcole) throw erreurEcole;
      const { data: classe, error } = await db
        .from("classes")
        .insert({
          etablissement_id: etablissementId,
          annee_scolaire: ecole.annee_scolaire,
          niveau: data.niveau,
          section: data.section,
          frais_usd: data.fraisUsd,
        })
        .select("id")
        .single();
      if (error) {
        if (error.code === "23505") throw new ErreurMetier("Cette classe existe déjà pour cette année scolaire.");
        throw error;
      }
      await ecrireJournal({
        etablissementId,
        acteur,
        action: "Classe créée",
        cible: `${data.niveau} ${data.section}`,
        apres: { id: classe.id, niveau: data.niveau, section: data.section, fraisUsd: data.fraisUsd },
      });
      return { id: classe.id };
    }),
  );

export const definirArchiveClasse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ classeId: idSchema, archivee: z.boolean() }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role !== "dir") throw new ErreurMetier("Seul le Préfet peut archiver une classe.");
    const etablissementId = exigerEcole(acteur.etablissementId);
    const { data: classe, error } = await db.from("classes").select("id, niveau, section, archivee")
      .eq("id", data.classeId).eq("etablissement_id", etablissementId).maybeSingle();
    if (error) throw error;
    if (!classe) throw new ErreurMetier("Cette classe n'existe pas dans votre école.");
    if (data.archivee) {
      const { count, error: erreurEffectif } = await db.from("students").select("id", { count: "exact", head: true })
        .eq("etablissement_id", etablissementId).eq("classe_id", data.classeId).eq("archive", false);
      if (erreurEffectif) throw erreurEffectif;
      if ((count ?? 0) > 0) throw new ErreurMetier("Transférez les élèves actifs avant d'archiver cette classe.");
    } else if (classe.archivee) await exigerCapacite(etablissementId, "active_classes");
    const { error: erreurMaj } = await db.from("classes").update({ archivee: data.archivee })
      .eq("id", data.classeId).eq("etablissement_id", etablissementId);
    if (erreurMaj) throw erreurMaj;
    await ecrireJournal({ etablissementId, acteur,
      action: data.archivee ? "Classe archivée" : "Classe réactivée",
      cible: `${classe.niveau} ${classe.section}`,
      avant: { archivee: classe.archivee }, apres: { archivee: data.archivee } });
    return {};
  }));

const eleveSchema = z.object({
  nom: texteNom,
  postnom: z.string().trim().max(80).default(""),
  prenom: texteNom,
  classeId: idSchema,
  dateNaissance: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  sexe: z.enum(["F", "M"]).nullable(),
  adresse: z.string().trim().max(240).default(""),
  parents: z.array(idSchema).max(4).default([]),
  details: detailsSchema,
  photo: photoSchema,
});

export const creerEleve = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => eleveSchema.parse(d))
  .handler(({ context, data }) =>
    executer(async () => {
      const acteur = await chargerActeur(context.supabase, context.userId);
      if (!peutInscrire(acteur.role)) {
        throw new ErreurMetier("Seuls le Préfet, la Direction et le Directeur administratif peuvent inscrire un élève.");
      }
      const etablissementId = exigerEcole(acteur.etablissementId);
      if (!(await etablissementAbonne(etablissementId))) throw new ErreurMetier("En mode gratuit, l'inscription reste un brouillon temporaire sur cet appareil.");
      await exigerCapacite(etablissementId, "students");
      const { data: classe, error: erreurClasse } = await db
        .from("classes")
        .select("id, archivee")
        .eq("id", data.classeId)
        .eq("etablissement_id", etablissementId)
        .single();
      if (erreurClasse || classe.archivee) throw new ErreurMetier("Choisissez une classe active de votre école.");

      await refuserDoublon(etablissementId, data);

      if (data.parents.length) {
        const { data: roles, error } = await db
          .from("roles_attribues")
          .select("user_id")
          .eq("etablissement_id", etablissementId)
          .eq("role", "parent")
          .in("user_id", data.parents);
        if (error) throw error;
        if ((roles ?? []).length !== data.parents.length) {
          throw new ErreurMetier("Un des comptes parent sélectionnés n'appartient pas à votre école.");
        }
      }

      const { data: matricule, error: erreurMatricule } = await db.rpc("prochain_matricule", {
        _etablissement_id: etablissementId,
      });
      if (erreurMatricule || !matricule) throw erreurMatricule ?? new Error("Matricule indisponible");
      const photo = data.photo ? await enregistrerPhoto(etablissementId, data.photo) : null;
      const { data: eleve, error } = await db
        .from("students")
        .insert({
          etablissement_id: etablissementId,
          classe_id: data.classeId,
          matricule,
          nom: data.nom,
          postnom: data.postnom,
          prenom: data.prenom,
          date_naissance: data.dateNaissance,
          sexe: data.sexe,
          adresse: data.adresse,
          details: data.details,
          photo_url: photo,
        })
        .select("id")
        .single();
      if (error) {
        await effacerFichiers(etablissementId, [photo]);
        throw error;
      }

      try {
        if (data.parents.length) {
          const { error: erreurLiens } = await db.from("student_parents").insert(
            data.parents.map((parent_user_id) => ({
              etablissement_id: etablissementId,
              student_id: eleve.id,
              parent_user_id,
              lien: "Parent",
            })),
          );
          if (erreurLiens) throw erreurLiens;
        }
        await ecrireJournal({
          etablissementId,
          acteur,
          action: "Élève inscrit",
          cible: `${data.nom} ${data.prenom} · ${matricule}`,
          apres: { id: eleve.id, matricule, classeId: data.classeId, parents: data.parents.length },
        });
      } catch (e) {
        await db.from("students").delete().eq("id", eleve.id).eq("etablissement_id", etablissementId);
        await effacerFichiers(etablissementId, [photo]);
        throw e;
      }
      return { id: eleve.id, matricule, rangee: await rangerFiche(etablissementId, eleve.id, acteur.userId) };
    }),
  );

export interface MatiereListe {
  id: string;
  nom: string;
  coefficient: number;
  professeurId: string | null;
  professeurNom: string | null;
  domaine: string;
}

export const listerMatieres = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ classeId: idSchema }).parse(d))
  .handler(async ({ context, data }): Promise<MatiereListe[]> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    const etablissementId = exigerEcole(acteur.etablissementId);
    if (!["dir", "direction", "prof", "parent"].includes(acteur.role)) return [];
    const { data: classe, error: erreurClasse } = await db.from("classes").select("id")
      .eq("id", data.classeId).eq("etablissement_id", etablissementId).maybeSingle();
    if (erreurClasse) throw erreurClasse;
    if (!classe) return [];
    if (acteur.role === "prof") {
      const { data: attribution, error: erreurAttribution } = await db.from("matieres").select("id")
        .eq("classe_id", data.classeId).eq("professeur_id", acteur.userId).limit(1).maybeSingle();
      if (erreurAttribution) throw erreurAttribution;
      if (!attribution) return [];
    }
    if (acteur.role === "parent") {
      const { data: liens, error: erreurLiens } = await db.from("student_parents").select("student_id")
        .eq("etablissement_id", etablissementId).eq("parent_user_id", acteur.userId);
      if (erreurLiens) throw erreurLiens;
      const elevesIds = (liens ?? []).map((x: any) => x.student_id);
      if (!elevesIds.length) return [];
      const { data: enfant, error: erreurEnfant } = await db.from("students").select("id")
        .eq("classe_id", data.classeId).in("id", elevesIds).maybeSingle();
      if (erreurEnfant) throw erreurEnfant;
      if (!enfant) return [];
    }
    let requete = db.from("matieres").select("id, nom, coefficient, professeur_id, domaine")
      .eq("classe_id", data.classeId).eq("etablissement_id", etablissementId).order("nom");
    if (acteur.role === "prof") requete = requete.eq("professeur_id", acteur.userId);
    const { data: matieres, error } = await requete;
    if (error) throw error;
    const ids = [...new Set((matieres ?? []).map((x: any) => x.professeur_id).filter(Boolean))];
    const { data: profils, error: erreurProfils } = ids.length
      ? await db.from("profiles").select("id, nom").in("id", ids)
      : { data: [], error: null };
    if (erreurProfils) throw erreurProfils;
    const noms = new Map((profils ?? []).map((x: any) => [x.id, x.nom]));
    return (matieres ?? []).map((x: any) => ({
      id: x.id,
      nom: x.nom,
      coefficient: Number(x.coefficient),
      professeurId: x.professeur_id,
      professeurNom: x.professeur_id ? (noms.get(x.professeur_id) ?? "Professeur") : null,
      domaine: x.domaine,
    }));
  });

export const creerMatiere = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    classeId: idSchema,
    nom: z.string().trim().min(2).max(80),
    coefficient: z.number().positive().max(100),
    professeurId: idSchema.nullable(),
    domaine: z.enum(["", ...DOMAINES]).default(""),
  }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role !== "dir") throw new ErreurMetier("Seul le Préfet peut gérer les matières.");
    const etablissementId = exigerEcole(acteur.etablissementId);
    const { data: classe, error: erreurClasse } = await db.from("classes").select("id, archivee")
      .eq("id", data.classeId).eq("etablissement_id", etablissementId).maybeSingle();
    if (erreurClasse) throw erreurClasse;
    if (!classe || classe.archivee) throw new ErreurMetier("Cette classe est introuvable ou archivée.");
    if (data.professeurId) {
      const { data: role, error } = await db.from("roles_attribues").select("user_id")
        .eq("user_id", data.professeurId).eq("etablissement_id", etablissementId).eq("role", "prof").maybeSingle();
      if (error) throw error;
      if (!role) throw new ErreurMetier("Choisissez un compte Professeur de votre école.");
    }
    const { data: matiere, error } = await db.from("matieres").insert({
      etablissement_id: etablissementId,
      classe_id: data.classeId,
      nom: data.nom,
      coefficient: data.coefficient,
      professeur_id: data.professeurId,
      domaine: data.domaine || "Autres branches",
    }).select("id").single();
    if (error) {
      if (error.code === "23505") throw new ErreurMetier("Cette matière existe déjà dans la classe.");
      throw error;
    }
    await ecrireJournal({ etablissementId, acteur, action: "Matière ajoutée", cible: data.nom,
      apres: { id: matiere.id, classeId: data.classeId, coefficient: data.coefficient, professeurId: data.professeurId } });
    return { id: matiere.id };
  }));

export const definirArchiveEleve = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ eleveId: idSchema, archive: z.boolean() }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (!peutInscrire(acteur.role)) {
      throw new ErreurMetier("Seuls le Préfet, la Direction et le Directeur administratif peuvent archiver un élève.");
    }
    const etablissementId = exigerEcole(acteur.etablissementId);
    const { data: avant, error } = await db.from("students").select("id, nom, prenom, archive")
      .eq("id", data.eleveId).eq("etablissement_id", etablissementId).maybeSingle();
    if (error) throw error;
    if (!avant) throw new ErreurMetier("Cet élève n'existe pas dans votre école.");
    if (avant.archive && !data.archive) await exigerCapacite(etablissementId, "students");
    const { error: erreurMaj } = await db.from("students").update({ archive: data.archive })
      .eq("id", data.eleveId).eq("etablissement_id", etablissementId);
    if (erreurMaj) throw erreurMaj;
    await ecrireJournal({ etablissementId, acteur,
      action: data.archive ? "Élève archivé" : "Élève réactivé",
      cible: `${avant.nom} ${avant.prenom}`,
      avant: { archive: avant.archive }, apres: { archive: data.archive } });
    return {};
  }));

export const modifierEleve = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    eleveId: idSchema,
    nom: texteNom,
    postnom: z.string().trim().max(80).default(""),
    prenom: texteNom,
    dateNaissance: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    sexe: z.enum(["F", "M"]).nullable(),
    adresse: z.string().trim().max(240).default(""),
  }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (!peutInscrire(acteur.role)) {
      throw new ErreurMetier("Seuls le Préfet, la Direction et le Directeur administratif peuvent modifier la fiche d'un élève.");
    }
    const etablissementId = exigerEcole(acteur.etablissementId);
    const { data: avant, error } = await db.from("students")
      .select("nom, postnom, prenom, date_naissance, sexe, adresse")
      .eq("id", data.eleveId).eq("etablissement_id", etablissementId).maybeSingle();
    if (error) throw error;
    if (!avant) throw new ErreurMetier("Cet élève n'existe pas dans votre école.");
    const valeurs = {
      nom: data.nom, postnom: data.postnom, prenom: data.prenom,
      date_naissance: data.dateNaissance, sexe: data.sexe, adresse: data.adresse,
    };
    const { error: erreurMaj } = await db.from("students").update(valeurs)
      .eq("id", data.eleveId).eq("etablissement_id", etablissementId);
    if (erreurMaj) throw erreurMaj;
    await ecrireJournal({ etablissementId, acteur, action: "Fiche élève modifiée", cible: `${data.nom} ${data.prenom}`,
      avant, apres: valeurs });
    return { rangee: await rangerFiche(etablissementId, data.eleveId, acteur.userId) };
  }));

export const changerClasseEleve = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    eleveId: idSchema,
    nouvelleClasseId: idSchema,
    motif: z.string().trim().max(240).default(""),
  }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (!peutInscrire(acteur.role)) {
      throw new ErreurMetier("Seuls le Préfet, la Direction et le Directeur administratif peuvent changer la classe d'un élève.");
    }
    const etablissementId = exigerEcole(acteur.etablissementId);
    const [{ data: eleve, error: erreurEleve }, { data: classe, error: erreurClasse }] = await Promise.all([
      db.from("students").select("id, nom, prenom, classe_id, archive").eq("id", data.eleveId)
        .eq("etablissement_id", etablissementId).maybeSingle(),
      db.from("classes").select("id, archivee").eq("id", data.nouvelleClasseId)
        .eq("etablissement_id", etablissementId).maybeSingle(),
    ]);
    if (erreurEleve) throw erreurEleve;
    if (erreurClasse) throw erreurClasse;
    if (!eleve) throw new ErreurMetier("Cet élève n'existe pas dans votre école.");
    if (!classe || classe.archivee) throw new ErreurMetier("Choisissez une classe active de votre école.");
    if (eleve.archive) throw new ErreurMetier("Réactivez d'abord l'élève avant de changer sa classe.");
    if (eleve.classe_id === classe.id) throw new ErreurMetier("L'élève est déjà dans cette classe.");
    const ancienneClasseId = eleve.classe_id;
    const { error: erreurMaj } = await db.from("students").update({ classe_id: classe.id })
      .eq("id", eleve.id).eq("etablissement_id", etablissementId);
    if (erreurMaj) throw erreurMaj;
    const { error: erreurHistorique } = await db.from("student_changements").insert({
      etablissement_id: etablissementId,
      student_id: eleve.id,
      ancienne_classe_id: ancienneClasseId,
      nouvelle_classe_id: classe.id,
      auteur_id: acteur.userId,
      motif: data.motif,
    });
    if (erreurHistorique) {
      await db.from("students").update({ classe_id: ancienneClasseId }).eq("id", eleve.id);
      throw erreurHistorique;
    }
    await ecrireJournal({ etablissementId, acteur, action: "Changement de classe",
      cible: `${eleve.nom} ${eleve.prenom}`,
      avant: { classeId: ancienneClasseId }, apres: { classeId: classe.id, motif: data.motif } });
    return { rangee: await rangerFiche(etablissementId, eleve.id, acteur.userId) };
  }));
