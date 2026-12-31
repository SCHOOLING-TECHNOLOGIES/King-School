import {
  normaliserCodeDossier,
  normaliserEcolesOuvertes,
  normaliserIdentitePublique,
  originePermise,
  originesAutorisees,
  PHOTO_MAX_BYTES,
  validerDemandePublique,
} from "../_shared/inscriptions.ts";

const headersJson = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

type Fiche = {
  ecole: string;
  anneeScolaire: string;
  statut: "en_attente" | "acceptee" | "refusee" | "inscrit";
  motifRefus: string;
  numero?: string;
  matricule: string | null;
  classe: string;
  nom: string;
  postnom: string;
  prenom: string;
  sexe: "F" | "M" | null;
  dateNaissance: string | null;
  adresse: string;
  date?: string;
  details: Record<string, string>;
};

type PublicSuccess = { ok: true; fiche: Fiche; photo: string | null; pdf: string | null };
type PublicFailure = { ok: false; erreur: string };

class ErreurPublique extends Error {}

function reply(body: unknown, status = 200, origin?: string | null): Response {
  const headers: Record<string, string> = { ...headersJson, vary: "Origin" };
  if (origin && originePermise(origin, originesAutorisees(Deno.env.get("KS_ALLOWED_ORIGINS")))) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-headers"] = "authorization, apikey, content-type, x-client-info";
    headers["access-control-allow-methods"] = "GET, POST, OPTIONS";
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function serviceHeaders(): Record<string, string> | null {
  const rawMap = Deno.env.get("SUPABASE_SECRET_KEYS");
  let secret: string | null = null;
  if (rawMap) {
    try {
      const parsed = JSON.parse(rawMap) as Record<string, unknown>;
      const candidate = parsed.default;
      if (typeof candidate === "string" && candidate.trim()) secret = candidate;
    } catch { return null; }
  }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const key = secret ?? legacy;
  if (!key) return null;
  const headers: Record<string, string> = { apikey: key };
  if (!secret && legacy) headers.authorization = `Bearer ${legacy}`;
  return headers;
}

function apiUrl(base: string, path: string): URL {
  return new URL(`${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`);
}

async function lireJson<T>(url: URL, headers: Record<string, string>): Promise<T | null> {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("supabase_read_failed");
  return await response.json() as T;
}

async function rpc<T>(
  base: string,
  headers: Record<string, string>,
  name: string,
  body: Record<string, unknown>,
): Promise<T> {
  const response = await fetch(apiUrl(base, `rest/v1/rpc/${name}`), {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("supabase_rpc_failed");
  return await response.json() as T;
}

async function empreinte(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function limiter(
  request: Request,
  base: string,
  headers: Record<string, string>,
  action: string,
  max: number,
  minutes: number,
  schoolId?: string,
): Promise<boolean> {
  const forwarded = request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "inconnu";
  const visiteur = await empreinte(`kin-school:${forwarded}`);
  const cle = schoolId
    ? `${action}:${schoolId}`
    : `${action}:${visiteur.slice(0, 32)}`;
  return await rpc<boolean>(base, headers, "compter_tentative", {
    _cle: cle,
    _max: max,
    _minutes: minutes,
  });
}

function ficheDepuis(
  row: Record<string, any>,
  schoolName: string,
  schoolYear: string,
  code?: string,
  student?: { matricule: string; classe: string } | null,
): Fiche {
  return {
    ecole: schoolName,
    anneeScolaire: row.annee_scolaire ?? schoolYear,
    statut: row.statut,
    motifRefus: row.motif_refus ?? "",
    matricule: student?.matricule ?? null,
    classe: student?.classe || row.niveau,
    nom: row.nom,
    postnom: row.postnom ?? "",
    prenom: row.prenom,
    sexe: row.sexe,
    dateNaissance: row.date_naissance,
    adresse: row.adresse,
    date: row.created_at,
    details: {
      ...(row.details ?? {}),
      lieuNaissance: row.lieu_naissance,
      ecoleProvenance: row.ecole_provenance,
      responsableNom: row.responsable_nom,
      responsableLien: row.responsable_lien,
      responsableTelephone: row.responsable_telephone,
    },
    ...(code ? { numero: `INS-${code.slice(0, 5)}-${code.slice(5)}` } : {}),
  };
}

async function objetStorageUrl(base: string, path: string): Promise<URL> {
  const safe = path.split("/").map((segment) => encodeURIComponent(segment)).join("/");
  return apiUrl(base, `storage/v1/object/dossiers-eleves/${safe}`);
}

async function telechargerPhoto(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  path: string | null | undefined,
): Promise<string | null> {
  if (!path || !path.startsWith(`${schoolId}/photos/`) ||
      path.includes("..") || path.includes("//") || path.includes("\\")) return null;
  const response = await fetch(await objetStorageUrl(base, path), {
    headers,
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > PHOTO_MAX_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

async function supprimerPhoto(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  path: string | null,
): Promise<void> {
  if (!path) return;
  if (!path.startsWith(`${schoolId}/photos/`) || path.includes("..") || path.includes("//")) {
    throw new Error("storage_path_invalid");
  }
  const response = await fetch(await objetStorageUrl(base, path), {
    method: "DELETE",
    headers,
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok && response.status !== 404) throw new Error("storage_cleanup_failed");
}

async function enregistrerPhoto(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  base64: string | null,
): Promise<string | null> {
  if (!base64) return null;
  let binary: string;
  try { binary = atob(base64); } catch { throw new ErreurPublique("La photo est illisible."); }
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  if (bytes.length > PHOTO_MAX_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new ErreurPublique("La photo est illisible ou trop lourde. Choisissez une autre image.");
  }
  const path = `${schoolId}/photos/${crypto.randomUUID()}.jpg`;
  const response = await fetch(await objetStorageUrl(base, path), {
    method: "POST",
    headers: { ...headers, "content-type": "image/jpeg", "x-upsert": "false" },
    body: bytes,
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("storage_upload_failed");
  return path;
}

async function chargerFiche(
  base: string,
  headers: Record<string, string>,
  row: Record<string, any>,
  school: { id: string; nom: string; annee_scolaire: string },
  code?: string,
): Promise<PublicSuccess> {
  let student: { matricule: string; classe: string } | null = null;
  let photoPath = row.photo_chemin as string | null;
  if (row.student_id) {
    const studentUrl = apiUrl(base, "rest/v1/students");
    studentUrl.searchParams.set("select", "matricule,classe_id,photo_url");
    studentUrl.searchParams.set("id", `eq.${row.student_id}`);
    studentUrl.searchParams.set("etablissement_id", `eq.${school.id}`);
    studentUrl.searchParams.set("limit", "1");
    const students = await lireJson<Array<{ matricule: string; classe_id: string | null; photo_url: string | null }>>(studentUrl, headers);
    const registered = students?.[0];
    if (registered) {
      photoPath = registered.photo_url;
      let className = "";
      if (registered.classe_id) {
        const classUrl = apiUrl(base, "rest/v1/classes");
        classUrl.searchParams.set("select", "niveau,section");
        classUrl.searchParams.set("id", `eq.${registered.classe_id}`);
        classUrl.searchParams.set("etablissement_id", `eq.${school.id}`);
        classUrl.searchParams.set("limit", "1");
        const classes = await lireJson<Array<{ niveau: string; section: string }>>(classUrl, headers);
        if (classes?.[0]) className = `${classes[0].niveau} ${classes[0].section}`;
      }
      student = { matricule: registered.matricule, classe: className };
    }
  }
  const photo = await telechargerPhoto(base, headers, school.id, photoPath);
  return {
    ok: true,
    fiche: ficheDepuis(row, school.nom, school.annee_scolaire, code, student),
    photo,
    // The HTML fiche remains printable while server-side PDF rendering is moved in a separate step.
    pdf: null,
  };
}

async function deposerDemande(
  request: Request,
  base: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<PublicSuccess | PublicFailure> {
  const parsed = validerDemandePublique(body);
  if (!parsed.ok) return { ok: false, erreur: parsed.erreur };
  const data = parsed.value;

  if (!(await limiter(request, base, headers, "inscription", 20, 60))) {
    return { ok: false, erreur: "Trop d'essais. Réessayez dans 60 minutes." };
  }
  if (!(await limiter(request, base, headers, "inscription-ecole", 300, 1440, data.etablissementId))) {
    return { ok: false, erreur: "Cette école a atteint sa limite quotidienne d'inscriptions en ligne." };
  }

  const schoolUrl = apiUrl(base, "rest/v1/etablissements");
  schoolUrl.searchParams.set("select", "id,nom,annee_scolaire");
  schoolUrl.searchParams.set("id", `eq.${data.etablissementId}`);
  schoolUrl.searchParams.set("actif", "eq.true");
  schoolUrl.searchParams.set("inscriptions_ouvertes", "eq.true");
  schoolUrl.searchParams.set("limit", "1");
  const schools = await lireJson<Array<{ id: string; nom: string; annee_scolaire: string }>>(schoolUrl, headers);
  const school = schools?.[0];
  if (!school) return { ok: false, erreur: "Cette école ne reçoit pas de demandes en ligne pour le moment." };

  const classUrl = apiUrl(base, "rest/v1/classes");
  classUrl.searchParams.set("select", "id");
  classUrl.searchParams.set("etablissement_id", `eq.${data.etablissementId}`);
  classUrl.searchParams.set("annee_scolaire", `eq.${school.annee_scolaire}`);
  classUrl.searchParams.set("niveau", `eq.${data.niveau}`);
  classUrl.searchParams.set("archivee", "eq.false");
  classUrl.searchParams.set("limit", "1");
  const classes = await lireJson<Array<{ id: string }>>(classUrl, headers);
  if (!classes?.length) {
    return { ok: false, erreur: "Cette classe n'est plus proposée par l'école." };
  }

  const studentsUrl = apiUrl(base, "rest/v1/students");
  studentsUrl.searchParams.set("select", "matricule,nom,postnom,prenom,date_naissance");
  studentsUrl.searchParams.set("etablissement_id", `eq.${data.etablissementId}`);
  studentsUrl.searchParams.set("date_naissance", `eq.${data.dateNaissance}`);
  const students = await lireJson<Array<{
    matricule: string; nom: string; postnom: string | null; prenom: string; date_naissance: string;
  }>>(studentsUrl, headers);
  const identity = normaliserIdentitePublique(data);
  const duplicate = (students ?? []).find((student) =>
    normaliserIdentitePublique({ nom: student.nom, postnom: student.postnom, prenom: student.prenom }) === identity
  );
  if (duplicate) {
    return {
      ok: false,
      erreur: `Doublon probable : le dossier ${duplicate.matricule} existe déjà dans cette école. Ouvrez la fiche existante ou vérifiez l'identité avant de poursuivre.`,
    };
  }

  const hash = await empreinte(data.numero);
  let photoPath: string | null = null;
  try {
    photoPath = await enregistrerPhoto(base, headers, data.etablissementId, data.photo);
    const {
      lieuNaissance, ecoleProvenance = "", responsableNom, responsableLien, responsableTelephone, ...details
    } = data.details;
    const insertUrl = apiUrl(base, "rest/v1/demandes_inscription");
    const insert = await fetch(insertUrl, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json", prefer: "return=minimal" },
      body: JSON.stringify({
        etablissement_id: data.etablissementId,
        annee_scolaire: school.annee_scolaire,
        empreinte: hash,
        identite: identity,
        niveau: data.niveau,
        nom: data.nom,
        postnom: data.postnom,
        prenom: data.prenom,
        sexe: data.sexe,
        date_naissance: data.dateNaissance,
        lieu_naissance: lieuNaissance,
        adresse: data.adresse,
        ecole_provenance: ecoleProvenance,
        responsable_nom: responsableNom,
        responsable_lien: responsableLien,
        responsable_telephone: responsableTelephone,
        details,
        photo_chemin: photoPath,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!insert.ok) {
      if (insert.status === 409 || insert.status === 400) {
        const existingUrl = apiUrl(base, "rest/v1/demandes_inscription");
        existingUrl.searchParams.set("select", "*");
        existingUrl.searchParams.set("empreinte", `eq.${hash}`);
        existingUrl.searchParams.set("etablissement_id", `eq.${data.etablissementId}`);
        existingUrl.searchParams.set("limit", "1");
        const existing = await lireJson<Array<Record<string, any>>>(existingUrl, headers);
        if (existing?.[0]) {
          await supprimerPhoto(base, headers, data.etablissementId, photoPath);
          photoPath = null;
          return await chargerFiche(base, headers, existing[0], school, data.numero);
        }
        if (insert.status === 409 || insert.status === 400) {
          throw new ErreurPublique(
            "Une demande est déjà en attente pour cet enfant dans cette école. Suivez-la avec son numéro de dossier ou adressez-vous à l'école.",
          );
        }
      }
      throw new Error("inscription_insert_failed");
    }

    const savedUrl = apiUrl(base, "rest/v1/demandes_inscription");
    savedUrl.searchParams.set("select", "*");
    savedUrl.searchParams.set("empreinte", `eq.${hash}`);
    savedUrl.searchParams.set("etablissement_id", `eq.${data.etablissementId}`);
    savedUrl.searchParams.set("limit", "1");
    const saved = await lireJson<Array<Record<string, any>>>(savedUrl, headers);
    if (!saved?.[0]) throw new Error("inscription_read_after_insert_failed");
    return await chargerFiche(base, headers, saved[0], school, data.numero);
  } catch (error) {
    try {
      await supprimerPhoto(base, headers, data.etablissementId, photoPath);
    } catch {
      console.error("NETTOYAGE_PHOTO_INSCRIPTION_A_REPRENDRE", {
        etablissementId: data.etablissementId,
        photoPath,
      });
      return { ok: false, erreur: "La demande n'a pas été enregistrée et le nettoyage de sa photo doit être repris." };
    }
    if (error instanceof ErreurPublique) return { ok: false, erreur: error.message };
    throw error;
  }
}

async function suivreDemande(
  request: Request,
  base: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<PublicSuccess | PublicFailure> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, erreur: "Vérifiez le numéro de dossier et la date de naissance." };
  }
  const value = body as Record<string, unknown>;
  const code = typeof value.numero === "string" ? normaliserCodeDossier(value.numero) : null;
  if (!code || typeof value.dateNaissance !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value.dateNaissance)) {
    return { ok: false, erreur: "Vérifiez le numéro de dossier et la date de naissance." };
  }

  if (!(await limiter(request, base, headers, "suivi", 30, 15))) {
    return { ok: false, erreur: "Trop d'essais. Réessayez dans 15 minutes." };
  }

  const hash = await empreinte(code);
  const demandUrl = apiUrl(base, "rest/v1/demandes_inscription");
  demandUrl.searchParams.set("select", "*");
  demandUrl.searchParams.set("empreinte", `eq.${hash}`);
  demandUrl.searchParams.set("date_naissance", `eq.${value.dateNaissance}`);
  demandUrl.searchParams.set("limit", "1");
  const rows = await lireJson<Array<Record<string, any>>>(demandUrl, headers);
  const row = rows?.[0];
  if (!row) return { ok: false, erreur: "Aucun dossier ne correspond à ce numéro et à cette date de naissance." };

  const schoolUrl = apiUrl(base, "rest/v1/etablissements");
  schoolUrl.searchParams.set("select", "id,nom,annee_scolaire");
  schoolUrl.searchParams.set("id", `eq.${row.etablissement_id}`);
  schoolUrl.searchParams.set("limit", "1");
  const schools = await lireJson<Array<{ id: string; nom: string; annee_scolaire: string }>>(schoolUrl, headers);
  const school = schools?.[0];
  if (!school) return { ok: false, erreur: "Aucun dossier ne correspond à ce numéro et à cette date de naissance." };

  return await chargerFiche(base, headers, row, school, code);
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  const allowed = originesAutorisees(Deno.env.get("KS_ALLOWED_ORIGINS"));

  if (request.method === "OPTIONS") {
    if (!originePermise(origin, allowed)) return new Response(null, { status: 403 });
    const headers: Record<string, string> = {
      "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
      "access-control-allow-methods": "GET, POST, OPTIONS",
      vary: "Origin",
    };
    if (origin) headers["access-control-allow-origin"] = origin;
    return new Response(null, { status: 204, headers });
  }

  if (request.method !== "GET" && request.method !== "POST") {
    return reply({ error: "method_not_allowed" }, 405, origin);
  }
  if (!originePermise(origin, allowed)) return reply({ error: "origin_not_allowed" }, 403);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const service = serviceHeaders();
  if (!supabaseUrl || !service) return reply({ error: "server_configuration_error" }, 500, origin);

  try {
    if (request.method === "GET") {
      const schoolsUrl = apiUrl(supabaseUrl, "rest/v1/etablissements");
      schoolsUrl.searchParams.set("select", "id,nom,ville,annee_scolaire");
      schoolsUrl.searchParams.set("actif", "eq.true");
      schoolsUrl.searchParams.set("inscriptions_ouvertes", "eq.true");
      schoolsUrl.searchParams.set("order", "nom.asc");
      const schools = await lireJson<Array<{
        id: string; nom: string; ville: string | null; annee_scolaire: string;
      }>>(schoolsUrl, service);
      if (!schools?.length) return reply([], 200, origin);

      const ids = schools.map((school) => school.id);
      const classesUrl = apiUrl(supabaseUrl, "rest/v1/classes");
      classesUrl.searchParams.set("select", "etablissement_id,annee_scolaire,niveau");
      classesUrl.searchParams.set("etablissement_id", `in.(${ids.join(",")})`);
      classesUrl.searchParams.set("archivee", "eq.false");
      const classes = await lireJson<Array<{
        etablissement_id: string; annee_scolaire: string; niveau: string;
      }>>(classesUrl, service);
      return reply(normaliserEcolesOuvertes(schools, classes ?? []), 200, origin);
    }

    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 600_000) {
      return reply({ ok: false, erreur: "Le formulaire est trop volumineux." }, 413, origin);
    }
    let body: unknown;
    try { body = JSON.parse(rawBody); } catch {
      return reply({ ok: false, erreur: "Le formulaire est invalide." }, 400, origin);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return reply({ ok: false, erreur: "Le formulaire est invalide." }, 400, origin);
    }
    const payload = body as Record<string, unknown>;
    const action = payload.action;
    if (action === "submit") {
      try {
        return reply(await deposerDemande(request, supabaseUrl, service, payload.data), 200, origin);
      } catch {
        return reply({ ok: false, erreur: "Une erreur est survenue. Réessayez." }, 503, origin);
      }
    }
    if (action === "follow") {
      try {
        return reply(await suivreDemande(request, supabaseUrl, service, payload.data), 200, origin);
      } catch {
        return reply({ ok: false, erreur: "La recherche n'a pas abouti. Vérifiez votre connexion Internet, puis réessayez." }, 503, origin);
      }
    }
    return reply({ ok: false, erreur: "Action non reconnue." }, 400, origin);
  } catch {
    return reply({ error: "schools_unavailable" }, 503, origin);
  }
});
