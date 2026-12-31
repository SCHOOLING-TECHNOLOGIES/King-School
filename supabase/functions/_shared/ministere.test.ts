import { assert, assertEquals } from "jsr:@std/assert@1";

import { ministereStatsFlagsApproved, ministereStatsReleaseAllowed, normaliserStatistiquesMinistere } from "./ministere.ts";

Deno.test("accepts the expected Lab response when all aggregate groups are suppressed", () => {
  const stats = normaliserStatistiquesMinistere({
    ecoles: null,
    classes: null,
    enseignants: null,
    total: { nom: "Ensemble", eleves: null, filles: null, garcons: null },
    presence: null,
    parVille: [],
    parNiveau: [],
  });

  assert(stats !== null);
  assertEquals(stats.total.eleves, null);
  assertEquals(stats.parVille.length, 0);
  assertEquals(stats.parNiveau.length, 0);
});

Deno.test("accepts groups only when count and school threshold are met", () => {
  const stats = normaliserStatistiquesMinistere({
    ecoles: 8,
    classes: 24,
    enseignants: 12,
    total: { nom: "Ensemble", eleves: 600, filles: 300, garcons: 300 },
    presence: 85.4,
    parVille: [{ nom: "Kinshasa", eleves: 600, filles: 300, garcons: 300, ecoles: 8 }],
    parNiveau: [{ nom: "Primaire", eleves: 300, filles: 150, garcons: 150 }],
  });

  assert(stats !== null);
  assertEquals(stats.parVille[0].ecoles, 8);
});

Deno.test("rejects a global count below the suppression threshold", () => {
  const stats = normaliserStatistiquesMinistere({
    ecoles: 2,
    classes: null,
    enseignants: null,
    total: { nom: "Ensemble", eleves: null, filles: null, garcons: null },
    presence: null,
    parVille: [],
    parNiveau: [],
  });

  assertEquals(stats, null);
});

Deno.test("rejects a city group with fewer than five schools", () => {
  const stats = normaliserStatistiquesMinistere({
    ecoles: 7,
    classes: 15,
    enseignants: 8,
    total: { nom: "Ensemble", eleves: 500, filles: 250, garcons: 250 },
    presence: 82,
    parVille: [{ nom: "Ville test", eleves: 10, filles: 5, garcons: 5, ecoles: 1 }],
    parNiveau: [],
  });

  assertEquals(stats, null);
});

Deno.test("rejects partial sex disclosure when one side is suppressed", () => {
  const stats = normaliserStatistiquesMinistere({
    ecoles: 7,
    classes: 15,
    enseignants: 8,
    total: { nom: "Ensemble", eleves: 7, filles: 7, garcons: null },
    presence: null,
    parVille: [],
    parNiveau: [],
  });

  assertEquals(stats, null);
});

Deno.test("rejects extra potentially identifying fields", () => {
  const stats = normaliserStatistiquesMinistere({
    ecoles: 8,
    classes: 24,
    enseignants: 12,
    total: { nom: "Ensemble", eleves: 600, filles: 300, garcons: 300 },
    presence: 85.4,
    parVille: [],
    parNiveau: [],
    schools: [{ name: "Sensitive School", id: "uuid" }],
  });

  assertEquals(stats, null);
});


Deno.test("requires both explicit Ministry feature and policy flags", () => {
  assertEquals(ministereStatsFlagsApproved("true", "true"), true);
  assertEquals(ministereStatsFlagsApproved("true", "false"), false);
  assertEquals(ministereStatsFlagsApproved("false", "true"), false);
  assertEquals(ministereStatsFlagsApproved(undefined, "true"), false);
});

Deno.test("keeps Ministry statistics unavailable even when environment flags are true", () => {
  assertEquals(ministereStatsReleaseAllowed("true", "true"), false);
});
