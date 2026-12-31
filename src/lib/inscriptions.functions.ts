import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { chargerActeur, ecrireJournal, ErreurMetier, etablissementAbonne, executer, supabaseAdmin, type ActeurVerifie } from "./comptes.server";
import { baseAncienne } from "./base-a-jour";
import { effacerFichiers, enregistrerPhoto, lireFichier, rangerFiche, versBase64 } from "./dossiers.server";
import { refuserDoublon } from "./doublons.server";
import { normaliserIdentiteEleve } from "./identite-eleve";
import { demandeSchema, nouveauCode, normaliserCode, type Fiche } from "./inscription";
import { exigerCapacite } from "./plafonds.server";
import { fichePdf } from "./pdf.server";
import { empreinte, limiter } from "./public.server";

const db = supabaseAdmin as unknown as SupabaseClient<any>;
const id = z.string().uuid();
const COLONNES = `id, annee_scolaire, niveau, nom, postnom, prenom, sexe, date_naissance, lieu_naissance, adresse, ecole_provenance,
  responsable_nom, responsable_lien, responsable_telephone, details, photo_chemin, statut, motif_refus, created_at, student_id`;

// ——— Partie publique : sans compte, limitée par visiteur ———

export interface EcoleOuverte { id: string; nom: string; ville: string; anneeScolaire: string; niveaux: string[] }

/** Écoles abonnées qui ont ouvert leurs inscriptions, avec les niveaux de leurs classes actives. */
export const listerEcolesOuvertes = createServerFn({ method: "GET" }).handler(async (): Promise<EcoleOuverte[]> => {
  const { data: ecoles, error } = await db.from("etablissements").select("id, nom, ville, annee_scolaire")
    .eq("actif", true).eq("inscriptions_ouvertes", true).order("nom");
  // Sans la mise à jour de la base, aucune école n'a pu ouvrir ses inscriptions.
  if (error && baseAncienne(error)) return [];
  if (error) throw error;
  const abonnees = (await Promise.all((ecoles ?? []).map(async (e) => ((await etablissementAbonne(e.id)) ? [e] : [])))).flat();
  if (!abonnees.length) return [];
  const { data: classes, error: erreurClasses } = await db.from("classes").select("etablissement_id, annee_scolaire, niveau")
    .in("etablissement_id", abonnees.map((e) => e.id)).eq("archivee", false);
  if (erreurClasses) throw erreurClasses;
  return abonnees.map((e) => ({
    id: e.id, nom: e.nom, ville: e.ville, anneeScolaire: e.annee_scolaire,
    niveaux: [...new Set((classes ?? []).filter((c) => c.etablissement_id === e.id && c.annee_scolaire === e.annee_scolaire).map((c) => c.niveau as string))]
      .sort((a, b) => a.localeCompare(b, "fr", { numeric: true })),
  })).filter((e) => e.niveaux.length);
});

/** Le numéro vient du navigateur : si la réponse se perd, un second envoi retrouve le même dossier. */
export const deposerDemande = createServerFn({ method: "POST" })
  .inputValidator((d) => demandeSchema.parse(d))
  .handler(({ data }) => executer(async () => {
    await limiter("inscription", 20, 60);
    await limiter("inscription-ecole", 300, 1440, data.etablissementId);
    const { data: ecole, error } = await db.from("etablissements").select("nom, annee_scolaire")
      .eq("id", data.etablissementId).eq("actif", true).eq("inscriptions_ouvertes", true).maybeSingle();
    if (error) throw error;
    if (!ecole || !(await etablissementAbonne(data.etablissementId))) throw new ErreurMetier("Cette école ne reçoit pas de demandes en ligne pour le moment.");
    const { data: classe, error: erreurClasse } = await db.from("classes").select("id").eq("etablissement_id", data.etablissementId)
      .eq("annee_scolaire", ecole.annee_scolaire).eq("niveau", data.niveau).eq("archivee", false).limit(1).maybeSingle();
    if (erreurClasse) throw erreurClasse;
    if (!classe) throw new ErreurMetier("Cette classe n'est plus proposée par l'école.");
    const cle = await empreinte(data.numero);
    const { lieuNaissance, ecoleProvenance = "", responsableNom, responsableLien, responsableTelephone, ...details } = data.details;
    const photo = data.photo ? await enregistrerPhoto(data.etablissementId, data.photo) : null;
    const { error: erreurAjout } = await db.from("demandes_inscription").insert({
      etablissement_id: data.etablissementId, annee_scolaire: ecole.annee_scolaire, empreinte: cle,
      identite: normaliserIdentiteEleve(data), niveau: data.niveau, nom: data.nom, postnom: data.postnom, prenom: data.prenom,
      sexe: data.sexe, date_naissance: data.dateNaissance, lieu_naissance: lieuNaissance, adresse: data.adresse,
      ecole_provenance: ecoleProvenance, responsable_nom: responsableNom, responsable_lien: responsableLien,
      responsable_telephone: responsableTelephone, details, photo_chemin: photo,
    });
    if (erreurAjout) {
      try {
        await effacerFichiers(data.etablissementId, [photo]);
      } catch (erreurNettoyage) {
        // Aucun dossier n'existe encore pour conserver ce chemin : laisser une trace exploitable pour une reprise.
        console.error("NETTOYAGE_STORAGE_A_REPRENDRE", {
          etablissementId: data.etablissementId,
          chemin: photo,
          erreur: erreurNettoyage instanceof Error ? erreurNettoyage.message : String(erreurNettoyage),
        });
        throw new ErreurMetier("La demande n'a pas été enregistrée et le nettoyage de sa photo doit être repris.");
      }
    }
    if (erreurAjout && erreurAjout.code !== "23505") throw erreurAjout;
    // La fiche rendue est celle qui est enregistrée, même après un second envoi.
    const { data: enregistree, error: erreurLecture } = await db.from("demandes_inscription").select(COLONNES).eq("empreinte", cle).eq("etablissement_id", data.etablissementId).maybeSingle();
    if (erreurLecture) throw erreurLecture;
    if (!enregistree) {
      throw new ErreurMetier("Une demande est déjà en attente pour cet enfant dans cette école. Suivez-la avec son numéro de dossier ou adressez-vous à l'école.");
    }
    return documents(enregistree, versFiche(enregistree, ecole.nom, null), data.etablissementId, data.numero);
  }));

/** La demande est déjà enregistrée : un PDF impossible à produire ne doit pas la faire échouer. */
async function documents(d: any, fiche: Fiche, etablissementId: string, code?: string): Promise<{ fiche: Fiche; photo: string | null; pdf: string | null }> {
  let chemin: string | null = d.photo_chemin;
  if (d.student_id) {
    const { data: eleve, error } = await db.from("students").select("photo_url").eq("id", d.student_id).eq("etablissement_id", etablissementId).maybeSingle();
    if (error) throw error;
    chemin = eleve?.photo_url ?? null;
  }
  const photo = chemin ? await lireFichier(etablissementId, chemin) : null;
  const complete = code ? { ...fiche, numero: `INS-${code.slice(0, 5)}-${code.slice(5)}` } : fiche;
  const pdf = await fichePdf(complete, photo).then(versBase64).catch((e) => { console.error("PDF non produit", e); return null; });
  return { fiche: complete, photo: photo && versBase64(photo), pdf };
}

function versFiche(d: any, ecole: string, eleve: { matricule: string; classe: string } | null): Fiche {
  return {
    ecole, anneeScolaire: d.annee_scolaire, statut: d.statut, motifRefus: d.motif_refus, matricule: eleve?.matricule ?? null,
    classe: eleve?.classe || d.niveau, nom: d.nom, postnom: d.postnom, prenom: d.prenom, sexe: d.sexe, dateNaissance: d.date_naissance,
    adresse: d.adresse, date: d.created_at,
    details: {
      ...d.details, lieuNaissance: d.lieu_naissance, ecoleProvenance: d.ecole_provenance, responsableNom: d.responsable_nom,
      responsableLien: d.responsable_lien, responsableTelephone: d.responsable_telephone,
    },
  };
}

async function elevesInscrits(ids: string[], etablissementId: string) {
  const eleves = new Map<string, { matricule: string; classe: string }>();
  if (!ids.length) return eleves;
  const { data, error } = await db.from("students").select("id, matricule, classe_id").in("id", ids).eq("etablissement_id", etablissementId);
  if (error) throw error;
  const { data: classes, error: erreurClasses } = await db.from("classes").select("id, niveau, section")
    .in("id", [...new Set((data ?? []).map((e) => e.classe_id).filter(Boolean))]).eq("etablissement_id", etablissementId);
  if (erreurClasses) throw erreurClasses;
  const noms = new Map((classes ?? []).map((c) => [c.id, `${c.niveau} ${c.section}`]));
  for (const e of data ?? []) eleves.set(e.id, { matricule: e.matricule, classe: noms.get(e.classe_id) ?? "" });
  return eleves;
}

/** Fiche complète d'un dossier : numéro secret et date de naissance sont tous deux nécessaires. */
export const suivreDemande = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ numero: z.string().max(40), dateNaissance: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(d))
  .handler(({ data }) => executer(async () => {
    await limiter("suivi", 30, 15);
    const code = normaliserCode(data.numero);
    const { data: d, error } = code
      ? await db.from("demandes_inscription").select(`${COLONNES}, etablissement_id`).eq("empreinte", await empreinte(code))
          .eq("date_naissance", data.dateNaissance).maybeSingle<any>()
      : { data: null, error: null };
    if (error) throw error;
    if (!d) throw new ErreurMetier("Aucun dossier ne correspond à ce numéro et à cette date de naissance.");
    const { data: ecole, error: erreurEcole } = await db.from("etablissements").select("nom").eq("id", d.etablissement_id).single();
    if (erreurEcole) throw erreurEcole;
    const eleve = d.student_id ? (await elevesInscrits([d.student_id], d.etablissement_id)).get(d.student_id) ?? null : null;
    return documents(d, versFiche(d, ecole.nom, eleve), d.etablissement_id, code!);
  }));

// ——— Partie école : Préfet, Direction et Directeur administratif ———

function exigerInscription(acteur: ActeurVerifie): string {
  if (!acteur.etablissementId || !["dir", "direction", "admin"].includes(acteur.role)) {
    throw new ErreurMetier("Seuls le Préfet, la Direction et le Directeur administratif traitent les inscriptions.");
  }
  return acteur.etablissementId;
}

export interface DemandeListe { id: string; niveau: string; fiche: Fiche }

export const listerDemandes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ inscriptionsOuvertes: boolean; resultatsEnLigne: boolean; abonne: boolean; demandes: DemandeListe[] }> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    const etablissementId = exigerInscription(acteur);
    const [{ data: ecole, error }, { data: demandes, error: erreurDemandes }, abonne] = await Promise.all([
      db.from("etablissements").select("nom, inscriptions_ouvertes, resultats_en_ligne").eq("id", etablissementId).single(),
      db.from("demandes_inscription").select(COLONNES).eq("etablissement_id", etablissementId).order("created_at", { ascending: false }).limit(500),
      etablissementAbonne(etablissementId),
    ]);
    if (error) throw error;
    if (erreurDemandes) throw erreurDemandes;
    const lignes = (demandes ?? []) as any[];
    const eleves = await elevesInscrits(lignes.map((d) => d.student_id).filter(Boolean), etablissementId);
    return {
      inscriptionsOuvertes: ecole.inscriptions_ouvertes, resultatsEnLigne: ecole.resultats_en_ligne, abonne,
      demandes: lignes.map((d) => ({ id: d.id, niveau: d.niveau, fiche: versFiche(d, ecole.nom, eleves.get(d.student_id) ?? null) })),
    };
  });

/** Photo et PDF d'une demande, chargés seulement à son ouverture. */
export const lireDemande = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ demandeId: id }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    const etablissementId = exigerInscription(acteur);
    const [{ data: d, error }, { data: ecole, error: erreurEcole }] = await Promise.all([
      db.from("demandes_inscription").select(COLONNES).eq("id", data.demandeId).eq("etablissement_id", etablissementId).maybeSingle<any>(),
      db.from("etablissements").select("nom").eq("id", etablissementId).single(),
    ]);
    if (error) throw error;
    if (erreurEcole) throw erreurEcole;
    if (!d) throw new ErreurMetier("Demande introuvable.");
    const eleve = d.student_id ? (await elevesInscrits([d.student_id], etablissementId)).get(d.student_id) ?? null : null;
    return documents(d, versFiche(d, ecole.nom, eleve), etablissementId);
  }));

export const accepterDemande = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ demandeId: id, classeId: id }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    const etablissementId = exigerInscription(acteur);
    if (!(await etablissementAbonne(etablissementId))) throw new ErreurMetier("Le mode gratuit ne permet pas d'enregistrer une inscription.");
    const { data: d, error } = await db.from("demandes_inscription").select("nom, postnom, prenom, date_naissance")
      .eq("id", data.demandeId).eq("etablissement_id", etablissementId).maybeSingle();
    if (error) throw error;
    if (!d) throw new ErreurMetier("Demande introuvable.");
    await exigerCapacite(etablissementId, "students");
    await refuserDoublon(etablissementId, { nom: d.nom, postnom: d.postnom, prenom: d.prenom, dateNaissance: d.date_naissance });
    const { data: eleve, error: erreurAccord } = await db.rpc("accepter_demande_inscription", {
      _demande_id: data.demandeId, _classe_id: data.classeId, _acteur_id: acteur.userId,
    });
    if (erreurAccord?.message?.includes("INSCRIPTION:")) throw new ErreurMetier(erreurAccord.message.split("INSCRIPTION:").at(-1)!.trim());
    if (erreurAccord) throw erreurAccord;
    const inscrit = eleve as { eleveId: string; matricule: string };
    return { matricule: inscrit.matricule, rangee: await rangerFiche(etablissementId, inscrit.eleveId, acteur.userId) };
  }));

export const refuserDemande = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ demandeId: id, motif: z.string().trim().min(3, "Indiquez le motif du refus.").max(240) }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    const etablissementId = exigerInscription(acteur);
    const { data: demande, error } = await db.from("demandes_inscription")
      .select("id, nom, prenom, photo_chemin, statut")
      .eq("id", data.demandeId).eq("etablissement_id", etablissementId).maybeSingle();
    if (error) throw error;
    if (!demande) throw new ErreurMetier("Demande introuvable.");

    let d = demande;
    let nouveauRefus = false;
    if (demande.statut === "en_attente") {
      const { data: refusee, error: erreurRefus } = await db.from("demandes_inscription")
        .update({ statut: "refusee", motif_refus: data.motif, traite_par: acteur.userId, traite_le: new Date().toISOString() })
        .eq("id", data.demandeId).eq("etablissement_id", etablissementId).eq("statut", "en_attente")
        .select("id, nom, prenom, photo_chemin, statut").maybeSingle();
      if (erreurRefus) throw erreurRefus;
      if (!refusee) throw new ErreurMetier("Cette demande a déjà été traitée.");
      d = refusee;
      nouveauRefus = true;
    } else if (demande.statut !== "refusee" || !demande.photo_chemin) {
      throw new ErreurMetier("Cette demande a déjà été traitée.");
    }

    // Journaliser la décision avant le nettoyage : un échec Storage ne doit pas perdre l'audit.
    if (nouveauRefus) {
      await ecrireJournal({
        etablissementId, acteur, action: "Inscription en ligne refusée",
        cible: `${d.nom} ${d.prenom}`, apres: { demande: data.demandeId, motif: data.motif },
      });
    }

    // Si une suppression précédente a échoué, la demande refusée garde son chemin et peut être relancée.
    if (d.photo_chemin) {
      await effacerFichiers(etablissementId, [d.photo_chemin]);
      const { error: erreurPhoto } = await db.from("demandes_inscription").update({ photo_chemin: null })
        .eq("id", data.demandeId).eq("etablissement_id", etablissementId)
        .eq("statut", "refusee").eq("photo_chemin", d.photo_chemin);
      if (erreurPhoto) throw erreurPhoto;
    }
    return {};
  }));

/** Le Préfet ouvre ou ferme les services visibles sans compte. */
export const definirServicesPublics = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ inscriptionsOuvertes: z.boolean(), resultatsEnLigne: z.boolean() }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (acteur.role !== "dir" || !acteur.etablissementId) throw new ErreurMetier("Seul le Préfet peut ouvrir ou fermer ces services.");
    const { error } = await db.from("etablissements")
      .update({ inscriptions_ouvertes: data.inscriptionsOuvertes, resultats_en_ligne: data.resultatsEnLigne }).eq("id", acteur.etablissementId);
    if (error) throw error;
    await ecrireJournal({ etablissementId: acteur.etablissementId, acteur, action: "Services en ligne modifiés", cible: "École", apres: data });
    return {};
  }));

/** Nouveau code de résultats, montré une seule fois. L'ancien cesse de fonctionner. Réservé aux rôles qui lisent déjà les notes. */
export const creerCodeResultats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ eleveId: id }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    if (!acteur.etablissementId || !["dir", "direction"].includes(acteur.role)) throw new ErreurMetier("Seuls le Préfet et la Direction créent un code de résultats.");
    const { data: eleve, error } = await db.from("students").select("nom, prenom, matricule").eq("id", data.eleveId)
      .eq("etablissement_id", acteur.etablissementId).eq("archive", false).maybeSingle();
    if (error) throw error;
    if (!eleve) throw new ErreurMetier("Élève introuvable.");
    const code = nouveauCode();
    const { error: erreurCode } = await db.from("acces_resultats")
      .upsert({ student_id: data.eleveId, empreinte: await empreinte(normaliserCode(code)!), created_at: new Date().toISOString() }, { onConflict: "student_id" });
    if (erreurCode) throw erreurCode;
    await ecrireJournal({ etablissementId: acteur.etablissementId, acteur, action: "Code de résultats créé", cible: `${eleve.nom} ${eleve.prenom} · ${eleve.matricule}` });
    return { code };
  }));
