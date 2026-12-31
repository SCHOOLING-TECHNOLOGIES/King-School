import { assertEquals } from "jsr:@std/assert@1";
import {
  cheminDossierValide,
  decoderPhotoJpeg,
  nomDossierSecurise,
  normaliserDetailsDossier,
  normaliserTelephoneDossier,
  roleDossierAutorise,
  uuidDossierValide,
} from "./dossiers.ts";

const school = "10000000-0000-4000-8000-000000000001";

Deno.test("seuls les profils Préfet, Direction et DA accèdent aux dossiers", () => {
  for (const role of ["dir", "direction", "admin"]) assertEquals(roleDossierAutorise(role), true);
  for (const role of ["prof", "parent", "disc", "surv", "caisse", "plateforme", "minedu_admin"]) {
    assertEquals(roleDossierAutorise(role), false);
  }
});

Deno.test("valide les UUID et cloisonne les chemins Storage dans un tenant", () => {
  assertEquals(uuidDossierValide(school), true);
  assertEquals(uuidDossierValide("bad"), false);
  assertEquals(cheminDossierValide(school, `${school}/photos/a.jpg`), true);
  assertEquals(cheminDossierValide(school, `${school}-other/photos/a.jpg`), false);
  assertEquals(cheminDossierValide(school, `${school}/../other/file.pdf`), false);
  assertEquals(cheminDossierValide(school, `${school}/photos//a.jpg`), false);
});

Deno.test("normalise les noms de dossier sans accents ni caractères spéciaux", () => {
  assertEquals(nomDossierSecurise("1re Primaire A"), "1re-Primaire-A");
  assertEquals(nomDossierSecurise("École des Élèves"), "Ecole-des-Eleves");
  assertEquals(nomDossierSecurise(""), "sans-nom");
});

Deno.test("normalise les téléphones RDC au format international", () => {
  assertEquals(normaliserTelephoneDossier("081 234 5678"), "+243812345678");
  assertEquals(normaliserTelephoneDossier("812345678"), "+243812345678");
  assertEquals(normaliserTelephoneDossier("+243812345678"), "+243812345678");
  assertEquals(normaliserTelephoneDossier("invalid"), null);
});

Deno.test("nettoie et valide les informations connues du dossier", () => {
  const result = normaliserDetailsDossier({
    lieuNaissance: "  Kinshasa ",
    provinceOrigine: "Kinshasa",
    pourcentage: "65,5",
    responsableTelephone: "081 234 5678",
    unknown: "discard me",
  });
  assertEquals(result.ok, true);
  if (result.ok) {
    assertEquals(result.details.lieuNaissance, "Kinshasa");
    assertEquals(result.details.pourcentage, "65.5");
    assertEquals(result.details.responsableTelephone, "+243812345678");
    assertEquals("unknown" in result.details, false);
  }
  assertEquals(normaliserDetailsDossier({ pourcentage: "120" }).ok, false);
  assertEquals(normaliserDetailsDossier({ groupeSanguin: "X" }).ok, false);
  assertEquals(normaliserDetailsDossier({ responsableNom: 12 }).ok, false);
});

Deno.test("n'accepte qu'une photo JPEG valide sous la limite", () => {
  const jpeg = "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAH/AP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAQUCcf/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQMBAT8B/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPwFH/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQAGPwJ//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPyF//9oADAMBAAIAAwAAABAD/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPxB//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPxB//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxB//9k=";
  assertEquals(decoderPhotoJpeg(jpeg) instanceof Uint8Array, true);
  assertEquals(decoderPhotoJpeg("not-a-photo"), null);
  assertEquals(decoderPhotoJpeg(null), null);
});
