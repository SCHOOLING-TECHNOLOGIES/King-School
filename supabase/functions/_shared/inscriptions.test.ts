import { assertEquals } from "jsr:@std/assert@1";
import {
  normaliserCodeDossier,
  normaliserEcolesOuvertes,
  normaliserIdentitePublique,
  originePermise,
  originesAutorisees,
  validerDemandePublique,
} from "./inscriptions.ts";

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

Deno.test("inclut le domaine Vercel vérifié sans ouvrir les origines", () => {
  const allowed = originesAutorisees(undefined);
  assertEquals(allowed.includes("https://king-school-frontend.vercel.app"), true);
  assertEquals(allowed.includes("https://unknown.example"), false);
});

Deno.test("uses local development origins only as a development default", () => {
  assertEquals(originesAutorisees(undefined), ["http://localhost:3000", "http://localhost:5173", "https://king-school-frontend.vercel.app"]);
});

const demandeValide = () => ({
  numero: "ABCDE-23456",
  etablissementId: "10000000-0000-4000-8000-000000000001",
  niveau: "Secondaire 1",
  nom: "Mwamba",
  postnom: "",
  prenom: "Aline",
  sexe: "F",
  dateNaissance: "2012-05-12",
  adresse: "Avenue des Écoles 12",
  details: {
    lieuNaissance: "Kinshasa",
    nationalite: "Congolaise",
    provinceOrigine: "Kinshasa",
    commune: "Limete",
    ville: "Kinshasa",
    responsableNom: "Mwamba Pierre",
    responsableLien: "Père",
    responsableTelephone: "0812345678",
  },
  photo: null,
});

Deno.test("normalise a dossier code with punctuation and INS prefix", () => {
  assertEquals(normaliserCodeDossier("INS-ABCDE-23456"), "ABCDE23456");
  assertEquals(normaliserCodeDossier("abcde 23456"), "ABCDE23456");
  assertEquals(normaliserCodeDossier("ABCDO-23456"), null);
});

Deno.test("validates the public registration payload and normalises contact fields", () => {
  const result = validerDemandePublique(demandeValide());
  assertEquals(result.ok, true);
  if (result.ok) {
    assertEquals(result.value.numero, "ABCDE23456");
    assertEquals(result.value.details.responsableTelephone, "+243812345678");
  }
});

Deno.test("rejects impossible dates, missing required fields and invalid relationships", () => {
  const impossibleDate = validerDemandePublique({ ...demandeValide(), dateNaissance: "2012-02-31" });
  assertEquals(impossibleDate.ok, false);
  const missing = demandeValide();
  delete (missing.details as Record<string, string>).responsableNom;
  assertEquals(validerDemandePublique(missing).ok, false);
  const badRelationship = demandeValide();
  badRelationship.details.responsableLien = "Ami";
  assertEquals(validerDemandePublique(badRelationship).ok, false);
});

Deno.test("normalises student identity without confusing accents or spacing", () => {
  assertEquals(
    normaliserIdentitePublique({ nom: "  M'Bala ", postnom: " Jean ", prenom: "Élie" }),
    "m bala jean elie",
  );
});
