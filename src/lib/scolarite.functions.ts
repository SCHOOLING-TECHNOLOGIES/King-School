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

function exigerEcole(etablissementId: string | null): string {
  if (!etablissementId) throw new ErreurMetier("Cette action nécessite un compte rattaché à une école.");
  return etablissementId;
}

/** Rôles autorisés à inscrire un élève, tenir sa fiche et l'archiver. */
const peutInscrire = (role: Role) => role === "dir" || role === "direction" || role === "admin";



/** Parents de l'école à rattacher à un élève : le nom seulement, jamais le numéro. */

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
