import { assertEquals } from "jsr:@std/assert@1";
import { normaliserEcolesOuvertes, originePermise, originesAutorisees } from "./inscriptions.ts";

Deno.test("liste uniquement les écoles qui ont au moins un niveau actif dans leur année courante", () => {
  const result = normaliserEcolesOuvertes(
    [
      { id: "a", nom: "École A", ville: null, annee_scolaire: "2026-2027" },
      { id: "b", nom: "École B", ville: "Kinshasa", annee_scolaire: "2026-2027" },
    ],
    [
      { etablissement_id: "a", annee_scolaire: "2026-2027", niveau: "10e" },
      { etablissement_id: "a", annee_scolaire: "2026-2027", niveau: "2e" },
      { etablissement_id: "a", annee_scolaire: "2026-2027", niveau: "2e" },
      { etablissement_id: "a", annee_scolaire: "2025-2026", niveau: "1re" },
    ],
  );
  assertEquals(result, [{
    id: "a",
    nom: "École A",
    ville: "",
    anneeScolaire: "2026-2027",
    niveaux: ["2e", "10e"],
  }]);
});

Deno.test("refuse les origines non déclarées et autorise les appels sans Origin", () => {
  const allowed = originesAutorisees("https://king-school.example, https://www.king-school.example");
  assertEquals(originePermise("https://king-school.example", allowed), true);
  assertEquals(originePermise("https://evil.example", allowed), false);
  assertEquals(originePermise(null, allowed), true);
});

Deno.test("uses local development origins only as a development default", () => {
  assertEquals(originesAutorisees(undefined), ["http://localhost:3000", "http://localhost:5173"]);
});
