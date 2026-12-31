import { assertEquals } from "jsr:@std/assert@1";
import { fichePdf, texteFichePdf, type FichePdfSource } from "./fiche-pdf.ts";

const fiche: FichePdfSource = {
  ecole: "KING SCHOOL",
  anneeScolaire: "2026-2027",
  statut: "inscrit",
  motifRefus: "",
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

Deno.test("normalise les caractères hors Latin-1 sans bloquer le PDF", () => {
  assertEquals(texteFichePdf("Élève — Mwamba"), "Élève — Mwamba");
  assertEquals(texteFichePdf("Ngɔ"), "Ngo");
});

Deno.test("produit une fiche PDF imprimable sans photo", async () => {
  const pdf = await fichePdf(fiche, null);
  assertEquals(new TextDecoder().decode(pdf.slice(0, 8)).startsWith("%PDF-"), true);
  assertEquals(pdf.length > 1000, true);
});

Deno.test("produit une fiche PDF avec photo JPEG fournie", async () => {
  // 1×1 JPEG, petit mais valide pour le décodeur pdf-lib.
  const jpeg = Uint8Array.from(atob("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAH/AP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAQUCcf/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQMBAT8B/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPwFH/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQAGPwJ//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPyF//9oADAMBAAIAAwAAABAD/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPxB//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPxB//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxB//9k="), (c) => c.charCodeAt(0));
  const pdf = await fichePdf(fiche, jpeg);
  assertEquals(new TextDecoder().decode(pdf.slice(0, 8)).startsWith("%PDF-"), true);
});
