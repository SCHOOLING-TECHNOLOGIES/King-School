import { originePermise, originesAutorisees } from "../_shared/inscriptions.ts";
import { fichePdf, type FichePdfSource } from "../_shared/fiche-pdf.ts";
import {
  autoriserMutationScolarite,
  estUuidScolarite,
  normaliserIdentiteScolarite,
  validerCreationClasseScolarite,
  validerCreationEleveScolarite,
  validerCreationMatiereScolarite,
  validerModificationEleve,
  validerDetailsScolarite,
  validerConvocationScolarite,
  validerHoraireScolarite,
  validerUuidEtBool,
} from "../_shared/scolarite-admin.ts";

type Row = Record<string, unknown>;
type Actor = { userId: string; role: string; schoolId: string; name: string };

class ErreurMetier extends Error {}

function reply(body: unknown, status = 200, origin?: string | null): Response {
  const headers: Record<string, string> = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    vary: "Origin",
  };
  if (origin && originePermise(origin, originesAutorisees(Deno.env.get("KS_ALLOWED_ORIGINS")))) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-headers"] = "authorization, apikey, content-type, x-client-info";
    headers["access-control-allow-methods"] = "POST, OPTIONS";
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function defaultKey(name: string): string | null {
  const raw = Deno.env.get(name);
  if (!raw) return null;
  try {
    const value = (JSON.parse(raw) as Record<string, unknown>).default;
    return typeof value === "string" && value.trim() ? value : null;
  } catch {
    return null;
  }
}

function configuration(): {
  base: string;
  publishable: string;
  serviceHeaders: Record<string, string>;
} | null {
  const base = Deno.env.get("SUPABASE_URL")?.replace(/\/+$/, "");
  const publishable = defaultKey("SUPABASE_PUBLISHABLE_KEYS") ??
    Deno.env.get("SUPABASE_ANON_KEY") ?? null;
  const secret = defaultKey("SUPABASE_SECRET_KEYS");
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const service = secret ?? legacy ?? null;
  if (!base || !publishable || !service) return null;
  const serviceHeaders: Record<string, string> = { apikey: service };
  if (!secret && legacy) serviceHeaders.authorization = `Bearer ${legacy}`;
  return { base, publishable, serviceHeaders };
}

function api(base: string, path: string): URL {
  return new URL(`${base}/rest/v1/${path.replace(/^\/+/, "")}`);
}

async function readRows<T>(
  base: string,
  headers: Record<string, string>,
  table: string,
  parameters: Record<string, string>,
): Promise<T[]> {
  const url = api(base, table);
  for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, value);
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`database_read_failed:${table}:${response.status}`);
  return await response.json() as T[];
}

async function readAll<T>(
  base: string,
  headers: Record<string, string>,
  table: string,
  parameters: Record<string, string>,
): Promise<T[]> {
  const rows: T[] = [];
  const pageSize = 1000;
  for (let offset = 0; offset < 100_000; offset += pageSize) {
    const url = api(base, table);
    for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, value);
    const response = await fetch(url, {
      headers: { ...headers, range: `${offset}-${offset + pageSize - 1}`, "range-unit": "items" },
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error(`database_read_failed:${table}:${response.status}`);
    const page = await response.json() as T[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
  throw new Error(`result_set_too_large:${table}`);
}

async function writeRows<T>(
  base: string,
  headers: Record<string, string>,
  table: string,
  method: "POST" | "PATCH" | "DELETE",
  parameters: Record<string, string>,
  body?: unknown,
  prefer = "return=representation",
): Promise<T[]> {
  const url = api(base, table);
  for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, value);
  const response = await fetch(url, {
    method,
    headers: {
      ...headers,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      prefer,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    const error = await response.text().catch(() => "");
    const detail = error.slice(0, 500);
    throw new Error(`database_write_failed:${table}:${response.status}:${detail}`);
  }
  if (response.status === 204) return [];
  const raw = await response.text();
  return raw ? JSON.parse(raw) as T[] : [];
}

async function rpc<T>(
  base: string,
  headers: Record<string, string>,
  name: string,
  body: Record<string, unknown>,
): Promise<T> {
  const response = await fetch(api(base, `rpc/${name}`), {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error(`database_rpc_failed:${name}:${response.status}`);
  return await response.json() as T;
}

function inFilter(ids: string[]): string {
  if (!ids.length || !ids.every(estUuidScolarite)) throw new Error("invalid_in_filter");
  return `in.(${ids.join(",")})`;
}

async function authUser(base: string, publishable: string, token: string): Promise<string> {
  const response = await fetch(`${base}/auth/v1/user`, {
    headers: { apikey: publishable, authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new ErreurMetier("Votre session a expiré. Reconnectez-vous.");
  const user = await response.json() as { id?: unknown };
  if (!estUuidScolarite(user.id)) throw new ErreurMetier("Votre session n'est pas valide.");
  return user.id;
}

async function verifierActeur(
  base: string,
  publishable: string,
  headers: Record<string, string>,
  token: string,
  action: string,
): Promise<Actor> {
  const userId = await authUser(base, publishable, token);
  const [profiles, roles] = await Promise.all([
    readRows<{ nom: string; actif: boolean }>(base, headers, "profiles", {
      select: "nom,actif",
      id: `eq.${userId}`,
      limit: "1",
    }),
    readRows<{ role: string; etablissement_id: string | null }>(base, headers, "user_roles", {
      select: "role,etablissement_id",
      user_id: `eq.${userId}`,
      limit: "1",
    }),
  ]);
  const profile = profiles[0];
  const role = roles[0];
  if (!profile || profile.actif !== true || !role || !estUuidScolarite(role.etablissement_id)) {
    throw new ErreurMetier("Votre compte n'est pas configuré ou n'est plus actif.");
  }
  if (!autoriserMutationScolarite(role.role, action)) {
    throw new ErreurMetier("Action non autorisée pour votre profil.");
  }
  const schools = await readRows<{ actif: boolean }>(base, headers, "etablissements", {
    select: "actif",
    id: `eq.${role.etablissement_id}`,
    limit: "1",
  });
  if (schools[0]?.actif !== true) throw new ErreurMetier("Votre établissement n'est plus actif.");
  return { userId, role: role.role, schoolId: role.etablissement_id, name: profile.nom };
}

async function journaliser(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  action: string,
  cible: string,
  apres: Row,
  avant?: Row,
): Promise<void> {
  const row: Row = {
    etablissement_id: actor.schoolId,
    auteur_id: actor.userId,
    auteur_nom: actor.name,
    action,
    cible,
    apres,
  };
  if (avant) row.avant = avant;
  await writeRows(base, headers, "journal", "POST", {}, row, "return=minimal");
}

async function supprimerPhoto(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  path: string | null,
): Promise<void> {
  if (!path) return;
  const parts = path.split("/");
  if (parts.length !== 3 || parts[0] !== schoolId || parts[1] !== "photos" ||
      !/^[0-9a-f-]{36}\.jpg$/i.test(parts[2] ?? "")) {
    console.error("SCOLARITE_STORAGE_CLEANUP_REJECTED");
    return;
  }
  const url = new URL(`${base}/storage/v1/object/dossiers-eleves/${parts.map(encodeURIComponent).join("/")}`);
  const response = await fetch(url, { method: "DELETE", headers, signal: AbortSignal.timeout(10000) });
  if (!response.ok && response.status !== 404) console.error("SCOLARITE_STORAGE_CLEANUP_FAILED", response.status);
}

async function enregistrerPhoto(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  encoded: string | null,
): Promise<string | null> {
  if (!encoded) return null;
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
  } catch {
    throw new ErreurMetier("La photo est illisible. Choisissez une autre image.");
  }
  if (bytes.length > 400_000 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new ErreurMetier("La photo doit être un JPEG de moins de 400 Ko.");
  }
  const path = `${schoolId}/photos/${crypto.randomUUID()}.jpg`;
  const url = new URL(`${base}/storage/v1/object/dossiers-eleves/${path.split("/").map(encodeURIComponent).join("/")}`);
  const storageBody = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(storageBody).set(bytes);
  const response = await fetch(url, {
    method: "POST",
    headers: { ...headers, "content-type": "image/jpeg", "x-upsert": "false" },
    body: storageBody,
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`storage_upload_failed:${response.status}`);
  return path;
}


function cheminPhotoScolariteValide(schoolId: string, path: string | null): boolean {
  if (!path) return true;
  const parts = path.split("/");
  return parts.length === 3 && parts[0] === schoolId && parts[1] === "photos" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.jpg$/i.test(parts[2] ?? "");
}

function cheminDocumentScolariteValide(schoolId: string, path: string): boolean {
  return path.startsWith(`${schoolId}/`) &&
    path.length <= 1024 &&
    !path.startsWith("/") &&
    !path.includes("//") &&
    !path.includes("..") &&
    !path.includes("\\\\") &&
    /^[A-Za-z0-9_./-]+$/.test(path) &&
    (path.endsWith("/fiche-inscription.pdf") || path.endsWith("/bulletin.pdf"));
}

function nomDossierScolarite(value: string): string {
  return value.normalize("NFD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "sans-nom";
}

function urlObjetScolarite(base: string, path: string): URL {
  return new URL(`${base}/storage/v1/object/dossiers-eleves/${path.split("/").map(encodeURIComponent).join("/")}`);
}

async function lirePhotoScolarite(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  path: string | null,
): Promise<Uint8Array | null> {
  if (!path) return null;
  if (!cheminPhotoScolariteValide(schoolId, path)) throw new ErreurMetier("Chemin de photo invalide.");
  const response = await fetch(urlObjetScolarite(base, path), {
    headers,
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > 400_000 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  return bytes;
}

async function supprimerObjetScolarite(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  path: string,
): Promise<void> {
  if (!cheminDocumentScolariteValide(schoolId, path) &&
      !cheminPhotoScolariteValide(schoolId, path)) {
    throw new ErreurMetier("Chemin Storage invalide.");
  }
  const response = await fetch(urlObjetScolarite(base, path), {
    method: "DELETE",
    headers,
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok && response.status !== 404) throw new Error(`storage_delete_failed:${response.status}`);
}

async function rangerFicheScolarite(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  studentId: string,
): Promise<boolean> {
  let uploadedPath: string | null = null;
  try {
    const [students, schools, links] = await Promise.all([
      readRows<{
        id: string; matricule: string; nom: string; postnom: string; prenom: string;
        sexe: "F" | "M" | null; date_naissance: string | null; adresse: string;
        details: unknown; photo_url: string | null; classe_id: string | null; created_at: string;
      }>(base, headers, "students", {
        select: "id,matricule,nom,postnom,prenom,sexe,date_naissance,adresse,details,photo_url,classe_id,created_at",
        id: `eq.${studentId}`,
        etablissement_id: `eq.${actor.schoolId}`,
        limit: "1",
      }),
      readRows<{ id: string; nom: string; annee_scolaire: string; actif: boolean }>(
        base, headers, "etablissements", {
          select: "id,nom,annee_scolaire,actif",
          id: `eq.${actor.schoolId}`,
          limit: "1",
        },
      ),
      readAll<{ parent_user_id: string; lien: string }>(base, headers, "student_parents", {
        select: "parent_user_id,lien",
        etablissement_id: `eq.${actor.schoolId}`,
        student_id: `eq.${studentId}`,
      }),
    ]);
    const student = students[0];
    const school = schools[0];
    if (!student || !school?.actif) return false;
    if (!student.classe_id) return false;

    const classes = await readRows<{
      id: string; niveau: string; section: string; annee_scolaire: string; archivee: boolean;
    }>(base, headers, "classes", {
      select: "id,niveau,section,annee_scolaire,archivee",
      id: `eq.${student.classe_id}`,
      etablissement_id: `eq.${actor.schoolId}`,
      limit: "1",
    });
    const classroom = classes[0];
    if (!classroom) return false;

    const details: Record<string, string> = {};
    if (student.details && typeof student.details === "object" && !Array.isArray(student.details)) {
      for (const [key, value] of Object.entries(student.details as Record<string, unknown>)) {
        if (typeof value === "string") details[key] = value;
        else if (typeof value === "number" || typeof value === "boolean") details[key] = String(value);
      }
    }
    if (!details.responsableNom && links[0]) {
      const parents = await readRows<{ id: string; nom: string; telephone: string }>(
        base, headers, "profiles", {
          select: "id,nom,telephone",
          id: `eq.${links[0].parent_user_id}`,
          limit: "1",
        },
      );
      if (parents[0]) {
        details.responsableNom = parents[0].nom;
        details.responsableTelephone = parents[0].telephone;
        details.responsableLien = links[0].lien;
      }
    }

    const fiche: FichePdfSource = {
      ecole: school.nom,
      anneeScolaire: classroom.annee_scolaire || school.annee_scolaire,
      statut: "inscrit",
      matricule: student.matricule,
      classe: `${classroom.niveau} ${classroom.section}`,
      nom: student.nom,
      postnom: student.postnom ?? "",
      prenom: student.prenom,
      sexe: student.sexe,
      dateNaissance: student.date_naissance,
      adresse: student.adresse,
      details,
      date: student.created_at,
    };
    const photo = await lirePhotoScolarite(base, headers, actor.schoolId, student.photo_url);
    const pdf = await fichePdf(fiche, photo);
    const safeYear = nomDossierScolarite(fiche.anneeScolaire);
    const safeClass = nomDossierScolarite(fiche.classe);
    const safeStudent = `${nomDossierScolarite(student.matricule)}_${nomDossierScolarite(`${student.nom} ${student.postnom} ${student.prenom}`)}`;
    const path = `${actor.schoolId}/${safeYear}/${safeClass}/${safeStudent}/fiche-inscription.pdf`;
    if (!cheminDocumentScolariteValide(actor.schoolId, path)) throw new Error("student_fiche_path_invalid");

    const previous = await readAll<{ id: string; chemin: string; classe_id: string }>(
      base, headers, "documents_eleves", {
        select: "id,chemin,classe_id",
        etablissement_id: `eq.${actor.schoolId}`,
        student_id: `eq.${studentId}`,
        annee_scolaire: `eq.${fiche.anneeScolaire}`,
        type: "eq.fiche",
      },
    );

    const body = new ArrayBuffer(pdf.byteLength);
    new Uint8Array(body).set(pdf);
    const upload = await fetch(urlObjetScolarite(base, path), {
      method: "POST",
      headers: { ...headers, "content-type": "application/pdf", "x-upsert": "true" },
      body,
      signal: AbortSignal.timeout(20000),
    });
    if (!upload.ok) throw new Error(`student_fiche_upload_failed:${upload.status}`);
    uploadedPath = path;

    try {
      await writeRows(base, headers, "documents_eleves", "POST", {
        on_conflict: "student_id,classe_id,annee_scolaire,type",
      }, {
        etablissement_id: actor.schoolId,
        student_id: studentId,
        classe_id: classroom.id,
        annee_scolaire: fiche.anneeScolaire,
        type: "fiche",
        chemin: path,
        auteur_id: actor.userId,
        created_at: new Date().toISOString(),
      }, "resolution=merge-duplicates,return=minimal");
    } catch (error) {
      const samePath = previous.some((item) => item.chemin === path);
      if (!samePath) await supprimerObjetScolarite(base, headers, actor.schoolId, path).catch(() => {});
      uploadedPath = null;
      throw error;
    }

    const oldPaths = [...new Set(previous.map((item) => item.chemin).filter((item) => item !== path))];
    let allOldObjectsRemoved = true;
    for (const oldPath of oldPaths) {
      try {
        await supprimerObjetScolarite(base, headers, actor.schoolId, oldPath);
      } catch (error) {
        allOldObjectsRemoved = false;
        console.error("SCOLARITE_OLD_FICHE_STORAGE_CLEANUP_PENDING", error instanceof Error ? error.message : "unknown");
      }
    }
    if (allOldObjectsRemoved) {
      const oldRows = previous.filter((item) => item.chemin !== path);
      const ids = [...new Set(oldRows.map((item) => item.id))];
      if (ids.length) {
        await writeRows(base, headers, "documents_eleves", "DELETE", {
          etablissement_id: `eq.${actor.schoolId}`,
          id: inFilter(ids),
        });
      }
    }

    uploadedPath = null;
    return true;
  } catch (error) {
    if (uploadedPath) {
      // Ne pas supprimer un objet qui peut déjà être la fiche en place après un upsert.
      console.error("SCOLARITE_FICHE_CLEANUP_REQUIRES_REVIEW", error instanceof Error ? error.message : "unknown");
    }
    console.error("SCOLARITE_FICHE_PDF_NOT_STORED", error instanceof Error ? error.message : "unknown");
    return false;
  }
}


function versBase64Scolarite(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

async function chargerDossierEleveScolarite(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  studentId: string,
): Promise<{ fiche: FichePdfSource; details: Record<string, string>; photo: Uint8Array | null }> {
  if (!estUuidScolarite(studentId)) throw new ErreurMetier("Identifiant d'élève invalide.");
  const [students, schools, links] = await Promise.all([
    readRows<{
      id: string; matricule: string; nom: string; postnom: string; prenom: string;
      sexe: "F" | "M" | null; date_naissance: string | null; adresse: string;
      details: unknown; photo_url: string | null; classe_id: string | null; created_at: string;
    }>(base, headers, "students", {
      select: "id,matricule,nom,postnom,prenom,sexe,date_naissance,adresse,details,photo_url,classe_id,created_at",
      id: `eq.${studentId}`, etablissement_id: `eq.${actor.schoolId}`, limit: "1",
    }),
    readRows<{ nom: string; annee_scolaire: string; actif: boolean }>(base, headers, "etablissements", {
      select: "nom,annee_scolaire,actif", id: `eq.${actor.schoolId}`, limit: "1",
    }),
    readAll<{ parent_user_id: string; lien: string }>(base, headers, "student_parents", {
      select: "parent_user_id,lien", etablissement_id: `eq.${actor.schoolId}`, student_id: `eq.${studentId}`,
    }),
  ]);
  const student = students[0];
  const school = schools[0];
  if (!student || !school?.actif) throw new ErreurMetier("Cet élève n'existe pas dans votre école.");
  let classroom: { id: string; niveau: string; section: string; annee_scolaire: string } | null = null;
  if (student.classe_id) {
    const classes = await readRows<{
      id: string; niveau: string; section: string; annee_scolaire: string; archivee: boolean;
    }>(base, headers, "classes", {
      select: "id,niveau,section,annee_scolaire,archivee",
      id: `eq.${student.classe_id}`, etablissement_id: `eq.${actor.schoolId}`, limit: "1",
    });
    if (classes[0]) classroom = classes[0];
  }
  const rawDetails: Record<string, string> = {};
  if (student.details && typeof student.details === "object" && !Array.isArray(student.details)) {
    for (const [key, value] of Object.entries(student.details as Record<string, unknown>)) {
      if (typeof value === "string") rawDetails[key] = value;
      else if (typeof value === "number" || typeof value === "boolean") rawDetails[key] = String(value);
    }
  }
  if (!rawDetails.responsableNom && links[0]) {
    const profiles = await readRows<{ nom: string; telephone: string }>(base, headers, "profiles", {
      select: "nom,telephone", id: `eq.${links[0].parent_user_id}`, limit: "1",
    });
    if (profiles[0]) {
      rawDetails.responsableNom = profiles[0].nom;
      rawDetails.responsableTelephone = profiles[0].telephone;
      rawDetails.responsableLien = links[0].lien;
    }
  }
  const checked = validerDetailsScolarite(rawDetails);
  const details = checked.ok ? checked.value : {};
  const fiche: FichePdfSource = {
    ecole: school.nom,
    anneeScolaire: classroom?.annee_scolaire || school.annee_scolaire,
    statut: "inscrit",
    matricule: student.matricule,
    classe: classroom ? `${classroom.niveau} ${classroom.section}` : "Sans classe",
    nom: student.nom,
    postnom: student.postnom ?? "",
    prenom: student.prenom,
    sexe: student.sexe,
    dateNaissance: student.date_naissance,
    adresse: student.adresse,
    details,
    date: student.created_at,
  };
  const photo = await lirePhotoScolarite(base, headers, actor.schoolId, student.photo_url);
  return { fiche, details, photo };
}

async function lireDossierEleve(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  data: Row,
): Promise<Row> {
  const studentId = typeof data.eleveId === "string" ? data.eleveId : "";
  const loaded = await chargerDossierEleveScolarite(base, headers, actor, studentId);
  return {
    fiche: loaded.fiche,
    details: loaded.details,
    photo: loaded.photo ? versBase64Scolarite(loaded.photo) : null,
  };
}

async function produireFicheEleve(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  data: Row,
): Promise<Row> {
  const studentId = typeof data.eleveId === "string" ? data.eleveId : "";
  const loaded = await chargerDossierEleveScolarite(base, headers, actor, studentId);
  const pdf = await fichePdf(loaded.fiche, loaded.photo);
  const rangee = await rangerFicheScolarite(base, headers, actor, studentId);
  return { pdf: versBase64Scolarite(pdf), rangee };
}

async function enregistrerDossierEleve(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  data: Row,
): Promise<Row> {
  const studentId = typeof data.eleveId === "string" ? data.eleveId : "";
  if (!estUuidScolarite(studentId)) throw new ErreurMetier("Identifiant d'élève invalide.");
  const checked = validerDetailsScolarite(data.details);
  if (!checked.ok) throw new ErreurMetier(checked.erreur);
  const photoProvided = Object.prototype.hasOwnProperty.call(data, "photo");
  if (photoProvided && data.photo !== null &&
      (typeof data.photo !== "string" || data.photo.length > 533_336 ||
       !data.photo.startsWith("/9j/"))) {
    throw new ErreurMetier("La photo doit être un JPEG de moins de 400 Ko.");
  }
  const students = await readRows<{
    nom: string; prenom: string; matricule: string; photo_url: string | null;
  }>(base, headers, "students", {
    select: "nom,prenom,matricule,photo_url",
    id: `eq.${studentId}`, etablissement_id: `eq.${actor.schoolId}`, limit: "1",
  });
  const student = students[0];
  if (!student) throw new ErreurMetier("Cet élève n'existe pas dans votre école.");
  let newPhotoPath: string | null | undefined;
  if (photoProvided) {
    newPhotoPath = data.photo === null ? null : await enregistrerPhoto(base, headers, actor.schoolId, data.photo as string);
  }
  const update: Row = { details: checked.value };
  if (photoProvided) update.photo_url = newPhotoPath ?? null;
  try {
    const updated = await writeRows<{ id: string }>(base, headers, "students", "PATCH", {
      id: `eq.${studentId}`, etablissement_id: `eq.${actor.schoolId}`, select: "id",
    }, update);
    if (!updated.length) throw new ErreurMetier("Le dossier n'a pas été modifié. Actualisez puis réessayez.");
  } catch (error) {
    if (typeof newPhotoPath === "string") await supprimerPhoto(base, headers, actor.schoolId, newPhotoPath);
    throw error;
  }
  if (photoProvided && student.photo_url) await supprimerPhoto(base, headers, actor.schoolId, student.photo_url);
  await journaliser(base, headers, actor, "Dossier d'élève mis à jour",
    `${student.nom} ${student.prenom} · ${student.matricule}`,
    { champs: Object.keys(checked.value), photo: !photoProvided ? "inchangée" : data.photo ? "ajoutée" : "retirée" });
  const rangee = await rangerFicheScolarite(base, headers, actor, studentId);
  return { rangee };
}

async function listerDocumentsClasse(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  data: Row,
): Promise<Row> {
  const classId = typeof data.classeId === "string" ? data.classeId : "";
  if (!estUuidScolarite(classId)) throw new ErreurMetier("Classe invalide.");
  const classes = await readRows<{ id: string; archivee: boolean }>(base, headers, "classes", {
    select: "id,archivee", id: `eq.${classId}`, etablissement_id: `eq.${actor.schoolId}`, limit: "1",
  });
  if (!classes[0]) throw new ErreurMetier("Classe introuvable.");
  const [documents, currentStudents] = await Promise.all([
    readAll<{ id: string; student_id: string; type: "fiche" | "bulletin"; created_at: string }>(
      base, headers, "documents_eleves", {
        select: "id,student_id,type,created_at",
        etablissement_id: `eq.${actor.schoolId}`, classe_id: `eq.${classId}`,
        ...(actor.role === "admin" ? { type: "eq.fiche" } : {}),
        order: "created_at.desc",
      },
    ),
    readAll<{ id: string }>(base, headers, "students", {
      select: "id", etablissement_id: `eq.${actor.schoolId}`,
      classe_id: `eq.${classId}`, archive: "eq.false",
    }),
  ]);
  const ids = [...new Set([...currentStudents.map((x) => x.id), ...documents.map((x) => x.student_id)])];
  if (!ids.length) return { eleves: [], sansFiche: [] };
  const students = await readAll<{
    id: string; nom: string; postnom: string; prenom: string; matricule: string;
  }>(base, headers, "students", {
    select: "id,nom,postnom,prenom,matricule",
    etablissement_id: `eq.${actor.schoolId}`, id: inFilter(ids),
    order: "nom.asc,prenom.asc",
  });
  const withFiche = new Set(documents.filter((x) => x.type === "fiche").map((x) => x.student_id));
  return {
    eleves: students.map((student) => ({
      id: student.id,
      nom: [student.nom, student.postnom, student.prenom].filter(Boolean).join(" "),
      matricule: student.matricule,
      documents: documents.filter((document) => document.student_id === student.id).map((document) => ({
        id: document.id, eleveId: student.id, type: document.type, date: document.created_at,
      })),
    })),
    sansFiche: currentStudents.map((student) => student.id).filter((id) => !withFiche.has(id)),
  };
}

async function genererFichesEleves(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  data: Row,
): Promise<Row> {
  if (!Array.isArray(data.eleveIds) || data.eleveIds.length < 1 || data.eleveIds.length > 10 ||
      !data.eleveIds.every(estUuidScolarite) || new Set(data.eleveIds).size !== data.eleveIds.length) {
    throw new ErreurMetier("Sélectionnez de 1 à 10 élèves distincts.");
  }
  let rangees = 0;
  for (const studentId of data.eleveIds as string[]) {
    if (await rangerFicheScolarite(base, headers, actor, studentId)) rangees++;
  }
  return { rangees };
}

async function lireDocumentEleve(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  data: Row,
): Promise<Row> {
  const documentId = typeof data.documentId === "string" ? data.documentId : "";
  if (!estUuidScolarite(documentId)) throw new ErreurMetier("Identifiant de document invalide.");
  const documents = await readRows<{ chemin: string; type: "fiche" | "bulletin" }>(
    base, headers, "documents_eleves", {
      select: "chemin,type", id: `eq.${documentId}`,
      etablissement_id: `eq.${actor.schoolId}`, limit: "1",
    },
  );
  const document = documents[0];
  if (!document || (actor.role === "admin" && document.type === "bulletin")) {
    throw new ErreurMetier("Document introuvable.");
  }
  if (!cheminDocumentScolariteValide(actor.schoolId, document.chemin) ||
      (document.type === "fiche" && !document.chemin.endsWith("/fiche-inscription.pdf")) ||
      (document.type === "bulletin" && !document.chemin.endsWith("/bulletin.pdf"))) {
    throw new ErreurMetier("Chemin de document invalide.");
  }
  const download = await fetch(urlObjetScolarite(base, document.chemin), {
    headers, signal: AbortSignal.timeout(20000),
  });
  if (!download.ok) throw new ErreurMetier("Ce document n'est plus disponible. Générez-le à nouveau.");
  const bytes = new Uint8Array(await download.arrayBuffer());
  if (bytes.length > 10 * 1024 * 1024) throw new ErreurMetier("Le document dépasse la taille autorisée.");
  return { pdf: versBase64Scolarite(bytes) };
}

async function creerClasse(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  input: unknown,
): Promise<Row> {
  const validation = validerCreationClasseScolarite(input);
  if (!validation.ok) throw new ErreurMetier(validation.erreur);
  const school = await readRows<{ annee_scolaire: string }>(base, headers, "etablissements", {
    select: "annee_scolaire",
    id: `eq.${actor.schoolId}`,
    limit: "1",
  });
  if (!school[0]?.annee_scolaire) throw new ErreurMetier("L'année scolaire de l'école est introuvable.");
  const rows = await writeRows<{ id: string }>(base, headers, "classes", "POST", {}, {
    etablissement_id: actor.schoolId,
    annee_scolaire: school[0].annee_scolaire,
    niveau: validation.value.niveau,
    section: validation.value.section,
    frais_usd: validation.value.fraisUsd,
  });
  const result = rows[0];
  if (!result?.id) throw new Error("class_insert_missing_id");
  await journaliser(base, headers, actor, "Classe créée",
    `${validation.value.niveau} ${validation.value.section}`, {
      id: result.id,
      niveau: validation.value.niveau,
      section: validation.value.section,
      fraisUsd: validation.value.fraisUsd,
    });
  return { id: result.id };
}

async function archiverClasse(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  input: unknown,
): Promise<Row> {
  if (!validerUuidEtBool(input, "classeId", "archivee")) throw new ErreurMetier("Données de classe invalides.");
  const value = input as { classeId: string; archivee: boolean };
  const classes = await readRows<{ id: string; niveau: string; section: string; archivee: boolean }>(
    base, headers, "classes", {
      select: "id,niveau,section,archivee",
      id: `eq.${value.classeId}`,
      etablissement_id: `eq.${actor.schoolId}`,
      limit: "1",
    },
  );
  const current = classes[0];
  if (!current) throw new ErreurMetier("Cette classe n'existe pas dans votre école.");
  if (value.archivee) {
    const students = await readRows<{ id: string }>(base, headers, "students", {
      select: "id",
      etablissement_id: `eq.${actor.schoolId}`,
      classe_id: `eq.${value.classeId}`,
      archive: "eq.false",
      limit: "1",
    });
    if (students.length) throw new ErreurMetier("Transférez les élèves actifs avant d'archiver cette classe.");
  }
  const updated = await writeRows<{ id: string }>(base, headers, "classes", "PATCH", {
    id: `eq.${value.classeId}`,
    etablissement_id: `eq.${actor.schoolId}`,
    select: "id",
  }, { archivee: value.archivee });
  if (!updated.length) throw new ErreurMetier("La classe a changé entre-temps. Actualisez la page.");
  await journaliser(base, headers, actor,
    value.archivee ? "Classe archivée" : "Classe réactivée",
    `${current.niveau} ${current.section}`,
    { archivee: value.archivee },
    { archivee: current.archivee },
  );
  return {};
}

async function creerEleve(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  input: unknown,
): Promise<Row> {
  const validation = validerCreationEleveScolarite(input);
  if (!validation.ok) throw new ErreurMetier(validation.erreur);
  const value = validation.value;
  const classes = await readRows<{ id: string; archivee: boolean }>(base, headers, "classes", {
    select: "id,archivee",
    id: `eq.${value.classeId}`,
    etablissement_id: `eq.${actor.schoolId}`,
    limit: "1",
  });
  if (classes[0]?.archivee !== false) throw new ErreurMetier("Choisissez une classe active de votre école.");

  if (value.dateNaissance) {
    const candidates = await readAll<{
      matricule: string; nom: string; postnom: string; prenom: string;
      date_naissance: string | null;
    }>(base, headers, "students", {
      select: "matricule,nom,postnom,prenom,date_naissance",
      etablissement_id: `eq.${actor.schoolId}`,
      date_naissance: `eq.${value.dateNaissance}`,
    });
    const identity = normaliserIdentiteScolarite(value);
    const duplicate = candidates.find((candidate) =>
      candidate.date_naissance === value.dateNaissance &&
      normaliserIdentiteScolarite({
        nom: candidate.nom,
        postnom: candidate.postnom,
        prenom: candidate.prenom,
      }) === identity
    );
    if (duplicate) {
      throw new ErreurMetier(
        `Doublon probable : le dossier ${duplicate.matricule} existe déjà dans cette école. Ouvrez la fiche existante ou vérifiez l'identité avant de poursuivre.`,
      );
    }
  }

  if (value.parents.length) {
    const parentRoles = await readAll<{ user_id: string }>(base, headers, "roles_attribues", {
      select: "user_id",
      etablissement_id: `eq.${actor.schoolId}`,
      role: "eq.parent",
      user_id: inFilter(value.parents),
    });
    const ids = new Set(parentRoles.map((row) => row.user_id));
    if (ids.size !== value.parents.length) {
      throw new ErreurMetier("Un des comptes parent sélectionnés n'appartient pas à votre école.");
    }
    const profiles = await readAll<{ id: string; actif: boolean }>(base, headers, "profiles", {
      select: "id,actif",
      id: inFilter(value.parents),
      actif: "eq.true",
    });
    if (profiles.length !== value.parents.length) {
      throw new ErreurMetier("Un des comptes parent n'est plus actif.");
    }
  }

  const matricule = await rpc<string>(base, headers, "prochain_matricule", {
    _etablissement_id: actor.schoolId,
  });
  if (typeof matricule !== "string" || !/^KS-\d{2}-\d{4}$/.test(matricule)) {
    throw new Error("matricule_rpc_invalid_response");
  }
  const photo = await enregistrerPhoto(base, headers, actor.schoolId, value.photo);
  let studentId: string | null = null;
  try {
    const inserted = await writeRows<{ id: string }>(base, headers, "students", "POST", {}, {
      etablissement_id: actor.schoolId,
      classe_id: value.classeId,
      matricule,
      nom: value.nom,
      postnom: value.postnom,
      prenom: value.prenom,
      date_naissance: value.dateNaissance,
      sexe: value.sexe,
      adresse: value.adresse,
      details: value.details,
      photo_url: photo,
    });
    studentId = inserted[0]?.id ?? null;
    if (!studentId) throw new Error("student_insert_missing_id");

    if (value.parents.length) {
      await writeRows(base, headers, "student_parents", "POST", {}, value.parents.map((parentId) => ({
        etablissement_id: actor.schoolId,
        student_id: studentId,
        parent_user_id: parentId,
        lien: "Parent",
      })), "return=minimal");
    }

    await journaliser(base, headers, actor, "Élève inscrit",
      `${value.nom} ${value.prenom} · ${matricule}`,
      { id: studentId, matricule, classeId: value.classeId, parents: value.parents.length },
    );
  } catch (error) {
    if (studentId) {
      await writeRows(base, headers, "student_parents", "DELETE", {
        student_id: `eq.${studentId}`,
        etablissement_id: `eq.${actor.schoolId}`,
      }).catch(() => []);
      await writeRows(base, headers, "students", "DELETE", {
        id: `eq.${studentId}`,
        etablissement_id: `eq.${actor.schoolId}`,
      }).catch(() => []);
    }
    await supprimerPhoto(base, headers, actor.schoolId, photo);
    throw error;
  }
  const rangee = await rangerFicheScolarite(base, headers, actor, studentId);
  return { id: studentId, matricule, rangee };
}

async function creerMatiere(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  input: unknown,
): Promise<Row> {
  const validation = validerCreationMatiereScolarite(input);
  if (!validation.ok) throw new ErreurMetier(validation.erreur);
  const value = validation.value;
  const classes = await readRows<{ id: string; archivee: boolean }>(base, headers, "classes", {
    select: "id,archivee",
    id: `eq.${value.classeId}`,
    etablissement_id: `eq.${actor.schoolId}`,
    limit: "1",
  });
  if (!classes[0] || classes[0].archivee) throw new ErreurMetier("Cette classe est introuvable ou archivée.");
  if (value.professeurId) {
    const roles = await readRows<{ user_id: string }>(base, headers, "roles_attribues", {
      select: "user_id",
      user_id: `eq.${value.professeurId}`,
      etablissement_id: `eq.${actor.schoolId}`,
      role: "eq.prof",
      limit: "1",
    });
    const profiles = await readRows<{ id: string; actif: boolean }>(base, headers, "profiles", {
      select: "id,actif",
      id: `eq.${value.professeurId}`,
      limit: "1",
    });
    if (!roles.length || profiles[0]?.actif !== true) {
      throw new ErreurMetier("Choisissez un compte Professeur actif de votre école.");
    }
  }
  const inserted = await writeRows<{ id: string }>(base, headers, "matieres", "POST", {}, {
    etablissement_id: actor.schoolId,
    classe_id: value.classeId,
    nom: value.nom,
    coefficient: value.coefficient,
    professeur_id: value.professeurId,
    domaine: value.domaine,
  });
  const result = inserted[0];
  if (!result?.id) throw new Error("subject_insert_missing_id");
  await journaliser(base, headers, actor, "Matière ajoutée", value.nom, {
    id: result.id,
    classeId: value.classeId,
    coefficient: value.coefficient,
    professeurId: value.professeurId,
  });
  return { id: result.id };
}

async function archiverEleve(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  input: unknown,
): Promise<Row> {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new ErreurMetier("Données d'élève invalides.");
  const value = input as Row;
  if (!estUuidScolarite(value.eleveId) || typeof value.archive !== "boolean") throw new ErreurMetier("Données d'élève invalides.");
  const rows = await readRows<{ id: string; nom: string; prenom: string; archive: boolean }>(base, headers, "students", {
    select: "id,nom,prenom,archive",
    id: `eq.${value.eleveId}`,
    etablissement_id: `eq.${actor.schoolId}`,
    limit: "1",
  });
  const current = rows[0];
  if (!current) throw new ErreurMetier("Cet élève n'existe pas dans votre école.");
  const updated = await writeRows<{ id: string }>(base, headers, "students", "PATCH", {
    id: `eq.${value.eleveId}`,
    etablissement_id: `eq.${actor.schoolId}`,
    select: "id",
  }, { archive: value.archive });
  if (!updated.length) throw new ErreurMetier("La fiche élève a changé entre-temps. Actualisez la page.");
  await journaliser(base, headers, actor,
    value.archive ? "Élève archivé" : "Élève réactivé",
    `${current.nom} ${current.prenom}`,
    { archive: value.archive },
    { archive: current.archive },
  );
  return {};
}

async function modifierEleve(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  input: unknown,
): Promise<Row> {
  const validation = validerModificationEleve(input);
  if (!validation.ok) throw new ErreurMetier(validation.erreur);
  const value = validation.value;
  const rows = await readRows<{
    nom: string; postnom: string; prenom: string; date_naissance: string | null; sexe: "F" | "M" | null; adresse: string;
  }>(base, headers, "students", {
    select: "nom,postnom,prenom,date_naissance,sexe,adresse",
    id: `eq.${value.eleveId}`,
    etablissement_id: `eq.${actor.schoolId}`,
    limit: "1",
  });
  const previous = rows[0];
  if (!previous) throw new ErreurMetier("Cet élève n'existe pas dans votre école.");
  const values = {
    nom: value.nom, postnom: value.postnom, prenom: value.prenom,
    date_naissance: value.dateNaissance, sexe: value.sexe, adresse: value.adresse,
  };
  const updated = await writeRows<{ id: string }>(base, headers, "students", "PATCH", {
    id: `eq.${value.eleveId}`,
    etablissement_id: `eq.${actor.schoolId}`,
    select: "id",
  }, values);
  if (!updated.length) throw new ErreurMetier("La fiche élève a changé entre-temps. Actualisez la page.");
  await journaliser(base, headers, actor, "Fiche élève modifiée",
    `${value.nom} ${value.prenom}`, values, previous);
  const rangee = await rangerFicheScolarite(base, headers, actor, value.eleveId);
  return { rangee };
}

async function changerClasseEleve(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  input: unknown,
): Promise<Row> {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new ErreurMetier("Données de changement de classe invalides.");
  const value = input as Row;
  if (!estUuidScolarite(value.eleveId) || !estUuidScolarite(value.nouvelleClasseId) ||
      typeof value.motif !== "string" || value.motif.trim().length > 240) {
    throw new ErreurMetier("Données de changement de classe invalides.");
  }
  const [students, classes] = await Promise.all([
    readRows<{ id: string; nom: string; prenom: string; classe_id: string | null; archive: boolean }>(base, headers, "students", {
      select: "id,nom,prenom,classe_id,archive",
      id: `eq.${value.eleveId}`,
      etablissement_id: `eq.${actor.schoolId}`,
      limit: "1",
    }),
    readRows<{ id: string; archivee: boolean }>(base, headers, "classes", {
      select: "id,archivee",
      id: `eq.${value.nouvelleClasseId}`,
      etablissement_id: `eq.${actor.schoolId}`,
      limit: "1",
    }),
  ]);
  const student = students[0];
  const nextClass = classes[0];
  if (!student) throw new ErreurMetier("Cet élève n'existe pas dans votre école.");
  if (!nextClass || nextClass.archivee) throw new ErreurMetier("Choisissez une classe active de votre école.");
  if (student.archive) throw new ErreurMetier("Réactivez d'abord l'élève avant de changer sa classe.");
  if (student.classe_id === nextClass.id) throw new ErreurMetier("L'élève est déjà dans cette classe.");
  const previousClassId = student.classe_id;
  const updated = await writeRows<{ id: string }>(base, headers, "students", "PATCH", {
    id: `eq.${student.id}`,
    etablissement_id: `eq.${actor.schoolId}`,
    archive: "eq.false",
    select: "id",
  }, { classe_id: nextClass.id });
  if (!updated.length) throw new ErreurMetier("La fiche élève a changé entre-temps. Actualisez la page.");
  try {
    await writeRows(base, headers, "student_changements", "POST", {}, {
      etablissement_id: actor.schoolId,
      student_id: student.id,
      ancienne_classe_id: previousClassId,
      nouvelle_classe_id: nextClass.id,
      auteur_id: actor.userId,
      motif: value.motif.trim(),
    }, "return=minimal");
  } catch (error) {
    await writeRows(base, headers, "students", "PATCH", {
      id: `eq.${student.id}`,
      etablissement_id: `eq.${actor.schoolId}`,
      classe_id: `eq.${nextClass.id}`,
    }, { classe_id: previousClassId }, "return=minimal").catch(() => []);
    throw error;
  }
  await journaliser(base, headers, actor, "Changement de classe",
    `${student.nom} ${student.prenom}`,
    { classeId: nextClass.id, motif: value.motif.trim() },
    { classeId: previousClassId },
  );
  const rangee = await rangerFicheScolarite(base, headers, actor, student.id);
  return { rangee };
}


async function listerConvocationsEdge(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
): Promise<Row> {
  if (!actor.schoolId) return { convocations: [] };
  if (actor.role === "parent") {
    const links = await readAll<{ student_id: string }>(base, headers, "student_parents", {
      select: "student_id",
      etablissement_id: `eq.${actor.schoolId}`,
      parent_user_id: `eq.${actor.userId}`,
    });
    const studentIds = [...new Set(links.map((link) => link.student_id).filter(estUuidScolarite))];
    if (!studentIds.length) return { convocations: [] };
    const convocations = await readRows<Row>(base, headers, "convocations", {
      select: "id,student_id,motif,message,date_convocation,statut,auteur_id,consultee_le,cloturee_le,cloturee_par,created_at",
      etablissement_id: `eq.${actor.schoolId}`,
      student_id: inFilter(studentIds),
      order: "date_convocation.desc",
      limit: "300",
    });
    return { convocations };
  }
  if (!["dir", "direction", "disc"].includes(actor.role)) return { convocations: [] };
  const convocations = await readRows<Row>(base, headers, "convocations", {
    select: "id,student_id,motif,message,date_convocation,statut,auteur_id,consultee_le,cloturee_le,cloturee_par,created_at",
    etablissement_id: `eq.${actor.schoolId}`,
    order: "date_convocation.desc",
    limit: "300",
  });
  return { convocations };
}

async function creerConvocationEdge(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  data: Row,
): Promise<Row> {
  const checked = validerConvocationScolarite(data);
  if (!checked.ok) throw new ErreurMetier(checked.erreur);
  if (!actor.schoolId || !["dir", "disc"].includes(actor.role)) {
    throw new ErreurMetier("La création des convocations est réservée au Préfet et au Directeur de discipline.");
  }
  const students = await readRows<{ id: string; archive: boolean }>(base, headers, "students", {
    select: "id,archive",
    id: `eq.${checked.value.eleveId}`,
    etablissement_id: `eq.${actor.schoolId}`,
    limit: "1",
  });
  if (!students[0] || students[0].archive) throw new ErreurMetier("Choisissez un élève actif de votre école.");
  const created = await writeRows<{ id: string }>(base, headers, "convocations", "POST", {}, {
    etablissement_id: actor.schoolId,
    student_id: checked.value.eleveId,
    motif: checked.value.motif,
    message: checked.value.message,
    date_convocation: checked.value.date,
    statut: "nouvelle",
    auteur_id: actor.userId,
  });
  const id = created[0]?.id;
  if (!estUuidScolarite(id)) throw new Error("convocation_create_failed");
  await journaliser(base, headers, actor, "Convocation créée", checked.value.eleveId, {
    convocationId: id, date: checked.value.date, motif: checked.value.motif,
  });
  return { id };
}

async function consulterConvocationEdge(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  data: Row,
): Promise<Row> {
  const convocationId = data.convocationId;
  if (actor.role !== "parent" || !actor.schoolId || !estUuidScolarite(convocationId)) {
    throw new ErreurMetier("Cette action est réservée au parent de l'élève.");
  }
  const convocations = await readRows<{ id: string; student_id: string; statut: string }>(
    base, headers, "convocations", {
      select: "id,student_id,statut",
      id: `eq.${convocationId}`,
      etablissement_id: `eq.${actor.schoolId}`,
      limit: "1",
    },
  );
  const convocation = convocations[0];
  if (!convocation) throw new ErreurMetier("Convocation introuvable.");
  const links = await readRows<{ student_id: string }>(base, headers, "student_parents", {
    select: "student_id",
    student_id: `eq.${convocation.student_id}`,
    parent_user_id: `eq.${actor.userId}`,
    etablissement_id: `eq.${actor.schoolId}`,
    limit: "1",
  });
  if (!links.length) throw new ErreurMetier("Vous n'êtes pas autorisé à consulter cette convocation.");
  if (convocation.statut !== "nouvelle") {
    throw new ErreurMetier("Cette convocation a déjà été consultée ou clôturée.");
  }
  const updated = await writeRows<{ id: string }>(base, headers, "convocations", "PATCH", {
    id: `eq.${convocation.id}`,
    etablissement_id: `eq.${actor.schoolId}`,
    statut: "eq.nouvelle",
  }, { statut: "consultee", consultee_le: new Date().toISOString() });
  if (!updated.length) throw new ErreurMetier("La convocation a déjà changé de statut. Actualisez la liste.");
  await journaliser(base, headers, actor, "Convocation consultée", convocation.student_id, {
    convocationId: convocation.id, statut: "consultee",
  }, { statut: "nouvelle" });
  return {};
}

async function cloturerConvocationEdge(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  data: Row,
): Promise<Row> {
  const convocationId = data.convocationId;
  if (!actor.schoolId || !["dir", "disc"].includes(actor.role) || !estUuidScolarite(convocationId)) {
    throw new ErreurMetier("Seul le Préfet ou le Directeur de discipline peut clôturer une convocation.");
  }
  const convocations = await readRows<{ id: string; student_id: string; statut: string }>(
    base, headers, "convocations", {
      select: "id,student_id,statut",
      id: `eq.${convocationId}`,
      etablissement_id: `eq.${actor.schoolId}`,
      limit: "1",
    },
  );
  const convocation = convocations[0];
  if (!convocation) throw new ErreurMetier("Convocation introuvable.");
  if (convocation.statut === "cloturee") throw new ErreurMetier("Cette convocation est déjà clôturée.");
  const updated = await writeRows<{ id: string }>(base, headers, "convocations", "PATCH", {
    id: `eq.${convocation.id}`,
    etablissement_id: `eq.${actor.schoolId}`,
    statut: `neq.cloturee`,
  }, {
    statut: "cloturee",
    cloturee_le: new Date().toISOString(),
    cloturee_par: actor.userId,
  });
  if (!updated.length) throw new ErreurMetier("La convocation a déjà été clôturée. Actualisez la liste.");
  await journaliser(base, headers, actor, "Convocation clôturée", convocation.student_id, {
    convocationId: convocation.id, statut: "cloturee",
  }, { statut: convocation.statut });
  return {};
}

async function listerHorairesEdge(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
): Promise<Row> {
  if (!actor.schoolId || !["dir", "direction", "disc", "prof", "surv"].includes(actor.role)) {
    return { horaires: [] };
  }
  let assignedClassIds: string[] | null = null;
  if (actor.role === "prof") {
    const subjects = await readAll<{ classe_id: string }>(base, headers, "matieres", {
      select: "classe_id",
      etablissement_id: `eq.${actor.schoolId}`,
      professeur_id: `eq.${actor.userId}`,
    });
    assignedClassIds = [...new Set(subjects.map((subject) => subject.classe_id).filter(estUuidScolarite))];
    if (!assignedClassIds.length) return { horaires: [] };
  }
  const parameters: Record<string, string> = {
    select: "id,classe_id,matiere_id,professeur_id,jour,periode,heure_debut,heure_fin",
    etablissement_id: `eq.${actor.schoolId}`,
    order: "jour.asc,periode.asc",
    limit: "1500",
  };
  if (assignedClassIds) {
    parameters.classe_id = inFilter(assignedClassIds);
    parameters.professeur_id = `eq.${actor.userId}`;
  }
  const entries = await readAll<Row>(base, headers, "horaires_cours", parameters);
  if (!entries.length) return { horaires: [] };
  const classIds = [...new Set(entries.map((row) => row.classe_id).filter(estUuidScolarite))];
  const subjectIds = [...new Set(entries.map((row) => row.matiere_id).filter(estUuidScolarite))];
  const teacherIds = [...new Set(entries.map((row) => row.professeur_id).filter(estUuidScolarite))];
  const [classes, subjects, teachers] = await Promise.all([
    readAll<Row>(base, headers, "classes", {
      select: "id,niveau,section,annee_scolaire",
      etablissement_id: `eq.${actor.schoolId}`,
      id: inFilter(classIds),
    }),
    readAll<Row>(base, headers, "matieres", {
      select: "id,nom",
      etablissement_id: `eq.${actor.schoolId}`,
      id: inFilter(subjectIds),
    }),
    teacherIds.length ? readAll<Row>(base, headers, "profiles", {
      select: "id,nom", id: inFilter(teacherIds),
    }) : Promise.resolve([]),
  ]);
  const classMap = new Map(classes.map((row) => [row.id, row]));
  const subjectMap = new Map(subjects.map((row) => [row.id, row]));
  const teacherMap = new Map(teachers.map((row) => [row.id, row.nom]));
  return {
    horaires: entries.map((row) => ({
      id: row.id,
      classeId: row.classe_id,
      classe: classMap.get(row.classe_id) ?? null,
      matiereId: row.matiere_id,
      matiere: subjectMap.get(row.matiere_id)?.nom ?? "Matière",
      professeur: teacherMap.get(row.professeur_id) ?? null,
      professeurId: row.professeur_id,
      jour: Number(row.jour),
      periode: Number(row.periode),
      heureDebut: typeof row.heure_debut === "string" ? row.heure_debut.slice(0, 5) : null,
      heureFin: typeof row.heure_fin === "string" ? row.heure_fin.slice(0, 5) : null,
    })),
  };
}

async function definirHoraireEdge(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  data: Row,
): Promise<Row> {
  const checked = validerHoraireScolarite(data);
  if (!checked.ok) throw new ErreurMetier(checked.erreur);
  if (actor.role !== "dir" || !actor.schoolId) throw new ErreurMetier("Seul le Préfet peut modifier les horaires.");
  const value = checked.value;
  const subjects = await readRows<{ id: string; professeur_id: string | null }>(base, headers, "matieres", {
    select: "id,professeur_id",
    id: `eq.${value.matiereId}`,
    classe_id: `eq.${value.classeId}`,
    etablissement_id: `eq.${actor.schoolId}`,
    limit: "1",
  });
  const subject = subjects[0];
  if (!subject) throw new ErreurMetier("Cette matière n'appartient pas à la classe choisie.");
  const before = await readRows<Row>(base, headers, "horaires_cours", {
    select: "id,matiere_id,professeur_id,jour,periode,heure_debut,heure_fin",
    etablissement_id: `eq.${actor.schoolId}`,
    classe_id: `eq.${value.classeId}`,
    jour: `eq.${value.jour}`,
    periode: `eq.${value.periode}`,
    limit: "1",
  });
  let saved: Row[];
  try {
    saved = await writeRows<Row>(base, headers, "horaires_cours", "POST", {
      on_conflict: "classe_id,jour,periode",
    }, {
      etablissement_id: actor.schoolId,
      classe_id: value.classeId,
      matiere_id: value.matiereId,
      professeur_id: subject.professeur_id,
      jour: value.jour,
      periode: value.periode,
      heure_debut: value.heureDebut,
      heure_fin: value.heureFin,
    }, "resolution=merge-duplicates,return=representation");
  } catch (error) {
    if (error instanceof Error && error.message.includes("23505")) {
      throw new ErreurMetier("Ce professeur a déjà cours sur cette période.");
    }
    throw error;
  }
  const id = saved[0]?.id;
  if (!estUuidScolarite(id)) throw new Error("schedule_save_failed");
  await journaliser(base, headers, actor, before.length ? "Horaire modifié" : "Horaire créé",
    value.classeId, {
      horaireId: id, jour: value.jour, periode: value.periode, matiereId: value.matiereId,
    }, before[0] ? {
      jour: before[0].jour, periode: before[0].periode, matiereId: before[0].matiere_id,
    } : undefined);
  return { id };
}

async function supprimerHoraireEdge(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  data: Row,
): Promise<Row> {
  const horaireId = data.horaireId;
  if (actor.role !== "dir" || !actor.schoolId || !estUuidScolarite(horaireId)) {
    throw new ErreurMetier("Seul le Préfet peut supprimer un horaire.");
  }
  const entries = await readRows<Row>(base, headers, "horaires_cours", {
    select: "id,classe_id,jour,periode,matiere_id",
    id: `eq.${horaireId}`,
    etablissement_id: `eq.${actor.schoolId}`,
    limit: "1",
  });
  const schedule = entries[0];
  if (!schedule) throw new ErreurMetier("Horaire introuvable.");
  const classeId = typeof schedule.classe_id === "string" ? schedule.classe_id : "";
  if (!estUuidScolarite(classeId)) throw new ErreurMetier("Classe de l'horaire invalide.");
  await writeRows(base, headers, "horaires_cours", "DELETE", {
    id: `eq.${schedule.id}`,
    etablissement_id: `eq.${actor.schoolId}`,
  }, undefined, "return=minimal");
  await journaliser(base, headers, actor, "Horaire supprimé", classeId, {
    horaireId: schedule.id, jour: schedule.jour, periode: schedule.periode, matiereId: schedule.matiere_id,
  });
  return {};
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  const allowed = originesAutorisees(Deno.env.get("KS_ALLOWED_ORIGINS"));
  if (request.method === "OPTIONS") {
    if (!originePermise(origin, allowed)) return new Response(null, { status: 403 });
    const headers: Record<string, string> = {
      "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
      "access-control-allow-methods": "POST, OPTIONS",
      vary: "Origin",
    };
    if (origin) headers["access-control-allow-origin"] = origin;
    return new Response(null, { status: 204, headers });
  }
  if (request.method !== "POST") return reply({ ok: false, erreur: "method_not_allowed" }, 405, origin);
  if (!originePermise(origin, allowed)) return reply({ ok: false, erreur: "origin_not_allowed" }, 403);
  const authorization = request.headers.get("authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply({ ok: false, erreur: "unauthorized" }, 401, origin);
  const config = configuration();
  if (!config) return reply({ ok: false, erreur: "server_configuration_error" }, 500, origin);

  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 800_000) {
      return reply({ ok: false, erreur: "request_too_large" }, 413, origin);
    }
    let payload: unknown;
    try { payload = JSON.parse(raw); } catch {
      return reply({ ok: false, erreur: "invalid_request" }, 400, origin);
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return reply({ ok: false, erreur: "invalid_request" }, 400, origin);
    }
    const body = payload as Row;
    const action = typeof body.action === "string" ? body.action : "";
    const actions = [
      "create-class",
      "archive-class",
      "create-student",
      "create-subject",
      "archive-student",
      "edit-student",
      "change-class",
      "read-dossier",
      "produce-fiche",
      "save-dossier",
      "list-class-documents",
      "generate-fiches",
      "read-document",
      "list-convocations",
      "create-convocation",
      "consult-convocation",
      "close-convocation",
      "list-schedules",
      "set-schedule",
      "delete-schedule",
    ];
    if (!actions.includes(action)) return reply({ ok: false, erreur: "unknown_action" }, 400, origin);

    const actor = await verifierActeur(
      config.base, config.publishable, config.serviceHeaders, token, action,
    );
    const data: Row = body.data && typeof body.data === "object" && !Array.isArray(body.data)
      ? body.data as Row
      : {};
    let result: Row;
    switch (action) {
      case "create-class":
        result = await creerClasse(config.base, config.serviceHeaders, actor, data);
        break;
      case "archive-class":
        result = await archiverClasse(config.base, config.serviceHeaders, actor, data);
        break;
      case "create-student":
        result = await creerEleve(config.base, config.serviceHeaders, actor, data);
        break;
      case "create-subject":
        result = await creerMatiere(config.base, config.serviceHeaders, actor, data);
        break;
      case "archive-student":
        result = await archiverEleve(config.base, config.serviceHeaders, actor, data);
        break;
      case "edit-student":
        result = await modifierEleve(config.base, config.serviceHeaders, actor, data);
        break;
      case "change-class":
        result = await changerClasseEleve(config.base, config.serviceHeaders, actor, data);
        break;
      case "read-dossier":
        result = await lireDossierEleve(config.base, config.serviceHeaders, actor, data);
        break;
      case "produce-fiche":
        result = await produireFicheEleve(config.base, config.serviceHeaders, actor, data);
        break;
      case "save-dossier":
        result = await enregistrerDossierEleve(config.base, config.serviceHeaders, actor, data);
        break;
      case "list-class-documents":
        result = await listerDocumentsClasse(config.base, config.serviceHeaders, actor, data);
        break;
      case "generate-fiches":
        result = await genererFichesEleves(config.base, config.serviceHeaders, actor, data);
        break;
      case "read-document":
        result = await lireDocumentEleve(config.base, config.serviceHeaders, actor, data);
        break;
      case "list-convocations":
        result = await listerConvocationsEdge(config.base, config.serviceHeaders, actor);
        break;
      case "create-convocation":
        result = await creerConvocationEdge(config.base, config.serviceHeaders, actor, data);
        break;
      case "consult-convocation":
        result = await consulterConvocationEdge(config.base, config.serviceHeaders, actor, data);
        break;
      case "close-convocation":
        result = await cloturerConvocationEdge(config.base, config.serviceHeaders, actor, data);
        break;
      case "list-schedules":
        result = await listerHorairesEdge(config.base, config.serviceHeaders, actor);
        break;
      case "set-schedule":
        result = await definirHoraireEdge(config.base, config.serviceHeaders, actor, data);
        break;
      case "delete-schedule":
        result = await supprimerHoraireEdge(config.base, config.serviceHeaders, actor, data);
        break;
      default:
        return reply({ ok: false, erreur: "unknown_action" }, 400, origin);
    }
    return reply({ ok: true, ...result }, 200, origin);
  } catch (error) {
    if (error instanceof ErreurMetier) return reply({ ok: false, erreur: error.message }, 200, origin);
    console.error("SCOLARITE_ADMIN_ERROR", error instanceof Error ? error.message : "unknown");
    return reply({ ok: false, erreur: "Une erreur est survenue. Réessayez." }, 200, origin);
  }
});
