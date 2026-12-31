import { assertEquals } from "jsr:@std/assert@1";
import {
  ASSISTANT_SUJETS,
  correspond,
  reconnaitreSujet,
  reponseRegle,
  sujetAutorise,
  sujetsDe,
  termesRecherche,
} from "./assistant.ts";

Deno.test("reconnaît les principaux sujets en français avec ou sans accents", () => {
  assertEquals(reconnaitreSujet("Combien d'élèves avons-nous ?"), "effectifs");
  assertEquals(reconnaitreSujet("Qui est absent aujourd'hui ?"), "absences");
  assertEquals(reconnaitreSujet("Quels incidents attendent une validation ?"), "incidents");
  assertEquals(reconnaitreSujet("Quelles évaluations restent à valider ?"), "evaluations");
  assertEquals(reconnaitreSujet("Comment le rang est-il calculé ?"), "regles");
  assertEquals(reconnaitreSujet("Quels justificatifs sont à traiter ?"), "justificatifs");
});

Deno.test("limite les sujets sensibles aux rôles prévus", () => {
  assertEquals(sujetAutorise("caisse", "recettes"), true);
  assertEquals(sujetAutorise("prof", "recettes"), false);
  assertEquals(sujetAutorise("parent", "effectifs"), false);
  assertEquals(sujetAutorise("prof", "horaire"), true);
  assertEquals(sujetAutorise("disc", "convocations"), true);
  assertEquals(sujetAutorise("minedu_admin", "effectifs"), false);
  assertEquals(sujetAutorise("dir", "unknown"), false);
  assertEquals(sujetsDe("parent"), []);
});

Deno.test("extrait un matricule et des termes de recherche simples", () => {
  assertEquals(termesRecherche("Cherche l'élève KS-26-0004"), ["ks-26-0004"]);
  assertEquals(termesRecherche("Cherche l'élève Aline Mwamba"), ["aline", "mwamba"]);
  assertEquals(termesRecherche("Montre-moi la fiche"), ["montre"]);
});

Deno.test("correspond exige que tous les termes se trouvent dans les champs", () => {
  assertEquals(correspond(["aline", "mwamba"], "Aline", "Mwamba", "KS-26-0001"), true);
  assertEquals(correspond(["aline", "andre"], "Aline", "Mwamba"), false);
  assertEquals(correspond([], "Aline"), false);
});

Deno.test("retourne des réponses de règles déterministes", () => {
  assertEquals(reponseRegle("Comment fonctionne le rang ?").includes("1, 1, 3"), true);
  assertEquals(reponseRegle("Que faire pour un impayé ?").includes("ne bloque jamais"), true);
});

Deno.test("les suggestions restent limitées aux sujets décrits", () => {
  assertEquals(Object.keys(ASSISTANT_SUJETS).length, 11);
});
