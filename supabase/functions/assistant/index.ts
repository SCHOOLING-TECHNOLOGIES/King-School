import { originePermise, originesAutorisees } from "../_shared/inscriptions.ts";
import {
  ASSISTANT_SUJETS,
  correspond,
  reconnaitreSujet,
  reponseRegle,
  sujetAutorise,
  sujetsDe,
  termesRecherche,
  type ReponseAssistant,
  type SujetAssistant,
} from "../_shared/assistant.ts";

type Row = Record<string, unknown>;
type Actor = { userId: string; role: string; schoolId: string };

class ErreurMetier extends Error {}

const MAX_LINES = 8;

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

function configuration(): { base: string; publishable: string; headers: Record<string, string> } | null {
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
  parameters: Record<string, string>,
): Promise<T[]> {
  const url = api(base, table);
  for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, value);
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`database_read_failed:${table}`);
  return await response.json() as T[];
}

async function readAll<T>(
  base: string,
  headers: Record<string, string>,
  table: string,
  parameters: Record<string, string>,
): Promise<T[]> {
  const values: T[] = [];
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
    values.push(...page);
    if (page.length < pageSize) return values;
  }
  throw new Error(`result_set_too_large:${table}`);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function inFilter(ids: string[]): string {
  if (!ids.length || !ids.every(isUuid)) throw new Error("invalid_in_filter");
  return `in.(${ids.join(",")})`;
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

async function verifierActeur(
  base: string,
  publishable: string,
  headers: Record<string, string>,
  token: string,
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
  const currentRole = roles[0];
  if (!profile || profile.actif !== true || !currentRole || !isUuid(currentRole.etablissement_id)) {
    throw new ErreurMetier("Votre compte n'est pas configuré ou n'est plus actif.");
  }
  if (!sujetAutorise(currentRole.role, "aide")) {
    throw new ErreurMetier("Kin Assistant n'est pas disponible pour votre profil.");
  }
  const schools = await readRows<{ actif: boolean }>(base, headers, "etablissements", {
    select: "actif",
    id: `eq.${currentRole.etablissement_id}`,
    limit: "1",
  });
  if (schools[0]?.actif !== true) throw new ErreurMetier("Votre établissement n'est plus actif.");
  return { userId, role: currentRole.role, schoolId: currentRole.etablissement_id };
}

interface Eleve {
  id: string;
  nom: string;
  postnom: string;
  prenom: string;
  matricule: string;
  classe_id: string | null;
}

const nomComplet = (student: Eleve) =>
  [student.nom, student.postnom, student.prenom].filter(Boolean).join(" ");

const aujourdhui = () =>
  new Intl.DateTimeFormat("fr-CA", { timeZone: "Africa/Kinshasa" }).format(new Date());

const jour = (value: string) =>
  new Date(`${value.slice(0, 10)}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" });

function pluriel(count: number, word: string): string {
  return `${count} ${count > 1 ? word.split(" ").map((part) => `${part}s`).join(" ") : word}`;
}

async function perimetre(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
): Promise<{
  classes: Map<string, string>;
  eleves: Eleve[];
  parId: Map<string, Eleve>;
}> {
  let assignedClassIds: string[] | null = null;
  if (actor.role === "prof") {
    const assignments = await readAll<{ classe_id: string }>(base, headers, "matieres", {
      select: "classe_id",
      etablissement_id: `eq.${actor.schoolId}`,
      professeur_id: `eq.${actor.userId}`,
    });
    assignedClassIds = [...new Set(assignments.map((row) => row.classe_id).filter(isUuid))];
    if (!assignedClassIds.length) {
      return { classes: new Map(), eleves: [], parId: new Map() };
    }
  }
  const [classes, students] = await Promise.all([
    readAll<{ id: string; niveau: string; section: string }>(base, headers, "classes", {
      select: "id,niveau,section",
      etablissement_id: `eq.${actor.schoolId}`,
      archivee: "eq.false",
      ...(assignedClassIds ? { id: inFilter(assignedClassIds) } : {}),
      order: "niveau.asc,section.asc",
    }),
    readAll<Eleve>(base, headers, "students", {
      select: "id,nom,postnom,prenom,matricule,classe_id",
      etablissement_id: `eq.${actor.schoolId}`,
      archive: "eq.false",
      ...(assignedClassIds ? { classe_id: inFilter(assignedClassIds) } : {}),
      order: "nom.asc,prenom.asc",
    }),
  ]);
  const names = new Map(classes.map((row) => [row.id, `${row.niveau} ${row.section}`]));
  return {
    classes: names,
    eleves: students,
    parId: new Map(students.map((student) => [student.id, student])),
  };
}

function unavailableFeature(label: string): ReponseAssistant {
  return {
    texte: `Le module ${label} n'est pas encore provisionné dans cet environnement. Les autres fonctions de Kin Assistant restent disponibles.`,
  };
}

async function repondre(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  question: string,
): Promise<ReponseAssistant> {
  const subject = reconnaitreSujet(question);
  if (!subject) {
    return {
      texte: "Je n'ai pas compris cette question. Essayez par exemple :",
      lignes: sujetsDe(actor.role).slice(0, 4).map((key) => ASSISTANT_SUJETS[key].exemple),
    };
  }
  if (!sujetAutorise(actor.role, subject)) {
    return { texte: "Votre rôle ne donne pas accès à cette information." };
  }

  if (subject === "regles") return { texte: reponseRegle(question) };
  if (subject === "aide") {
    return {
      texte: "Je réponds à partir des données que votre rôle peut consulter. Par exemple :",
      lignes: sujetsDe(actor.role).filter((key) => key !== "aide").map((key) => ASSISTANT_SUJETS[key].exemple),
    };
  }
  if (subject === "convocations") return unavailableFeature("des convocations");
  if (subject === "horaire") return unavailableFeature("des horaires de cours");
  if (subject === "recettes") return unavailableFeature("des paiements et recettes");

  if (subject === "effectifs") {
    const p = await perimetre(base, headers, actor);
    return {
      texte: `${pluriel(p.eleves.length, "élève actif")} dans ${pluriel(p.classes.size, "classe active")}${actor.role === "prof" ? " où vous enseignez" : ""}.`,
      lignes: [...p.classes].slice(0, 20).map(([id, name]) =>
        `${name} : ${p.eleves.filter((student) => student.classe_id === id).length}`
      ),
      onglet: "eleves",
    };
  }

  if (subject === "eleve") {
    const terms = termesRecherche(question);
    if (!terms.length) return { texte: "Indiquez un nom ou un matricule, par exemple « Cherche l'élève Mbala »." };
    const p = await perimetre(base, headers, actor);
    const matches = p.eleves.filter((student) => correspond(terms, nomComplet(student), student.matricule));
    if (!matches.length) {
      return {
        texte: "Aucun élève actif ne correspond parmi ceux que votre rôle peut voir.",
        onglet: actor.role === "caisse" ? "soldes" : "eleves",
      };
    }
    return {
      texte: `${pluriel(matches.length, "élève trouvé")}${matches.length > MAX_LINES ? `, voici les ${MAX_LINES} premiers` : ""} :`,
      lignes: matches.slice(0, MAX_LINES).map((student) =>
        `${nomComplet(student)}, ${student.matricule}, ${(student.classe_id && p.classes.get(student.classe_id)) || "sans classe"}`
      ),
      onglet: actor.role === "caisse" ? "soldes" : "eleves",
    };
  }

  if (subject === "absences") {
    const p = await perimetre(base, headers, actor);
    const tab = actor.role === "prof" ? "appel" :
      ["dir", "direction", "disc"].includes(actor.role) ? "presences" : undefined;
    const sessions = await readAll<{ id: string; classe_id: string; periode: number }>(
      base, headers, "sessions_appel", {
        select: "id,classe_id,periode",
        etablissement_id: `eq.${actor.schoolId}`,
        date_appel: `eq.${aujourdhui()}`,
      },
    );
    const ownSessions = sessions.filter((session) => p.classes.has(session.classe_id));
    if (!ownSessions.length) {
      return { texte: "Aucun appel n'a encore été enregistré aujourd'hui.", ...(tab ? { onglet: tab } : {}) };
    }
    const presences = await readAll<{ student_id: string; statut: string }>(base, headers, "presences", {
      select: "student_id,statut",
      session_id: inFilter(ownSessions.map((session) => session.id)),
      statut: "in.(A,J,R)",
    });
    const labels: Record<string, string> = {
      A: "absent, non justifié",
      J: "absent, justifié",
      R: "en retard",
    };
    const lines = presences.flatMap((presence) => {
      const student = p.parId.get(presence.student_id);
      return student ? [`${nomComplet(student)} : ${labels[presence.statut] ?? "statut inconnu"}`] : [];
    });
    return {
      texte: `${pluriel(ownSessions.length, "appel")} aujourd'hui. ${lines.length
        ? `${lines.length === 1 ? "Un élève absent ou en retard" : `${lines.length} élèves absents ou en retard`} :`
        : "Aucune absence ni retard."}`,
      lignes: lines.slice(0, 20),
      ...(tab ? { onglet: tab } : {}),
    };
  }

  if (subject === "incidents") {
    const p = await perimetre(base, headers, actor);
    const incidents = await readRows<{
      student_id: string; date_incident: string; motif: string;
    }>(base, headers, "incidents", {
      select: "student_id,date_incident,motif",
      etablissement_id: `eq.${actor.schoolId}`,
      statut: "eq.a_valider",
      order: "date_incident.desc",
      limit: "200",
    });
    const visible = incidents.filter((incident) => p.parId.has(incident.student_id));
    return {
      texte: visible.length
        ? `${pluriel(visible.length, "incident")} en attente de validation :`
        : "Aucun incident n'attend de validation.",
      lignes: visible.slice(0, MAX_LINES).map((incident) =>
        `${nomComplet(p.parId.get(incident.student_id)! )}, ${jour(incident.date_incident)} : ${incident.motif}`
      ),
      onglet: actor.role === "prof" ? "vie-scolaire" : actor.role === "surv" ? "discipline" : "rapports",
    };
  }

  if (subject === "justificatifs") {
    const p = await perimetre(base, headers, actor);
    const rows = await readRows<{ student_id: string; date_absence: string }>(base, headers, "justificatifs", {
      select: "student_id,date_absence",
      etablissement_id: `eq.${actor.schoolId}`,
      statut: "eq.a_traiter",
      order: "date_absence.desc",
      limit: "200",
    });
    const visible = rows.filter((item) => p.parId.has(item.student_id));
    return {
      texte: visible.length
        ? `${pluriel(visible.length, "justificatif")} à traiter :`
        : "Aucun justificatif à traiter.",
      lignes: visible.slice(0, MAX_LINES).map((item) =>
        `${nomComplet(p.parId.get(item.student_id)!)}, absence du ${jour(item.date_absence)}`
      ),
      onglet: "justificatifs",
    };
  }

  if (subject === "evaluations") {
    const p = await perimetre(base, headers, actor);
    const prof = actor.role === "prof";
    const matieres = await readRows<{ id: string; nom: string }>(base, headers, "matieres", {
      select: "id,nom",
      etablissement_id: `eq.${actor.schoolId}`,
      ...(prof ? { professeur_id: `eq.${actor.userId}` } : {}),
    });
    const names = new Map(matieres.map((row) => [row.id, row.nom]));
    const evaluations = await readRows<{
      titre: string; classe_id: string; matiere_id: string; statut: string;
    }>(base, headers, "evaluations", {
      select: "titre,classe_id,matiere_id,statut",
      etablissement_id: `eq.${actor.schoolId}`,
      statut: prof ? "in.(saisie,a_corriger)" : "eq.a_valider",
      order: "date_evaluation.asc",
      limit: "300",
    });
    const visible = evaluations.filter((evaluation) =>
      names.has(evaluation.matiere_id) && p.classes.has(evaluation.classe_id)
    );
    const state = prof ? "à compléter ou à corriger" : "à valider";
    return {
      texte: visible.length
        ? `${pluriel(visible.length, "évaluation")} ${state} :`
        : `Aucune évaluation ${state}.`,
      lignes: visible.slice(0, MAX_LINES).map((evaluation) =>
        `${p.classes.get(evaluation.classe_id)}, ${names.get(evaluation.matiere_id)} : ${evaluation.titre}${evaluation.statut === "a_corriger" ? " (à corriger)" : ""}`
      ),
      onglet: prof ? "evaluations" : "resultats",
    };
  }

  return { texte: "Je n'ai pas pu préparer cette réponse. Réessayez." };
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
    if (new TextEncoder().encode(raw).byteLength > 4096) return reply({ ok: false, erreur: "request_too_large" }, 413, origin);
    let payload: unknown;
    try { payload = JSON.parse(raw); } catch { return reply({ ok: false, erreur: "invalid_request" }, 400, origin); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return reply({ ok: false, erreur: "invalid_request" }, 400, origin);
    const body = payload as Row;
    const question = typeof body.question === "string" ? body.question.trim() : "";
    if (question.length < 2 || question.length > 300) return reply({ ok: false, erreur: "Écrivez une question de 2 à 300 caractères." }, 400, origin);
    const actor = await verifierActeur(config.base, config.publishable, config.headers, token);
    const reponse = await repondre(config.base, config.headers, actor, question);
    return reply({ ok: true, reponse }, 200, origin);
  } catch (error) {
    if (error instanceof ErreurMetier) return reply({ ok: false, erreur: error.message }, 200, origin);
    console.error("ASSISTANT_EDGE_ERROR", error instanceof Error ? error.message : "unknown");
    return reply({ ok: false, erreur: "La réponse n'a pas pu être préparée. Réessayez." }, 503, origin);
  }
});
