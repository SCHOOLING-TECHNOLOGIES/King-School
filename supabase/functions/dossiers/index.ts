import { originePermise, originesAutorisees } from "../_shared/inscriptions.ts";
import { fichePdf, type FichePdfSource } from "../_shared/fiche-pdf.ts";
import {
  cheminDossierValide,
  decoderPhotoJpeg,
  nomDossierSecurise,
  normaliserDetailsDossier,
  roleDossierAutorise,
  uuidDossierValide,
} from "../_shared/dossiers.ts";

type Row = Record<string, unknown>;
type Actor = { userId: string; role: string; schoolId: string; name: string };
type Student = {
  id: string; matricule: string; nom: string; postnom: string; prenom: string;
  sexe: "F" | "M" | null; date_naissance: string | null; adresse: string;
  details: Record<string, string> | null; photo_url: string | null; classe_id: string | null;
  created_at: string;
};
type ClassRow = { id: string; niveau: string; section: string; annee_scolaire: string; archivee: boolean };
type FicheData = { fiche: FichePdfSource; photo: Uint8Array | null; classRow: ClassRow | null };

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
  } catch { return null; }
}

function config(): { base: string; publishable: string; headers: Record<string, string> } | null {
  const base = Deno.env.get("SUPABASE_URL")?.replace(/\/+$/, "");
  const publishable = defaultKey("SUPABASE_PUBLISHABLE_KEYS") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? null;
  const secret = defaultKey("SUPABASE_SECRET_KEYS");
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const service = secret ?? legacy ?? null;
  if (!base || !publishable || !service) return null;
  const headers: Record<string, string> = { apikey: service };
  if (!secret && legacy) headers.authorization = `Bearer ${legacy}`;
  return { base, publishable, headers };
}

function rest(base: string, table: string): URL {
  return new URL(`${base}/rest/v1/${table}`);
}

async function readRows<T>(
  base: string, headers: Record<string, string>, table: string, params: Record<string, string>,
): Promise<T[]> {
  const url = rest(base, table);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(`database_read_failed:${table}:${response.status}`);
  return await response.json() as T[];
}

async function readAll<T>(
  base: string, headers: Record<string, string>, table: string, params: Record<string, string>,
): Promise<T[]> {
  const out: T[] = [];
  const pageSize = 1000;
  for (let offset = 0; offset < 100_000; offset += pageSize) {
    const url = rest(base, table);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    const response = await fetch(url, {
      headers: { ...headers, range: `${offset}-${offset + pageSize - 1}`, "range-unit": "items" },
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error(`database_read_failed:${table}:${response.status}`);
    const rows = await response.json() as T[];
    out.push(...rows);
    if (rows.length < pageSize) return out;
  }
  throw new Error(`result_set_too_large:${table}`);
}

async function writeRows<T>(
  base: string, headers: Record<string, string>, table: string,
  method: "POST" | "PATCH" | "DELETE", params: Record<string, string>,
  body?: unknown, prefer = "return=representation",
): Promise<T[]> {
  const url = rest(base, table);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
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
  if (!response.ok) throw new Error(`database_write_failed:${table}:${response.status}`);
  if (response.status === 204) return [];
  const raw = await response.text();
  return raw ? JSON.parse(raw) as T[] : [];
}

function inFilter(ids: string[]): string {
  if (!ids.length || !ids.every(uuidDossierValide)) throw new Error("invalid_in_filter");
  return `in.(${ids.join(",")})`;
}

async function authActor(
  base: string, publishable: string, headers: Record<string, string>, token: string,
): Promise<Actor> {
  const userResponse = await fetch(`${base}/auth/v1/user`, {
    headers: { apikey: publishable, authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!userResponse.ok) throw new ErreurMetier("Votre session a expiré. Reconnectez-vous.");
  const user = await userResponse.json() as { id?: unknown };
  if (!uuidDossierValide(user.id)) throw new ErreurMetier("Votre session n'est pas valide.");
  const [profiles, roles] = await Promise.all([
    readRows<{ nom: string; actif: boolean }>(base, headers, "profiles", {
      select: "nom,actif", id: `eq.${user.id}`, limit: "1",
    }),
    readRows<{ role: string; etablissement_id: string | null }>(base, headers, "user_roles", {
      select: "role,etablissement_id", user_id: `eq.${user.id}`, limit: "1",
    }),
  ]);
  const profile = profiles[0], current = roles[0];
  if (!profile || profile.actif !== true || !current || !uuidDossierValide(current.etablissement_id)) {
    throw new ErreurMetier("Votre compte n'est pas configuré ou n'est plus actif.");
  }
  if (!roleDossierAutorise(current.role)) {
    throw new ErreurMetier("Seuls le Préfet, la Direction et le Directeur administratif ouvrent les dossiers des élèves.");
  }
  const schools = await readRows<{ actif: boolean }>(base, headers, "etablissements", {
    select: "actif", id: `eq.${current.etablissement_id}`, limit: "1",
  });
  if (schools[0]?.actif !== true) throw new ErreurMetier("Votre établissement n'est plus actif.");
  return { userId: user.id, role: current.role, schoolId: current.etablissement_id, name: profile.nom };
}

function storageUrl(base: string, path: string): URL {
  return new URL(`${base}/storage/v1/object/dossiers-eleves/${path.split("/").map(encodeURIComponent).join("/")}`);
}

async function downloadStorage(
  base: string, headers: Record<string, string>, schoolId: string, path: string | null,
): Promise<Uint8Array | null> {
  if (!path) return null;
  if (!cheminDossierValide(schoolId, path)) throw new ErreurMetier("Chemin du document invalide.");
  const response = await fetch(storageUrl(base, path), { headers, signal: AbortSignal.timeout(15000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`storage_download_failed:${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  return bytes;
}

async function uploadStorage(
  base: string, headers: Record<string, string>, schoolId: string, path: string,
  bytes: Uint8Array, contentType: string, upsert: boolean,
): Promise<void> {
  if (!cheminDossierValide(schoolId, path)) throw new ErreurMetier("Chemin de rangement invalide.");
  const body = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(body).set(bytes);
  const response = await fetch(storageUrl(base, path), {
    method: "POST",
    headers: { ...headers, "content-type": contentType, "x-upsert": upsert ? "true" : "false" },
    body,
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`storage_upload_failed:${response.status}`);
}

async function deleteStorage(
  base: string, headers: Record<string, string>, schoolId: string, path: string,
): Promise<void> {
  if (!cheminDossierValide(schoolId, path)) throw new ErreurMetier("Chemin Storage invalide.");
  const response = await fetch(storageUrl(base, path), {
    method: "DELETE", headers, signal: AbortSignal.timeout(15000),
  });
  if (!response.ok && response.status !== 404) throw new Error(`storage_delete_failed:${response.status}`);
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function nomDossier(value: string): string {
  return nomDossierSecurise(value);
}

async function journal(
  base: string, headers: Record<string, string>, actor: Actor, action: string, target: string,
  details: Record<string, unknown>,
): Promise<void> {
  await writeRows(base, headers, "journal", "POST", {}, {
    etablissement_id: actor.schoolId,
    auteur_id: actor.userId,
    auteur_nom: actor.name,
    action,
    cible: target,
    apres: details,
  }, "return=minimal");
}

async function loadFiche(
  base: string, headers: Record<string, string>, actor: Actor, studentId: string,
): Promise<FicheData> {
  const [students, schools, links] = await Promise.all([
    readRows<Student>(base, headers, "students", {
      select: "id,matricule,nom,postnom,prenom,sexe,date_naissance,adresse,details,photo_url,classe_id,created_at",
      id: `eq.${studentId}`, etablissement_id: `eq.${actor.schoolId}`, limit: "1",
    }),
    readRows<{ nom: string; annee_scolaire: string }>(base, headers, "etablissements", {
      select: "nom,annee_scolaire", id: `eq.${actor.schoolId}`, actif: "eq.true", limit: "1",
    }),
    readAll<{ parent_user_id: string; lien: string }>(base, headers, "student_parents", {
      select: "parent_user_id,lien", student_id: `eq.${studentId}`, etablissement_id: `eq.${actor.schoolId}`,
    }),
  ]);
  const student = students[0], school = schools[0];
  if (!student) throw new ErreurMetier("Cet élève n'existe pas dans votre école.");
  if (!school) throw new ErreurMetier("Votre établissement n'est plus actif.");
  let classRow: ClassRow | null = null;
  if (student.classe_id) {
    const rows = await readRows<ClassRow>(base, headers, "classes", {
      select: "id,niveau,section,annee_scolaire,archivee",
      id: `eq.${student.classe_id}`, etablissement_id: `eq.${actor.schoolId}`, limit: "1",
    });
    classRow = rows[0] ?? null;
  }
  const details: Record<string, string> = {};
  if (student.details && typeof student.details === "object" && !Array.isArray(student.details)) {
    for (const [key, value] of Object.entries(student.details)) if (typeof value === "string") details[key] = value;
  }
  if (!details.responsableNom && links[0]) {
    const profiles = await readRows<{ nom: string; telephone: string }>(base, headers, "profiles", {
      select: "nom,telephone", id: `eq.${links[0].parent_user_id}`, limit: "1",
    });
    if (profiles[0]) {
      details.responsableNom = profiles[0].nom;
      details.responsableTelephone = profiles[0].telephone;
      details.responsableLien = links[0].lien;
    }
  }
  const className = classRow ? `${classRow.niveau} ${classRow.section}` : "Sans classe";
  const fiche: FichePdfSource = {
    ecole: school.nom,
    anneeScolaire: classRow?.annee_scolaire ?? school.annee_scolaire,
    statut: "inscrit",
    matricule: student.matricule,
    classe: className,
    nom: student.nom,
    postnom: student.postnom ?? "",
    prenom: student.prenom,
    sexe: student.sexe,
    dateNaissance: student.date_naissance,
    adresse: student.adresse,
    details,
    date: student.created_at,
  };
  const photo = await downloadStorage(base, headers, actor.schoolId, student.photo_url);
  return { fiche, photo, classRow };
}

async function rangeFiche(
  base: string, headers: Record<string, string>, actor: Actor, studentId: string,
): Promise<boolean> {
  try {
    const { fiche, photo, classRow } = await loadFiche(base, headers, actor, studentId);
    if (!classRow) return false;
    const pdf = await fichePdf(fiche, photo);
    const year = nomDossier(fiche.anneeScolaire);
    const className = nomDossier(fiche.classe);
    const studentName = `${nomDossier(fiche.matricule ?? "sans-matricule")}_${nomDossier(`${fiche.nom} ${fiche.postnom} ${fiche.prenom}`)}`;
    const path = `${actor.schoolId}/${year}/${className}/${studentName}/fiche-inscription.pdf`;
    if (!cheminDossierValide(actor.schoolId, path)) return false;
    const previous = await readAll<{ id: string; chemin: string; classe_id: string }>(base, headers, "documents_eleves", {
      select: "id,chemin,classe_id", etablissement_id: `eq.${actor.schoolId}`,
      student_id: `eq.${studentId}`, annee_scolaire: `eq.${fiche.anneeScolaire}`, type: "eq.fiche",
    });
    await uploadStorage(base, headers, actor.schoolId, path, pdf, "application/pdf", true);
    try {
      await writeRows(base, headers, "documents_eleves", "POST", { on_conflict: "student_id,classe_id,annee_scolaire,type" }, {
        etablissement_id: actor.schoolId,
        student_id: studentId,
        classe_id: classRow.id,
        annee_scolaire: fiche.anneeScolaire,
        type: "fiche",
        chemin: path,
        auteur_id: actor.userId,
        created_at: new Date().toISOString(),
      }, "resolution=merge-duplicates,return=minimal");
    } catch (error) {
      // L'upsert peut avoir remplacé un ancien objet au même chemin : ne pas le supprimer ici.
      console.error("DOSSIER_FICHE_ROW_FAILED", error instanceof Error ? error.message : "unknown");
      return false;
    }
    const oldRows = previous.filter((row) => row.chemin !== path);
    let cleanupComplete = true;
    for (const oldPath of [...new Set(oldRows.map((row) => row.chemin))]) {
      try { await deleteStorage(base, headers, actor.schoolId, oldPath); }
      catch (error) {
        cleanupComplete = false;
        console.error("DOSSIER_OLD_FILE_CLEANUP_PENDING", error instanceof Error ? error.message : "unknown");
      }
    }
    if (cleanupComplete && oldRows.length) {
      await writeRows(base, headers, "documents_eleves", "DELETE", {
        etablissement_id: `eq.${actor.schoolId}`, id: inFilter(oldRows.map((row) => row.id)),
      });
    }
    return cleanupComplete;
  } catch (error) {
    console.error("DOSSIER_FICHE_NOT_STORED", error instanceof Error ? error.message : "unknown");
    return false;
  }
}

async function getDossier(
  base: string, headers: Record<string, string>, actor: Actor, data: Row,
) {
  if (!uuidDossierValide(data.eleveId)) throw new ErreurMetier("Élève introuvable.");
  const { fiche, photo } = await loadFiche(base, headers, actor, data.eleveId);
  return { fiche, details: fiche.details, photo: photo ? base64(photo) : null };
}

async function produceFiche(
  base: string, headers: Record<string, string>, actor: Actor, data: Row,
) {
  if (!uuidDossierValide(data.eleveId)) throw new ErreurMetier("Élève introuvable.");
  const { fiche, photo } = await loadFiche(base, headers, actor, data.eleveId);
  const pdf = await fichePdf(fiche, photo);
  const rangee = await rangeFiche(base, headers, actor, data.eleveId);
  return { pdf: base64(pdf), rangee };
}

async function saveDossier(
  base: string, headers: Record<string, string>, actor: Actor, data: Row,
) {
  if (!uuidDossierValide(data.eleveId)) throw new ErreurMetier("Élève introuvable.");
  const normalized = normaliserDetailsDossier(data.details);
  if (!normalized.ok) throw new ErreurMetier(normalized.erreur);
  const hasPhoto = Object.prototype.hasOwnProperty.call(data, "photo");
  let photoPath: string | null | undefined;
  if (hasPhoto && data.photo !== null) {
    const bytes = decoderPhotoJpeg(data.photo);
    if (!bytes) throw new ErreurMetier("La photo doit être un fichier JPEG lisible de 400 Ko maximum.");
    photoPath = `${actor.schoolId}/photos/${crypto.randomUUID()}.jpg`;
    await uploadStorage(base, headers, actor.schoolId, photoPath, bytes, "image/jpeg", false);
  }
  const students = await readRows<{ nom: string; prenom: string; matricule: string; photo_url: string | null }>(
    base, headers, "students", {
      select: "nom,prenom,matricule,photo_url",
      id: `eq.${data.eleveId}`, etablissement_id: `eq.${actor.schoolId}`, limit: "1",
    },
  );
  const student = students[0];
  if (!student) {
    if (photoPath) await deleteStorage(base, headers, actor.schoolId, photoPath).catch(() => {});
    throw new ErreurMetier("Cet élève n'existe pas dans votre école.");
  }
  const patch: Row = { details: normalized.details };
  if (hasPhoto) patch.photo_url = data.photo === null ? null : photoPath ?? null;
  try {
    await writeRows(base, headers, "students", "PATCH", {
      id: `eq.${data.eleveId}`, etablissement_id: `eq.${actor.schoolId}`,
    }, patch, "return=minimal");
  } catch (error) {
    if (photoPath) await deleteStorage(base, headers, actor.schoolId, photoPath).catch(() => {});
    throw error;
  }
  if (hasPhoto && student.photo_url && student.photo_url !== photoPath) {
    try { await deleteStorage(base, headers, actor.schoolId, student.photo_url); }
    catch (error) { console.error("DOSSIER_OLD_PHOTO_CLEANUP_PENDING", error instanceof Error ? error.message : "unknown"); }
  }
  await journal(base, headers, actor, "Dossier d'élève mis à jour", `${student.nom} ${student.prenom} · ${student.matricule}`, {
    champs: Object.keys(normalized.details),
    photo: !hasPhoto ? "inchangée" : data.photo === null ? "retirée" : "ajoutée",
  });
  return { rangee: await rangeFiche(base, headers, actor, data.eleveId) };
}

async function listClassDossiers(
  base: string, headers: Record<string, string>, actor: Actor, data: Row,
) {
  if (!uuidDossierValide(data.classeId)) throw new ErreurMetier("Choisissez une classe valide.");
  const classes = await readRows<{ id: string }>(base, headers, "classes", {
    select: "id", id: `eq.${data.classeId}`, etablissement_id: `eq.${actor.schoolId}`, limit: "1",
  });
  if (!classes.length) throw new ErreurMetier("Cette classe n'existe pas dans votre école.");
  const params: Record<string, string> = {
    select: "id,student_id,type,created_at",
    etablissement_id: `eq.${actor.schoolId}`,
    classe_id: `eq.${data.classeId}`,
  };
  if (actor.role === "admin") params.type = "eq.fiche";
  const [documents, activeStudents] = await Promise.all([
    readAll<{ id: string; student_id: string; type: "fiche" | "bulletin"; created_at: string }>(
      base, headers, "documents_eleves", params,
    ),
    readAll<{ id: string }>(base, headers, "students", {
      select: "id", etablissement_id: `eq.${actor.schoolId}`,
      classe_id: `eq.${data.classeId}`, archive: "eq.false",
    }),
  ]);
  const ids = [...new Set([...activeStudents.map((row) => row.id), ...documents.map((row) => row.student_id)])];
  if (!ids.length) return { eleves: [], sansFiche: [] };
  const students = await readAll<{ id: string; nom: string; postnom: string; prenom: string; matricule: string }>(
    base, headers, "students", {
      select: "id,nom,postnom,prenom,matricule",
      etablissement_id: `eq.${actor.schoolId}`,
      id: inFilter(ids), order: "nom.asc,prenom.asc",
    },
  );
  const studentsOutput = students.map((student) => ({
    id: student.id,
    nom: [student.nom, student.postnom, student.prenom].filter(Boolean).join(" "),
    matricule: student.matricule,
    documents: documents.filter((doc) => doc.student_id === student.id).map((doc) => ({
      id: doc.id, eleveId: student.id, type: doc.type, date: doc.created_at,
    })),
  }));
  const withFiles = new Set(documents.filter((doc) => doc.type === "fiche").map((doc) => doc.student_id));
  return {
    eleves: studentsOutput,
    sansFiche: activeStudents.map((row) => row.id).filter((id) => !withFiles.has(id)),
  };
}

async function generateFiles(
  base: string, headers: Record<string, string>, actor: Actor, data: Row,
) {
  if (!Array.isArray(data.eleveIds) || data.eleveIds.length < 1 || data.eleveIds.length > 10 ||
      !data.eleveIds.every(uuidDossierValide)) {
    throw new ErreurMetier("Choisissez de 1 à 10 élèves valides.");
  }
  const ids = [...new Set(data.eleveIds as string[])];
  let count = 0;
  for (const id of ids) if (await rangeFiche(base, headers, actor, id)) count++;
  return { rangees: count };
}

async function readDocument(
  base: string, headers: Record<string, string>, actor: Actor, data: Row,
) {
  if (!uuidDossierValide(data.documentId)) throw new ErreurMetier("Document introuvable.");
  const documents = await readRows<{ chemin: string; type: "fiche" | "bulletin" }>(
    base, headers, "documents_eleves", {
      select: "chemin,type", id: `eq.${data.documentId}`,
      etablissement_id: `eq.${actor.schoolId}`, limit: "1",
    },
  );
  const document = documents[0];
  if (!document || (actor.role === "admin" && document.type === "bulletin")) {
    throw new ErreurMetier("Document introuvable.");
  }
  const bytes = await downloadStorage(base, headers, actor.schoolId, document.chemin);
  if (!bytes) throw new ErreurMetier("Ce document n'est plus disponible. Générez-le à nouveau.");
  return { pdf: base64(bytes) };
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  const allowed = originesAutorisees(Deno.env.get("KS_ALLOWED_ORIGINS"));
  if (request.method === "OPTIONS") {
    if (!originePermise(origin, allowed)) return new Response(null, { status: 403 });
    const headers: Record<string, string> = {
      "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
      "access-control-allow-methods": "POST, OPTIONS", vary: "Origin",
    };
    if (origin) headers["access-control-allow-origin"] = origin;
    return new Response(null, { status: 204, headers });
  }
  if (request.method !== "POST") return reply({ ok: false, erreur: "method_not_allowed" }, 405, origin);
  if (!originePermise(origin, allowed)) return reply({ ok: false, erreur: "origin_not_allowed" }, 403);
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply({ ok: false, erreur: "unauthorized" }, 401, origin);
  const cfg = config();
  if (!cfg) return reply({ ok: false, erreur: "server_configuration_error" }, 500, origin);
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 750_000) return reply({ ok: false, erreur: "request_too_large" }, 413, origin);
    let payload: unknown;
    try { payload = JSON.parse(raw); } catch { return reply({ ok: false, erreur: "invalid_request" }, 400, origin); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return reply({ ok: false, erreur: "invalid_request" }, 400, origin);
    const body = payload as Row;
    const actions = ["get-dossier", "produce-fiche", "save-dossier", "list-class-dossiers", "generate-files", "read-document"];
    const action = typeof body.action === "string" ? body.action : "";
    if (!actions.includes(action)) return reply({ ok: false, erreur: "unknown_action" }, 400, origin);
    const actor = await authActor(cfg.base, cfg.publishable, cfg.headers, token);
    const data = body.data && typeof body.data === "object" && !Array.isArray(body.data) ? body.data as Row : {};
    let result: unknown;
    switch (action) {
      case "get-dossier": result = await getDossier(cfg.base, cfg.headers, actor, data); break;
      case "produce-fiche": result = await produceFiche(cfg.base, cfg.headers, actor, data); break;
      case "save-dossier": result = await saveDossier(cfg.base, cfg.headers, actor, data); break;
      case "list-class-dossiers": result = await listClassDossiers(cfg.base, cfg.headers, actor, data); break;
      case "generate-files": result = await generateFiles(cfg.base, cfg.headers, actor, data); break;
      case "read-document": result = await readDocument(cfg.base, cfg.headers, actor, data); break;
      default: return reply({ ok: false, erreur: "unknown_action" }, 400, origin);
    }
    return reply({ ok: true, ...result as Row }, 200, origin);
  } catch (error) {
    if (error instanceof ErreurMetier) return reply({ ok: false, erreur: error.message }, 200, origin);
    console.error("DOSSIERS_EDGE_ERROR", error instanceof Error ? error.message : "unknown");
    return reply({ ok: false, erreur: "Une erreur est survenue. Réessayez." }, 503, origin);
  }
});
