import { originePermise, originesAutorisees } from "../_shared/inscriptions.ts";
import {
  inFilter,
  peutInscrireScolarite,
  peutVoirDetailsEleve,
  peutVoirHistoriqueEleve,
  peutVoirParentsEleve,
  roleAutorise,
} from "../_shared/scolarite.ts";

type Row = Record<string, unknown>;
type Actor = { userId: string; role: string; schoolId: string | null };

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

function configuration(): { base: string; publishable: string; serviceHeaders: Record<string, string> } | null {
  const base = Deno.env.get("SUPABASE_URL")?.replace(/\/+$/, "");
  const publishable = defaultKey("SUPABASE_PUBLISHABLE_KEYS") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? null;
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
  if (!response.ok) throw new Error(`database_read_failed:${table}`);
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
    if (!response.ok) throw new Error(`database_read_failed:${table}`);
    const page = await response.json() as T[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
  throw new Error(`result_set_too_large:${table}`);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function authUser(base: string, publishable: string, token: string): Promise<string> {
  const response = await fetch(`${base}/auth/v1/user`, {
    headers: { apikey: publishable, authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new ErreurMetier("Votre session a expiré. Reconnectez-vous.");
  const user = await response.json() as { id?: unknown };
  if (!isUuid(user.id)) throw new ErreurMetier("Votre session n'est pas valide.");
  return user.id;
}

async function actor(
  base: string,
  publishable: string,
  serviceHeaders: Record<string, string>,
  token: string,
): Promise<Actor> {
  const userId = await authUser(base, publishable, token);
  const [profiles, roles] = await Promise.all([
    readRows<Array<{ id: string; actif: boolean }>>(base, serviceHeaders, "profiles", {
      select: "id,actif",
      id: `eq.${userId}`,
      limit: "1",
    }),
    readRows<Array<{ role: string; etablissement_id: string | null }>>(base, serviceHeaders, "user_roles", {
      select: "role,etablissement_id",
      user_id: `eq.${userId}`,
      limit: "1",
    }),
  ]);
  if (profiles[0]?.actif !== true || !roles[0]) {
    throw new ErreurMetier("Votre compte n'est pas configuré ou n'est plus actif.");
  }
  const role = roles[0].role;
  const schoolId = isUuid(roles[0].etablissement_id) ? roles[0].etablissement_id : null;
  if (schoolId) {
    const schools = await readRows<Array<{ actif: boolean }>>(base, serviceHeaders, "etablissements", {
      select: "actif",
      id: `eq.${schoolId}`,
      limit: "1",
    });
    if (schools[0]?.actif !== true) throw new ErreurMetier("Votre établissement n'est plus actif.");
  }
  return { userId, role, schoolId };
}

async function classes(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  actor: Actor,
): Promise<unknown[]> {
  let classIds: string[] | null = null;
  if (actor.role === "prof") {
    const assignments = await readAll<{ classe_id: string }>(base, headers, "matieres", {
      select: "classe_id",
      etablissement_id: `eq.${schoolId}`,
      professeur_id: `eq.${actor.userId}`,
    });
    classIds = [...new Set(assignments.map((item) => item.classe_id))];
    if (!classIds.length) return [];
  } else if (actor.role === "parent") {
    const links = await readAll<{ student_id: string }>(base, headers, "student_parents", {
      select: "student_id",
      etablissement_id: `eq.${schoolId}`,
      parent_user_id: `eq.${actor.userId}`,
    });
    const studentIds = [...new Set(links.map((item) => item.student_id))];
    if (!studentIds.length) return [];
    const students = await readAll<{ classe_id: string | null }>(base, headers, "students", {
      select: "classe_id",
      etablissement_id: `eq.${schoolId}`,
      id: inFilter(studentIds),
    });
    classIds = [...new Set(students.map((item) => item.classe_id).filter(isUuid))];
    if (!classIds.length) return [];
  }

  const [classRows, students] = await Promise.all([
    readAll<{
      id: string; annee_scolaire: string; niveau: string; section: string;
      frais_usd: number | string; archivee: boolean;
    }>(base, headers, "classes", {
      select: "id,annee_scolaire,niveau,section,frais_usd,archivee",
      etablissement_id: `eq.${schoolId}`,
      order: "niveau.asc,section.asc",
    }),
    readAll<{ classe_id: string | null }>(base, headers, "students", {
      select: "classe_id",
      etablissement_id: `eq.${schoolId}`,
      archive: "eq.false",
    }),
  ]);
  const effectifs = new Map<string, number>();
  for (const student of students) {
    if (student.classe_id) effectifs.set(student.classe_id, (effectifs.get(student.classe_id) ?? 0) + 1);
  }
  return classRows
    .filter((row) => !classIds || classIds.includes(row.id))
    .map((row) => ({
      id: row.id,
      anneeScolaire: row.annee_scolaire,
      niveau: row.niveau,
      section: row.section,
      fraisUsd: actor.role === "dir" || actor.role === "caisse" ? Number(row.frais_usd) : 0,
      archivee: row.archivee,
      nombreEleves: peutInscrireScolarite(actor.role) ? effectifs.get(row.id) ?? 0 : 0,
    }));
}

async function eleves(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  actor: Actor,
): Promise<unknown[]> {
  let classIds: string[] | null = null;
  let linkedStudentIds: string[] | null = null;
  if (actor.role === "prof") {
    const assignments = await readAll<{ classe_id: string }>(base, headers, "matieres", {
      select: "classe_id",
      etablissement_id: `eq.${schoolId}`,
      professeur_id: `eq.${actor.userId}`,
    });
    classIds = [...new Set(assignments.map((item) => item.classe_id))];
    if (!classIds.length) return [];
  } else if (actor.role === "parent") {
    const links = await readAll<{ student_id: string }>(base, headers, "student_parents", {
      select: "student_id",
      etablissement_id: `eq.${schoolId}`,
      parent_user_id: `eq.${actor.userId}`,
    });
    linkedStudentIds = [...new Set(links.map((item) => item.student_id))];
    if (!linkedStudentIds.length) return [];
  }

  const parameters: Record<string, string> = {
    select: "id,matricule,nom,postnom,prenom,date_naissance,sexe,adresse,classe_id,archive",
    etablissement_id: `eq.${schoolId}`,
    order: "nom.asc,prenom.asc",
  };
  if (classIds) parameters.classe_id = inFilter(classIds);
  if (linkedStudentIds) parameters.id = inFilter(linkedStudentIds);
  const rows = await readAll<{
    id: string; matricule: string; nom: string; postnom: string; prenom: string;
    date_naissance: string | null; sexe: "F" | "M" | null; adresse: string;
    classe_id: string | null; archive: boolean;
  }>(base, headers, "students", parameters);
  if (!rows.length) return [];

  const studentIds = rows.map((row) => row.id);
  const classIdsUsed = [...new Set(rows.map((row) => row.classe_id).filter(isUuid))];
  const includeParents = peutVoirParentsEleve(actor.role);
  const includeHistory = peutVoirHistoriqueEleve(actor.role);
  const linkPromise = includeParents
    ? readAll<{ student_id: string; parent_user_id: string; lien: string }>(base, headers, "student_parents", {
      select: "student_id,parent_user_id,lien",
      etablissement_id: `eq.${schoolId}`,
      student_id: inFilter(studentIds),
      ...(actor.role === "parent" ? { parent_user_id: `eq.${actor.userId}` } : {}),
    })
    : Promise.resolve([]);
  const classPromise = classIdsUsed.length
    ? readAll<{ id: string; niveau: string; section: string }>(base, headers, "classes", {
      select: "id,niveau,section",
      etablissement_id: `eq.${schoolId}`,
      id: inFilter(classIdsUsed),
    })
    : Promise.resolve([]);
  const historyPromise = includeHistory
    ? readAll<{
      student_id: string; ancienne_classe_id: string | null; nouvelle_classe_id: string | null;
      created_at: string; motif: string;
    }>(base, headers, "student_changements", {
      select: "student_id,ancienne_classe_id,nouvelle_classe_id,created_at,motif",
      etablissement_id: `eq.${schoolId}`,
      student_id: inFilter(studentIds),
      order: "created_at.asc",
    })
    : Promise.resolve([]);

  const [links, currentClasses, history] = await Promise.all([linkPromise, classPromise, historyPromise]);
  const parentIds = [...new Set(links.map((link) => link.parent_user_id))];
  const historicalClassIds = [...new Set(history.flatMap((item) =>
    [item.ancienne_classe_id, item.nouvelle_classe_id].filter(isUuid)
  ))];
  const [parentProfiles, historicalClasses] = await Promise.all([
    parentIds.length
      ? readAll<{ id: string; nom: string }>(base, headers, "profiles", {
        select: "id,nom",
        id: inFilter(parentIds),
      })
      : Promise.resolve([]),
    historicalClassIds.length
      ? readAll<{ id: string; niveau: string; section: string }>(base, headers, "classes", {
        select: "id,niveau,section",
        etablissement_id: `eq.${schoolId}`,
        id: inFilter(historicalClassIds),
      })
      : Promise.resolve([]),
  ]);
  const currentClassNames = new Map(currentClasses.map((item) => [item.id, `${item.niveau} ${item.section}`]));
  const historyClassNames = new Map(historicalClasses.map((item) => [item.id, `${item.niveau} ${item.section}`]));
  const parentNames = new Map(parentProfiles.map((item) => [item.id, item.nom]));
  const linksByStudent = new Map<string, { id: string; nom: string; lien: string }[]>();
  for (const link of links) {
    const items = linksByStudent.get(link.student_id) ?? [];
    items.push({
      id: link.parent_user_id,
      nom: parentNames.get(link.parent_user_id) ?? "Parent",
      lien: link.lien,
    });
    linksByStudent.set(link.student_id, items);
  }
  const historyByStudent = new Map<string, {
    ancienneClasse: string; nouvelleClasse: string; date: string; motif: string;
  }[]>();
  for (const item of history) {
    const items = historyByStudent.get(item.student_id) ?? [];
    items.push({
      ancienneClasse: (item.ancienne_classe_id && historyClassNames.get(item.ancienne_classe_id)) || "Sans classe",
      nouvelleClasse: (item.nouvelle_classe_id && historyClassNames.get(item.nouvelle_classe_id)) || "Classe supprimée",
      date: item.created_at,
      motif: item.motif,
    });
    historyByStudent.set(item.student_id, items);
  }

  const detailsAuthorized = peutVoirDetailsEleve(actor.role);
  return rows.map((row) => ({
    id: row.id,
    matricule: row.matricule,
    nom: row.nom,
    postnom: row.postnom,
    prenom: row.prenom,
    dateNaissance: detailsAuthorized ? row.date_naissance : null,
    sexe: detailsAuthorized ? row.sexe : null,
    adresse: detailsAuthorized ? row.adresse : "",
    classeId: row.classe_id,
    classe: (row.classe_id && currentClassNames.get(row.classe_id)) || "Sans classe",
    archive: row.archive,
    parents: linksByStudent.get(row.id) ?? [],
    historique: historyByStudent.get(row.id) ?? [],
  }));
}

async function parentsDisponibles(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
): Promise<unknown[]> {
  const roles = await readAll<{ user_id: string }>(base, headers, "roles_attribues", {
    select: "user_id",
    etablissement_id: `eq.${schoolId}`,
    role: "eq.parent",
  });
  const ids = [...new Set(roles.map((row) => row.user_id))];
  if (!ids.length) return [];
  return await readAll<{ id: string; nom: string }>(base, headers, "profiles", {
    select: "id,nom",
    id: inFilter(ids),
    actif: "eq.true",
    order: "nom.asc",
  });
}

async function matieres(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  actor: Actor,
  classId: string,
): Promise<unknown[]> {
  if (!isUuid(classId)) throw new ErreurMetier("Choisissez une classe valide.");
  const classRows = await readRows<Array<{ id: string }>>(base, headers, "classes", {
    select: "id",
    id: `eq.${classId}`,
    etablissement_id: `eq.${schoolId}`,
    limit: "1",
  });
  if (!classRows.length) return [];

  if (actor.role === "prof") {
    const assigned = await readRows<Array<{ id: string }>>(base, headers, "matieres", {
      select: "id",
      classe_id: `eq.${classId}`,
      etablissement_id: `eq.${schoolId}`,
      professeur_id: `eq.${actor.userId}`,
      limit: "1",
    });
    if (!assigned.length) return [];
  } else if (actor.role === "parent") {
    const links = await readAll<{ student_id: string }>(base, headers, "student_parents", {
      select: "student_id",
      etablissement_id: `eq.${schoolId}`,
      parent_user_id: `eq.${actor.userId}`,
    });
    const studentIds = [...new Set(links.map((item) => item.student_id))];
    if (!studentIds.length) return [];
    const children = await readRows<Array<{ id: string }>>(base, headers, "students", {
      select: "id",
      etablissement_id: `eq.${schoolId}`,
      classe_id: `eq.${classId}`,
      id: inFilter(studentIds),
      limit: "1",
    });
    if (!children.length) return [];
  }

  const parameters: Record<string, string> = {
    select: "id,nom,coefficient,professeur_id,domaine",
    classe_id: `eq.${classId}`,
    etablissement_id: `eq.${schoolId}`,
    order: "nom.asc",
  };
  if (actor.role === "prof") parameters.professeur_id = `eq.${actor.userId}`;
  const rows = await readAll<{
    id: string; nom: string; coefficient: number | string; professeur_id: string | null; domaine: string;
  }>(base, headers, "matieres", parameters);
  const teacherIds = [...new Set(rows.map((row) => row.professeur_id).filter(isUuid))];
  const profiles = teacherIds.length
    ? await readAll<{ id: string; nom: string }>(base, headers, "profiles", {
      select: "id,nom",
      id: inFilter(teacherIds),
    })
    : [];
  const names = new Map(profiles.map((profile) => [profile.id, profile.nom]));
  return rows.map((row) => ({
    id: row.id,
    nom: row.nom,
    coefficient: Number(row.coefficient),
    professeurId: row.professeur_id,
    professeurNom: row.professeur_id ? names.get(row.professeur_id) ?? "Professeur" : null,
    domaine: row.domaine,
  }));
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
    if (new TextEncoder().encode(raw).byteLength > 8000) return reply({ ok: false, erreur: "request_too_large" }, 413, origin);
    let payload: unknown;
    try { payload = JSON.parse(raw); } catch { return reply({ ok: false, erreur: "invalid_request" }, 400, origin); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return reply({ ok: false, erreur: "invalid_request" }, 400, origin);
    const body = payload as Row;
    const action = typeof body.action === "string" ? body.action : "";
    if (!["list-classes", "list-students", "list-parents", "list-subjects"].includes(action)) {
      return reply({ ok: false, erreur: "unknown_action" }, 400, origin);
    }
    const currentActor = await actor(config.base, config.publishable, config.serviceHeaders, token);
    if (currentActor.role === "plateforme" || !currentActor.schoolId) {
      return reply([], 200, origin);
    }
    if (!roleAutorise(currentActor.role, action)) return reply([], 200, origin);

    let result: unknown[];
    switch (action) {
      case "list-classes":
        result = await classes(config.base, config.serviceHeaders, currentActor.schoolId, currentActor);
        break;
      case "list-students":
        result = await eleves(config.base, config.serviceHeaders, currentActor.schoolId, currentActor);
        break;
      case "list-parents":
        result = peutInscrireScolarite(currentActor.role)
          ? await parentsDisponibles(config.base, config.serviceHeaders, currentActor.schoolId)
          : [];
        break;
      case "list-subjects": {
        const data = body.data && typeof body.data === "object" && !Array.isArray(body.data)
          ? body.data as Row
          : {};
        result = await matieres(
          config.base,
          config.serviceHeaders,
          currentActor.schoolId,
          currentActor,
          typeof data.classId === "string" ? data.classId : "",
        );
        break;
      }
      default:
        result = [];
    }
    return reply(result, 200, origin);
  } catch (error) {
    if (error instanceof ErreurMetier) return reply({ ok: false, erreur: error.message }, 400, origin);
    console.error("SCOLARITE_QUERIES_ERROR", error instanceof Error ? error.message : "unknown");
    return reply({ ok: false, erreur: "La lecture des données scolaires a échoué. Réessayez." }, 503, origin);
  }
});
