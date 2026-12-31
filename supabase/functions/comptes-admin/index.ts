import { originePermise, originesAutorisees } from "../_shared/inscriptions.ts";
import {
  LIBELLES,
  ROLES,
  ROLES_GERES_PAR_PREFET,
  estRoleCompte,
  identifiantTelephoneCompte,
  masquerTelephoneCompte,
  peutGererCompteEdge,
  rolesCompatiblesCompte,
  rolesOrdonnesCompte,
  normaliserTelephoneCompte,
  validerCompteCreate,
  validerCompteEcole,
  validerNomCompte,
  validerNouveauMdp,
  type Role,
  type ActeurCompte,
  type CibleCompte,
} from "../_shared/comptes.ts";

type Row = Record<string, unknown>;
type Actor = ActeurCompte & { name: string };
type Profile = { id: string; nom: string; telephone: string; actif: boolean; doit_changer_mdp: boolean };
type UserRole = { role: string; etablissement_id: string | null };
type RoleRow = { user_id: string; role: string; etablissement_id: string | null };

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

function config(): { base: string; publishable: string; headers: Record<string, string> } | null {
  const base = Deno.env.get("SUPABASE_URL")?.replace(/\/+$/, "");
  const publishable = defaultKey("SUPABASE_PUBLISHABLE_KEYS") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? null;
  const secret = defaultKey("SUPABASE_SECRET_KEYS");
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const service = secret ?? legacy ?? null;
  if (!base || !publishable || !service) return null;
  const headers: Record<string, string> = { apikey: service };
  // Le secret key est utilisé comme apikey ; le JWT service_role reste l'identité
  // Authorization pour les endpoints Auth Admin (création, mot de passe, bannissement).
  if (legacy) headers.authorization = `Bearer ${legacy}`;
  return { base, publishable, headers };
}

function tableUrl(base: string, table: string): URL {
  return new URL(`${base}/rest/v1/${table}`);
}

function filterUrl(url: URL, params: Record<string, string>): void {
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
}

async function readRows<T>(
  base: string,
  headers: Record<string, string>,
  table: string,
  params: Record<string, string>,
): Promise<T[]> {
  const url = tableUrl(base, table);
  filterUrl(url, params);
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw await apiError(response, `database_read_failed:${table}`);
  return await response.json() as T[];
}

async function readAll<T>(
  base: string,
  headers: Record<string, string>,
  table: string,
  params: Record<string, string>,
): Promise<T[]> {
  const output: T[] = [];
  const pageSize = 1000;
  for (let offset = 0; offset < 100_000; offset += pageSize) {
    const url = tableUrl(base, table);
    filterUrl(url, params);
    const response = await fetch(url, {
      headers: { ...headers, range: `${offset}-${offset + pageSize - 1}`, "range-unit": "items" },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw await apiError(response, `database_read_failed:${table}`);
    const rows = await response.json() as T[];
    output.push(...rows);
    if (rows.length < pageSize) return output;
  }
  throw new Error(`result_set_too_large:${table}`);
}

async function writeRows<T>(
  base: string,
  headers: Record<string, string>,
  table: string,
  method: "POST" | "PATCH" | "DELETE",
  params: Record<string, string>,
  body?: unknown,
  prefer = "return=representation",
): Promise<T[]> {
  const url = tableUrl(base, table);
  filterUrl(url, params);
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
  if (!response.ok) throw await apiError(response, `database_write_failed:${table}`);
  if (response.status === 204) return [];
  const raw = await response.text();
  return raw ? JSON.parse(raw) as T[] : [];
}

async function apiError(response: Response, fallback: string): Promise<Error> {
  const raw = await response.text();
  let message = fallback;
  try {
    const body = JSON.parse(raw) as { message?: string; msg?: string; hint?: string };
    message = body.message ?? body.msg ?? fallback;
  } catch {
    if (raw) message = raw.slice(0, 500);
  }
  if (message.includes("COMPTE:")) return new ErreurMetier(message.split("COMPTE:").at(-1)!.trim());
  return new Error(`${fallback}:${response.status}:${message}`);
}

async function rpc<T>(
  base: string,
  headers: Record<string, string>,
  name: string,
  payload: Record<string, unknown>,
): Promise<T> {
  const response = await fetch(`${base}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw await apiError(response, `rpc_failed:${name}`);
  if (response.status === 204) return undefined as T;
  const raw = await response.text();
  return (raw ? JSON.parse(raw) : undefined) as T;
}

async function authUser(base: string, publishable: string, token: string): Promise<string> {
  const response = await fetch(`${base}/auth/v1/user`, {
    headers: { apikey: publishable, authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new ErreurMetier("Votre session a expiré. Reconnectez-vous.");
  const user = await response.json() as { id?: unknown };
  if (typeof user.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(user.id)) {
    throw new ErreurMetier("Votre session n'est pas valide.");
  }
  return user.id;
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function actor(
  base: string,
  publishable: string,
  headers: Record<string, string>,
  token: string,
): Promise<Actor> {
  const userId = await authUser(base, publishable, token);
  const [profiles, roles] = await Promise.all([
    readRows<{ nom: string; actif: boolean }>(base, headers, "profiles", {
      select: "nom,actif", id: `eq.${userId}`, limit: "1",
    }),
    readRows<UserRole>(base, headers, "user_roles", {
      select: "role,etablissement_id", user_id: `eq.${userId}`, limit: "1",
    }),
  ]);
  const profile = profiles[0], current = roles[0];
  if (!profile || !current || !estRoleCompte(current.role)) {
    throw new ErreurMetier("Votre compte n'est pas configuré.");
  }
  if (!profile.actif) throw new ErreurMetier("Votre compte est désactivé.");
  const role = current.role;
  if (role === "plateforme" || role === "minedu_admin") {
    if (current.etablissement_id !== null) throw new ErreurMetier("Votre espace global n'est pas valide.");
    return { userId, role, schoolId: null, name: profile.nom };
  }
  if (!isUuid(current.etablissement_id)) throw new ErreurMetier("Votre école n'est pas définie.");
  const schools = await readRows<{ actif: boolean }>(base, headers, "etablissements", {
    select: "actif", id: `eq.${current.etablissement_id}`, limit: "1",
  });
  if (schools[0]?.actif !== true) throw new ErreurMetier("Votre école est suspendue ou inaccessible.");
  return { userId, role, schoolId: current.etablissement_id, name: profile.nom };
}

function actorPayload(actor: Actor): ActeurCompte {
  return { userId: actor.userId, role: actor.role, schoolId: actor.schoolId };
}

async function attribuedRoles(
  base: string,
  headers: Record<string, string>,
  userId: string,
  schoolId?: string | null,
): Promise<Role[]> {
  const params: Record<string, string> = {
    select: "role", user_id: `eq.${userId}`,
  };
  if (schoolId === null) params.etablissement_id = "is.null";
  else if (schoolId) params.etablissement_id = `eq.${schoolId}`;
  const rows = await readAll<{ role: string }>(base, headers, "roles_attribues", params);
  return rolesOrdonnesCompte(rows.map((row) => row.role).filter(estRoleCompte));
}

async function targetAccount(
  base: string,
  headers: Record<string, string>,
  userId: string,
  schoolFilter?: string | null,
): Promise<{ target: CibleCompte; name: string; phone: string; active: boolean }> {
  if (!isUuid(userId)) throw new ErreurMetier("Identifiant du compte invalide.");
  const [roles, profiles] = await Promise.all([
    readRows<UserRole>(base, headers, "user_roles", {
      select: "role,etablissement_id", user_id: `eq.${userId}`, limit: "1",
    }),
    readRows<Profile>(base, headers, "profiles", {
      select: "id,nom,telephone,actif,doit_changer_mdp", id: `eq.${userId}`, limit: "1",
    }),
  ]);
  const current = roles[0], profile = profiles[0];
  if (!current || !profile || !estRoleCompte(current.role)) throw new ErreurMetier("Compte introuvable.");
  const scopedSchool = schoolFilter === undefined ? current.etablissement_id : schoolFilter;
  const assigned = await attribuedRoles(base, headers, userId, scopedSchool);
  if (schoolFilter !== undefined && assigned.length === 0) {
    throw new ErreurMetier("Ce compte n'a pas d'espace dans votre école.");
  }
  const rolesForTarget = assigned.length ? assigned : [current.role];
  const activeRole = rolesForTarget.includes(current.role) &&
      (schoolFilter === undefined || current.etablissement_id === schoolFilter)
    ? current.role
    : rolesForTarget[0]!;
  const target: CibleCompte = {
    userId,
    role: activeRole,
    roles: rolesForTarget,
    schoolId: scopedSchool,
  };
  return { target, name: profile.nom, phone: profile.telephone, active: profile.actif };
}

async function journal(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  action: string,
  target?: string,
  before?: unknown,
  after?: unknown,
  schoolId: string | null = actor.schoolId,
): Promise<void> {
  await writeRows(base, headers, "journal", "POST", {}, {
    etablissement_id: schoolId,
    auteur_id: actor.userId,
    auteur_nom: actor.name,
    action,
    cible: target ?? null,
    avant: before ?? null,
    apres: after ?? null,
  }, "return=minimal");
}

async function adminAuth(
  base: string,
  headers: Record<string, string>,
  path: string,
  method: "POST" | "PUT" | "DELETE",
  body?: unknown,
): Promise<Row | null> {
  const response = await fetch(`${base}/auth/v1/admin/users${path}`, {
    method,
    headers: {
      ...headers,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw await apiError(response, "auth_admin_failed");
  if (response.status === 204) return null;
  const raw = await response.text();
  return raw ? JSON.parse(raw) as Row : null;
}

async function createInternalAccount(
  base: string,
  headers: Record<string, string>,
  input: { name: string; phone: string; role: Role; schoolId: string | null; password: string },
): Promise<string> {
  const existing = await readRows<{ id: string }>(base, headers, "profiles", {
    select: "id", telephone: `eq.${input.phone}`, limit: "1",
  });
  if (existing.length) throw new ErreurMetier("Ce numéro de téléphone est déjà utilisé par un compte.");
  const email = identifiantTelephoneCompte(input.phone);
  const user = await adminAuth(base, headers, "", "POST", {
    email,
    password: input.password,
    email_confirm: true,
  });
  const userId = typeof user?.id === "string" ? user.id :
    (user?.user && typeof (user.user as Row).id === "string" ? (user.user as Row).id as string : "");
  if (!isUuid(userId)) throw new Error("auth_create_user_missing_id");
  try {
    await writeRows(base, headers, "profiles", "POST", {}, {
      id: userId,
      nom: input.name,
      telephone: input.phone,
    }, "return=minimal");
    await writeRows(base, headers, "user_roles", "POST", {}, {
      user_id: userId,
      role: input.role,
      etablissement_id: input.schoolId,
    }, "return=minimal");
    // Toute identité doit avoir son rôle initial dans la matrice multi-espaces,
    // y compris avant l'éventuel RPC d'ajout de rôles supplémentaires.
    await writeRows(base, headers, "roles_attribues", "POST", {}, {
      user_id: userId,
      role: input.role,
      etablissement_id: input.schoolId,
    }, "return=minimal");
  } catch (error) {
    await adminAuth(base, headers, `/${userId}`, "DELETE").catch(() => null);
    if (error instanceof ErreurMetier) throw error;
    throw new ErreurMetier("Le compte n'a pas pu être créé. Vérifiez le numéro et réessayez.");
  }
  return userId;
}

async function updatePassword(
  base: string,
  headers: Record<string, string>,
  userId: string,
  password: string,
  provisional: boolean,
): Promise<void> {
  await adminAuth(base, headers, `/${userId}`, "PUT", { password });
  const updated = await writeRows<{ id: string }>(base, headers, "profiles", "PATCH", {
    id: `eq.${userId}`, select: "id",
  }, { doit_changer_mdp: provisional });
  if (!updated.length) throw new ErreurMetier("Le mot de passe a changé, mais le statut du profil n'a pas pu être mis à jour. Contactez la Direction.");
}

async function setAccountActive(
  base: string,
  headers: Record<string, string>,
  userId: string,
  active: boolean,
): Promise<void> {
  await adminAuth(base, headers, `/${userId}`, "PUT", {
    ban_duration: active ? "none" : "876000h",
  });
  const updated = await writeRows<{ id: string }>(base, headers, "profiles", "PATCH", {
    id: `eq.${userId}`, select: "id",
  }, { actif: active });
  if (!updated.length) throw new ErreurMetier("Le compte Auth a été modifié, mais son profil n'a pas pu être synchronisé.");
}

async function currentContext(
  base: string,
  headers: Record<string, string>,
  userId: string,
): Promise<Row> {
  const [profiles, roles] = await Promise.all([
    readRows<{ nom: string; telephone: string; actif: boolean; doit_changer_mdp: boolean }>(base, headers, "profiles", {
      select: "nom,telephone,actif,doit_changer_mdp", id: `eq.${userId}`, limit: "1",
    }),
    readRows<UserRole>(base, headers, "user_roles", {
      select: "role,etablissement_id", user_id: `eq.${userId}`, limit: "1",
    }),
  ]);
  const profile = profiles[0], current = roles[0];
  const baseOutput = {
    userId,
    nom: profile?.nom ?? "",
    telephone: profile?.telephone ?? "",
    doitChangerMdp: profile?.doit_changer_mdp ?? false,
  };
  if (!profile || !current || !estRoleCompte(current.role)) {
    return { ...baseOutput, statut: "non_configure", role: null, roles: [], espaces: [], baseAJour: false, etablissement: null };
  }
  if (!profile.actif) {
    return { ...baseOutput, statut: "desactive", role: current.role, roles: [current.role], espaces: [], baseAJour: false, etablissement: null };
  }
  let school: { id: string; nom: string; ville: string; annee_scolaire: string; actif: boolean } | null = null;
  if (isUuid(current.etablissement_id)) {
    const schools = await readRows<{ id: string; nom: string; ville: string; annee_scolaire: string; actif: boolean }>(
      base, headers, "etablissements", {
        select: "id,nom,ville,annee_scolaire,actif", id: `eq.${current.etablissement_id}`, limit: "1",
      },
    );
    school = schools[0] ?? null;
  }
  const globalRole = current.role === "plateforme" || current.role === "minedu_admin";
  if ((globalRole && current.etablissement_id !== null) ||
      (!globalRole && (!school || !school.actif))) {
    return { ...baseOutput, statut: "desactive", role: current.role, roles: [current.role], espaces: [], baseAJour: false, etablissement: null };
  }

  let assigned: RoleRow[] = [];
  try {
    assigned = await readAll<RoleRow>(base, headers, "roles_attribues", {
      select: "user_id,role,etablissement_id", user_id: `eq.${userId}`,
    });
  } catch {
    assigned = [];
  }
  const tenantIds = [...new Set(assigned.map((x) => x.etablissement_id).filter(isUuid))];
  const tenantSchools = tenantIds.length ? await readAll<{ id: string; nom: string; actif: boolean }>(base, headers, "etablissements", {
    select: "id,nom,actif", id: `in.(${tenantIds.join(",")})`,
  }) : [];
  const names = new Map(tenantSchools.filter((x) => x.actif).map((x) => [x.id, x.nom]));
  type EspaceCompte = { role: Role; etablissementId: string | null; etablissementNom: string | null };
  const spaces: EspaceCompte[] = assigned.flatMap((row): EspaceCompte[] => {
    if (!estRoleCompte(row.role)) return [];
    if (row.etablissement_id === null) {
      return row.role === "plateforme" || row.role === "minedu_admin"
        ? [{ role: row.role, etablissementId: null, etablissementNom: null }]
        : [];
    }
    if (!isUuid(row.etablissement_id) || !names.has(row.etablissement_id)) return [];
    return [{ role: row.role, etablissementId: row.etablissement_id, etablissementNom: names.get(row.etablissement_id) ?? null }];
  }).sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) ||
    (a.etablissementNom ?? "").localeCompare(b.etablissementNom ?? "", "fr"));
  const fallback: EspaceCompte[] = spaces.length ? spaces : [{
    role: current.role,
    etablissementId: current.etablissement_id,
    etablissementNom: school?.nom ?? null,
  }];
  const rolesOutput = [...new Set(fallback.map((x) => x.role))];

  const baseTables = ["paiements", "convocations", "horaires_cours", "documents_eleves", "roles_attribues"];
  const probes = await Promise.all(baseTables.map(async (table) => {
    const response = await fetch(`${base}/rest/v1/${table}?select=id&limit=1`, { headers, signal: AbortSignal.timeout(8000) }).catch(() => null);
    return response?.ok === true;
  }));
  const [subjectsProbe, studentsProbe] = await Promise.all([
    fetch(`${base}/rest/v1/matieres?select=domaine&limit=1`, { headers, signal: AbortSignal.timeout(8000) }).catch(() => null),
    fetch(`${base}/rest/v1/students?select=details&limit=1`, { headers, signal: AbortSignal.timeout(8000) }).catch(() => null),
  ]);
  const upToDate = probes.every(Boolean) && subjectsProbe?.ok === true && studentsProbe?.ok === true;

  return {
    ...baseOutput,
    statut: "actif",
    role: current.role,
    roles: rolesOutput,
    espaces: fallback,
    baseAJour: upToDate,
    etablissement: school ? {
      id: school.id, nom: school.nom, ville: school.ville, anneeScolaire: school.annee_scolaire,
    } : null,
  };
}

async function listAccounts(base: string, headers: Record<string, string>, actor: Actor) {
  if (actor.role !== "dir" || !actor.schoolId) return [];
  const assigned = await readAll<{ user_id: string }>(base, headers, "roles_attribues", {
    select: "user_id", etablissement_id: `eq.${actor.schoolId}`,
  });
  const ids = [...new Set(assigned.map((x) => x.user_id))];
  if (!ids.length) return [];
  const profiles = await readAll<Profile>(base, headers, "profiles", {
    select: "id,nom,telephone,actif,doit_changer_mdp", id: `in.(${ids.join(",")})`,
  });
  const result: Row[] = [];
  for (const profile of profiles) {
    const roles = await attribuedRoles(base, headers, profile.id, actor.schoolId);
    if (!roles.length) continue;
    result.push({
      id: profile.id,
      nom: profile.nom,
      telephone: masquerTelephoneCompte(profile.telephone),
      role: roles[0],
      roles,
      actif: profile.actif,
      doitChangerMdp: profile.doit_changer_mdp,
      estMoi: profile.id === actor.userId,
    });
  }
  return result.sort((a, b) => String(a.nom).localeCompare(String(b.nom), "fr"));
}

async function listSchools(base: string, headers: Record<string, string>) {
  const [schools, prefectRoles] = await Promise.all([
    readAll<{ id: string; nom: string; ville: string; annee_scolaire: string; actif: boolean }>(
      base, headers, "etablissements", {
        select: "id,nom,ville,annee_scolaire,actif", order: "nom.asc",
      },
    ),
    readAll<{ user_id: string; etablissement_id: string | null }>(base, headers, "user_roles", {
      select: "user_id,etablissement_id", role: "eq.dir",
    }),
  ]);
  const prefetIds = [...new Set(prefectRoles.map((x) => x.user_id))];
  const profiles = prefetIds.length ? await readAll<Profile>(base, headers, "profiles", {
    select: "id,nom,telephone,actif,doit_changer_mdp", id: `in.(${prefetIds.join(",")})`,
  }) : [];
  const bySchool = new Map<string, Profile[]>();
  for (const row of prefectRoles) {
    if (!row.etablissement_id) continue;
    const profile = profiles.find((x) => x.id === row.user_id);
    if (profile) bySchool.set(row.etablissement_id, [...(bySchool.get(row.etablissement_id) ?? []), profile]);
  }
  return schools.map((school) => ({
    id: school.id,
    nom: school.nom,
    ville: school.ville,
    anneeScolaire: school.annee_scolaire,
    actif: school.actif,
    prefets: (bySchool.get(school.id) ?? []).map((profile) => ({
      id: profile.id, nom: profile.nom, telephone: masquerTelephoneCompte(profile.telephone),
      actif: profile.actif, doitChangerMdp: profile.doit_changer_mdp,
    })),
  }));
}

async function listMinistryAccounts(base: string, headers: Record<string, string>) {
  const roles = await readAll<{ user_id: string }>(base, headers, "user_roles", {
    select: "user_id", role: "eq.minedu_admin", etablissement_id: "is.null",
  });
  const ids = [...new Set(roles.map((x) => x.user_id))];
  if (!ids.length) return [];
  const profiles = await readAll<Profile>(base, headers, "profiles", {
    select: "id,nom,telephone,actif,doit_changer_mdp", id: `in.(${ids.join(",")})`,
  });
  return profiles.sort((a, b) => a.nom.localeCompare(b.nom, "fr")).map((profile) => ({
    id: profile.id,
    nom: profile.nom,
    telephone: masquerTelephoneCompte(profile.telephone),
    actif: profile.actif,
    doitChangerMdp: profile.doit_changer_mdp,
  }));
}

async function chooseActiveRole(base: string, headers: Record<string, string>, actor: Actor, data: Row) {
  if (!estRoleCompte(data.role) || !(data.etablissementId === null || isUuid(data.etablissementId))) {
    throw new ErreurMetier("Choisissez un espace attribué valide.");
  }
  await rpc(base, headers, "choisir_role_actif", {
    _user_id: actor.userId,
    _role: data.role,
    _etablissement_id: data.etablissementId,
  });
  return {};
}

async function createAccount(base: string, headers: Record<string, string>, actor: Actor, data: Row) {
  const validated = validerCompteCreate(data);
  if (!validated.ok) throw new ErreurMetier(validated.error);
  if (!actor.schoolId) throw new ErreurMetier("Aucune école active n'est associée à votre compte.");
  const roles = validated.value.roles;
  const primary = roles.find((r) => r !== "parent") ?? "parent";
  const target: CibleCompte = { userId: "new-account", role: primary, roles, schoolId: actor.schoolId };
  if (!peutGererCompteEdge(actorPayload(actor), target)) {
    // La nouvelle identité n'est pas la même que l'acteur ; le contrôle précis des rôles/tenant reste appliqué.
    throw new ErreurMetier("Vous ne pouvez pas créer ce type de compte dans cet espace.");
  }
  const userId = await createInternalAccount(base, headers, {
    name: validated.value.name, phone: validated.value.phone, role: primary,
    schoolId: actor.schoolId, password: validated.value.password,
  });
  try {
    if (roles.length > 1) {
      await rpc(base, headers, "definir_roles_compte", {
        _acteur_id: actor.userId, _cible_id: userId, _roles: roles,
      });
    }
    await journal(base, headers, actor, "Compte créé",
      `${validated.value.name} · ${roles.map((role) => LIBELLES[role]).join(", ")}`,
      undefined, {
        nom: validated.value.name, telephone: masquerTelephoneCompte(validated.value.phone), roles,
      });
  } catch (error) {
    await adminAuth(base, headers, `/${userId}`, "DELETE").catch(() => null);
    throw error;
  }
  return { id: userId };
}

async function setAccountRoles(base: string, headers: Record<string, string>, actor: Actor, data: Row) {
  if (!isUuid(data.userId) || !Array.isArray(data.roles) ||
      !data.roles.every((role) => estRoleCompte(role) && (ROLES_GERES_PAR_PREFET as readonly string[]).includes(role)) ||
      !rolesCompatiblesCompte(data.roles)) {
    throw new ErreurMetier("Choisissez une combinaison de rôles valide.");
  }
  if (actor.role !== "dir" || !actor.schoolId) throw new ErreurMetier("Seul le Préfet peut gérer les rôles de l'école.");
  const target = await targetAccount(base, headers, data.userId, actor.schoolId);
  if (!peutGererCompteEdge(actorPayload(actor), target.target)) throw new ErreurMetier("Action non autorisée pour votre profil.");
  await rpc(base, headers, "definir_roles_compte", {
    _acteur_id: actor.userId,
    _cible_id: data.userId,
    _roles: rolesOrdonnesCompte(data.roles as Role[]),
  });
  return {};
}

async function revealPhone(base: string, headers: Record<string, string>, actor: Actor, data: Row) {
  if (!isUuid(data.userId)) throw new ErreurMetier("Identifiant de compte invalide.");
  const target = await targetAccount(base, headers, data.userId, actor.role === "dir" ? actor.schoolId : undefined);
  if (!peutGererCompteEdge(actorPayload(actor), target.target)) throw new ErreurMetier("Action non autorisée pour votre profil.");
  await journal(base, headers, actor, "Numéro de téléphone consulté", target.name,
    undefined, undefined, target.target.schoolId);
  return { telephone: target.phone };
}

async function changeAccountActive(base: string, headers: Record<string, string>, actor: Actor, data: Row) {
  if (!isUuid(data.userId) || typeof data.actif !== "boolean") throw new ErreurMetier("Données de compte invalides.");
  const target = await targetAccount(base, headers, data.userId, actor.role === "dir" ? actor.schoolId : undefined);
  if (!peutGererCompteEdge(actorPayload(actor), target.target)) throw new ErreurMetier("Action non autorisée pour votre profil.");
  await setAccountActive(base, headers, data.userId, data.actif);
  await journal(base, headers, actor, data.actif ? "Compte réactivé" : "Compte désactivé",
    `${target.name} · ${target.target.roles.map((role) => LIBELLES[role]).join(", ")}`,
    { actif: target.active }, { actif: data.actif }, target.target.schoolId);
  return {};
}

async function resetAccountPassword(base: string, headers: Record<string, string>, actor: Actor, data: Row) {
  if (!isUuid(data.userId) || !validerNouveauMdp(data.motDePasse)) throw new ErreurMetier("Mot de passe provisoire invalide.");
  const target = await targetAccount(base, headers, data.userId, actor.role === "dir" ? actor.schoolId : undefined);
  if (!peutGererCompteEdge(actorPayload(actor), target.target)) throw new ErreurMetier("Action non autorisée pour votre profil.");
  await updatePassword(base, headers, data.userId, data.motDePasse, true);
  await journal(base, headers, actor, "Mot de passe réinitialisé",
    `${target.name} · ${target.target.roles.map((role) => LIBELLES[role]).join(", ")}`, undefined, undefined, target.target.schoolId);
  return {};
}

async function changeOwnPassword(
  base: string, publishable: string, headers: Record<string, string>, actor: Actor, data: Row,
) {
  if (typeof data.actuel !== "string" || !data.actuel.length || data.actuel.length > 72 ||
      !validerNouveauMdp(data.nouveau) || data.actuel === data.nouveau) {
    throw new ErreurMetier("Le nouveau mot de passe doit compter au moins 8 caractères et être différent de l'actuel.");
  }
  const profiles = await readRows<{ telephone: string }>(base, headers, "profiles", {
    select: "telephone", id: `eq.${actor.userId}`, limit: "1",
  });
  const phone = profiles[0]?.telephone;
  if (!phone) throw new ErreurMetier("Votre compte n'est pas configuré.");
  const response = await fetch(`${base}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: publishable, "content-type": "application/json" },
    body: JSON.stringify({ email: identifiantTelephoneCompte(phone), password: data.actuel }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new ErreurMetier("Le mot de passe actuel est incorrect.");
  // Ne jamais conserver ni journaliser le jeton temporaire de validation.
  await response.body?.cancel();
  await updatePassword(base, headers, actor.userId, data.nouveau, false);
  return {};
}

async function createSchool(base: string, headers: Record<string, string>, actor: Actor, data: Row) {
  if (actor.role !== "plateforme") throw new ErreurMetier("Action non autorisée pour votre profil.");
  const validated = validerCompteEcole(data);
  if (!validated.ok) throw new ErreurMetier(validated.error);
  const schoolRows = await writeRows<{ id: string }>(base, headers, "etablissements", "POST", {}, {
    nom: validated.value.name,
    ville: validated.value.city,
    annee_scolaire: validated.value.year,
  });
  const schoolId = schoolRows[0]?.id;
  if (!isUuid(schoolId)) throw new Error("school_insert_missing_id");
  let userId: string | null = null;
  try {
    userId = await createInternalAccount(base, headers, {
      name: validated.value.prefectName,
      phone: validated.value.prefectPhone,
      role: "dir",
      schoolId,
      password: validated.value.password,
    });
    await journal(base, headers, actor, "École créée", validated.value.name, undefined, {
      nom: validated.value.name, ville: validated.value.city, prefet: validated.value.prefectName,
    }, schoolId);
  } catch (error) {
    if (userId) await adminAuth(base, headers, `/${userId}`, "DELETE").catch(() => null);
    await writeRows(base, headers, "etablissements", "DELETE", { id: `eq.${schoolId}` }).catch(() => []);
    throw error;
  }
  return { id: schoolId, prefetId: userId };
}

async function createMinistryAccount(base: string, headers: Record<string, string>, actor: Actor, data: Row) {
  if (actor.role !== "plateforme" || actor.schoolId !== null) {
    throw new ErreurMetier("Action non autorisée pour votre profil.");
  }
  if (!validerNomCompte(data.nom) || typeof data.telephone !== "string" || !validerNouveauMdp(data.motDePasse)) {
    throw new ErreurMetier("Vérifiez le nom, le téléphone et le mot de passe provisoire.");
  }
  const phone = normaliserTelephoneCompte(data.telephone);
  if (!phone) throw new ErreurMetier("Numéro de téléphone invalide.");
  const id = await createInternalAccount(base, headers, {
    name: data.nom.trim(), phone, role: "minedu_admin", schoolId: null, password: data.motDePasse,
  });
  try {
    await journal(base, headers, actor, "Compte créé", `${data.nom.trim()} · ${LIBELLES.minedu_admin}`, undefined, {
      nom: data.nom.trim(), telephone: masquerTelephoneCompte(phone), roles: ["minedu_admin"],
    }, null);
  } catch (error) {
    await adminAuth(base, headers, `/${id}`, "DELETE").catch(() => null);
    throw error;
  }
  return { id };
}

async function handleAction(
  base: string,
  publishable: string,
  headers: Record<string, string>,
  actor: Actor,
  action: string,
  data: Row,
): Promise<unknown> {
  switch (action) {
    case "choose-active-role": return await chooseActiveRole(base, headers, actor, data);
    case "list-accounts": return await listAccounts(base, headers, actor);
    case "create-account": return await createAccount(base, headers, actor, data);
    case "set-account-roles": return await setAccountRoles(base, headers, actor, data);
    case "reveal-phone": return await revealPhone(base, headers, actor, data);
    case "set-account-active": return await changeAccountActive(base, headers, actor, data);
    case "reset-account-password": return await resetAccountPassword(base, headers, actor, data);
    case "change-own-password": return await changeOwnPassword(base, publishable, headers, actor, data);
    case "list-schools":
      if (actor.role !== "plateforme") throw new ErreurMetier("Action non autorisée pour votre profil.");
      return await listSchools(base, headers);
    case "create-school": return await createSchool(base, headers, actor, data);
    case "list-ministry-accounts":
      if (actor.role !== "plateforme") throw new ErreurMetier("Action non autorisée pour votre profil.");
      return await listMinistryAccounts(base, headers);
    case "create-ministry-account": return await createMinistryAccount(base, headers, actor, data);
    default: throw new ErreurMetier("Action de compte inconnue.");
  }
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
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply({ ok: false, erreur: "unauthorized" }, 401, origin);
  const cfg = config();
  if (!cfg) return reply({ ok: false, erreur: "server_configuration_error" }, 500, origin);
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 12000) return reply({ ok: false, erreur: "request_too_large" }, 413, origin);
    let payload: unknown;
    try { payload = JSON.parse(raw); } catch { return reply({ ok: false, erreur: "invalid_request" }, 400, origin); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return reply({ ok: false, erreur: "invalid_request" }, 400, origin);
    const body = payload as Row;
    const action = typeof body.action === "string" ? body.action : "";
    const validActions = [
      "get-context", "choose-active-role", "list-accounts", "create-account", "set-account-roles",
      "reveal-phone", "set-account-active", "reset-account-password", "change-own-password",
      "list-schools", "create-school", "list-ministry-accounts", "create-ministry-account",
    ];
    if (!validActions.includes(action)) return reply({ ok: false, erreur: "unknown_action" }, 400, origin);
    const userId = await authUser(cfg.base, cfg.publishable, token);
    if (action === "get-context") {
      return reply(await currentContext(cfg.base, cfg.headers, userId), 200, origin);
    }
    const currentActor = await actor(cfg.base, cfg.publishable, cfg.headers, token);
    const data = body.data && typeof body.data === "object" && !Array.isArray(body.data) ? body.data as Row : {};
    const result = await handleAction(cfg.base, cfg.publishable, cfg.headers, currentActor, action, data);
    if (["list-accounts", "list-schools", "list-ministry-accounts"].includes(action)) {
      return reply(result, 200, origin);
    }
    return reply({ ok: true, ...result as Row }, 200, origin);
  } catch (error) {
    if (error instanceof ErreurMetier) return reply({ ok: false, erreur: error.message }, 200, origin);
    console.error("COMPTES_EDGE_ERROR", error instanceof Error ? error.message : "unknown");
    return reply({ ok: false, erreur: "Une erreur est survenue. Réessayez." }, 503, origin);
  }
});
