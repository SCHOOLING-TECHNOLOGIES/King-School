import { assertEquals } from "jsr:@std/assert@1";
import { fichePdf, texteFichePdf, type FichePdfSource } from "./fiche-pdf.ts";

const fiche: FichePdfSource = {
  ecole: "KING SCHOOL",
  anneeScolaire: "2026-2027",
  statut: "inscrit",
  matricule: "KS-26-0001",
  classe: "1re Primaire A",
  nom: "Mwamba",
  postnom: "",
  prenom: "Aline",
  sexe: "F",
  dateNaissance: "2012-05-12",
  adresse: "Avenue des Écoles, Limete",
  details: {
    lieuNaissance: "Kinshasa",
    nationalite: "Congolaise",
    provinceOrigine: "Kinshasa",
    commune: "Limete",
    ville: "Kinshasa",
    responsableNom: "Mwamba Pierre",
    responsableLien: "Père",
    responsableTelephone: "+243812345678",
  },
  date: "2026-12-31T10:00:00.000Z",
};

Deno.test("normalise les caractères non pris en charge par les polices PDF", () => {
  assertEquals(texteFichePdf("Élève — Mwamba"), "Élève — Mwamba");
  assertEquals(texteFichePdf("Ngɔ"), "Ngo");
});

Deno.test("génère une fiche PDF imprimable sans photo", async () => {
  const pdf = await fichePdf(fiche, null);
  assertEquals(new TextDecoder().decode(pdf.slice(0, 8)).startsWith("%PDF-"), true);
  assertEquals(pdf.length > 1000, true);
});
