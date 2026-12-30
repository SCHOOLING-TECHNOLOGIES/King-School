import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { chargerActeur, ecrireJournal, ErreurMetier, etablissementAbonne, executer, supabaseAdmin, type ActeurVerifie } from "./comptes.server";
import { detailsSchema, photoSchema, type Details } from "./dossier";
import { effacerFichiers, enregistrerPhoto, ficheEleve, lireFichier, rangerFiche, versBase64 } from "./dossiers.server";
import type { Fiche } from "./inscription";

const db = supabaseAdmin as unknown as SupabaseClient<any>;
const id = z.string().uuid();

function exigerDossier(acteur: ActeurVerifie): string {
  if (!acteur.etablissementId || !["dir", "direction", "admin"].includes(acteur.role)) {
    throw new ErreurMetier("Seuls le Préfet, la Direction et le Directeur administratif ouvrent les dossiers des élèves.");
  }
  return acteur.etablissementId;
}

export const obtenirDossier = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ eleveId: id }).parse(d))
  .handler(({ context, data }) => executer(async (): Promise<{ fiche: Fiche; details: Details; photo: string | null }> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    const etablissementId = exigerDossier(acteur);
    const { fiche, photo } = await ficheEleve(etablissementId, data.eleveId);
    return { fiche, details: fiche.details, photo: photo && versBase64(photo) };
  }));

/** La fiche est refaite avec les données du jour, puis rangée. */
export const produireFiche = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ eleveId: id }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    const etablissementId = exigerDossier(acteur);
    const { pdf } = await ficheEleve(etablissementId, data.eleveId);
    if (await etablissementAbonne(etablissementId)) await rangerFiche(etablissementId, data.eleveId, acteur.userId);
    return { pdf: versBase64(await pdf()) };
  }));

/** `photo` : absente = inchangée, null = retirée. */
export const enregistrerDossier = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ eleveId: id, details: detailsSchema, photo: photoSchema.unwrap().optional() }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    const etablissementId = exigerDossier(acteur);
    if (!(await etablissementAbonne(etablissementId))) throw new ErreurMetier("Le mode gratuit ne permet pas d'enregistrer un dossier.");
    const { data: e, error } = await db.from("students").select("nom, prenom, matricule, photo_url").eq("id", data.eleveId).eq("etablissement_id", etablissementId).maybeSingle();
    if (error) throw error;
    if (!e) throw new ErreurMetier("Cet élève n'existe pas dans votre école.");
    const chemin = data.photo ? await enregistrerPhoto(etablissementId, data.photo) : undefined;
    const { error: erreurMaj } = await db.from("students").update({
      details: data.details, ...(data.photo === undefined ? {} : { photo_url: chemin ?? null }),
    }).eq("id", data.eleveId).eq("etablissement_id", etablissementId);
    if (erreurMaj) { await effacerFichiers(etablissementId, [chemin]); throw erreurMaj; }
    if (data.photo !== undefined) await effacerFichiers(etablissementId, [e.photo_url]);
    // Le journal cite les champs, jamais les données de santé ou les numéros.
    await ecrireJournal({ etablissementId, acteur, action: "Dossier d'élève mis à jour", cible: `${e.nom} ${e.prenom} · ${e.matricule}`,
      apres: { champs: Object.keys(data.details), photo: data.photo === undefined ? "inchangée" : data.photo ? "ajoutée" : "retirée" } });
    return { rangee: await rangerFiche(etablissementId, data.eleveId, acteur.userId) };
  }));

export interface DocumentClasse { id: string; eleveId: string; type: "fiche" | "bulletin"; date: string }
export interface DossierClasse { eleves: { id: string; nom: string; matricule: string; documents: DocumentClasse[] }[]; sansFiche: string[] }

export const listerDossierClasse = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ classeId: id }).parse(d))
  .handler(async ({ context, data }): Promise<DossierClasse> => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    const etablissementId = exigerDossier(acteur);
    let requete = db.from("documents_eleves").select("id, student_id, type, created_at").eq("etablissement_id", etablissementId).eq("classe_id", data.classeId);
    // Le Directeur administratif ne lit jamais les notes, donc jamais les bulletins.
    if (acteur.role === "admin") requete = requete.eq("type", "fiche");
    const [{ data: documents, error }, { data: actuels, error: erreurEleves }] = await Promise.all([
      requete,
      db.from("students").select("id").eq("etablissement_id", etablissementId).eq("classe_id", data.classeId).eq("archive", false),
    ]);
    if (error) throw error;
    if (erreurEleves) throw erreurEleves;
    const ids = [...new Set([...(actuels ?? []).map((e) => e.id), ...(documents ?? []).map((d) => d.student_id)])];
    if (!ids.length) return { eleves: [], sansFiche: [] };
    const { data: eleves, error: erreurNoms } = await db.from("students").select("id, nom, postnom, prenom, matricule")
        .eq("etablissement_id", etablissementId).in("id", ids).order("nom").order("prenom");
    if (erreurNoms) throw erreurNoms;
    const avecFiche = new Set((documents ?? []).filter((d) => d.type === "fiche").map((d) => d.student_id));
    return {
      eleves: (eleves ?? []).map((e) => ({
        id: e.id, nom: [e.nom, e.postnom, e.prenom].filter(Boolean).join(" "), matricule: e.matricule,
        documents: (documents ?? []).filter((d) => d.student_id === e.id).map((d) => ({ id: d.id, eleveId: e.id, type: d.type, date: d.created_at })),
      })),
      sansFiche: (actuels ?? []).map((e) => e.id).filter((x) => !avecFiche.has(x)),
    };
  });

/** Crée ou refait les fiches, dix au plus par appel. */
export const genererFiches = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ eleveIds: z.array(id).min(1).max(10) }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    const etablissementId = exigerDossier(acteur);
    if (!(await etablissementAbonne(etablissementId))) throw new ErreurMetier("Le mode gratuit ne permet pas de ranger des documents.");
    let rangees = 0;
    for (const eleveId of data.eleveIds) if (await rangerFiche(etablissementId, eleveId, acteur.userId)) rangees++;
    return { rangees };
  }));

export const lireDocument = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ documentId: id }).parse(d))
  .handler(({ context, data }) => executer(async () => {
    const acteur = await chargerActeur(context.supabase, context.userId);
    const etablissementId = exigerDossier(acteur);
    const { data: d, error } = await db.from("documents_eleves").select("chemin, type").eq("id", data.documentId).eq("etablissement_id", etablissementId).maybeSingle();
    if (error) throw error;
    if (!d || (acteur.role === "admin" && d.type === "bulletin")) throw new ErreurMetier("Document introuvable.");
    const octets = await lireFichier(etablissementId, d.chemin);
    if (!octets) throw new ErreurMetier("Ce document n'est plus disponible. Générez-le à nouveau.");
    return { pdf: versBase64(octets) };
  }));
