import { originePermise, originesAutorisees } from "../_shared/inscriptions.ts";
import {
  dateISOValide,
  plagePresencesValide,
  roleVieAutorise,
  tousAppelRenseignes,
  uuidVieValide,
} from "../_shared/vie-scolaire.ts";

type Row = Record<string, unknown>;
type Actor = { userId: string; role: string; schoolId: string; name: string };
type Session = { id: string; classe_id: string; date_appel: string; periode: string };
type Presence = { student_id: string; statut: "P" | "R" | "J" | "A"; heure_retard: string | null; motif: string };

class ErreurMetier extends Error {}

const STATUTS = ["P", "R", "J", "A"] as const;
const TYPES_INCIDENT = ["retard_repetitif", "absence_non_justifiee", "perturbation", "comportement", "autre"] as const;
const TYPES_SANCTION = ["observation", "avertissement", "retenue", "exclusion"] as const;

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

function api(base: string, path: string): URL {
  return new URL(`${base}/rest/v1/${path.replace(/^\/+/, "")}`);
}

async function readRows<T>(
  base: string,
  headers: Record<string, string>,
  table: string,
  params: Record<string, string>,
): Promise<T[]> {
  const url = api(base, table);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`database_read_failed:${table}:${response.status}`);
  return await response.json() as T[];
}

async function readAll<T>(
  base: string,
  headers: Record<string, string>,
  table: string,
  params: Record<string, string>,
): Promise<T[]> {
  const rows: T[] = [];
  const pageSize = 1000;
  for (let offset = 0; offset < 100_000; offset += pageSize) {
    const url = api(base, table);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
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
  params: Record<string, string>,
  body?: unknown,
  prefer = "return=representation",
): Promise<T[]> {
  const url = api(base, table);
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
  if (!ids.length || !ids.every(uuidVieValide)) throw new Error("invalid_in_filter");
  return `in.(${ids.join(",")})`;
}

async function actor(base: string, publishable: string, headers: Record<string, string>, token: string): Promise<Actor> {
  const userResponse = await fetch(`${base}/auth/v1/user`, {
    headers: { apikey: publishable, authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!userResponse.ok) throw new ErreurMetier("Votre session a expiré. Reconnectez-vous.");
  const user = await userResponse.json() as { id?: unknown };
  if (!uuidVieValide(user.id)) throw new ErreurMetier("Votre session n'est pas valide.");
  const [profiles, roles] = await Promise.all([
    readRows<{ id: string; nom: string; actif: boolean }>(base, headers, "profiles", {
      select: "id,nom,actif", id: `eq.${user.id}`, limit: "1",
    }),
    readRows<{ role: string; etablissement_id: string | null }>(base, headers, "user_roles", {
      select: "role,etablissement_id", user_id: `eq.${user.id}`, limit: "1",
    }),
  ]);
  const profile = profiles[0], current = roles[0];
  if (!profile || profile.actif !== true || !current || !uuidVieValide(current.etablissement_id)) {
    throw new ErreurMetier("Votre compte n'est pas configuré ou n'est plus actif.");
  }
  const schools = await readRows<{ actif: boolean }>(base, headers, "etablissements", {
    select: "actif", id: `eq.${current.etablissement_id}`, limit: "1",
  });
  if (schools[0]?.actif !== true) throw new ErreurMetier("Votre établissement n'est plus actif.");
  return { userId: user.id, role: current.role, schoolId: current.etablissement_id, name: profile.nom };
}

async function journal(
  base: string, headers: Record<string, string>, who: Actor, action: string,
  target?: string, before?: unknown, after?: unknown,
): Promise<void> {
  await writeRows(base, headers, "journal", "POST", {}, {
    etablissement_id: who.schoolId,
    auteur_id: who.userId,
    auteur_nom: who.name,
    action,
    cible: target ?? null,
    avant: before ?? null,
    apres: after ?? null,
  }, "return=minimal");
}

async function verifyClass(
  base: string, headers: Record<string, string>, who: Actor, classId: string,
): Promise<void> {
  if (!uuidVieValide(classId)) throw new ErreurMetier("Choisissez une classe valide.");
  const rows = await readRows<Array<{ id: string; archivee: boolean }>>(base, headers, "classes", {
    select: "id,archivee", id: `eq.${classId}`, etablissement_id: `eq.${who.schoolId}`, limit: "1",
  });
  const classroom = rows[0];
  if (!classroom || classroom.archivee) throw new ErreurMetier("Choisissez une classe active de votre école.");
  if (who.role === "prof") {
    const assignments = await readRows<Array<{ id: string }>>(base, headers, "matieres", {
      select: "id", classe_id: `eq.${classId}`, etablissement_id: `eq.${who.schoolId}`,
      professeur_id: `eq.${who.userId}`, limit: "1",
    });
    if (!assignments.length) throw new ErreurMetier("Vous n'êtes pas affecté à cette classe.");
  }
}

function statsPresences(rows: Array<{ statut: string }>) {
  const stats = { P: 0, R: 0, J: 0, A: 0 };
  for (const row of rows) if ((STATUTS as readonly string[]).includes(row.statut)) stats[row.statut as keyof typeof stats]++;
  return {
    nombreSaisis: stats.P + stats.R + stats.J + stats.A,
    presents: stats.P, retards: stats.R, justifies: stats.J, absents: stats.A,
  };
}

function sessionOutput(session: Session, rows: Array<{ statut: string }>) {
  return {
    id: session.id,
    classeId: session.classe_id,
    date: session.date_appel,
    periode: session.periode,
    ...statsPresences(rows),
  };
}

async function createSession(base: string, headers: Record<string, string>, who: Actor, data: Row) {
  if (!roleVieAutorise(who.role, "create-session")) throw new ErreurMetier("Vous ne pouvez pas créer un appel.");
  if (!uuidVieValide(data.classeId) || !dateISOValide(data.date)) throw new ErreurMetier("Vérifiez la classe et la date.");
  const period = typeof data.periode === "string" ? data.periode.trim() : "Matin";
  if (period.length < 2 || period.length > 40) throw new ErreurMetier("Indiquez une période de 2 à 40 caractères.");
  await verifyClass(base, headers, who, data.classeId);
  const rows = await writeRows<{ id: string }>(base, headers, "sessions_appel", "POST", {}, {
    etablissement_id: who.schoolId, classe_id: data.classeId, date_appel: data.date,
    periode: period, auteur_id: who.userId,
  });
  if (!rows[0]) throw new ErreurMetier("L'appel n'a pas pu être créé.");
  await journal(base, headers, who, "Appel créé", `Classe ${data.classeId} · ${data.date} · ${period}`, null, { sessionId: rows[0].id });
  return { ok: true, id: rows[0].id };
}

async function listSessions(base: string, headers: Record<string, string>, who: Actor, data: Row) {
  if (!roleVieAutorise(who.role, "list-sessions")) return [];
  if (!uuidVieValide(data.classeId)) throw new ErreurMetier("Choisissez une classe valide.");
  await verifyClass(base, headers, who, data.classeId);
  const sessions = await readRows<Session>(base, headers, "sessions_appel", {
    select: "id,classe_id,date_appel,periode", etablissement_id: `eq.${who.schoolId}`,
    classe_id: `eq.${data.classeId}`, order: "date_appel.desc", limit: "30",
  });
  if (!sessions.length) return [];
  const presences = await readAll<{ session_id: string; statut: string }>(base, headers, "presences", {
    select: "session_id,statut", etablissement_id: `eq.${who.schoolId}`,
    session_id: inFilter(sessions.map((s) => s.id)),
  });
  const bySession = new Map<string, Array<{ statut: string }>>();
  for (const item of presences) bySession.set(item.session_id, [...(bySession.get(item.session_id) ?? []), { statut: item.statut }]);
  return sessions.map((s) => sessionOutput(s, bySession.get(s.id) ?? []));
}

async function readSession(base: string, headers: Record<string, string>, who: Actor, data: Row) {
  if (!roleVieAutorise(who.role, "read-session")) throw new ErreurMetier("Vous ne pouvez pas consulter cet appel.");
  if (!uuidVieValide(data.sessionId)) throw new ErreurMetier("Appel introuvable.");
  const sessions = await readRows<Session>(base, headers, "sessions_appel", {
    select: "id,classe_id,date_appel,periode", id: `eq.${data.sessionId}`,
    etablissement_id: `eq.${who.schoolId}`, limit: "1",
  });
  const session = sessions[0];
  if (!session) return null;
  await verifyClass(base, headers, who, session.classe_id);
  const [students, marks] = await Promise.all([
    readAll<{ id: string; nom: string; postnom: string; prenom: string; matricule: string }>(base, headers, "students", {
      select: "id,nom,postnom,prenom,matricule", etablissement_id: `eq.${who.schoolId}`,
      classe_id: `eq.${session.classe_id}`, archive: "eq.false", order: "nom.asc,prenom.asc",
    }),
    readAll<Presence>(base, headers, "presences", {
      select: "student_id,statut,heure_retard,motif", etablissement_id: `eq.${who.schoolId}`,
      session_id: `eq.${session.id}`,
    }),
  ]);
  const byStudent = new Map(marks.map((x) => [x.student_id, x]));
  const studentsOut = students.map((student) => {
    const mark = byStudent.get(student.id);
    return {
      eleveId: student.id,
      nom: [student.nom, student.postnom, student.prenom].filter(Boolean).join(" "),
      matricule: student.matricule,
      statut: mark?.statut ?? null,
      heureRetard: mark?.heure_retard ?? null,
      motif: mark?.motif ?? "",
    };
  });
  return { session: sessionOutput(session, marks), eleves: studentsOut };
}

async function savePresences(base: string, headers: Record<string, string>, who: Actor, data: Row) {
  if (!roleVieAutorise(who.role, "save-presences")) throw new ErreurMetier("Vous ne pouvez pas enregistrer l'appel.");
  if (!uuidVieValide(data.sessionId) || !plagePresencesValide(data.presences)) throw new ErreurMetier("Vérifiez les lignes de présence.");
  const sessions = await readRows<Session>(base, headers, "sessions_appel", {
    select: "id,classe_id,date_appel,periode", id: `eq.${data.sessionId}`,
    etablissement_id: `eq.${who.schoolId}`, limit: "1",
  });
  const session = sessions[0];
  if (!session) throw new ErreurMetier("Cet appel n'existe pas.");
  await verifyClass(base, headers, who, session.classe_id);
  const input = data.presences as Array<{
    eleveId: string; statut: "P" | "R" | "J" | "A" | null; heureRetard: string | null; motif: string;
  }>;
  const ids = input.map((row) => row.eleveId);
  const students = ids.length ? await readAll<{ id: string }>(base, headers, "students", {
    select: "id", etablissement_id: `eq.${who.schoolId}`, classe_id: `eq.${session.classe_id}`,
    archive: "eq.false", id: inFilter(ids),
  }) : [];
  if (students.length !== ids.length) throw new ErreurMetier("Un élève ne fait pas partie de cette classe active.");
  if (!input.length) return { nombre: 0, efface: 0 };
  const previous = await readRows<Array<{ student_id: string; statut: string; heure_retard: string | null; motif: string }>>(base, headers, "presences", {
    select: "student_id,statut,heure_retard,motif", etablissement_id: `eq.${who.schoolId}`,
    session_id: `eq.${session.id}`, student_id: inFilter(ids),
  });
  const before = new Map(previous.map((row) => [row.student_id, {
    statut: row.statut, heureRetard: row.heure_retard, motif: row.motif,
  }]));
  const writes = input.filter((row) => row.statut !== null).map((row) => ({
    etablissement_id: who.schoolId, session_id: session.id, student_id: row.eleveId,
    statut: row.statut, heure_retard: row.statut === "R" ? row.heureRetard : null,
    motif: row.statut === "R" ? row.motif : "", auteur_id: who.userId,
  }));
  const deletes = input.filter((row) => row.statut === null).map((row) => row.eleveId);
  if (writes.length) {
    await writeRows(base, headers, "presences", "POST", { on_conflict: "session_id,student_id" }, writes,
      "resolution=merge-duplicates,return=minimal");
  }
  if (deletes.length) await writeRows(base, headers, "presences", "DELETE", {
    etablissement_id: `eq.${who.schoolId}`, session_id: `eq.${session.id}`, student_id: inFilter(deletes),
  });
  const oldValues = Object.fromEntries(input.map((row) => [row.eleveId, before.get(row.eleveId) ?? null]));
  const newValues = Object.fromEntries(input.map((row) => [row.eleveId, {
    statut: row.statut, heureRetard: row.statut === "R" ? row.heureRetard : null, motif: row.statut === "R" ? row.motif : "",
  }]));
  await journal(base, headers, who, "Appel enregistré", `${session.date_appel} · ${session.periode}`,
    { sessionId: session.id, presences: oldValues }, { sessionId: session.id, presences: newValues });
  return { nombre: writes.length, efface: deletes.length };
}

async function studentHistory(base: string, headers: Record<string, string>, who: Actor, data: Row) {
  if (!roleVieAutorise(who.role, "student-history")) return [];
  if (!uuidVieValide(data.eleveId)) throw new ErreurMetier("Élève introuvable.");
  const students = await readRows<{ id: string; classe_id: string | null }>(base, headers, "students", {
    select: "id,classe_id", id: `eq.${data.eleveId}`, etablissement_id: `eq.${who.schoolId}`, limit: "1",
  });
  const student = students[0];
  if (!student) return [];
  if (who.role === "prof") {
    if (!student.classe_id) return [];
    await verifyClass(base, headers, who, student.classe_id);
  }
  const sessions = student.classe_id ? await readRows<{ id: string; date_appel: string; periode: string }>(base, headers, "sessions_appel", {
    select: "id,date_appel,periode", etablissement_id: `eq.${who.schoolId}`,
    classe_id: `eq.${student.classe_id}`, order: "date_appel.desc", limit: "60",
  }) : [];
  if (!sessions.length) return [];
  const marks = await readAll<{ session_id: string; statut: string; heure_retard: string | null; motif: string }>(base, headers, "presences", {
    select: "session_id,statut,heure_retard,motif", etablissement_id: `eq.${who.schoolId}`,
    student_id: `eq.${student.id}`, session_id: inFilter(sessions.map((s) => s.id)),
  });
  const bySession = new Map(marks.map((row) => [row.session_id, row]));
  return sessions.flatMap((session) => {
    const mark = bySession.get(session.id);
    return mark ? [{ date: session.date_appel, periode: session.periode, statut: mark.statut,
      heureRetard: mark.heure_retard, motif: mark.motif }] : [];
  });
}

async function parentPublished(base: string, headers: Record<string, string>, who: Actor) {
  if (who.role !== "parent") return [];
  const links = await readAll<{ student_id: string }>(base, headers, "student_parents", {
    select: "student_id", etablissement_id: `eq.${who.schoolId}`, parent_user_id: `eq.${who.userId}`,
  });
  const ids = [...new Set(links.map((row) => row.student_id))];
  if (!ids.length) return [];
  const students = await readAll<{
    id: string; nom: string; postnom: string; prenom: string; matricule: string; classe_id: string | null;
  }>(base, headers, "students", {
    select: "id,nom,postnom,prenom,matricule,classe_id", etablissement_id: `eq.${who.schoolId}`,
    id: inFilter(ids), archive: "eq.false", order: "nom.asc,prenom.asc",
  });
  const byClass = new Map<string, typeof students>();
  for (const student of students) if (student.classe_id) {
    byClass.set(student.classe_id, [...(byClass.get(student.classe_id) ?? []), student]);
  }
  const result = new Map<string, Row>();
  for (const [classId, children] of byClass) {
    const [roster, sessions] = await Promise.all([
      readAll<{ id: string }>(base, headers, "students", {
        select: "id", etablissement_id: `eq.${who.schoolId}`, classe_id: `eq.${classId}`, archive: "eq.false",
      }),
      readAll<Session>(base, headers, "sessions_appel", {
        select: "id,classe_id,date_appel,periode", etablissement_id: `eq.${who.schoolId}`,
        classe_id: `eq.${classId}`, order: "date_appel.desc", limit: "60",
      }),
    ]);
    const rosterIds = roster.map((row) => row.id);
    if (!rosterIds.length || !sessions.length) continue;
    const marks = await readAll<{ session_id: string; student_id: string; statut: string }>(base, headers, "presences", {
      select: "session_id,student_id,statut", etablissement_id: `eq.${who.schoolId}`,
      session_id: inFilter(sessions.map((session) => session.id)),
    });
    const bySession = new Map<string, Map<string, string>>();
    for (const mark of marks) {
      const map = bySession.get(mark.session_id) ?? new Map<string, string>();
      map.set(mark.student_id, mark.statut);
      bySession.set(mark.session_id, map);
    }
    for (const child of children) {
      const lines = sessions.flatMap((session) => {
        const map = bySession.get(session.id);
        if (!map || !tousAppelRenseignes(rosterIds, map)) return [];
        const status = map.get(child.id);
        return status && (STATUTS as readonly string[]).includes(status)
          ? [{ date: session.date_appel, periode: session.periode, statut: status }]
          : [];
      });
      result.set(child.id, {
        eleveId: child.id,
        nom: [child.nom, child.postnom, child.prenom].filter(Boolean).join(" "),
        matricule: child.matricule,
        lignes: lines,
      });
    }
  }
  return students.map((child) => result.get(child.id) ?? {
    eleveId: child.id, nom: [child.nom, child.postnom, child.prenom].filter(Boolean).join(" "),
    matricule: child.matricule, lignes: [],
  });
}

async function listIncidents(base: string, headers: Record<string, string>, who: Actor) {
  if (!roleVieAutorise(who.role, "list-incidents")) return [];
  const params: Record<string, string> = {
    select: "id,student_id,date_incident,type,motif,statut,auteur_id,valide_par",
    etablissement_id: `eq.${who.schoolId}`, order: "date_incident.desc", limit: "100",
  };
  if (who.role === "prof") {
    const assignments = await readAll<{ classe_id: string }>(base, headers, "matieres", {
      select: "classe_id", etablissement_id: `eq.${who.schoolId}`, professeur_id: `eq.${who.userId}`,
    });
    const classIds = [...new Set(assignments.map((x) => x.classe_id))];
    if (!classIds.length) return [];
    const students = await readAll<{ id: string }>(base, headers, "students", {
      select: "id", etablissement_id: `eq.${who.schoolId}`, classe_id: inFilter(classIds),
    });
    const studentIds = students.map((x) => x.id);
    if (!studentIds.length) return [];
    params.student_id = inFilter(studentIds);
  }
  return await readRows(base, headers, "incidents", params);
}

async function createIncident(base: string, headers: Record<string, string>, who: Actor, data: Row) {
  if (!roleVieAutorise(who.role, "create-incident")) throw new ErreurMetier("Vous ne pouvez pas signaler un incident.");
  if (!uuidVieValide(data.eleveId) || !dateISOValide(data.date) ||
      !(TYPES_INCIDENT as readonly unknown[]).includes(data.type) ||
      typeof data.motif !== "string" || data.motif.trim().length < 3 || data.motif.trim().length > 1000) {
    throw new ErreurMetier("Vérifiez les informations de l'incident.");
  }
  const students = await readRows<{ id: string; classe_id: string | null }>(base, headers, "students", {
    select: "id,classe_id", id: `eq.${data.eleveId}`, etablissement_id: `eq.${who.schoolId}`,
    archive: "eq.false", limit: "1",
  });
  const student = students[0];
  if (!student) throw new ErreurMetier("Élève introuvable.");
  if (who.role === "prof") {
    if (!student.classe_id) throw new ErreurMetier("L'élève n'est pas rattaché à une classe.");
    await verifyClass(base, headers, who, student.classe_id);
  }
  const rows = await writeRows<{ id: string }>(base, headers, "incidents", "POST", {}, {
    etablissement_id: who.schoolId, student_id: student.id, date_incident: data.date,
    type: data.type, motif: data.motif.trim(), auteur_id: who.userId, statut: "a_valider",
  });
  if (!rows[0]) throw new Error("incident_insert_no_row");
  await journal(base, headers, who, "Incident signalé", `${String(data.type)} · ${student.id}`, null,
    { incidentId: rows[0].id, statut: "a_valider" });
  return { id: rows[0].id };
}

async function treatIncident(base: string, headers: Record<string, string>, who: Actor, data: Row) {
  if (!roleVieAutorise(who.role, "treat-incident")) throw new ErreurMetier("Seul le Préfet ou le Directeur de discipline peut valider un incident.");
  if (!uuidVieValide(data.incidentId) || !["valide", "rejete"].includes(String(data.decision))) {
    throw new ErreurMetier("Décision d'incident invalide.");
  }
  const incidents = await readRows<{ id: string; statut: string; student_id: string }>(base, headers, "incidents", {
    select: "id,statut,student_id", id: `eq.${data.incidentId}`, etablissement_id: `eq.${who.schoolId}`, limit: "1",
  });
  const incident = incidents[0];
  if (!incident) throw new ErreurMetier("Incident introuvable.");
  if (incident.statut !== "a_valider") throw new ErreurMetier("Cet incident a déjà été traité.");
  const updated = await writeRows<{ id: string }>(base, headers, "incidents", "PATCH", {
    id: `eq.${incident.id}`, etablissement_id: `eq.${who.schoolId}`, statut: "eq.a_valider", select: "id",
  }, { statut: data.decision, valide_par: who.userId, valide_le: new Date().toISOString() });
  if (!updated.length) throw new ErreurMetier("Cet incident vient d'être traité. Actualisez la liste.");
  await journal(base, headers, who, data.decision === "valide" ? "Incident validé" : "Incident rejeté",
    incident.student_id, { statut: incident.statut }, { statut: data.decision, incidentId: incident.id });
  return {};
}

async function addSanction(base: string, headers: Record<string, string>, who: Actor, data: Row) {
  if (!roleVieAutorise(who.role, "add-sanction")) throw new ErreurMetier("Seul le Préfet ou le Directeur de discipline peut créer une sanction.");
  if (!uuidVieValide(data.incidentId) || !(TYPES_SANCTION as readonly unknown[]).includes(data.type) ||
      !dateISOValide(data.date) || typeof data.motif !== "string" || data.motif.trim().length > 1000) {
    throw new ErreurMetier("Vérifiez les informations de la sanction.");
  }
  const incidents = await readRows<{ id: string; student_id: string; statut: string }>(base, headers, "incidents", {
    select: "id,student_id,statut", id: `eq.${data.incidentId}`,
    etablissement_id: `eq.${who.schoolId}`, limit: "1",
  });
  const incident = incidents[0];
  if (!incident || incident.statut !== "valide") throw new ErreurMetier("Une sanction ne peut suivre qu'un incident validé.");
  const rows = await writeRows<{ id: string }>(base, headers, "sanctions", "POST", {}, {
    etablissement_id: who.schoolId, incident_id: incident.id, student_id: incident.student_id,
    type: data.type, date_sanction: data.date, motif: data.motif.trim(), auteur_id: who.userId,
  });
  if (!rows[0]) throw new Error("sanction_insert_no_row");
  await journal(base, headers, who, "Sanction créée", incident.student_id, null,
    { sanctionId: rows[0].id, incidentId: incident.id, type: data.type });
  return { id: rows[0].id };
}

async function listSanctions(base: string, headers: Record<string, string>, who: Actor) {
  if (!roleVieAutorise(who.role, "list-sanctions")) return [];
  return await readRows(base, headers, "sanctions", {
    select: "id,incident_id,student_id,type,date_sanction,motif,created_at",
    etablissement_id: `eq.${who.schoolId}`, order: "date_sanction.desc", limit: "100",
  });
}

async function createJustification(base: string, headers: Record<string, string>, who: Actor, data: Row) {
  if (who.role !== "parent") throw new ErreurMetier("Seul le parent peut soumettre un justificatif.");
  if (!uuidVieValide(data.eleveId) || !dateISOValide(data.dateAbsence) ||
      typeof data.texte !== "string" || data.texte.trim().length < 3 || data.texte.trim().length > 1000) {
    throw new ErreurMetier("Vérifiez le justificatif.");
  }
  const links = await readRows<{ student_id: string }>(base, headers, "student_parents", {
    select: "student_id", etablissement_id: `eq.${who.schoolId}`,
    parent_user_id: `eq.${who.userId}`, student_id: `eq.${data.eleveId}`, limit: "1",
  });
  if (!links.length) throw new ErreurMetier("Cet élève n'est pas rattaché à votre compte parent.");
  const rows = await writeRows<{ id: string }>(base, headers, "justificatifs", "POST", {}, {
    etablissement_id: who.schoolId, student_id: data.eleveId, parent_user_id: who.userId,
    date_absence: data.dateAbsence, texte: data.texte.trim(),
  });
  if (!rows[0]) throw new Error("justification_insert_no_row");
  await journal(base, headers, who, "Justificatif soumis", `${String(data.eleveId)} · ${String(data.dateAbsence)}`, null,
    { justificatifId: rows[0].id });
  return { id: rows[0].id };
}

async function listJustifications(base: string, headers: Record<string, string>, who: Actor) {
  if (!roleVieAutorise(who.role, "list-justifications")) return [];
  const params: Record<string, string> = {
    select: "id,student_id,parent_user_id,date_absence,texte,statut,reponse,created_at",
    etablissement_id: `eq.${who.schoolId}`, order: "created_at.desc", limit: "100",
  };
  if (who.role === "parent") params.parent_user_id = `eq.${who.userId}`;
  const rows = await readRows<Row>(base, headers, "justificatifs", params);
  return who.role === "parent" ? rows.map((row) => ({ ...row, reponse: "" })) : rows;
}

async function treatJustification(base: string, headers: Record<string, string>, who: Actor, data: Row) {
  if (!roleVieAutorise(who.role, "treat-justification")) throw new ErreurMetier("Seul le Préfet ou le Surveillant peut traiter un justificatif.");
  if (!uuidVieValide(data.justificatifId) || !["valide", "rejete"].includes(String(data.decision)) ||
      typeof data.reponse !== "string" || data.reponse.trim().length > 500) {
    throw new ErreurMetier("Vérifiez la décision et la réponse.");
  }
  const rows = await readRows<{
    id: string; statut: string; student_id: string; date_absence: string;
  }>(base, headers, "justificatifs", {
    select: "id,statut,student_id,date_absence", id: `eq.${data.justificatifId}`,
    etablissement_id: `eq.${who.schoolId}`, limit: "1",
  });
  const justification = rows[0];
  if (!justification) throw new ErreurMetier("Justificatif introuvable.");
  if (justification.statut !== "a_traiter") throw new ErreurMetier("Ce justificatif a déjà été traité.");

  let sessionId: string | null = null;
  let previousPresence: { statut: string; heure_retard: string | null; motif: string; auteur_id: string | null } | null = null;
  if (data.decision === "valide") {
    const students = await readRows<{ classe_id: string | null }>(base, headers, "students", {
      select: "classe_id", id: `eq.${justification.student_id}`,
      etablissement_id: `eq.${who.schoolId}`, limit: "1",
    });
    const classId = students[0]?.classe_id;
    if (classId) {
      const sessions = await readRows<Session>(base, headers, "sessions_appel", {
        select: "id,classe_id,date_appel,periode", etablissement_id: `eq.${who.schoolId}`,
        classe_id: `eq.${classId}`, date_appel: `eq.${justification.date_absence}`,
        order: "created_at.desc", limit: "1",
      });
      const session = sessions[0];
      if (session) {
        sessionId = session.id;
        const found = await readRows<{
          statut: string; heure_retard: string | null; motif: string; auteur_id: string | null;
        }>(base, headers, "presences", {
          select: "statut,heure_retard,motif,auteur_id", etablissement_id: `eq.${who.schoolId}`,
          session_id: `eq.${session.id}`, student_id: `eq.${justification.student_id}`, limit: "1",
        });
        previousPresence = found[0] ?? null;
        await writeRows(base, headers, "presences", "POST", {
          on_conflict: "session_id,student_id",
        }, {
          etablissement_id: who.schoolId, session_id: session.id, student_id: justification.student_id,
          statut: "J", heure_retard: null, motif: "", auteur_id: who.userId,
        }, "resolution=merge-duplicates,return=minimal");
      }
    }
  }

  let updated: Array<{ id: string }> = [];
  try {
    updated = await writeRows<{ id: string }>(base, headers, "justificatifs", "PATCH", {
      id: `eq.${justification.id}`, etablissement_id: `eq.${who.schoolId}`,
      statut: "eq.a_traiter", select: "id",
    }, {
      statut: data.decision,
      reponse: data.reponse.trim(),
      traite_par: who.userId,
      traite_le: new Date().toISOString(),
    });
  } catch (error) {
    if (sessionId) {
      if (previousPresence) {
        await writeRows(base, headers, "presences", "PATCH", {
          etablissement_id: `eq.${who.schoolId}`, session_id: `eq.${sessionId}`,
          student_id: `eq.${justification.student_id}`,
        }, previousPresence).catch(() => {});
      } else {
        await writeRows(base, headers, "presences", "DELETE", {
          etablissement_id: `eq.${who.schoolId}`, session_id: `eq.${sessionId}`,
          student_id: `eq.${justification.student_id}`,
        }).catch(() => {});
      }
    }
    throw error;
  }
  if (!updated.length) {
    if (sessionId) {
      if (previousPresence) {
        await writeRows(base, headers, "presences", "PATCH", {
          etablissement_id: `eq.${who.schoolId}`, session_id: `eq.${sessionId}`,
          student_id: `eq.${justification.student_id}`,
        }, previousPresence).catch(() => {});
      } else {
        await writeRows(base, headers, "presences", "DELETE", {
          etablissement_id: `eq.${who.schoolId}`, session_id: `eq.${sessionId}`,
          student_id: `eq.${justification.student_id}`,
        }).catch(() => {});
      }
    }
    throw new ErreurMetier("Ce justificatif vient d'être traité par une autre personne. Actualisez la liste.");
  }
  await journal(base, headers, who,
    data.decision === "valide" ? "Justificatif validé" : "Justificatif rejeté",
    `${justification.student_id} · ${justification.date_absence}`,
    { statut: justification.statut }, { statut: data.decision, reponse: data.reponse.trim() });
  return {};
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
  const authorization = request.headers.get("authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply({ ok: false, erreur: "unauthorized" }, 401, origin);
  const cfg = config();
  if (!cfg) return reply({ ok: false, erreur: "server_configuration_error" }, 500, origin);
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 40_000) return reply({ ok: false, erreur: "request_too_large" }, 413, origin);
    let payload: unknown;
    try { payload = JSON.parse(raw); } catch { return reply({ ok: false, erreur: "invalid_request" }, 400, origin); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return reply({ ok: false, erreur: "invalid_request" }, 400, origin);
    const body = payload as Row;
    const action = typeof body.action === "string" ? body.action : "";
    const validActions = [
      "create-session", "list-sessions", "read-session", "save-presences", "student-history",
      "parent-published", "list-incidents", "create-incident", "treat-incident", "add-sanction",
      "list-sanctions", "create-justification", "list-justifications", "treat-justification",
    ];
    if (!validActions.includes(action)) return reply({ ok: false, erreur: "unknown_action" }, 400, origin);
    const who = await actor(cfg.base, cfg.publishable, cfg.headers, token);
    if (!roleVieAutorise(who.role, action)) {
      return reply({ ok: false, erreur: "Votre rôle ne donne pas accès à cette opération." }, 403, origin);
    }
    const data = body.data && typeof body.data === "object" && !Array.isArray(body.data) ? body.data as Row : {};
    let result: unknown;
    switch (action) {
      case "create-session": result = await createSession(cfg.base, cfg.headers, who, data); break;
      case "list-sessions": result = await listSessions(cfg.base, cfg.headers, who, data); break;
      case "read-session": result = await readSession(cfg.base, cfg.headers, who, data); break;
      case "save-presences": result = await savePresences(cfg.base, cfg.headers, who, data); break;
      case "student-history": result = await studentHistory(cfg.base, cfg.headers, who, data); break;
      case "parent-published": result = await parentPublished(cfg.base, cfg.headers, who); break;
      case "list-incidents": result = await listIncidents(cfg.base, cfg.headers, who); break;
      case "create-incident": result = await createIncident(cfg.base, cfg.headers, who, data); break;
      case "treat-incident": result = await treatIncident(cfg.base, cfg.headers, who, data); break;
      case "add-sanction": result = await addSanction(cfg.base, cfg.headers, who, data); break;
      case "list-sanctions": result = await listSanctions(cfg.base, cfg.headers, who); break;
      case "create-justification": result = await createJustification(cfg.base, cfg.headers, who, data); break;
      case "list-justifications": result = await listJustifications(cfg.base, cfg.headers, who); break;
      case "treat-justification": result = await treatJustification(cfg.base, cfg.headers, who, data); break;
      default: return reply({ ok: false, erreur: "unknown_action" }, 400, origin);
    }
    return reply({ ok: true, data: result }, 200, origin);
  } catch (error) {
    if (error instanceof ErreurMetier) return reply({ ok: false, erreur: error.message }, 200, origin);
    console.error("VIE_SCOLAIRE_EDGE_ERROR", error instanceof Error ? error.message : "unknown");
    return reply({ ok: false, erreur: "Une erreur est survenue. Réessayez." }, 503, origin);
  }
});
