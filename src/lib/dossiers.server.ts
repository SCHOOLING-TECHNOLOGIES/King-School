// Fichiers privés des élèves : photo et PDF rangés par école, année, classe et élève.
import type { SupabaseClient } from "@supabase/supabase-js";

import { ErreurMetier, supabaseAdmin } from "./comptes.server";
import { TAILLE_PHOTO_MAX } from "./dossier";
import type { Fiche } from "./inscription";
import { fichePdf } from "./pdf.server";
import { cheminStorageDansEtablissement } from "./chemin-storage";

const db = supabaseAdmin as unknown as SupabaseClient<any>;
const fichiers = () => db.storage.from("dossiers-eleves");

export const versBase64 = (o: Uint8Array) => {
  let s = "";
  for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode(...o.subarray(i, i + 0x8000));
  return btoa(s);
};
const depuisBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Supabase limite chaque lecture à 1 000 lignes : une grande classe a davantage de notes. */
export async function toutLire(page: (debut: number, fin: number) => PromiseLike<{ data: any[] | null; error: any }>): Promise<any[]> {
  const lignes: any[] = [];
  for (let debut = 0; ; debut += 1000) {
    const { data, error } = await page(debut, debut + 999);
    if (error) throw error;
    lignes.push(...(data ?? []));
    if ((data ?? []).length < 1000) return lignes;
  }
}

export async function lireFichier(
  etablissementId: string,
  chemin: string | null | undefined,
): Promise<Uint8Array | null> {
  if (!cheminStorageDansEtablissement(etablissementId, chemin)) {
    console.error("Lecture Storage refusée : chemin hors établissement.");
    return null;
  }
  const { data, error } = await fichiers().download(chemin);
  if (error || !data) { console.error("Fichier illisible", error?.message); return null; }
  return new Uint8Array(await data.arrayBuffer());
}
export async function effacerFichiers(
  etablissementId: string,
  chemins: (string | null | undefined)[],
): Promise<void> {
  const demandes = chemins.filter((c): c is string => Boolean(c));
  const liste = demandes.filter((c) => cheminStorageDansEtablissement(etablissementId, c));
  if (liste.length !== demandes.length) {
    console.error("Suppression Storage refusée pour un ou plusieurs chemins hors établissement.");
  }
  if (!liste.length) return;
  const { error } = await fichiers().remove(liste);
  if (error) console.error("Fichier non effacé", error.message);
}

export async function enregistrerPhoto(etablissementId: string, base64: string): Promise<string> {
  const octets = depuisBase64(base64);
  if (octets.length > TAILLE_PHOTO_MAX || octets[0] !== 0xff || octets[1] !== 0xd8) throw new ErreurMetier("La photo est illisible ou trop lourde. Choisissez une autre image.");
  const chemin = `${etablissementId}/photos/${crypto.randomUUID()}.jpg`;
  const { error } = await fichiers().upload(chemin, octets, { contentType: "image/jpeg" });
  if (error) throw error;
  return chemin;
}

/** Le stockage n'accepte ni accents ni espaces dans les noms de dossiers. */
const nomDossier = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sans-nom";

export async function rangerDocument(o: {
  etablissementId: string; annee: string; classe: { id: string; nom: string }; eleve: { id: string; matricule: string; nom: string };
  type: "fiche" | "bulletin"; pdf: Uint8Array; auteurId: string;
}): Promise<void> {
  const dossier = [o.etablissementId, nomDossier(o.annee), nomDossier(o.classe.nom), `${nomDossier(o.eleve.matricule)}_${nomDossier(o.eleve.nom)}`].join("/");
  const chemin = `${dossier}/${o.type === "fiche" ? "fiche-inscription" : "bulletin"}.pdf`;
  if (!cheminStorageDansEtablissement(o.etablissementId, chemin)) {
    throw new ErreurMetier("Chemin de document invalide.");
  }
  // La fiche suit l'élève dans sa classe actuelle ; un bulletin reste dans la classe où il a été établi.
  let ancien = db.from("documents_eleves").select("id, chemin, classe_id")
    .eq("etablissement_id", o.etablissementId).eq("student_id", o.eleve.id)
    .eq("annee_scolaire", o.annee).eq("type", o.type);
  if (o.type === "bulletin") ancien = ancien.eq("classe_id", o.classe.id);
  const { data: anciens, error: erreurAnciens } = await ancien;
  if (erreurAnciens) throw erreurAnciens;
  const { error } = await fichiers().upload(chemin, o.pdf, { contentType: "application/pdf", upsert: true });
  if (error) throw error;
  const { error: erreurLigne } = await db.from("documents_eleves").upsert({
    etablissement_id: o.etablissementId, student_id: o.eleve.id, classe_id: o.classe.id, annee_scolaire: o.annee, type: o.type, chemin,
    auteur_id: o.auteurId, created_at: new Date().toISOString(),
  }, { onConflict: "student_id,classe_id,annee_scolaire,type" });
  if (erreurLigne) throw erreurLigne;
  const deplaces = (anciens ?? []).filter((a) => a.classe_id !== o.classe.id);
  if (deplaces.length) {
    const { error: erreurEffacement } = await db.from("documents_eleves").delete().in("id", deplaces.map((a) => a.id));
    if (erreurEffacement) throw erreurEffacement;
  }
  await effacerFichiers(o.etablissementId, (anciens ?? []).map((a) => a.chemin).filter((c) => c !== chemin));
}

/** Fiche complète d'un élève inscrit, avec sa photo. */
export async function ficheEleve(etablissementId: string, eleveId: string) {
  const [{ data: e, error }, { data: ecole, error: erreurEcole }, { data: liens, error: erreurLiens }] = await Promise.all([
    db.from("students").select("id, matricule, nom, postnom, prenom, sexe, date_naissance, adresse, details, photo_url, classe_id").eq("id", eleveId).eq("etablissement_id", etablissementId).maybeSingle(),
    db.from("etablissements").select("nom, annee_scolaire").eq("id", etablissementId).single(),
    db.from("student_parents").select("parent_user_id, lien").eq("student_id", eleveId).eq("etablissement_id", etablissementId),
  ]);
  if (error) throw error;
  if (erreurEcole) throw erreurEcole;
  if (erreurLiens) throw erreurLiens;
  if (!e) throw new ErreurMetier("Cet élève n'existe pas dans votre école.");
  let classe: { id: string; nom: string; annee: string } | null = null;
  if (e.classe_id) {
    const { data: c, error: erreurClasse } = await db.from("classes").select("id, niveau, section, annee_scolaire").eq("id", e.classe_id).single();
    if (erreurClasse) throw erreurClasse;
    classe = { id: c.id, nom: `${c.niveau} ${c.section}`, annee: c.annee_scolaire };
  }
  const details = { ...(e.details ?? {}) } as Fiche["details"];
  if (!details["responsableNom"] && liens?.[0]) {
    const { data: profil, error: erreurProfil } = await db.from("profiles").select("nom, telephone").eq("id", liens[0].parent_user_id).maybeSingle();
    if (erreurProfil) throw erreurProfil;
    if (profil) Object.assign(details, { responsableNom: profil.nom, responsableTelephone: profil.telephone, responsableLien: liens[0].lien });
  }
  const fiche: Fiche = {
    ecole: ecole.nom, anneeScolaire: classe?.annee ?? ecole.annee_scolaire, statut: "inscrit", matricule: e.matricule, classe: classe?.nom ?? "Sans classe",
    nom: e.nom, postnom: e.postnom, prenom: e.prenom, sexe: e.sexe, dateNaissance: e.date_naissance, adresse: e.adresse, details,
  };
  const photo = e.photo_url ? await lireFichier(etablissementId, e.photo_url) : null;
  return { fiche, photo, classe, pdf: () => fichePdf(fiche, photo) };
}

/** Range la fiche dans le dossier de la classe. Un échec ne doit jamais annuler l'inscription : il est signalé. */
export async function rangerFiche(etablissementId: string, eleveId: string, auteurId: string): Promise<boolean> {
  try {
    const { fiche, classe, pdf } = await ficheEleve(etablissementId, eleveId);
    if (!classe) return false;
    await rangerDocument({
      etablissementId, annee: classe.annee, classe, type: "fiche", pdf: await pdf(), auteurId,
      eleve: { id: eleveId, matricule: fiche.matricule!, nom: `${fiche.nom} ${fiche.prenom}` },
    });
    return true;
  } catch (e) {
    console.error("Fiche non rangée", e);
    return false;
  }
}
