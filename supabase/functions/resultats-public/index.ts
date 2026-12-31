import {
  originePermise,
  originesAutorisees,
  normaliserCodeDossier,
} from "../_shared/inscriptions.ts";
import {
  calculerBulletinAnnuelPublic,
  calculerBulletinPeriodePublic,
  normaliserMatriculePublic,
  type EleveResultat,
  type EvaluationResultat,
  type MatiereResultat,
  type NoteResultat,
} from "../_shared/resultats-public.ts";

type Row = Record<string, unknown>;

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

function configuration(): { base: string; headers: Record<string, string> } | null {
  const base = Deno.env.get("SUPABASE_URL")?.replace(/\/+$/, "");
  const secret = defaultKey("SUPABASE_SECRET_KEYS");
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const key = secret ?? legacy ?? null;
  if (!base || !key) return null;
  const headers: Record<string, string> = { apikey: key };
  if (!secret && legacy) headers.authorization = `Bearer ${legacy}`;
  return { base, headers };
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
  if (!response.ok) throw new Error("database_read_failed");
  return await response.json() as T[];
}

async function readAll<T>(
  base: string,
  headers: Record<string, string>,
  table: string,
  parameters: Record<string, string>,
): Promise<T[]> {
  const url = api(base, table);
  for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, value);
  const rows: T[] = [];
  const pageSize = 1000;
  for (let page = 0; page < 100; page++) {
    const start = page * pageSize;
    const response = await fetch(url, {
      headers: { ...headers, range: `${start}-${start + pageSize - 1}`, "range-unit": "items" },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error("database_read_failed");
    const current = await response.json() as T[];
    rows.push(...current);
    if (current.length < pageSize) return rows;
  }
  throw new Error("result_set_too_large");
}

async function empreinte(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function limiter(request: Request, base: string, headers: Record<string, string>): Promise<void> {
  const ip = request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "inconnu";
  const visitor = (await empreinte(`kin-school:${ip}`)).slice(0, 32);
  const response = await fetch(api(base, "rpc/compter_tentative"), {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ _cle: `resultats:${visitor}`, _max: 30, _minutes: 15 }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("rate_limit_unavailable");
  if (await response.json() !== true) {
    throw new Error("rate_limit_reached");
  }
}

function normaliserCode(input: string): string | null {
  return normaliserCodeDossier(input);
}

async function calculerPeriode(
  base: string,
  headers: Record<string, string>,
  schoolId: string,
  classId: string,
  period: { id: string; annee_scolaire: string; trimestre: number; publiee: boolean },
) {
  const [schools, classes, eleves, matieres, evaluations] = await Promise.all([
    readRows<Array<{ id: string; nom: string; annee_scolaire: string; actif: boolean; resultats_en_ligne: boolean }>>(
      base, headers, "etablissements", {
        select: "id,nom,annee_scolaire,actif,resultats_en_ligne",
        id: `eq.${schoolId}`,
        limit: "1",
      },
    ),
    readRows<Array<{ id: string }>>(base, headers, "classes", {
      select: "id",
      id: `eq.${classId}`,
      etablissement_id: `eq.${schoolId}`,
      limit: "1",
    }),
    readAll<EleveResultat>(base, headers, "students", {
      select: "id,matricule,nom,postnom,prenom",
      etablissement_id: `eq.${schoolId}`,
      classe_id: `eq.${classId}`,
      archive: "eq.false",
      order: "nom.asc,prenom.asc",
    }),
    readAll<MatiereResultat>(base, headers, "matieres", {
      select: "id,nom,coefficient",
      etablissement_id: `eq.${schoolId}`,
      classe_id: `eq.${classId}`,
      order: "nom.asc",
    }),
    readAll<EvaluationResultat>(base, headers, "evaluations", {
      select: "id,matiere_id,bareme,statut",
      etablissement_id: `eq.${schoolId}`,
      classe_id: `eq.${classId}`,
      periode_id: `eq.${period.id}`,
    }),
  ]);
  if (!schools[0]?.actif || !schools[0]?.resultats_en_ligne || !classes.length) {
    throw new Error("public_results_unavailable");
  }
  const evaluationIds = evaluations.map((evaluation) => evaluation.id);
  const notes = evaluationIds.length
    ? await readAll<NoteResultat>(base, headers, "notes", {
      select: "evaluation_id,student_id,valeur",
      etablissement_id: `eq.${schoolId}`,
      evaluation_id: `in.(${evaluationIds.join(",")})`,
    })
    : [];
  return calculerBulletinPeriodePublic({
    anneeScolaire: period.annee_scolaire,
    trimestre: period.trimestre,
    publiee: period.publiee,
    eleves,
    matieres,
    evaluations,
    notes,
  });
}

async function consulter(
  request: Request,
  base: string,
  headers: Record<string, string>,
  input: unknown,
): Promise<unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, erreur: "Matricule ou code incorrect. Vérifiez la fiche remise par l'école." };
  }
  const body = input as Row;
  const rawMatricule = typeof body.matricule === "string" ? body.matricule : "";
  const rawCode = typeof body.code === "string" ? body.code : "";
  if (rawMatricule.length > 40 || rawCode.length > 40) {
    return { ok: false, erreur: "Matricule ou code incorrect. Vérifiez la fiche remise par l'école." };
  }
  await limiter(request, base, headers);
  const matricule = normaliserMatriculePublic(rawMatricule);
  const code = normaliserCode(rawCode);
  const refusal = "Matricule ou code incorrect. Vérifiez la fiche remise par l'école.";
  if (!matricule || !code) return { ok: false, erreur: refusal };

  const hash = await empreinte(code);
  const accesses = await readRows<Array<{ student_id: string }>>(base, headers, "acces_resultats", {
    select: "student_id",
    empreinte: `eq.${hash}`,
    limit: "1",
  });
  if (!accesses[0]?.student_id) return { ok: false, erreur: refusal };

  const students = await readRows<Array<{
    id: string;
    etablissement_id: string;
    classe_id: string | null;
    nom: string;
    postnom: string | null;
    prenom: string;
  }>>(base, headers, "students", {
    select: "id,etablissement_id,classe_id,nom,postnom,prenom",
    id: `eq.${accesses[0].student_id}`,
    matricule: `eq.${matricule}`,
    archive: "eq.false",
    limit: "1",
  });
  const student = students[0];
  if (!student) return { ok: false, erreur: refusal };

  const schools = await readRows<Array<{
    nom: string;
    annee_scolaire: string;
    actif: boolean;
    resultats_en_ligne: boolean;
  }>>(base, headers, "etablissements", {
    select: "nom,annee_scolaire,actif,resultats_en_ligne",
    id: `eq.${student.etablissement_id}`,
    limit: "1",
  });
  const school = schools[0];
  if (!school?.actif) return { ok: false, erreur: refusal };
  if (!school.resultats_en_ligne) {
    return { ok: false, erreur: "Votre école ne publie pas les résultats en ligne pour le moment." };
  }

  const resultats = {
    ecole: school.nom,
    anneeScolaire: school.annee_scolaire,
    matricule,
    nom: [student.nom, student.postnom, student.prenom].filter(Boolean).join(" "),
    classe: "Sans classe",
    trimestres: [] as {
      titre: string;
      effectif: number;
      moyenne: number | null;
      rang: number | null;
      complet: boolean;
      matieres: ReturnType<typeof calculerBulletinPeriodePublic>["lignes"][number]["matieres"];
    }[],
  };

  if (!student.classe_id) return { ok: true, resultats };

  const classes = await readRows<Array<{ id: string; niveau: string; section: string }>>(base, headers, "classes", {
    select: "id,niveau,section",
    id: `eq.${student.classe_id}`,
    etablissement_id: `eq.${student.etablissement_id}`,
    limit: "1",
  });
  const classe = classes[0];
  if (!classe) return { ok: true, resultats };
  resultats.classe = `${classe.niveau} ${classe.section}`;

  const periodes = await readRows<Array<{
    id: string;
    annee_scolaire: string;
    trimestre: 1 | 2 | 3;
    publiee: boolean;
  }>>(base, headers, "periodes_scolaires", {
    select: "id,annee_scolaire,trimestre,publiee",
    etablissement_id: `eq.${student.etablissement_id}`,
    annee_scolaire: `eq.${school.annee_scolaire}`,
    publiee: "eq.true",
    order: "trimestre.asc",
    limit: "3",
  });

  const bulletins = [];
  for (const period of periodes) {
    const bulletin = await calculerPeriode(base, headers, student.etablissement_id, student.classe_id, period);
    if (bulletin.publiee) bulletins.push(bulletin);
  }
  const titrePeriode = (trimestre: number) => trimestre === 1 ? "1er trimestre" : `${trimestre}e trimestre`;
  for (const bulletin of bulletins) {
    const line = bulletin.lignes.find((item) => item.eleveId === student.id);
    if (line) {
      resultats.trimestres.push({
        titre: titrePeriode(bulletin.trimestre),
        effectif: bulletin.lignes.length,
        moyenne: line.moyenne,
        rang: line.rang,
        complet: line.complet,
        matieres: line.matieres,
      });
    }
  }

  if (bulletins.length === 3) {
    const annual = calculerBulletinAnnuelPublic(school.annee_scolaire, bulletins);
    const line = annual?.lignes.find((item) => item.eleveId === student.id);
    if (annual?.publiee && line) {
      resultats.trimestres.push({
        titre: "Bilan annuel",
        effectif: annual.lignes.length,
        moyenne: line.moyenne,
        rang: line.rang,
        complet: line.complet,
        matieres: line.matieres,
      });
    }
  }
  return { ok: true, resultats };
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
  const config = configuration();
  if (!config) return reply({ ok: false, erreur: "server_configuration_error" }, 500, origin);
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 4096) {
      return reply({ ok: false, erreur: "request_too_large" }, 413, origin);
    }
    let body: unknown;
    try { body = JSON.parse(raw); } catch {
      return reply({ ok: false, erreur: "Matricule ou code incorrect. Vérifiez la fiche remise par l'école." }, 200, origin);
    }
    const result = await consulter(request, config.base, config.headers, body);
    return reply(result, 200, origin);
  } catch (error) {
    if (error instanceof Error && error.message === "rate_limit_reached") {
      return reply({ ok: false, erreur: "Trop d'essais. Réessayez dans 15 minutes." }, 200, origin);
    }
    console.error("RESULTATS_PUBLIC_ERROR", error instanceof Error ? error.message : "unknown");
    return reply({ ok: false, erreur: "Les résultats ne se sont pas chargés. Vérifiez votre connexion Internet, puis réessayez." }, 503, origin);
  }
});
