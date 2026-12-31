import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const require = createRequire(process.env.PLAYWRIGHT_REQUIRE_BASE || process.cwd() + "/package.json");
const { chromium } = require("playwright");

const BASE_URL = (process.env.KS_E2E_BASE_URL || "http://127.0.0.1:4173").replace(/\/$/, "");
const SUPABASE_URL = process.env.SUPABASE_URL || "";
const PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "";
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const SCHOOL_A = "10000000-0000-4000-8000-000000000001";
const SCHOOL_B = "10000000-0000-4000-8000-000000000002";
const CLASS_A = "20000000-0000-4000-8000-000000000001";
const FIXTURE_ACTOR = "00000000-0000-4000-8000-000000000001";
const BUCKET = "dossiers-eleves";
const TEST_IP = "203.0.113.44";
const VISITOR_HASH = createHash("sha256").update("kin-school:" + TEST_IP).digest("hex").slice(0, 32);
const RUN_PREFIX = "KS-E2E-" + randomBytes(6).toString("hex").toUpperCase();
const result = { runPrefix: RUN_PREFIX, project: "King School Security Lab", checks: [], http: [], cleanup: null };
const createdUsers = [];
let admin;
let browser;
let originalSchoolA;
let primaryActorId = FIXTURE_ACTOR;

function pass(name, details = "") {
  result.checks.push({ name, status: "passed", details });
  console.log("PASS " + name + (details ? " — " + details : ""));
}

function requireOk(error, message) {
  if (error) throw new Error(message + ": " + (error.message || String(error)));
}

async function createStaff(schoolId, label) {
  const phone = "+2439" + randomBytes(4).toString("hex").replace(/[a-f]/gi, "7").slice(0, 8);
  const email = phone.replace(/\D/g, "") + "@tel.scolink.local";
  const password = randomBytes(24).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  requireOk(error, "Création du compte de test " + label);
  assert.ok(data.user?.id, "Auth admin n'a pas retourné d'identité de test");
  const user = { id: data.user.id, phone, email, password, label };
  createdUsers.push(user);

  const { error: profileError } = await admin.from("profiles").upsert({
    id: user.id,
    nom: "KING SCHOOL E2E " + label,
    telephone: phone,
    actif: true,
    doit_changer_mdp: false,
  }, { onConflict: "id" });
  requireOk(profileError, "Création du profil " + label);

  const { error: roleError } = await admin.from("user_roles").upsert({
    user_id: user.id,
    role: "dir",
    etablissement_id: schoolId,
  }, { onConflict: "user_id" });
  requireOk(roleError, "Attribution du rôle Direction " + label);
  return user;
}

async function login(page, user) {
  await page.goto(BASE_URL + "/auth");
  await page.getByLabel("Numéro de téléphone").fill(user.phone);
  await page.getByLabel("Mot de passe").fill(user.password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL("**/app/**", { timeout: 30000 });
  await page.goto(BASE_URL + "/app/inscriptions");
  await page.getByRole("heading", { name: "Inscriptions en ligne" }).waitFor({ timeout: 30000 });
}

async function createPublicRequest(page, firstName, dob) {
  await page.goto(BASE_URL + "/inscription");
  await page.locator('select[name="etablissementId"]').waitFor();
  await page.waitForFunction((schoolId) => {
    const select = document.querySelector('select[name="etablissementId"]');
    return Boolean(select && [...select.options].some((option) => option.value === schoolId));
  }, SCHOOL_A, { timeout: 30000 });

  await page.locator('select[name="etablissementId"]').selectOption(SCHOOL_A);
  await page.locator('select[name="niveau"]').selectOption({ label: "Secondaire 1" });
  await page.locator('[name="nom"]').fill(RUN_PREFIX);
  await page.locator('[name="postnom"]').fill("LAB");
  await page.locator('[name="prenom"]').fill(firstName);
  await page.locator('[name="sexe"]').selectOption("F");
  await page.locator('[name="dateNaissance"]').fill(dob);
  await page.locator('[name="adresse"]').fill("Avenue de recette HTTP, Kinshasa");

  await page.locator('[name="lieuNaissance"]').fill("Kinshasa");
  await page.locator('[name="nationalite"]').fill("Congolaise");
  await page.locator('[name="provinceOrigine"]').selectOption("Kinshasa");
  await page.locator('[name="commune"]').fill("Masina");
  await page.locator('[name="ville"]').fill("Kinshasa");
  await page.locator('[name="responsableNom"]').fill("Responsable E2E");
  await page.locator('[name="responsableLien"]').selectOption("Père");
  await page.locator('[name="responsableTelephone"]').fill("0812345678");

  const jpeg = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 32;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas JPEG indisponible");
    context.fillStyle = "#286090";
    context.fillRect(0, 0, 32, 32);
    context.fillStyle = "#ffffff";
    context.fillRect(8, 8, 16, 16);
    return canvas.toDataURL("image/jpeg").split(",")[1];
  });
  await page.locator('input[type="file"]').first().setInputFiles({
    name: "king-school-e2e.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(jpeg, "base64"),
  });
  await page.getByAltText("Photo de l'élève").waitFor({ state: "visible", timeout: 15000 });

  await page.getByRole("button", { name: "Envoyer la demande" }).click();
  await page.waitForFunction(() => document.body.innerText.includes("Demande envoyée à"), undefined, { timeout: 30000 });
  const body = await page.locator("body").innerText();
  const match = body.match(/INS-[A-Z0-9]{5}-[A-Z0-9]{5}/);
  assert.ok(match, "Le formulaire n'a pas affiché de numéro de dossier");
  return { code: match[0], dob, firstName };
}

async function captureCrossTenantRequest(page, demandId) {
  let captured = null;
  const capture = (request) => {
    const haystack = request.url() + "\n" + (request.postData() || "");
    if (haystack.includes(demandId)) {
      captured = {
        url: request.url(),
        method: request.method(),
        headers: request.headers(),
        postData: request.postData(),
      };
    }
  };
  page.on("request", capture);
  const row = page.getByRole("button").filter({ hasText: RUN_PREFIX }).filter({ hasText: "Refus" }).first();
  await row.click();
  await page.getByRole("button", { name: "Refuser…" }).waitFor({ timeout: 20000 });
  await page.waitForTimeout(500);
  page.off("request", capture);
  return captured;
}

async function cleanup() {
  if (!admin) return;
  const paths = new Set();
  try {
    const { data: demands, error: demandsError } = await admin.from("demandes_inscription")
      .select("photo_chemin")
      .eq("etablissement_id", SCHOOL_A)
      .eq("nom", RUN_PREFIX);
    requireOk(demandsError, "Lecture des photos à nettoyer");
    for (const row of demands || []) if (row.photo_chemin) paths.add(row.photo_chemin);

    const { data: students, error: studentsError } = await admin.from("students")
      .select("id,photo_url")
      .eq("etablissement_id", SCHOOL_A)
      .eq("nom", RUN_PREFIX);
    requireOk(studentsError, "Lecture des élèves à nettoyer");
    const studentIds = (students || []).map((student) => student.id);
    for (const student of students || []) if (student.photo_url) paths.add(student.photo_url);

    if (studentIds.length) {
      const { data: docs, error: docsError } = await admin.from("documents_eleves")
        .select("chemin")
        .eq("etablissement_id", SCHOOL_A)
        .in("student_id", studentIds);
      requireOk(docsError, "Lecture des documents à nettoyer");
      for (const doc of docs || []) if (doc.chemin) paths.add(doc.chemin);
    }

    if (paths.size) {
      const { error } = await admin.storage.from(BUCKET).remove([...paths]);
      requireOk(error, "Suppression des octets Storage de recette");
    }

    const { data: cleanupData, error: cleanupError } = await admin.rpc("ks_e2e_cleanup_inscriptions", {
      _etablissement_id: SCHOOL_A,
      _run_prefix: RUN_PREFIX,
      _acteur_id: primaryActorId,
      _visiteur_hash: VISITOR_HASH,
    });
    requireOk(cleanupError, "Nettoyage SQL borné au Lab");
    result.cleanup = { storageObjectsRemoved: paths.size, database: cleanupData || {} };

    for (const user of createdUsers) {
      const { error } = await admin.auth.admin.deleteUser(user.id);
      if (error && !/not found|does not exist/i.test(error.message || "")) {
        throw new Error("Suppression du compte E2E " + user.label + ": " + error.message);
      }
    }

    if (originalSchoolA) {
      const { error } = await admin.from("etablissements").update({
        inscriptions_ouvertes: originalSchoolA.inscriptions_ouvertes,
        resultats_en_ligne: originalSchoolA.resultats_en_ligne,
      }).eq("id", SCHOOL_A);
      requireOk(error, "Restauration des réglages de l'école A");
    }

    const { data: remainingRequests, error: remainingError } = await admin.from("demandes_inscription")
      .select("id").eq("etablissement_id", SCHOOL_A).eq("nom", RUN_PREFIX);
    requireOk(remainingError, "Vérification finale des demandes");
    assert.equal((remainingRequests || []).length, 0, "Des demandes E2E restent dans le Lab");
    result.cleanup.verifiedNoRequestsRemain = true;
  } catch (error) {
    result.cleanup = { ...(result.cleanup || {}), error: error.message };
    throw error;
  }
}

async function main() {
  assert.ok(SUPABASE_URL.includes("rwlauafxswyuxwortzeo.supabase.co"), "SUPABASE_URL doit viser uniquement King School Security Lab");
  assert.ok(PUBLISHABLE_KEY, "SUPABASE_PUBLISHABLE_KEY manquante");
  assert.ok(SERVICE_ROLE_KEY, "SUPABASE_SERVICE_ROLE_KEY manquante");

  admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const publicClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: school, error: schoolError } = await admin.from("etablissements")
    .select("id,inscriptions_ouvertes,resultats_en_ligne")
    .eq("id", SCHOOL_A)
    .single();
  requireOk(schoolError, "Vérification de l'école A du Lab");
  originalSchoolA = school;
  const { error: openError } = await admin.from("etablissements").update({
    inscriptions_ouvertes: true,
    resultats_en_ligne: true,
  }).eq("id", SCHOOL_A);
  requireOk(openError, "Ouverture temporaire des fonctions publiques de l'école A");

  const userA = await createStaff(SCHOOL_A, "A");
  const userB = await createStaff(SCHOOL_B, "B");
  primaryActorId = userA.id;

  browser = await chromium.launch({ headless: true });
  const publicContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    extraHTTPHeaders: { "x-forwarded-for": TEST_IP },
  });
  const publicPage = await publicContext.newPage();
  const network = [];
  const trackNetwork = (request) => {
    if (request.url().startsWith(BASE_URL)) {
      network.push({ method: request.method(), url: request.url() });
    }
  };
  publicPage.on("request", trackNetwork);

  const refused = await createPublicRequest(publicPage, "Refus", "2012-05-12");
  pass("HTTP public — dépôt d'une demande avec photo");
  await publicPage.getByRole("button", { name: "Inscrire un autre enfant" }).click();
  const accepted = await createPublicRequest(publicPage, "Acceptee", "2013-06-13");
  pass("HTTP public — second dépôt séparé");

  await publicPage.getByRole("button", { name: "Suivre mon dossier" }).click();
  await publicPage.getByLabel("Numéro de dossier").fill(refused.code);
  await publicPage.getByLabel("Date de naissance de l'élève").fill(refused.dob);
  await publicPage.getByRole("button", { name: "Voir mon dossier" }).click();
  await publicPage.waitForFunction((name) => document.body.innerText.includes(name), "Refus", { timeout: 30000 });
  pass("HTTP public — suivi par numéro secret et date de naissance");

  const { data: demandRows, error: demandRowsError } = await admin.from("demandes_inscription")
    .select("id,nom,prenom,photo_chemin,statut")
    .eq("etablissement_id", SCHOOL_A)
    .eq("nom", RUN_PREFIX);
  requireOk(demandRowsError, "Lecture de contrôle des demandes créées");
  assert.equal((demandRows || []).length, 2, "Le Lab ne contient pas les deux demandes E2E attendues");
  const refusedRow = demandRows.find((row) => row.prenom === "Refus");
  const acceptedRow = demandRows.find((row) => row.prenom === "Acceptee");
  assert.ok(refusedRow?.id && refusedRow.photo_chemin, "La demande à refuser ne contient pas de photo");
  assert.ok(acceptedRow?.id && acceptedRow.photo_chemin, "La demande à accepter ne contient pas de photo");

  const staffAContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    extraHTTPHeaders: { "x-forwarded-for": TEST_IP },
  });
  const staffAPage = await staffAContext.newPage();
  const staffNetwork = [];
  staffAPage.on("request", (request) => {
    if (request.url().startsWith(BASE_URL)) {
      staffNetwork.push({ method: request.method(), url: request.url() });
    }
  });
  await login(staffAPage, userA);
  const bodyA = await staffAPage.locator("body").innerText();
  assert.ok(bodyA.includes("Refus") && bodyA.includes("Acceptee"), "La Direction A ne voit pas ses deux demandes");
  pass("HTTP authentifié — liste des demandes par la Direction A");

  const crossTenantRequest = await captureCrossTenantRequest(staffAPage, refusedRow.id);
  assert.ok(crossTenantRequest, "Impossible de capturer l'appel HTTP de lecture du dossier");
  const displayedPhotoCount = await staffAPage.getByAltText("Photo de l'élève").count();
  assert.ok(displayedPhotoCount > 0, "Le handler de lecture n'a pas affiché la photo privée téléchargée");
  pass("HTTP authentifié — lecture du dossier et téléchargement de la photo privée");

  const bSignIn = await publicClient.auth.signInWithPassword({ email: userB.email, password: userB.password });
  requireOk(bSignIn.error, "Obtention du JWT de test Direction B");
  assert.ok(bSignIn.data.session?.access_token, "Le compte B n'a pas de session de test");

  const staffBContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    extraHTTPHeaders: { "x-forwarded-for": TEST_IP },
  });
  const staffBPage = await staffBContext.newPage();
  await login(staffBPage, userB);
  const bodyB = await staffBPage.locator("body").innerText();
  assert.ok(!bodyB.includes(RUN_PREFIX), "L'école B voit une demande de l'école A");

  const replayHeaders = { ...crossTenantRequest.headers };
  delete replayHeaders.host;
  delete replayHeaders["content-length"];
  replayHeaders.authorization = "Bearer " + bSignIn.data.session.access_token;
  replayHeaders.origin = BASE_URL;
  replayHeaders.referer = BASE_URL + "/app/inscriptions";
  const replayOptions = {
    method: crossTenantRequest.method,
    headers: replayHeaders,
  };
  if (crossTenantRequest.postData && crossTenantRequest.method !== "GET") {
    replayOptions.data = crossTenantRequest.postData;
  }
  const replay = await staffBContext.request.fetch(crossTenantRequest.url, replayOptions);
  const replayBody = await replay.text();
  assert.ok(replay.status() < 500, "La tentative inter-écoles a déclenché une erreur serveur");
  assert.match(replayBody, /Demande introuvable/i, "La lecture inter-écoles n'a pas été refusée par le filtre tenant");
  pass("HTTP inter-écoles — B ne peut pas lire la demande A, même avec son identifiant");

  const refusalButton = staffAPage.getByRole("button", { name: "Refuser…" });
  await refusalButton.click();
  await staffAPage.getByLabel("Motif du refus, visible par la famille").fill("Dossier de recette refusé.");
  await staffAPage.getByRole("button", { name: "Refuser la demande" }).click();
  await staffAPage.waitForFunction(() => document.body.innerText.includes("Demande refusée."), undefined, { timeout: 30000 });
  const { data: refusedAfter, error: refusedAfterError } = await admin.from("demandes_inscription")
    .select("statut,photo_chemin")
    .eq("id", refusedRow.id)
    .single();
  requireOk(refusedAfterError, "Vérification de l'opération de refus");
  assert.equal(refusedAfter.statut, "refusee");
  assert.equal(refusedAfter.photo_chemin, null, "La référence photo n'a pas été effacée après succès Storage");
  const refusedPhoto = await admin.storage.from(BUCKET).download(refusedRow.photo_chemin);
  assert.ok(refusedPhoto.error, "La photo refusée est encore téléchargeable depuis Storage");
  pass("HTTP authentifié — refus et suppression effective des octets photo");

  const acceptRow = staffAPage.getByRole("button").filter({ hasText: RUN_PREFIX }).filter({ hasText: "Acceptee" }).first();
  await acceptRow.click();
  await staffAPage.getByLabel("Classe de l'élève").selectOption(CLASS_A);
  await staffAPage.getByRole("button", { name: "Accepter et donner le matricule" }).click();
  await staffAPage.waitForFunction(() => document.body.innerText.includes("Élève inscrit. Matricule"), undefined, { timeout: 30000 });

  const { data: student, error: studentError } = await admin.from("students")
    .select("id,matricule,photo_url")
    .eq("etablissement_id", SCHOOL_A)
    .eq("nom", RUN_PREFIX)
    .eq("prenom", "Acceptee")
    .single();
  requireOk(studentError, "Vérification de l'élève créé");
  assert.ok(student.matricule, "Aucun matricule n'a été attribué");
  const { data: documentRows, error: documentError } = await admin.from("documents_eleves")
    .select("chemin,type")
    .eq("etablissement_id", SCHOOL_A)
    .eq("student_id", student.id);
  requireOk(documentError, "Vérification du document d'élève");
  const fiche = (documentRows || []).find((row) => row.type === "fiche");
  assert.ok(fiche?.chemin, "Le PDF de fiche n'a pas été rangé par le handler");
  const photoBytes = await admin.storage.from(BUCKET).download(student.photo_url);
  requireOk(photoBytes.error, "Lecture des octets de la photo acceptée");
  assert.ok(photoBytes.data.size > 0, "La photo acceptée est vide");
  const pdfBytes = await admin.storage.from(BUCKET).download(fiche.chemin);
  requireOk(pdfBytes.error, "Lecture des octets du PDF rangé");
  assert.ok(pdfBytes.data.size > 0, "Le PDF rangé est vide");
  pass("HTTP authentifié — acceptation, matricule et upload Storage de la fiche PDF");

  // Remplacement depuis le véritable écran Dossier élève : nouvel upload, suppression de l'ancien objet et régénération du PDF.
  const anciennePhoto = student.photo_url;
  assert.ok(anciennePhoto, "L'élève accepté n'a pas conservé de photo initiale");
  await staffAPage.goto(BASE_URL + "/app/eleves");
  await staffAPage.getByLabel("Rechercher un élève").fill(RUN_PREFIX);
  const ligneEleve = staffAPage.getByRole("button").filter({ hasText: RUN_PREFIX }).first();
  await ligneEleve.waitFor({ state: "visible", timeout: 30000 });
  await ligneEleve.click();
  await staffAPage.getByRole("button", { name: "Compléter le dossier" }).waitFor({ timeout: 30000 });
  await staffAPage.getByRole("button", { name: "Compléter le dossier" }).click();
  const saisieDossier = staffAPage.locator("form").filter({ hasText: "Enregistrer le dossier" });
  await saisieDossier.getByRole("button", { name: "Enregistrer le dossier" }).waitFor({ timeout: 20000 });
  const jpegRemplacement = await staffAPage.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 32;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas JPEG de remplacement indisponible");
    context.fillStyle = "#a02040";
    context.fillRect(0, 0, 32, 32);
    context.fillStyle = "#ffffff";
    context.fillRect(5, 5, 22, 22);
    return canvas.toDataURL("image/jpeg").split(",")[1];
  });
  await saisieDossier.locator('input[type="file"]').setInputFiles({
    name: "king-school-e2e-replacement.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(jpegRemplacement, "base64"),
  });
  await saisieDossier.getByRole("button", { name: "Enregistrer le dossier" }).click();
  await staffAPage.waitForFunction(() => document.body.innerText.includes("Dossier enregistré."), undefined, { timeout: 30000 });
  const { data: studentAfterReplacement, error: replacementError } = await admin.from("students")
    .select("photo_url")
    .eq("id", student.id)
    .eq("etablissement_id", SCHOOL_A)
    .single();
  requireOk(replacementError, "Vérification du remplacement de photo");
  assert.ok(studentAfterReplacement.photo_url && studentAfterReplacement.photo_url !== anciennePhoto, "Le chemin de la photo n'a pas changé");
  const anciennePhotoApres = await admin.storage.from(BUCKET).download(anciennePhoto);
  assert.ok(anciennePhotoApres.error, "L'ancienne photo est encore présente après remplacement");
  const nouvellePhotoApres = await admin.storage.from(BUCKET).download(studentAfterReplacement.photo_url);
  requireOk(nouvellePhotoApres.error, "Téléchargement de la nouvelle photo");
  assert.ok(nouvellePhotoApres.data.size > 0, "La nouvelle photo est vide");
  const { data: ficheApres, error: ficheApresError } = await admin.from("documents_eleves")
    .select("chemin")
    .eq("etablissement_id", SCHOOL_A)
    .eq("student_id", student.id)
    .eq("type", "fiche")
    .single();
  requireOk(ficheApresError, "Vérification du PDF après remplacement");
  const pdfApres = await admin.storage.from(BUCKET).download(ficheApres.chemin);
  requireOk(pdfApres.error, "Téléchargement du PDF régénéré après remplacement");
  assert.ok(pdfApres.data.size > 0, "Le PDF régénéré est vide");
  pass("HTTP authentifié — remplacement de photo : nouvel objet lisible, ancien supprimé, PDF régénéré");

  const resultsPage = await publicContext.newPage();
  await resultsPage.goto(BASE_URL + "/resultat");
  await resultsPage.getByLabel("Matricule").fill(student.matricule);
  await resultsPage.getByLabel("Code personnel").fill(accepted.code);
  await resultsPage.getByRole("button", { name: "Voir les résultats" }).click();
  await resultsPage.waitForFunction((name) =>
    document.body.innerText.includes(name) &&
    (document.body.innerText.includes("Pas encore de résultats") || document.body.innerText.includes("Moyenne générale")),
    RUN_PREFIX,
    { timeout: 30000 },
  );
  pass("HTTP public — consultation des résultats par matricule et code");

  result.http = network.concat(staffNetwork);
  assert.ok(result.http.length >= 8, "Trop peu d'échanges HTTP capturés pour valider le parcours complet");
  assert.ok(result.http.some((item) => item.method !== "GET"), "Aucun échange HTTP d'écriture ou d'action n'a été capturé");
  pass("Traçabilité HTTP — " + result.http.length + " échanges applicatifs observés");

  await publicContext.close();
  await staffAContext.close();
  await staffBContext.close();
}

try {
  await main();
} catch (error) {
  result.checks.push({ name: "HTTP E2E", status: "failed", details: error.message });
  console.error("FAIL " + error.stack);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  try {
    await cleanup();
    pass("Nettoyage — comptes, demandes, élèves, PDF, photos et limiteurs");
  } catch (error) {
    console.error("CLEANUP FAIL " + error.stack);
    process.exitCode = 1;
  }
  writeFileSync(process.env.KS_E2E_RESULT_PATH || "/tmp/king-school-e2e-result.json", JSON.stringify(result, null, 2));
}
