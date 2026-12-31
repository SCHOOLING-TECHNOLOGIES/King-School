import {
  APPRECIATIONS,
  calculerBulletins,
  colonnesDe,
  DECISIONS,
  DOMAINES,
  type Appreciations,
  type Colonne,
  type Decision,
  type MatiereRdc,
  type ResultatRdc,
  actionResultatsAutorisee,
  colonnesResultatsPourNiveau,
  datesPeriodeValides,
  moyennePondereeResultats,
  notesResultatsValides,
  uuidResultatsValide,
} from "../_shared/resultats-admin.ts";
import {
  calculerBulletinAnnuelPublic,
  calculerBulletinPeriodePublic,
  type BulletinAnnuelPublic,
  type BulletinPeriodePublic,
  type EleveResultat,
  type EvaluationResultat,
  type MatiereResultat,
  type NoteResultat,
} from "../_shared/resultats-public.ts";
import { originePermise, originesAutorisees } from "../_shared/inscriptions.ts";
import { bulletinsPdf, type EcoleBulletin, type EleveBulletin } from "../_shared/bulletins-pdf.ts";

type Row = Record<string, unknown>;
type Action =
  | "list-periods" | "set-period-dates" | "list-classes" | "list-subjects"
  | "list-evaluations" | "create-evaluation" | "read-notes" | "save-notes"
  | "submit-evaluation" | "treat-evaluation" | "publish-term"
  | "read-quarter" | "read-annual" | "parent-published"
  | "read-bulletin-points" | "generate-bulletins" | "save-bulletin-followup"
  | "classify-evaluation" | "bulletin-settings";
type Actor = { id: string; name: string; role: string; schoolId: string };

class ErreurMetier extends Error {}

const TYPES_EVALUATION = ["interrogation", "devoir", "dictee", "composition", "travail_pratique", "autre"] as const;
const COLONNES_BULLETIN = ["P1","P2","P3","P4","P5","P6","EX1","EX2","EX3"] as const;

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

function config() {
  const base = Deno.env.get("SUPABASE_URL")?.replace(/\/+$/, "");
  const publishable = defaultKey("SUPABASE_PUBLISHABLE_KEYS") ??
    Deno.env.get("SUPABASE_ANON_KEY") ?? null;
  const secret = defaultKey("SUPABASE_SECRET_KEYS");
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const service = secret ?? legacy;
  if (!base || !publishable || !service) return null;
  const headers: Record<string, string> = { apikey: service };
  if (!secret && legacy) headers.authorization = `Bearer ${legacy}`;
  return { base, publishable, headers };
}

function url(base: string, path: string): URL {
  return new URL(`${base}/rest/v1/${path.replace(/^\/+/, "")}`);
}

async function json<T>(response: Response, code: string): Promise<T> {
  if (!response.ok) throw new Error(code);
  if (response.status === 204) return undefined as T;
  return await response.json() as T;
}

async function select<T>(
  base: string,
  headers: Record<string, string>,
  table: string,
  filters: Record<string, string>,
): Promise<T> {
  const target = url(base, table);
  for (const [key, value] of Object.entries(filters)) target.searchParams.set(key, value);
  const response = await fetch(target, { headers, signal: AbortSignal.timeout(12000) });
  return await json<T>(response, "database_read_failed");
}

async function selectAll<T>(
  base: string,
  headers: Record<string, string>,
  table: string,
  filters: Record<string, string>,
): Promise<T[]> {
  const output: T[] = [];
  const size = 1000;
  for (let offset = 0; offset < 100_000; offset += size) {
    const target = url(base, table);
    for (const [key, value] of Object.entries(filters)) target.searchParams.set(key, value);
    const response = await fetch(target, {
      headers: { ...headers, range: `${offset}-${offset + size - 1}` },
      signal: AbortSignal.timeout(12000),
    });
    const page = await json<T[]>(response, "database_read_failed");
    output.push(...page);
    if (page.length < size) return output;
  }
  throw new Error("database_result_too_large");
}

async function mutate<T>(
  base: string,
  headers: Record<string, string>,
  table: string,
  method: "POST" | "PATCH" | "DELETE",
  filters: Record<string, string>,
  body?: unknown,
  prefer = "return=representation",
): Promise<T> {
  const target = url(base, table);
  for (const [key, value] of Object.entries(filters)) target.searchParams.set(key, value);
  const response = await fetch(target, {
    method,
    headers: {
      ...headers,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      prefer,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000),
  });
  return await json<T>(response, "database_write_failed");
}

async function rpc<T>(
  base: string,
  headers: Record<string, string>,
  name: string,
  body: Record<string, unknown>,
): Promise<T> {
  const response = await fetch(url(base, `rpc/${name}`), {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  return await json<T>(response, "database_operation_failed");
}

async function authenticate(
  base: string,
  publishable: string,
  token: string,
): Promise<string> {
  const response = await fetch(`${base}/auth/v1/user`, {
    headers: { apikey: publishable, authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new ErreurMetier("Votre session a expiré. Reconnectez-vous.");
  const user = await response.json() as { id?: unknown };
  if (!uuidResultatsValide(user.id)) throw new ErreurMetier("Votre session n'est pas valide.");
  return user.id;
}

async function acteur(
  cfg: NonNullable<ReturnType<typeof config>>,
  token: string,
  action: Action,
): Promise<Actor> {
  const userId = await authenticate(cfg.base, cfg.publishable, token);
  const [profiles, roles] = await Promise.all([
    select<Array<{ nom: string; actif: boolean }>>(cfg.base, cfg.headers, "profiles", {
      select: "nom,actif", id: `eq.${userId}`, limit: "1",
    }),
    select<Array<{ role: string; etablissement_id: string | null }>>(cfg.base, cfg.headers, "user_roles", {
      select: "role,etablissement_id", user_id: `eq.${userId}`, limit: "1",
    }),
  ]);
  const profile = profiles[0], role = roles[0];
  if (!profile || !profile.actif || !role) {
    throw new ErreurMetier("Votre compte n'est pas configuré ou n'est plus actif.");
  }
  if (!actionResultatsAutorisee(role.role, action)) {
    throw new ErreurMetier("Action non autorisée pour votre profil.");
  }
  if (!uuidResultatsValide(role.etablissement_id)) {
    throw new ErreurMetier("Aucun établissement actif n'est associé à ce compte.");
  }
  const schools = await select<Array<{ actif: boolean }>>(cfg.base, cfg.headers, "etablissements", {
    select: "actif", id: `eq.${role.etablissement_id}`, limit: "1",
  });
  if (schools[0]?.actif !== true) throw new ErreurMetier("Votre établissement n'est plus actif.");
  return { id: userId, role: role.role, schoolId: role.etablissement_id, name: profile.nom };
}

async function journal(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  action: string,
  target: string,
  before: Record<string, unknown> = {},
  after: Record<string, unknown> = {},
): Promise<void> {
  await mutate(base, headers, "journal", "POST", {}, {
    etablissement_id: actor.schoolId,
    auteur_id: actor.id,
    auteur_nom: actor.name,
    action,
    cible: target,
    avant: before,
    apres: after,
  }, "return=minimal");
}

function asRow(body: unknown): Row {
  return body && typeof body === "object" && !Array.isArray(body) ? body as Row : {};
}

function requireUuid(value: unknown, message: string): string {
  if (!uuidResultatsValide(value)) throw new ErreurMetier(message);
  return value;
}

async function periodeCourante(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
): Promise<string> {
  const rows = await select<Array<{ annee_scolaire: string }>>(base, headers, "etablissements", {
    select: "annee_scolaire", id: `eq.${schoolId}`, limit: "1",
  });
  if (!rows[0]) throw new ErreurMetier("Établissement introuvable.");
  return rows[0].annee_scolaire;
}

async function verifierAffectation(
  base: string,
  headers: Record<string, string>,
  actor: Actor,
  classId: string,
  subjectId: string,
): Promise<void> {
  const rows = await select<Array<{ id: string }>>(base, headers, "matieres", {
    select: "id",
    id: `eq.${subjectId}`,
    classe_id: `eq.${classId}`,
    etablissement_id: `eq.${actor.schoolId}`,
    professeur_id: `eq.${actor.id}`,
    limit: "1",
  });
  if (!rows.length) throw new ErreurMetier("Vous n'êtes pas affecté à cette matière dans cette classe.");
}

async function fetchNotes(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  evaluations: EvaluationResultat[],
): Promise<NoteResultat[]> {
  const ids = evaluations.map((evaluation) => evaluation.id);
  const rows: NoteResultat[] = [];
  for (let offset = 0; offset < ids.length; offset += 80) {
    const batch = ids.slice(offset, offset + 80);
    if (!batch.length) continue;
    rows.push(...await selectAll<NoteResultat>(base, headers, "notes", {
      select: "evaluation_id,student_id,valeur",
      etablissement_id: `eq.${schoolId}`,
      evaluation_id: `in.(${batch.join(",")})`,
    }));
  }
  return rows;
}

async function calculerPeriode(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  classId: string,
  periodId: string,
): Promise<BulletinPeriodePublic | null> {
  const [periods, classes] = await Promise.all([
    select<Array<{ id: string; annee_scolaire: string; trimestre: number; publiee: boolean }>>(
      base, headers, "periodes_scolaires", {
        select: "id,annee_scolaire,trimestre,publiee",
        id: `eq.${periodId}`,
        etablissement_id: `eq.${schoolId}`,
        limit: "1",
      },
    ),
    select<Array<{ id: string; niveau: string }>>(base, headers, "classes", {
      select: "id,niveau",
      id: `eq.${classId}`,
      etablissement_id: `eq.${schoolId}`,
      archivee: "eq.false",
      limit: "1",
    }),
  ]);
  const period = periods[0], classroom = classes[0];
  if (!period || !classroom || ![1, 2, 3].includes(Number(period.trimestre))) return null;

  const [students, subjects, evaluations] = await Promise.all([
    selectAll<EleveResultat>(base, headers, "students", {
      select: "id,matricule,nom,postnom,prenom",
      etablissement_id: `eq.${schoolId}`,
      classe_id: `eq.${classId}`,
      archive: "eq.false",
      order: "nom.asc,prenom.asc",
    }),
    selectAll<MatiereResultat>(base, headers, "matieres", {
      select: "id,nom,coefficient",
      etablissement_id: `eq.${schoolId}`,
      classe_id: `eq.${classId}`,
      order: "nom.asc",
    }),
    selectAll<EvaluationResultat>(base, headers, "evaluations", {
      select: "id,matiere_id,bareme,statut",
      etablissement_id: `eq.${schoolId}`,
      classe_id: `eq.${classId}`,
      periode_id: `eq.${periodId}`,
    }),
  ]);
  const notes = await fetchNotes(base, headers, schoolId, evaluations);
  return calculerBulletinPeriodePublic({
    anneeScolaire: period.annee_scolaire,
    trimestre: Number(period.trimestre) as 1 | 2 | 3,
    publiee: period.publiee,
    eleves: students,
    matieres: subjects,
    evaluations,
    notes,
  });
}

async function listerClasses(
  cfg: NonNullable<ReturnType<typeof config>>,
  actor: Actor,
): Promise<unknown[]> {
  const subjects = actor.role === "prof"
    ? await selectAll<{ classe_id: string }>(cfg.base, cfg.headers, "matieres", {
      select: "classe_id",
      etablissement_id: `eq.${actor.schoolId}`,
      professeur_id: `eq.${actor.id}`,
    })
    : [];
  const allowedIds = actor.role === "prof" ? new Set(subjects.map((x) => x.classe_id)) : null;
  const [classes, students] = await Promise.all([
    selectAll<{ id: string; annee_scolaire: string; niveau: string; section: string; frais_usd: number; archivee: boolean }>(
      cfg.base, cfg.headers, "classes", {
        select: "id,annee_scolaire,niveau,section,frais_usd,archivee",
        etablissement_id: `eq.${actor.schoolId}`,
        order: "niveau.asc,section.asc",
      },
    ),
    selectAll<{ classe_id: string | null }>(cfg.base, cfg.headers, "students", {
      select: "classe_id",
      etablissement_id: `eq.${actor.schoolId}`,
      archive: "eq.false",
    }),
  ]);
  const counts = new Map<string, number>();
  for (const student of students) {
    if (student.classe_id) counts.set(student.classe_id, (counts.get(student.classe_id) ?? 0) + 1);
  }
  return classes.filter((c) => !allowedIds || allowedIds.has(c.id)).map((c) => ({
    id: c.id,
    anneeScolaire: c.annee_scolaire,
    niveau: c.niveau,
    section: c.section,
    fraisUsd: actor.role === "dir" ? Number(c.frais_usd) : 0,
    archivee: c.archivee,
    nombreEleves: counts.get(c.id) ?? 0,
  }));
}

async function listerMatieres(
  cfg: NonNullable<ReturnType<typeof config>>,
  actor: Actor,
  classId: string,
): Promise<unknown[]> {
  requireUuid(classId, "Choisissez une classe valide.");
  const classes = await select<Array<{ id: string }>>(cfg.base, cfg.headers, "classes", {
    select: "id", id: `eq.${classId}`, etablissement_id: `eq.${actor.schoolId}`, limit: "1",
  });
  if (!classes.length) return [];
  let rows = await selectAll<{
    id: string; nom: string; coefficient: number; professeur_id: string | null; domaine: string;
  }>(cfg.base, cfg.headers, "matieres", {
    select: "id,nom,coefficient,professeur_id,domaine",
    classe_id: `eq.${classId}`,
    etablissement_id: `eq.${actor.schoolId}`,
    order: "nom.asc",
  });
  if (actor.role === "prof") rows = rows.filter((row) => row.professeur_id === actor.id);
  const ids = [...new Set(rows.map((row) => row.professeur_id).filter(uuidResultatsValide))];
  const profiles = ids.length
    ? await selectAll<{ id: string; nom: string }>(cfg.base, cfg.headers, "profiles", {
      select: "id,nom",
      id: `in.(${ids.join(",")})`,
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

async function listerPeriodes(
  cfg: NonNullable<ReturnType<typeof config>>,
  actor: Actor,
): Promise<unknown[]> {
  const year = await periodeCourante(cfg.base, cfg.headers, actor.schoolId);
  const rows = await selectAll<{
    id: string; annee_scolaire: string; trimestre: number;
    date_debut: string | null; date_fin: string | null; publiee: boolean;
  }>(cfg.base, cfg.headers, "periodes_scolaires", {
    select: "id,annee_scolaire,trimestre,date_debut,date_fin,publiee",
    etablissement_id: `eq.${actor.schoolId}`,
    annee_scolaire: `eq.${year}`,
    order: "trimestre.asc",
  });
  return rows.map((row) => ({
    id: row.id,
    anneeScolaire: row.annee_scolaire,
    trimestre: row.trimestre,
    dateDebut: row.date_debut,
    dateFin: row.date_fin,
    publiee: row.publiee,
  }));
}

async function definirDates(
  cfg: NonNullable<ReturnType<typeof config>>,
  actor: Actor,
  data: Row,
): Promise<unknown> {
  const quarter = data.trimestre;
  if (![1,2,3].includes(Number(quarter)) ||
      !datesPeriodeValides(data.dateDebut, data.dateFin)) {
    throw new ErreurMetier("Indiquez des dates de trimestre valides.");
  }
  const year = await periodeCourante(cfg.base, cfg.headers, actor.schoolId);
  const periods = await select<Array<{
    id: string; publiee: boolean;
  }>>(cfg.base, cfg.headers, "periodes_scolaires", {
    select: "id,publiee",
    etablissement_id: `eq.${actor.schoolId}`,
    annee_scolaire: `eq.${year}`,
    trimestre: `eq.${quarter}`,
    limit: "1",
  });
  const period = periods[0];
  if (!period) throw new ErreurMetier("La période n'existe pas. Vérifiez que les trois trimestres sont initialisés.");
  if (period.publiee) throw new ErreurMetier("Les dates d'un trimestre publié ne peuvent plus être modifiées.");
  if (data.dateDebut !== null) {
    const others = await selectAll<{ id: string; date_debut: string | null; date_fin: string | null }>(
      cfg.base, cfg.headers, "periodes_scolaires", {
        select: "id,date_debut,date_fin",
        etablissement_id: `eq.${actor.schoolId}`,
        annee_scolaire: `eq.${year}`,
        id: `neq.${period.id}`,
      },
    );
    const overlap = others.some((other) =>
      other.date_debut && other.date_fin &&
      String(data.dateDebut) <= other.date_fin &&
      String(data.dateFin) >= other.date_debut
    );
    if (overlap) throw new ErreurMetier("Les dates de ce trimestre chevauchent celles d'un autre trimestre.");
    const evaluations = await selectAll<{ date_evaluation: string }>(cfg.base, cfg.headers, "evaluations", {
      select: "date_evaluation",
      etablissement_id: `eq.${actor.schoolId}`,
      periode_id: `eq.${period.id}`,
    });
    if (evaluations.some((evaluation) =>
      evaluation.date_evaluation < String(data.dateDebut) || evaluation.date_evaluation > String(data.dateFin)
    )) {
      throw new ErreurMetier("Les nouvelles dates excluraient une évaluation déjà créée.");
    }
  }
  await mutate(cfg.base, cfg.headers, "periodes_scolaires", "PATCH", {
    id: `eq.${period.id}`, etablissement_id: `eq.${actor.schoolId}`,
  }, { date_debut: data.dateDebut, date_fin: data.dateFin }, "return=minimal");
  await journal(cfg.base, cfg.headers, actor, "Calendrier scolaire modifié", `Trimestre ${quarter}`, {}, {
    trimestre: quarter, dateDebut: data.dateDebut, dateFin: data.dateFin,
  });
  return { ok: true };
}

async function listerEvaluations(
  cfg: NonNullable<ReturnType<typeof config>>,
  actor: Actor,
  data: Row,
): Promise<unknown[]> {
  const classId = requireUuid(data.classeId, "Choisissez une classe valide.");
  const periodId = requireUuid(data.periodeId, "Choisissez un trimestre valide.");
  const [classes, periods] = await Promise.all([
    select<Array<{id:string}>>(cfg.base,cfg.headers,"classes",{
      select:"id",id:`eq.${classId}`,etablissement_id:`eq.${actor.schoolId}`,limit:"1"
    }),
    select<Array<{id:string;trimestre:number;publiee:boolean}>>(cfg.base,cfg.headers,"periodes_scolaires",{
      select:"id,trimestre,publiee",id:`eq.${periodId}`,etablissement_id:`eq.${actor.schoolId}`,limit:"1"
    })
  ]);
  if(!classes.length||!periods.length) return [];
  const evalRows=await selectAll<{
    id:string;classe_id:string;periode_id:string;matiere_id:string;titre:string;type:string;
    bareme:number;date_evaluation:string;statut:string;motif_retour:string|null;colonne:string|null;
  }>(cfg.base,cfg.headers,"evaluations",{
    select:"id,classe_id,periode_id,matiere_id,titre,type,bareme,date_evaluation,statut,motif_retour,colonne",
    etablissement_id:`eq.${actor.schoolId}`,classe_id:`eq.${classId}`,periode_id:`eq.${periodId}`,
    order:"date_evaluation.desc"
  });
  let allowed=evalRows;
  if(actor.role==="prof"){
    const assigned=await selectAll<{id:string}>(cfg.base,cfg.headers,"matieres",{
      select:"id",etablissement_id:`eq.${actor.schoolId}`,classe_id:`eq.${classId}`,professeur_id:`eq.${actor.id}`
    });
    const ids=new Set(assigned.map(x=>x.id)); allowed=evalRows.filter(x=>ids.has(x.matiere_id));
  }
  const matiereIds=[...new Set(allowed.map(x=>x.matiere_id))];
  const subjects=matiereIds.length?await selectAll<{id:string;nom:string}>(cfg.base,cfg.headers,"matieres",{
    select:"id,nom",id:`in.(${matiereIds.join(",")})`,etablissement_id:`eq.${actor.schoolId}`
  }):[];
  const names=new Map(subjects.map(x=>[x.id,x.nom]));
  return allowed.map(x=>({
    id:x.id,classeId:x.classe_id,periodeId:x.periode_id,trimestre:periods[0]!.trimestre,
    matiereId:x.matiere_id,matiere:names.get(x.matiere_id)??"Matière",titre:x.titre,
    type:x.type,bareme:Number(x.bareme),date:x.date_evaluation,statut:x.statut,
    motifRetour:x.motif_retour??"",periodePubliee:periods[0]!.publiee,colonne:x.colonne
  }));
}

async function creerEvaluation(
  cfg: NonNullable<ReturnType<typeof config>>,
  actor: Actor,
  data: Row,
): Promise<unknown> {
  const classId=requireUuid(data.classeId,"Choisissez une classe valide.");
  const periodId=requireUuid(data.periodeId,"Choisissez un trimestre valide.");
  const subjectId=requireUuid(data.matiereId,"Choisissez une matière valide.");
  const title=typeof data.titre==="string"?data.titre.trim():"";
  const type=data.type;
  const mark=Number(data.bareme);
  const date=typeof data.date==="string"?data.date:"";
  const column=data.colonne;
  if(title.length<2||title.length>120||!TYPES_EVALUATION.includes(type as never)||
    !Number.isFinite(mark)||mark<=0||mark>10000||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)||
    !COLONNES_BULLETIN.includes(column as never)) {
    throw new ErreurMetier("Les informations de l'évaluation sont invalides.");
  }
  const [classes,periods]=await Promise.all([
    select<Array<{id:string;annee_scolaire:string;niveau:string;archivee:boolean}>>(cfg.base,cfg.headers,"classes",{
      select:"id,annee_scolaire,niveau,archivee",id:`eq.${classId}`,etablissement_id:`eq.${actor.schoolId}`,limit:"1"
    }),
    select<Array<{id:string;annee_scolaire:string;date_debut:string|null;date_fin:string|null;publiee:boolean}>>(cfg.base,cfg.headers,"periodes_scolaires",{
      select:"id,annee_scolaire,date_debut,date_fin,publiee",id:`eq.${periodId}`,etablissement_id:`eq.${actor.schoolId}`,limit:"1"
    })
  ]);
  const classroom=classes[0],period=periods[0];
  if(!classroom||classroom.archivee||!period||classroom.annee_scolaire!==period.annee_scolaire)
    throw new ErreurMetier("La classe et le trimestre sélectionnés ne correspondent pas.");
  if(period.publiee) throw new ErreurMetier("Ce trimestre a déjà été publié.");
  if(!colonnesResultatsPourNiveau(classroom.niveau).includes(String(column)))
    throw new ErreurMetier("Cette période du bulletin n'existe pas pour cette classe.");
  if(!period.date_debut||!period.date_fin) throw new ErreurMetier("Le Préfet doit d'abord définir les dates du trimestre.");
  if(date<period.date_debut||date>period.date_fin) throw new ErreurMetier("La date de l'évaluation doit être dans le trimestre choisi.");
  if(actor.role==="prof") await verifierAffectation(cfg.base,cfg.headers,actor,classId,subjectId);
  else {
    const subject=await select<Array<{id:string}>>(cfg.base,cfg.headers,"matieres",{
      select:"id",id:`eq.${subjectId}`,classe_id:`eq.${classId}`,etablissement_id:`eq.${actor.schoolId}`,limit:"1"
    });
    if(!subject.length) throw new ErreurMetier("Choisissez une matière de cette classe.");
  }
  const rows=await mutate<Array<{id:string}>>(cfg.base,cfg.headers,"evaluations","POST",{},{
    etablissement_id:actor.schoolId,classe_id:classId,periode_id:periodId,matiere_id:subjectId,
    titre:title,type,bareme:mark,date_evaluation:date,auteur_id:actor.id,colonne:column
  },"return=representation");
  const created=rows[0];
  if(!created) throw new Error("evaluation_create_no_result");
  await journal(cfg.base,cfg.headers,actor,"Évaluation créée",title,{},{
    id:created.id,classeId:classId,periodeId:periodId,matiereId:subjectId,bareme:mark,date,colonne:column
  });
  return {ok:true,id:created.id};
}

async function lireNotes(
  cfg: NonNullable<ReturnType<typeof config>>,
  actor: Actor,
  data: Row,
): Promise<unknown> {
  const evaluationId=requireUuid(data.evaluationId,"Choisissez une évaluation valide.");
  const evaluations=await select<Array<{
    id:string;classe_id:string;periode_id:string;matiere_id:string;titre:string;type:string;bareme:number;
    date_evaluation:string;statut:string;motif_retour:string|null;colonne:string|null;
  }>>(cfg.base,cfg.headers,"evaluations",{
    select:"id,classe_id,periode_id,matiere_id,titre,type,bareme,date_evaluation,statut,motif_retour,colonne",
    id:`eq.${evaluationId}`,etablissement_id:`eq.${actor.schoolId}`,limit:"1"
  });
  const ev=evaluations[0]; if(!ev)return {ok:false,erreur:"Évaluation introuvable."};
  if(actor.role==="prof") await verifierAffectation(cfg.base,cfg.headers,actor,ev.classe_id,ev.matiere_id);
  const [periods,subjects,students,marks]=await Promise.all([
    select<Array<{trimestre:number;publiee:boolean}>>(cfg.base,cfg.headers,"periodes_scolaires",{
      select:"trimestre,publiee",id:`eq.${ev.periode_id}`,etablissement_id:`eq.${actor.schoolId}`,limit:"1"
    }),
    select<Array<{id:string;nom:string}>>(cfg.base,cfg.headers,"matieres",{
      select:"id,nom",id:`eq.${ev.matiere_id}`,etablissement_id:`eq.${actor.schoolId}`,limit:"1"
    }),
    selectAll<EleveResultat>(cfg.base,cfg.headers,"students",{
      select:"id,matricule,nom,postnom,prenom",etablissement_id:`eq.${actor.schoolId}`,
      classe_id:`eq.${ev.classe_id}`,archive:"eq.false",order:"nom.asc,prenom.asc"
    }),
    selectAll<{student_id:string;valeur:number}>(cfg.base,cfg.headers,"notes",{
      select:"student_id,valeur",etablissement_id:`eq.${actor.schoolId}`,evaluation_id:`eq.${ev.id}`
    })
  ]);
  const period=periods[0]; if(!period)return {ok:false,erreur:"Période introuvable."};
  const vals=new Map(marks.map(x=>[x.student_id,Number(x.valeur)]));
  return {ok:true,evaluation:{
    id:ev.id,classeId:ev.classe_id,periodeId:ev.periode_id,trimestre:period.trimestre,
    matiereId:ev.matiere_id,matiere:subjects[0]?.nom??"Matière",titre:ev.titre,type:ev.type,
    bareme:Number(ev.bareme),date:ev.date_evaluation,statut:ev.statut,
    motifRetour:ev.motif_retour??"",colonne:ev.colonne,periodePubliee:period.publiee
  },eleves:students.map(student=>({
    eleveId:student.id,matricule:student.matricule,
    nom:[student.nom,student.postnom,student.prenom].filter(Boolean).join(" "),
    valeur:vals.get(student.id)??null
  }))};
}

async function enregistrerNotes(
  cfg: NonNullable<ReturnType<typeof config>>,
  actor: Actor,
  data: Row,
): Promise<unknown> {
  const evaluationId=requireUuid(data.evaluationId,"Évaluation introuvable.");
  const evaluations=await select<Array<{
    id:string;classe_id:string;periode_id:string;matiere_id:string;bareme:number;statut:string;
  }>>(cfg.base,cfg.headers,"evaluations",{
    select:"id,classe_id,periode_id,matiere_id,bareme,statut",
    id:`eq.${evaluationId}`,etablissement_id:`eq.${actor.schoolId}`,limit:"1"
  });
  const ev=evaluations[0]; if(!ev)throw new ErreurMetier("Évaluation introuvable.");
  if(!notesResultatsValides(data.notes,Number(ev.bareme)))
    throw new ErreurMetier("Vérifiez les notes, les doublons ou le barème de l'évaluation.");
  const periods=await select<Array<{publiee:boolean}>>(cfg.base,cfg.headers,"periodes_scolaires",{
    select:"publiee",id:`eq.${ev.periode_id}`,etablissement_id:`eq.${actor.schoolId}`,limit:"1"
  });
  if(periods[0]?.publiee) throw new ErreurMetier("Ce trimestre est publié ; les notes sont verrouillées.");
  if(actor.role==="prof"){
    if(!["saisie","a_corriger"].includes(ev.statut))throw new ErreurMetier("Cette évaluation est en cours de validation et ne peut plus être modifiée.");
    await verifierAffectation(cfg.base,cfg.headers,actor,ev.classe_id,ev.matiere_id);
  }
  const entries=data.notes as {eleveId:string;valeur:number|null}[];
  const ids=entries.map(x=>x.eleveId);
  if (!ids.length) return {ok:true,nombre:0};
  const [students,previous]=await Promise.all([
    selectAll<{id:string}>(cfg.base,cfg.headers,"students",{
      select:"id",etablissement_id:`eq.${actor.schoolId}`,classe_id:`eq.${ev.classe_id}`,
      archive:"eq.false",id:`in.(${ids.join(",")})`
    }),
    ids.length?selectAll<{student_id:string;valeur:number}>(cfg.base,cfg.headers,"notes",{
      select:"student_id,valeur",etablissement_id:`eq.${actor.schoolId}`,
      evaluation_id:`eq.${ev.id}`,student_id:`in.(${ids.join(",")})`
    }):Promise.resolve([])
  ]);
  if(students.length!==ids.length)throw new ErreurMetier("Une ligne ne correspond pas à un élève actif de cette classe.");
  const existing=new Map(previous.map(x=>[x.student_id,Number(x.valeur)]));
  const changed=entries.filter(x=>existing.get(x.eleveId)!==x.valeur);
  for(const row of changed){
    const filters={etablissement_id:`eq.${actor.schoolId}`,evaluation_id:`eq.${ev.id}`,student_id:`eq.${row.eleveId}`};
    if(row.valeur===null){
      await mutate(cfg.base,cfg.headers,"notes","DELETE",filters,undefined,"return=minimal");
    }else{
      await mutate(cfg.base,cfg.headers,"notes","POST",{on_conflict:"evaluation_id,student_id"},{
        etablissement_id:actor.schoolId,evaluation_id:ev.id,student_id:row.eleveId,valeur:row.valeur
      },"resolution=merge-duplicates,return=minimal");
    }
  }
  if(changed.length){
    await mutate(cfg.base,cfg.headers,"notes_log","POST",{},changed.map(row=>({
      etablissement_id:actor.schoolId,evaluation_id:ev.id,student_id:row.eleveId,
      ancienne_valeur:existing.get(row.eleveId)??null,nouvelle_valeur:row.valeur,auteur_id:actor.id
    })),"return=minimal");
    await journal(cfg.base,cfg.headers,actor,"Notes saisies ou modifiées",`${changed.length} note(s) · ${ev.id}`,{},{
      evaluationId:ev.id,eleves:changed.map(row=>row.eleveId)
    });
  }
  return {ok:true,nombre:changed.length};
}

async function soumettreEvaluation(
  cfg: NonNullable<ReturnType<typeof config>>, actor:Actor, data:Row
):Promise<unknown>{
  const evaluationId=requireUuid(data.evaluationId,"Évaluation introuvable.");
  const rows=await select<Array<{id:string;classe_id:string;matiere_id:string;titre:string;periode_id:string;statut:string}>>(
    cfg.base,cfg.headers,"evaluations",{
      select:"id,classe_id,matiere_id,titre,periode_id,statut",id:`eq.${evaluationId}`,
      etablissement_id:`eq.${actor.schoolId}`,limit:"1"
    });
  const ev=rows[0];if(!ev)throw new ErreurMetier("Évaluation introuvable.");
  const periods=await select<Array<{publiee:boolean}>>(cfg.base,cfg.headers,"periodes_scolaires",{
    select:"publiee",id:`eq.${ev.periode_id}`,etablissement_id:`eq.${actor.schoolId}`,limit:"1"
  });
  if(periods[0]?.publiee)throw new ErreurMetier("Ce trimestre est déjà publié.");
  if(!["saisie","a_corriger"].includes(ev.statut))throw new ErreurMetier("Cette évaluation a déjà été soumise.");
  if(actor.role==="prof")await verifierAffectation(cfg.base,cfg.headers,actor,ev.classe_id,ev.matiere_id);
  const updated=await mutate<Array<{id:string}>>(cfg.base,cfg.headers,"evaluations","PATCH",{
    id:`eq.${ev.id}`,etablissement_id:`eq.${actor.schoolId}`,statut:`in.(saisie,a_corriger)`,select:"id"
  },{statut:"a_valider",motif_retour:""},"return=representation");
  if(!updated.length)throw new ErreurMetier("Cette évaluation a déjà été soumise.");
  await journal(cfg.base,cfg.headers,actor,"Évaluation soumise au Préfet",ev.titre,{statut:ev.statut},{statut:"a_valider"});
  return {ok:true};
}

async function traiterEvaluation(
  cfg:NonNullable<ReturnType<typeof config>>,actor:Actor,data:Row
):Promise<unknown>{
  const evaluationId=requireUuid(data.evaluationId,"Évaluation introuvable.");
  if(data.decision!=="valider"&&data.decision!=="retourner")throw new ErreurMetier("Décision invalide.");
  const motif=typeof data.motif==="string"?data.motif.trim():"";
  if(motif.length>500||(data.decision==="retourner"&&motif.length<3))throw new ErreurMetier("Indiquez la correction demandée.");
  const rows=await select<Array<{id:string;titre:string;periode_id:string;statut:string}>>(cfg.base,cfg.headers,"evaluations",{
    select:"id,titre,periode_id,statut",id:`eq.${evaluationId}`,etablissement_id:`eq.${actor.schoolId}`,limit:"1"
  });
  const ev=rows[0];if(!ev)throw new ErreurMetier("Évaluation introuvable.");
  const periods=await select<Array<{publiee:boolean}>>(cfg.base,cfg.headers,"periodes_scolaires",{
    select:"publiee",id:`eq.${ev.periode_id}`,etablissement_id:`eq.${actor.schoolId}`,limit:"1"
  });
  if(periods[0]?.publiee)throw new ErreurMetier("Le trimestre est publié ; cette évaluation est verrouillée.");
  if(ev.statut!=="a_valider")throw new ErreurMetier("Seule une évaluation soumise peut être traitée.");
  const approved=data.decision==="valider";
  const status=approved?"validee":"a_corriger";
  const updated=await mutate<Array<{id:string}>>(cfg.base,cfg.headers,"evaluations","PATCH",{
    id:`eq.${ev.id}`,etablissement_id:`eq.${actor.schoolId}`,statut:"eq.a_valider",select:"id"
  },{
    statut:status,motif_retour:approved?"":motif,
    validee_par:approved?actor.id:null,validee_le:approved?new Date().toISOString():null
  },"return=representation");
  if(!updated.length)throw new ErreurMetier("Cette évaluation a déjà été traitée.");
  await journal(cfg.base,cfg.headers,actor,approved?"Notes validées par le Préfet":"Notes renvoyées pour correction",
    ev.titre,{statut:ev.statut},{statut:status,motif});
  return {ok:true};
}

async function publierTrimestre(
  cfg:NonNullable<ReturnType<typeof config>>,actor:Actor,data:Row
):Promise<unknown>{
  const periodId=requireUuid(data.periodeId,"Trimestre invalide.");
  const rows=await select<Array<{id:string;annee_scolaire:string;trimestre:number;publiee:boolean}>>(cfg.base,cfg.headers,"periodes_scolaires",{
    select:"id,annee_scolaire,trimestre,publiee",id:`eq.${periodId}`,etablissement_id:`eq.${actor.schoolId}`,limit:"1"
  });
  const period=rows[0];if(!period)throw new ErreurMetier("Trimestre introuvable.");
  if(period.publiee)throw new ErreurMetier("Ce trimestre est déjà publié.");
  const evaluations=await selectAll<{id:string;statut:string}>(cfg.base,cfg.headers,"evaluations",{
    select:"id,statut",etablissement_id:`eq.${actor.schoolId}`,periode_id:`eq.${period.id}`
  });
  if(!evaluations.length)throw new ErreurMetier("Ajoutez les évaluations avant de publier le trimestre.");
  if(evaluations.some(x=>x.statut!=="validee"))throw new ErreurMetier("Toutes les évaluations doivent être validées par le Préfet avant la publication.");
  const updated=await mutate<Array<{id:string}>>(cfg.base,cfg.headers,"periodes_scolaires","PATCH",{
    id:`eq.${period.id}`,etablissement_id:`eq.${actor.schoolId}`,publiee:"eq.false",select:"id"
  },{publiee:true,publiee_par:actor.id,publiee_le:new Date().toISOString()},"return=representation");
  if(!updated.length)throw new ErreurMetier("Ce trimestre a déjà été publié.");
  await journal(cfg.base,cfg.headers,actor,"Trimestre publié aux parents",
    `${period.annee_scolaire} · Trimestre ${period.trimestre}`,{publiee:false},{publiee:true});
  return {ok:true};
}

async function actionBulletin(
  cfg:NonNullable<ReturnType<typeof config>>,actor:Actor,classId:string,periodId:string
):Promise<BulletinPeriodePublic|null>{
  const [classRows,periodRows]=await Promise.all([
    select<Array<{id:string}>>(cfg.base,cfg.headers,"classes",{
      select:"id",id:`eq.${classId}`,etablissement_id:`eq.${actor.schoolId}`,archivee:"eq.false",limit:"1"
    }),
    select<Array<{id:string}>>(cfg.base,cfg.headers,"periodes_scolaires",{
      select:"id",id:`eq.${periodId}`,etablissement_id:`eq.${actor.schoolId}`,limit:"1"
    })
  ]);
  if(!classRows.length||!periodRows.length)return null;
  const bulletin=await calculerPeriode(cfg.base,cfg.headers,actor.schoolId,classId,periodId);
  if(!bulletin)return null;
  if(actor.role==="prof"){
    const assigned=await selectAll<{id:string;nom:string;coefficient:number}>(cfg.base,cfg.headers,"matieres",{
      select:"id,nom,coefficient",etablissement_id:`eq.${actor.schoolId}`,classe_id:`eq.${classId}`,professeur_id:`eq.${actor.id}`
    });
    const allowed=new Map(assigned.map(m=>[m.id,m]));
    if(!allowed.size)return null;
    bulletin.lignes=bulletin.lignes.map(line=>{
      const matieres=line.matieres.filter(m=>allowed.has(m.matiereId));
      return {...line,matieres,moyenne:moyennePondereeResultats(matieres),rang:null,
        complet:matieres.length>0&&matieres.every(m=>m.complet)};
    });
    bulletin.rangsDisponibles=false;
  }
  return bulletin;
}

async function actionAnnual(
  cfg:NonNullable<ReturnType<typeof config>>,actor:Actor,classId:string
):Promise<BulletinAnnuelPublic|null>{
  requireUuid(classId,"Choisissez une classe valide.");
  const year=await periodeCourante(cfg.base,cfg.headers,actor.schoolId);
  const periods=await selectAll<{id:string;trimestre:number}>(cfg.base,cfg.headers,"periodes_scolaires",{
    select:"id,trimestre",etablissement_id:`eq.${actor.schoolId}`,annee_scolaire:`eq.${year}`,
    order:"trimestre.asc"
  });
  if(periods.length!==3||[1,2,3].some(q=>!periods.some(p=>Number(p.trimestre)===q)))return null;
  const bulletins:BulletinPeriodePublic[]=[];
  for(const q of [1,2,3]){
    const p=periods.find(x=>Number(x.trimestre)===q)!;
    const b=await calculerPeriode(cfg.base,cfg.headers,actor.schoolId,classId,p.id);
    if(!b)return null;
    bulletins.push(b);
  }
  const annual=calculerBulletinAnnuelPublic(year,bulletins);
  if(!annual)return null;
  if(actor.role==="prof"){
    const assigned=await selectAll<{id:string}>(cfg.base,cfg.headers,"matieres",{
      select:"id",etablissement_id:`eq.${actor.schoolId}`,classe_id:`eq.${classId}`,professeur_id:`eq.${actor.id}`
    });
    const ids=new Set(assigned.map(x=>x.id));
    if(!ids.size)return null;
    annual.lignes=annual.lignes.map(line=>{
      const matieres=line.matieres.filter(m=>ids.has(m.matiereId));
      return {...line,matieres,moyenne:moyennePondereeResultats(matieres),rang:null,
        complet:matieres.length>0&&matieres.every(m=>m.complet)};
    });
    annual.rangsDisponibles=false;
  }
  return annual;
}

async function parentPublished(
  cfg:NonNullable<ReturnType<typeof config>>,actor:Actor
):Promise<unknown[]>{
  const links=await selectAll<{student_id:string}>(cfg.base,cfg.headers,"student_parents",{
    select:"student_id",etablissement_id:`eq.${actor.schoolId}`,parent_user_id:`eq.${actor.id}`
  });
  const studentIds=[...new Set(links.map(x=>x.student_id))];
  if(!studentIds.length)return [];
  const year=await periodeCourante(cfg.base,cfg.headers,actor.schoolId);
  const [children,periods]=await Promise.all([
    selectAll<{id:string;nom:string;postnom:string;prenom:string;matricule:string;classe_id:string|null}>(cfg.base,cfg.headers,"students",{
      select:"id,nom,postnom,prenom,matricule,classe_id",etablissement_id:`eq.${actor.schoolId}`,
      id:`in.(${studentIds.join(",")})`,archive:"eq.false",order:"nom.asc,prenom.asc"
    }),
    selectAll<{id:string;trimestre:number;publiee:boolean}>(cfg.base,cfg.headers,"periodes_scolaires",{
      select:"id,trimestre,publiee",etablissement_id:`eq.${actor.schoolId}`,annee_scolaire:`eq.${year}`,
      publiee:"eq.true",order:"trimestre.asc"
    })
  ]);
  const cache=new Map<string,BulletinPeriodePublic|null>();
  const results=[];
  for(const child of children){
    const bulletins=[];
    if(child.classe_id){
      for(const period of periods){
        const key=`${child.classe_id}:${period.id}`;
        if(!cache.has(key))cache.set(key,await calculerPeriode(cfg.base,cfg.headers,actor.schoolId,child.classe_id,period.id));
        const bulletin=cache.get(key);
        if(!bulletin?.publiee)continue;
        const line=bulletin.lignes.find(x=>x.eleveId===child.id);
        if(line)bulletins.push({anneeScolaire:bulletin.anneeScolaire,trimestre:bulletin.trimestre,
          moyenne:line.moyenne,rang:line.rang,complet:line.complet,matieres:line.matieres});
      }
    }
    results.push({eleveId:child.id,nom:[child.nom,child.postnom,child.prenom].filter(Boolean).join(" "),
      matricule:child.matricule,bulletins});
  }
  return results;
}


function safeSegment(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sans-nom";
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function cleanAppreciations(value: unknown): Appreciations {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const output: Record<string, { application?: string; conduite?: string }> = {};
  const valid = new Set(Object.keys(APPRECIATIONS));
  for (const [column, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!COLONNES_BULLETIN.includes(column as never) || !raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const item = raw as Record<string, unknown>;
    const application = typeof item.application === "string" && valid.has(item.application) ? item.application : undefined;
    const conduite = typeof item.conduite === "string" && valid.has(item.conduite) ? item.conduite : undefined;
    if (application || conduite) output[column] = { application, conduite };
  }
  return output as Appreciations;
}

async function chargerClasseBulletin(
  cfg: NonNullable<ReturnType<typeof config>>,
  actor: Actor,
  classId: string,
) {
  requireUuid(classId, "Choisissez une classe valide.");
  const classes = await select<Array<{
    id: string; niveau: string; section: string; annee_scolaire: string;
  }>>(cfg.base, cfg.headers, "classes", {
    select: "id,niveau,section,annee_scolaire",
    id: `eq.${classId}`,
    etablissement_id: `eq.${actor.schoolId}`,
    limit: "1",
  });
  const classroom = classes[0];
  if (!classroom) throw new ErreurMetier("Cette classe est introuvable.");
  const [schools, students, subjects, evaluations] = await Promise.all([
    select<Array<{
      nom: string; ville: string; province: string; commune: string; code_ecole: string;
    }>>(cfg.base, cfg.headers, "etablissements", {
      select: "nom,ville,province,commune,code_ecole",
      id: `eq.${actor.schoolId}`,
      limit: "1",
    }),
    selectAll<{
      id: string; matricule: string; nom: string; postnom: string; prenom: string;
      sexe: "F" | "M" | null; date_naissance: string | null; details: Record<string, unknown> | null;
    }>(cfg.base, cfg.headers, "students", {
      select: "id,matricule,nom,postnom,prenom,sexe,date_naissance,details",
      etablissement_id: `eq.${actor.schoolId}`,
      classe_id: `eq.${classId}`,
      archive: "eq.false",
      order: "nom.asc,prenom.asc",
    }),
    selectAll<{
      id: string; nom: string; coefficient: number | string; domaine: string | null;
    }>(cfg.base, cfg.headers, "matieres", {
      select: "id,nom,coefficient,domaine",
      etablissement_id: `eq.${actor.schoolId}`,
      classe_id: `eq.${classId}`,
    }),
    selectAll<{
      id: string; matiere_id: string; titre: string; colonne: string | null;
      bareme: number | string; statut: string; date_evaluation: string;
    }>(cfg.base, cfg.headers, "evaluations", {
      select: "id,matiere_id,titre,colonne,bareme,statut,date_evaluation",
      etablissement_id: `eq.${actor.schoolId}`,
      classe_id: `eq.${classId}`,
      order: "date_evaluation.asc",
    }),
  ]);
  const school = schools[0];
  if (!school) throw new ErreurMetier("Établissement introuvable.");
  const studentIds = students.map((student) => student.id);
  const [notes, followups] = await Promise.all([
    fetchNotes(cfg.base, cfg.headers, actor.schoolId, evaluations.map((evaluation) => ({
      id: evaluation.id, matiere_id: evaluation.matiere_id, bareme: Number(evaluation.bareme),
      statut: evaluation.statut,
    }))),
    studentIds.length
      ? selectAll<{
        student_id: string; appreciations: unknown; decision: string;
      }>(cfg.base, cfg.headers, "bulletins_eleves", {
        select: "student_id,appreciations,decision",
        annee_scolaire: `eq.${classroom.annee_scolaire}`,
        etablissement_id: `eq.${actor.schoolId}`,
        student_id: `in.(${studentIds.join(",")})`,
      })
      : Promise.resolve([]),
  ]);
  const result = calculerBulletins({
    niveau: classroom.niveau,
    matieres: subjects.map((subject): MatiereRdc => ({
      id: subject.id,
      nom: subject.nom,
      coefficient: Number(subject.coefficient),
      domaine: subject.domaine ?? "",
    })),
    evaluations: evaluations.map((evaluation) => ({
      id: evaluation.id,
      matiereId: evaluation.matiere_id,
      colonne: evaluation.colonne as Colonne | null,
      bareme: Number(evaluation.bareme),
      validee: evaluation.statut === "validee",
    })),
    notes: notes.map((note) => ({
      evaluationId: note.evaluation_id,
      eleveId: note.student_id,
      valeur: Number(note.valeur),
    })),
    eleveIds: studentIds,
  });
  const saved = new Map(followups.map((row) => [row.student_id, row]));
  const eleves: EleveBulletin[] = students.map((student) => {
    const previous = saved.get(student.id);
    const decisionValue = previous?.decision ?? "";
    return {
      id: student.id,
      matricule: student.matricule,
      nom: [student.nom, student.postnom, student.prenom].filter(Boolean).join(" "),
      sexe: student.sexe,
      dateNaissance: student.date_naissance,
      lieuNaissance: typeof student.details?.lieuNaissance === "string" ? student.details.lieuNaissance : "",
      numeroPermanent: typeof student.details?.numeroPermanent === "string" ? student.details.numeroPermanent : "",
      appreciations: cleanAppreciations(previous?.appreciations),
      decision: (Object.hasOwn(DECISIONS, decisionValue) ? decisionValue : "") as Decision,
    };
  });
  return {
    classe: {
      id: classroom.id,
      nom: `${classroom.niveau} ${classroom.section}`,
      niveau: classroom.niveau,
      annee: classroom.annee_scolaire,
    },
    ecole: {
      nom: school.nom,
      ville: school.ville,
      province: school.province,
      commune: school.commune,
      code: school.code_ecole,
    } satisfies EcoleBulletin,
    resultat: result,
    evaluations,
    eleves,
  };
}

async function obtenirPoints(
  cfg: NonNullable<ReturnType<typeof config>>,
  actor: Actor,
  data: Row,
): Promise<unknown> {
  const loaded = await chargerClasseBulletin(cfg, actor, requireUuid(data.classeId, "Choisissez une classe valide."));
  const subjectNames = new Map(loaded.resultat.matieres.map((subject) => [subject.id, subject.nom]));
  const columns = colonnesDe(loaded.classe.niveau);
  return {
    points: {
      niveau: loaded.classe.niveau,
      classe: loaded.classe.nom,
      annee: loaded.classe.annee,
      ecole: loaded.ecole,
      resultat: loaded.resultat,
      eleves: loaded.eleves.map((student) => ({
        id: student.id,
        matricule: student.matricule,
        nom: student.nom,
        appreciations: student.appreciations,
        decision: student.decision,
      })),
      aClasser: loaded.evaluations.filter((evaluation) => !columns.includes(evaluation.colonne as Colonne))
        .map((evaluation) => ({
          id: evaluation.id,
          titre: evaluation.titre,
          matiere: subjectNames.get(evaluation.matiere_id) ?? "Matière",
          date: evaluation.date_evaluation,
        })),
    },
  };
}

function pathSegment(value: string): string {
  return safeSegment(value);
}

function cheminBulletin(
  schoolId: string,
  year: string,
  className: string,
  student: EleveBulletin,
): string {
  const folder = [
    schoolId,
    pathSegment(year),
    pathSegment(className),
    `${pathSegment(student.matricule)}_${pathSegment(student.nom)}`,
  ].join("/");
  return `${folder}/bulletin.pdf`;
}

async function uploadBulletin(
  cfg: NonNullable<ReturnType<typeof config>>,
  actor: Actor,
  classId: string,
  className: string,
  year: string,
  student: EleveBulletin,
  pdf: Uint8Array,
): Promise<void> {
  const path = cheminBulletin(actor.schoolId, year, className, student);
  const oldDocuments = await selectAll<{
    id: string; chemin: string; classe_id: string;
  }>(cfg.base, cfg.headers, "documents_eleves", {
    select: "id,chemin,classe_id",
    etablissement_id: `eq.${actor.schoolId}`,
    student_id: `eq.${student.id}`,
    annee_scolaire: `eq.${year}`,
    type: "eq.bulletin",
  });
  const buffer = new ArrayBuffer(pdf.byteLength);
  new Uint8Array(buffer).set(pdf);
  const storageUrl = new URL(`${cfg.base}/storage/v1/object/dossiers-eleves/${path.split("/").map(encodeURIComponent).join("/")}`);
  const upload = await fetch(storageUrl, {
    method: "POST",
    headers: { ...cfg.headers, "content-type": "application/pdf", "x-upsert": "true" },
    body: buffer,
    signal: AbortSignal.timeout(20000),
  });
  if (!upload.ok) throw new Error("bulletin_storage_upload_failed");
  try {
    await mutate(cfg.base, cfg.headers, "documents_eleves", "POST", {
      on_conflict: "student_id,classe_id,annee_scolaire,type",
    }, {
      etablissement_id: actor.schoolId,
      student_id: student.id,
      classe_id: classId,
      annee_scolaire: year,
      type: "bulletin",
      chemin: path,
      auteur_id: actor.id,
      created_at: new Date().toISOString(),
    }, "resolution=merge-duplicates,return=minimal");
  } catch (error) {
    await fetch(storageUrl, { method: "DELETE", headers: cfg.headers }).catch(() => undefined);
    throw error;
  }
  const obsolete = oldDocuments.filter((document) => document.chemin !== path);
  if (obsolete.length) {
    for (const document of obsolete) {
      const safePath = document.chemin.split("/").map(encodeURIComponent).join("/");
      const remove = await fetch(new URL(`${cfg.base}/storage/v1/object/dossiers-eleves/${safePath}`), {
        method: "DELETE",
        headers: cfg.headers,
        signal: AbortSignal.timeout(10000),
      });
      if (!remove.ok && remove.status !== 404) throw new Error("old_bulletin_cleanup_failed");
    }
    await mutate(cfg.base, cfg.headers, "documents_eleves", "DELETE", {
      id: `in.(${obsolete.map((document) => document.id).join(",")})`,
      etablissement_id: `eq.${actor.schoolId}`,
    }, undefined, "return=minimal");
  }
}

async function genererBulletins(
  cfg: NonNullable<ReturnType<typeof config>>,
  actor: Actor,
  data: Row,
): Promise<unknown> {
  const classId = requireUuid(data.classeId, "Choisissez une classe valide.");
  if (!Array.isArray(data.eleveIds) || !data.eleveIds.length || data.eleveIds.length > 10 ||
      !data.eleveIds.every(uuidResultatsValide) || new Set(data.eleveIds).size !== data.eleveIds.length) {
    throw new ErreurMetier("Sélectionnez entre 1 et 10 élèves sans doublon.");
  }
  const loaded = await chargerClasseBulletin(cfg, actor, classId);
  const selected = new Set(data.eleveIds as string[]);
  const requested = loaded.eleves.filter((student) => selected.has(student.id));
  if (requested.length !== selected.size) {
    throw new ErreurMetier("Un des élèves n'est plus dans cette classe. Actualisez la page.");
  }
  const chosen = requested.filter((student) =>
    Object.values(loaded.resultat.eleves[student.id]?.points ?? {}).some((points) => Object.keys(points).length > 0)
  );
  if (!chosen.length) return { nombre: 0, pdf: null };
  const common = {
    ecole: loaded.ecole,
    classe: loaded.classe.nom,
    niveau: loaded.classe.niveau,
    anneeScolaire: loaded.classe.annee,
    resultat: loaded.resultat,
    effectif: loaded.eleves.length,
  };
  for (const student of chosen) {
    const bytes = await bulletinsPdf({
      ...common,
      eleves: [{ ...student, bulletin: loaded.resultat.eleves[student.id]! }],
    });
    await uploadBulletin(cfg, actor, classId, loaded.classe.nom, loaded.classe.annee, student, bytes);
  }
  await journal(cfg.base, cfg.headers, actor, "Bulletins créés", loaded.classe.nom, {}, {
    annee: loaded.classe.annee,
    eleves: chosen.map((student) => student.matricule),
  });
  const combined = await bulletinsPdf({
    ...common,
    eleves: chosen.map((student) => ({ ...student, bulletin: loaded.resultat.eleves[student.id]! })),
  });
  return { nombre: chosen.length, pdf: bytesToBase64(combined) };
}

async function enregistrerSuiviBulletin(
  cfg: NonNullable<ReturnType<typeof config>>,
  actor: Actor,
  data: Row,
): Promise<unknown> {
  const studentId = requireUuid(data.eleveId, "Élève introuvable.");
  const decision = typeof data.decision === "string" && Object.hasOwn(DECISIONS, data.decision)
    ? data.decision : null;
  if (!decision) throw new ErreurMetier("Choisissez une décision valide.");
  const appreciationInput = data.appreciations;
  if (!appreciationInput || typeof appreciationInput !== "object" || Array.isArray(appreciationInput)) {
    throw new ErreurMetier("Les appréciations sont invalides.");
  }
  const validAppreciations = new Set(Object.keys(APPRECIATIONS));
  const appreciations: Record<string, { application?: string; conduite?: string }> = {};
  for (const [column, raw] of Object.entries(appreciationInput as Record<string, unknown>)) {
    if (!COLONNES_BULLETIN.includes(column as never) || !raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new ErreurMetier("Une appréciation contient une colonne invalide.");
    }
    const value = raw as Record<string, unknown>;
    const application = value.application ?? "";
    const conduite = value.conduite ?? "";
    if ((application !== "" && (typeof application !== "string" || !validAppreciations.has(application))) ||
        (conduite !== "" && (typeof conduite !== "string" || !validAppreciations.has(conduite)))) {
      throw new ErreurMetier("Une appréciation contient un choix invalide.");
    }
    appreciations[column] = {
      ...(application ? { application: String(application) } : {}),
      ...(conduite ? { conduite: String(conduite) } : {}),
    };
  }
  const [students] = await Promise.all([
    select<Array<{
      id: string; nom: string; postnom: string; prenom: string; matricule: string; classe_id: string | null;
    }>>(cfg.base, cfg.headers, "students", {
      select: "id,nom,postnom,prenom,matricule,classe_id",
      id: `eq.${studentId}`,
      etablissement_id: `eq.${actor.schoolId}`,
      archive: "eq.false",
      limit: "1",
    }),
  ]);
  const student = students[0];
  if (!student?.classe_id) throw new ErreurMetier("Élève introuvable.");
  const classes = await select<Array<{ annee_scolaire: string }>>(cfg.base, cfg.headers, "classes", {
    select: "annee_scolaire",
    id: `eq.${student.classe_id}`,
    etablissement_id: `eq.${actor.schoolId}`,
    limit: "1",
  });
  const year = classes[0]?.annee_scolaire;
  if (!year) throw new ErreurMetier("Classe introuvable.");
  const existing = await select<Array<{ appreciations: unknown; decision: string }>>(cfg.base, cfg.headers, "bulletins_eleves", {
    select: "appreciations,decision",
    student_id: `eq.${studentId}`,
    etablissement_id: `eq.${actor.schoolId}`,
    annee_scolaire: `eq.${year}`,
    limit: "1",
  });
  const after = { appreciations, decision };
  await mutate(cfg.base, cfg.headers, "bulletins_eleves", "POST", {
    on_conflict: "student_id,annee_scolaire",
  }, {
    student_id: studentId,
    etablissement_id: actor.schoolId,
    annee_scolaire: year,
    ...after,
    updated_at: new Date().toISOString(),
  }, "resolution=merge-duplicates,return=minimal");
  await journal(cfg.base, cfg.headers, actor, "Appréciations du bulletin modifiées",
    `${student.nom} ${student.prenom} · ${student.matricule}`,
    existing[0] ?? {},
    after);
  return { ok: true };
}

async function classerEvaluation(
  cfg: NonNullable<ReturnType<typeof config>>,
  actor: Actor,
  data: Row,
): Promise<unknown> {
  const evaluationId = requireUuid(data.evaluationId, "Évaluation introuvable.");
  const column = data.colonne;
  if (typeof column !== "string") throw new ErreurMetier("Choisissez une colonne valide.");
  const evaluations = await select<Array<{ id: string; titre: string; colonne: string | null; classe_id: string }>>(
    cfg.base, cfg.headers, "evaluations", {
      select: "id,titre,colonne,classe_id",
      id: `eq.${evaluationId}`,
      etablissement_id: `eq.${actor.schoolId}`,
      limit: "1",
    },
  );
  const evaluation = evaluations[0];
  if (!evaluation) throw new ErreurMetier("Évaluation introuvable.");
  const classes = await select<Array<{ niveau: string }>>(cfg.base, cfg.headers, "classes", {
    select: "niveau",
    id: `eq.${evaluation.classe_id}`,
    etablissement_id: `eq.${actor.schoolId}`,
    limit: "1",
  });
  const level = classes[0]?.niveau;
  if (!level || !colonnesDe(level).includes(column as Colonne)) {
    throw new ErreurMetier("Cette période n'existe pas pour cette classe.");
  }
  await mutate(cfg.base, cfg.headers, "evaluations", "PATCH", {
    id: `eq.${evaluationId}`,
    etablissement_id: `eq.${actor.schoolId}`,
    select: "id",
  }, { colonne: column }, "return=minimal");
  await journal(cfg.base, cfg.headers, actor, "Évaluation classée dans le bulletin", evaluation.titre,
    { colonne: evaluation.colonne }, { colonne: column });
  return { ok: true };
}

async function reglerBulletin(
  cfg: NonNullable<ReturnType<typeof config>>,
  actor: Actor,
  data: Row,
): Promise<unknown> {
  const classId = requireUuid(data.classeId, "Choisissez une classe valide.");
  const schoolInput = asRow(data.ecole);
  const province = typeof schoolInput.province === "string" ? schoolInput.province.trim() : "";
  const commune = typeof schoolInput.commune === "string" ? schoolInput.commune.trim() : "";
  const code = typeof schoolInput.code === "string" ? schoolInput.code.trim() : "";
  if (province.length > 60 || commune.length > 80 || code.length > 40) {
    throw new ErreurMetier("Les informations d'identification de l'école sont trop longues.");
  }
  const classes = await select<Array<{ id: string }>>(cfg.base, cfg.headers, "classes", {
    select: "id",
    id: `eq.${classId}`,
    etablissement_id: `eq.${actor.schoolId}`,
    limit: "1",
  });
  if (!classes.length) throw new ErreurMetier("Classe introuvable.");
  const domainInput = asRow(data.domaines);
  const allowedDomains = new Set<string>(["", ...DOMAINES]);
  const entries = Object.entries(domainInput);
  if (entries.length > 100) throw new ErreurMetier("Trop de branches à modifier.");
  for (const [subjectId, value] of entries) {
    if (!uuidResultatsValide(subjectId) || typeof value !== "string" || !allowedDomains.has(value)) {
      throw new ErreurMetier("Un domaine scolaire est invalide.");
    }
  }
  const before = await select<Array<{ province: string; commune: string; code_ecole: string }>>(
    cfg.base, cfg.headers, "etablissements", {
      select: "province,commune,code_ecole",
      id: `eq.${actor.schoolId}`,
      limit: "1",
    },
  );
  await mutate(cfg.base, cfg.headers, "etablissements", "PATCH", {
    id: `eq.${actor.schoolId}`,
  }, { province, commune, code_ecole: code }, "return=minimal");
  for (const [subjectId, domain] of entries) {
    await mutate(cfg.base, cfg.headers, "matieres", "PATCH", {
      id: `eq.${subjectId}`,
      classe_id: `eq.${classId}`,
      etablissement_id: `eq.${actor.schoolId}`,
    }, { domaine: domain }, "return=minimal");
  }
  await journal(cfg.base, cfg.headers, actor, "Réglages du bulletin modifiés", "École",
    before[0] ?? {},
    { province, commune, code, classeId, domaines: domainInput });
  return { ok: true };
}

async function dispatch(
  cfg:NonNullable<ReturnType<typeof config>>,
  actor:Actor,
  action:Action,
  data:Row
):Promise<unknown>{
  switch(action){
    case "list-periods": return await listerPeriodes(cfg,actor);
    case "set-period-dates": return await definirDates(cfg,actor,data);
    case "list-classes": return await listerClasses(cfg,actor);
    case "list-subjects": return await listerMatieres(cfg,actor,requireUuid(data.classeId,"Choisissez une classe valide."));
    case "list-evaluations": return await listerEvaluations(cfg,actor,data);
    case "create-evaluation": return await creerEvaluation(cfg,actor,data);
    case "read-notes": return await lireNotes(cfg,actor,data);
    case "save-notes": return await enregistrerNotes(cfg,actor,data);
    case "submit-evaluation": return await soumettreEvaluation(cfg,actor,data);
    case "treat-evaluation": return await traiterEvaluation(cfg,actor,data);
    case "publish-term": return await publierTrimestre(cfg,actor,data);
    case "read-quarter": {
      const classId=requireUuid(data.classeId,"Choisissez une classe valide.");
      const periodId=requireUuid(data.periodeId,"Choisissez un trimestre valide.");
      return await actionBulletin(cfg,actor,classId,periodId);
    }
    case "read-annual": return await actionAnnual(cfg,actor,requireUuid(data.classeId,"Choisissez une classe valide."));
    case "parent-published": return await parentPublished(cfg,actor);
    case "read-bulletin-points": return await obtenirPoints(cfg,actor,data);
    case "generate-bulletins": return await genererBulletins(cfg,actor,data);
    case "save-bulletin-followup": return await enregistrerSuiviBulletin(cfg,actor,data);
    case "classify-evaluation": return await classerEvaluation(cfg,actor,data);
    case "bulletin-settings": return await reglerBulletin(cfg,actor,data);
  }
}

Deno.serve(async (request:Request)=>{
  const origin=request.headers.get("origin");
  const allowed=originesAutorisees(Deno.env.get("KS_ALLOWED_ORIGINS"));
  if(request.method==="OPTIONS"){
    if(!originePermise(origin,allowed))return new Response(null,{status:403});
    const headers:Record<string,string>={
      "access-control-allow-headers":"authorization, apikey, content-type, x-client-info",
      "access-control-allow-methods":"POST, OPTIONS",
      vary:"Origin"
    };
    if(origin)headers["access-control-allow-origin"]=origin;
    return new Response(null,{status:204,headers});
  }
  if(request.method!=="POST")return reply({ok:false,erreur:"method_not_allowed"},405,origin);
  if(!originePermise(origin,allowed))return reply({ok:false,erreur:"origin_not_allowed"},403);
  const token=request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if(!token)return reply({ok:false,erreur:"unauthorized"},401,origin);
  const cfg=config();if(!cfg)return reply({ok:false,erreur:"server_configuration_error"},500,origin);
  try{
    const raw=await request.text();
    if(new TextEncoder().encode(raw).byteLength>12000)return reply({ok:false,erreur:"request_too_large"},413,origin);
    let payload:unknown;try{payload=JSON.parse(raw);}catch{return reply({ok:false,erreur:"invalid_request"},400,origin);}
    const body=asRow(payload),action=body.action as Action;
    const actions:Action[]=["list-periods","set-period-dates","list-classes","list-subjects","list-evaluations",
      "create-evaluation","read-notes","save-notes","submit-evaluation","treat-evaluation","publish-term",
      "read-quarter","read-annual","parent-published","read-bulletin-points","generate-bulletins",
      "save-bulletin-followup","classify-evaluation","bulletin-settings"];
    if(!actions.includes(action))return reply({ok:false,erreur:"unknown_action"},400,origin);
    const user=await acteur(cfg,token,action);
    const data=asRow(body.data);
    const result=await dispatch(cfg,user,action,data);
    return reply(result,200,origin);
  }catch(error){
    if(error instanceof ErreurMetier)return reply({ok:false,erreur:error.message},200,origin);
    console.error("RESULTATS_ADMIN_ERROR",error instanceof Error?error.message:"unknown");
    return reply({ok:false,erreur:"Une erreur est survenue. Réessayez."},503,origin);
  }
});
