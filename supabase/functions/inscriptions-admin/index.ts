import {
  autoriserActionInscriptionAdmin,
  codeResultatsAleatoire,
  identiteEcole,
  uuidValide,
} from "../_shared/inscriptions-admin.ts";
import { normaliserCodeDossier, originePermise, originesAutorisees } from "../_shared/inscriptions.ts";

type Action =
  | "list"
  | "read"
  | "accept"
  | "refuse"
  | "services"
  | "create-results-code";

type Row = Record<string, unknown>;

class ErreurMetier extends Error {}

const COLONNES = [
  "id", "etablissement_id", "annee_scolaire", "niveau", "nom", "postnom", "prenom",
  "sexe", "date_naissance", "lieu_naissance", "adresse", "ecole_provenance",
  "responsable_nom", "responsable_lien", "responsable_telephone", "details",
  "photo_chemin", "statut", "motif_refus", "created_at", "student_id",
].join(",");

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

function keys(): {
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

function api(base: string, path: string): URL {
  return new URL(`${base}/rest/v1/${path.replace(/^\/+/, "")}`);
}

async function json<T>(
  response: Response,
  errorCode: string,
): Promise<T> {
  if (!response.ok) throw new Error(errorCode);
  if (response.status === 204) return undefined as T;
  return await response.json() as T;
}

async function select<T>(
  base: string,
  headers: Record<string, string>,
  table: string,
  parameters: Record<string, string>,
): Promise<T> {
  const url = api(base, table);
  for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, value);
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(10000),
  });
  return await json<T>(response, "database_read_failed");
}

async function selectAll<T>(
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
      headers: { ...headers, range: `${offset}-${offset + pageSize - 1}` },
      signal: AbortSignal.timeout(10000),
    });
    const page = await json<T[]>(response, "database_read_failed");
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
  throw new Error("database_result_too_large");
}

async function mutate<T>(
  base: string,
  headers: Record<string, string>,
  table: string,
  method: "POST" | "PATCH" | "DELETE",
  parameters: Record<string, string>,
  body?: unknown,
  prefer = "return=representation",
): Promise<T> {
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
    signal: AbortSignal.timeout(12000),
  });
  return await json<T>(response, "database_write_failed");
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
    signal: AbortSignal.timeout(15000),
  });
  return await json<T>(response, "database_operation_failed");
}

async function authUser(
  base: string,
  publishable: string,
  token: string,
): Promise<{ id: string }> {
  const response = await fetch(`${base}/auth/v1/user`, {
    headers: { apikey: publishable, authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new ErreurMetier("Votre session a expiré. Reconnectez-vous.");
  const user = await response.json() as { id?: unknown };
  if (!uuidValide(user.id)) throw new ErreurMetier("Votre session n'est pas valide.");
  return { id: user.id };
}

async function verifierActeur(
  base: string,
  publishable: string,
  headers: Record<string, string>,
  token: string,
  action: Action,
): Promise<{ id: string; role: string; schoolId: string; name: string }> {
  const user = await authUser(base, publishable, token);
  const [profiles, roles] = await Promise.all([
    select<Array<{ nom: string; actif: boolean }>>(base, headers, "profiles", {
      select: "nom,actif",
      id: `eq.${user.id}`,
      limit: "1",
    }),
    select<Array<{ role: string; etablissement_id: string | null }>>(base, headers, "user_roles", {
      select: "role,etablissement_id",
      user_id: `eq.${user.id}`,
      limit: "1",
    }),
  ]);
  const profile = profiles[0];
  const role = roles[0];
  if (!profile || profile.actif !== true || !role || !uuidValide(role.etablissement_id)) {
    throw new ErreurMetier("Votre compte n'est pas configuré ou n'est plus actif.");
  }
  if (!autoriserActionInscriptionAdmin(role.role, action)) {
    throw new ErreurMetier("Action non autorisée pour votre profil.");
  }
  const schools = await select<Array<{ actif: boolean }>>(base, headers, "etablissements", {
    select: "actif",
    id: `eq.${role.etablissement_id}`,
    limit: "1",
  });
  if (schools[0]?.actif !== true) throw new ErreurMetier("Votre établissement n'est plus actif.");
  return { id: user.id, role: role.role, schoolId: role.etablissement_id, name: profile.nom };
}

async function journaliser(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  actor: { id: string; name: string },
  action: string,
  cible: string,
  apres: Record<string, unknown>,
): Promise<void> {
  await mutate(base, headers, "journal", "POST", {}, {
    etablissement_id: schoolId,
    auteur_id: actor.id,
    auteur_nom: actor.name,
    action,
    cible,
    apres,
  }, "return=minimal");
}

function cleanDetails(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (typeof raw === "string") result[key] = raw;
    else if (typeof raw === "number" || typeof raw === "boolean") result[key] = String(raw);
  }
  return result;
}

type Fiche = {
  ecole: string;
  anneeScolaire: string;
  statut: string;
  motifRefus: string;
  matricule: string | null;
  classe: string;
  nom: string;
  postnom: string;
  prenom: string;
  sexe: "F" | "M" | null;
  dateNaissance: string | null;
  adresse: string;
  details: Record<string, string>;
  date?: string;
};

function ficheDepuis(
  row: Row,
  schoolName: string,
  student?: { matricule: string; classe: string } | null,
): Fiche {
  const sexe = row.sexe === "F" || row.sexe === "M" ? row.sexe : null;
  return {
    ecole: schoolName,
    anneeScolaire: String(row.annee_scolaire ?? ""),
    statut: String(row.statut ?? "en_attente"),
    motifRefus: String(row.motif_refus ?? ""),
    matricule: student?.matricule ?? null,
    classe: student?.classe || String(row.niveau ?? ""),
    nom: String(row.nom ?? ""),
    postnom: String(row.postnom ?? ""),
    prenom: String(row.prenom ?? ""),
    sexe,
    dateNaissance: typeof row.date_naissance === "string" ? row.date_naissance : null,
    adresse: String(row.adresse ?? ""),
    details: {
      ...cleanDetails(row.details),
      lieuNaissance: String(row.lieu_naissance ?? ""),
      ecoleProvenance: String(row.ecole_provenance ?? ""),
      responsableNom: String(row.responsable_nom ?? ""),
      responsableLien: String(row.responsable_lien ?? ""),
      responsableTelephone: String(row.responsable_telephone ?? ""),
    },
    ...(typeof row.created_at === "string" ? { date: row.created_at } : {}),
  };
}

async function elevesInscrits(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  ids: string[],
): Promise<Map<string, { matricule: string; classe: string; photo: string | null }>> {
  const result = new Map<string, { matricule: string; classe: string; photo: string | null }>();
  const unique = [...new Set(ids.filter(uuidValide))];
  if (!unique.length) return result;
  const students = await select<Array<{
    id: string;
    matricule: string;
    classe_id: string | null;
    photo_url: string | null;
  }>>(base, headers, "students", {
    select: "id,matricule,classe_id,photo_url",
    etablissement_id: `eq.${schoolId}`,
    id: `in.(${unique.join(",")})`,
    limit: "500",
  });
  const classIds = [...new Set(students.map((student) => student.classe_id).filter(uuidValide))];
  const classes = classIds.length
    ? await select<Array<{ id: string; niveau: string; section: string }>>(base, headers, "classes", {
      select: "id,niveau,section",
      etablissement_id: `eq.${schoolId}`,
      id: `in.(${classIds.join(",")})`,
      limit: "500",
    })
    : [];
  const classNames = new Map(classes.map((c) => [c.id, `${c.niveau} ${c.section}`]));
  for (const student of students) {
    result.set(student.id, {
      matricule: student.matricule,
      classe: student.classe_id ? classNames.get(student.classe_id) ?? "" : "",
      photo: student.photo_url,
    });
  }
  return result;
}

function cheminPhotoValide(schoolId: string, path: string | null): boolean {
  if (!path) return true;
  const segments = path.split("/");
  if (segments.length !== 3 || segments[0] !== schoolId || segments[1] !== "photos") return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.jpg$/i.test(segments[2] ?? "");
}

function urlObjet(base: string, path: string): URL {
  const safe = path.split("/").map((segment) => encodeURIComponent(segment)).join("/");
  return new URL(`${base}/storage/v1/object/dossiers-eleves/${safe}`);
}

async function photoBase64(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  path: string | null,
): Promise<string | null> {
  if (!path) return null;
  if (!cheminPhotoValide(schoolId, path)) throw new ErreurMetier("Chemin de photo invalide.");
  const response = await fetch(urlObjet(base, path), {
    headers,
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > 400_000 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

async function supprimerPhoto(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  path: string,
): Promise<void> {
  if (!cheminPhotoValide(schoolId, path)) throw new ErreurMetier("Chemin de photo invalide.");
  const response = await fetch(urlObjet(base, path), {
    method: "DELETE",
    headers,
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok && response.status !== 404) throw new Error("storage_cleanup_failed");
}

async function demander(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  demandId: string,
): Promise<Row> {
  const rows = await select<Row[]>(base, headers, "demandes_inscription", {
    select: COLONNES,
    id: `eq.${demandId}`,
    etablissement_id: `eq.${schoolId}`,
    limit: "1",
  });
  if (!rows[0]) throw new ErreurMetier("Demande introuvable.");
  return rows[0];
}

async function actionList(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
): Promise<unknown> {
  const [schools, rows, classes, students] = await Promise.all([
    select<Array<{ nom: string; inscriptions_ouvertes: boolean; resultats_en_ligne: boolean }>>(
      base, headers, "etablissements", {
        select: "nom,inscriptions_ouvertes,resultats_en_ligne",
        id: `eq.${schoolId}`,
        limit: "1",
      },
    ),
    select<Row[]>(base, headers, "demandes_inscription", {
      select: COLONNES,
      etablissement_id: `eq.${schoolId}`,
      order: "created_at.desc",
      limit: "500",
    }),
    select<Array<{ id: string; annee_scolaire: string; niveau: string; section: string; archivee: boolean }>>(
      base, headers, "classes", {
        select: "id,annee_scolaire,niveau,section,archivee",
        etablissement_id: `eq.${schoolId}`,
        order: "niveau.asc,section.asc",
        limit: "1000",
      },
    ),
    selectAll<{ classe_id: string | null }>(base, headers, "students", {
      select: "classe_id",
      etablissement_id: `eq.${schoolId}`,
      archive: "eq.false",
    }),
  ]);
  const school = schools[0];
  if (!school) throw new ErreurMetier("Établissement introuvable.");
  const studentMap = await elevesInscrits(
    base,
    headers,
    schoolId,
    rows.map((row) => typeof row.student_id === "string" ? row.student_id : "").filter(Boolean),
  );
  const counts = new Map<string, number>();
  for (const student of students) {
    if (student.classe_id) counts.set(student.classe_id, (counts.get(student.classe_id) ?? 0) + 1);
  }
  return {
    ok: true,
    inscriptionsOuvertes: school.inscriptions_ouvertes,
    resultatsEnLigne: school.resultats_en_ligne,
    abonne: true,
    classes: classes.map((c) => ({
      id: c.id,
      anneeScolaire: c.annee_scolaire,
      niveau: c.niveau,
      section: c.section,
      archivee: c.archivee,
      nombreEleves: counts.get(c.id) ?? 0,
    })),
    demandes: rows.map((row) => {
      const student = typeof row.student_id === "string" ? studentMap.get(row.student_id) ?? null : null;
      return {
        id: String(row.id),
        niveau: String(row.niveau),
        fiche: ficheDepuis(row, school.nom, student),
      };
    }),
  };
}

async function actionRead(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  demandId: string,
): Promise<unknown> {
  if (!uuidValide(demandId)) throw new ErreurMetier("Demande introuvable.");
  const [row, schools] = await Promise.all([
    demander(base, headers, schoolId, demandId),
    select<Array<{ nom: string }>>(base, headers, "etablissements", {
      select: "nom",
      id: `eq.${schoolId}`,
      limit: "1",
    }),
  ]);
  const schoolName = schools[0]?.nom;
  if (!schoolName) throw new ErreurMetier("Établissement introuvable.");
  const studentMap = await elevesInscrits(
    base,
    headers,
    schoolId,
    typeof row.student_id === "string" ? [row.student_id] : [],
  );
  const student = typeof row.student_id === "string" ? studentMap.get(row.student_id) ?? null : null;
  const rowPhoto = typeof row.photo_chemin === "string" ? row.photo_chemin : null;
  const photoPath = student?.photo ?? rowPhoto;
  const photo = await photoBase64(base, headers, schoolId, photoPath);
  return { ok: true, fiche: ficheDepuis(row, schoolName, student), photo, pdf: null };
}

async function actionAccept(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  actorId: string,
  body: Row,
): Promise<unknown> {
  const demandId = body.demandeId;
  const classId = body.classeId;
  if (!uuidValide(demandId) || !uuidValide(classId)) throw new ErreurMetier("Choisissez une demande et une classe valides.");
  const row = await demander(base, headers, schoolId, demandId);
  if (row.statut !== "en_attente") throw new ErreurMetier("Cette demande a déjà été traitée.");
  const classes = await select<Array<{ id: string }>>(base, headers, "classes", {
    select: "id",
    id: `eq.${classId}`,
    etablissement_id: `eq.${schoolId}`,
    annee_scolaire: `eq.${String(row.annee_scolaire)}`,
    archivee: "eq.false",
    limit: "1",
  });
  if (!classes.length) {
    throw new ErreurMetier("Choisissez une classe active de la même année scolaire dans votre école.");
  }
  const students = await select<Array<{
    id: string; matricule: string; nom: string; postnom: string | null; prenom: string;
  }>>(base, headers, "students", {
    select: "id,matricule,nom,postnom,prenom",
    etablissement_id: `eq.${schoolId}`,
    date_naissance: `eq.${String(row.date_naissance)}`,
    archive: "eq.false",
    limit: "1000",
  });
  const duplicate = students.find((student) =>
    identiteEcole([student.nom, student.postnom ?? "", student.prenom].join(" ")) ===
    identiteEcole([row.nom, row.postnom ?? "", row.prenom].join(" "))
  );
  if (duplicate) {
    throw new ErreurMetier(
      `Doublon probable : le dossier ${duplicate.matricule} existe déjà dans cette école. Ouvrez la fiche existante ou vérifiez l'identité avant de poursuivre.`,
    );
  }
  const result = await rpc<{ eleveId: string; matricule: string }>(base, headers, "accepter_demande_inscription", {
    _demande_id: demandId,
    _classe_id: classId,
    _acteur_id: actorId,
  });
  return { ok: true, matricule: result.matricule, rangee: false };
}

async function actionRefuse(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  actor: { id: string; name: string },
  body: Row,
): Promise<unknown> {
  const demandId = body.demandeId;
  const motif = typeof body.motif === "string" ? body.motif.trim() : "";
  if (!uuidValide(demandId) || motif.length < 3 || motif.length > 240) {
    throw new ErreurMetier("Indiquez un motif de refus de 3 à 240 caractères.");
  }
  const row = await demander(base, headers, schoolId, demandId);
  let photoPath = typeof row.photo_chemin === "string" ? row.photo_chemin : null;
  let nouveauRefus = false;
  if (row.statut === "en_attente") {
    const updated = await mutate<Array<{ id: string }>>(base, headers, "demandes_inscription", "PATCH", {
      id: `eq.${demandId}`,
      etablissement_id: `eq.${schoolId}`,
      statut: "eq.en_attente",
      select: "id",
    }, {
      statut: "refusee",
      motif_refus: motif,
      traite_par: actor.id,
      traite_le: new Date().toISOString(),
    }, "return=representation");
    if (!updated.length) throw new ErreurMetier("Cette demande a déjà été traitée.");
    nouveauRefus = true;
  } else if (row.statut !== "refusee" || !photoPath) {
    throw new ErreurMetier("Cette demande a déjà été traitée.");
  }
  if (nouveauRefus) {
    await journaliser(base, headers, schoolId, actor, "Inscription en ligne refusée",
      `${String(row.nom)} ${String(row.prenom)}`, { demande: demandId, motif });
  }
  if (photoPath) {
    await supprimerPhoto(base, headers, schoolId, photoPath);
    await mutate(base, headers, "demandes_inscription", "PATCH", {
      id: `eq.${demandId}`,
      etablissement_id: `eq.${schoolId}`,
      statut: "eq.refusee",
      photo_chemin: `eq.${photoPath}`,
    }, { photo_chemin: null }, "return=minimal");
  }
  return { ok: true };
}

async function actionServices(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  actor: { id: string; name: string },
  body: Row,
): Promise<unknown> {
  if (typeof body.inscriptionsOuvertes !== "boolean" || typeof body.resultatsEnLigne !== "boolean") {
    throw new ErreurMetier("Les réglages fournis sont invalides.");
  }
  await mutate(base, headers, "etablissements", "PATCH", {
    id: `eq.${schoolId}`,
  }, {
    inscriptions_ouvertes: body.inscriptionsOuvertes,
    resultats_en_ligne: body.resultatsEnLigne,
  }, "return=minimal");
  await journaliser(base, headers, schoolId, actor, "Services en ligne modifiés", "École", {
    inscriptionsOuvertes: body.inscriptionsOuvertes,
    resultatsEnLigne: body.resultatsEnLigne,
  });
  return { ok: true };
}

async function actionCreateResultsCode(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  actor: { id: string; name: string },
  body: Row,
): Promise<unknown> {
  const studentId = body.eleveId;
  if (!uuidValide(studentId)) throw new ErreurMetier("Élève introuvable.");
  const students = await select<Array<{ id: string; nom: string; prenom: string; matricule: string }>>(
    base, headers, "students", {
      select: "id,nom,prenom,matricule",
      id: `eq.${studentId}`,
      etablissement_id: `eq.${schoolId}`,
      archive: "eq.false",
      limit: "1",
    },
  );
  const student = students[0];
  if (!student) throw new ErreurMetier("Élève introuvable.");
  const random = crypto.getRandomValues(new Uint8Array(16));
  const code = codeResultatsAleatoire(random);
  const codeNormalise = normaliserCodeDossier(code);
  if (!codeNormalise) throw new Error("generated_results_code_invalid");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(codeNormalise));
  const fingerprint = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
  await mutate(base, headers, "acces_resultats", "POST", { on_conflict: "student_id" }, {
    student_id: studentId,
    empreinte: fingerprint,
    created_at: new Date().toISOString(),
  }, "resolution=merge-duplicates,return=minimal");
  await journaliser(base, headers, schoolId, actor, "Code de résultats créé",
    `${student.nom} ${student.prenom} · ${student.matricule}`, {});
  return { ok: true, code };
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
  const config = keys();
  if (!config) return reply({ ok: false, erreur: "server_configuration_error" }, 500, origin);
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 16000) {
      return reply({ ok: false, erreur: "request_too_large" }, 413, origin);
    }
    let payload: unknown;
    try { payload = JSON.parse(rawBody); } catch {
      return reply({ ok: false, erreur: "invalid_request" }, 400, origin);
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return reply({ ok: false, erreur: "invalid_request" }, 400, origin);
    }
    const body = payload as Row;
    const action = body.action as Action;
    if (!["list", "read", "accept", "refuse", "services", "create-results-code"].includes(String(action))) {
      return reply({ ok: false, erreur: "unknown_action" }, 400, origin);
    }
    const actor = await verifierActeur(
      config.base, config.publishable, config.serviceHeaders, token, action,
    );
    const data = body.data && typeof body.data === "object" && !Array.isArray(body.data)
      ? body.data as Row
      : {};
    let result: unknown;
    switch (action) {
      case "list":
        result = await actionList(config.base, config.serviceHeaders, actor.schoolId);
        break;
      case "read":
        if (!uuidValide(data.demandeId)) throw new ErreurMetier("Demande introuvable.");
        result = await actionRead(config.base, config.serviceHeaders, actor.schoolId, data.demandeId);
        break;
      case "accept":
        result = await actionAccept(config.base, config.serviceHeaders, actor.schoolId, actor.id, data);
        break;
      case "refuse":
        result = await actionRefuse(config.base, config.serviceHeaders, actor.schoolId, actor, data);
        break;
      case "services":
        result = await actionServices(config.base, config.serviceHeaders, actor.schoolId, actor, data);
        break;
      case "create-results-code":
        result = await actionCreateResultsCode(config.base, config.serviceHeaders, actor.schoolId, actor, data);
        break;
    }
    return reply(result, 200, origin);
  } catch (error) {
    if (error instanceof ErreurMetier) return reply({ ok: false, erreur: error.message }, 200, origin);
    console.error("INSCRIPTIONS_ADMIN_ERROR", error instanceof Error ? error.message : "unknown");
    return reply({ ok: false, erreur: "Une erreur est survenue. Réessayez." }, 503, origin);
  }
});
