import { assertEquals } from "jsr:@std/assert@1";
import {
  autoriserMutationScolarite,
  estUuidScolarite,
  normaliserIdentiteScolarite,
  normaliserTelephoneScolarite,
  validerCreationClasseScolarite,
  validerCreationEleveScolarite,
  validerCreationMatiereScolarite,
  validerDetailsScolarite,
  validerConvocationScolarite,
  validerHoraireScolarite,
  validerModificationEleve,
  validerUuidEtBool,
} from "./scolarite-admin.ts";

const id = "10000000-0000-4000-8000-000000000001";
const student = {
  nom: "Mwamba",
  postnom: "",
  prenom: "Aline",
  classeId: id,
  dateNaissance: "2012-05-12",
  sexe: "F",
  adresse: "Kinshasa",
  parents: [],
  details: { nationalite: "Congolaise", pourcentage: "75", pereTelephone: "081 234 5678", ignored: "x" },
  photo: null,
};

Deno.test("les rôles et actions de mutation respectent les autorisations prévues", () => {
  assertEquals(autoriserMutationScolarite("dir", "create-class"), true);
  assertEquals(autoriserMutationScolarite("direction", "create-class"), false);
  for (const role of ["dir", "direction", "admin"]) {
    assertEquals(autoriserMutationScolarite(role, "create-student"), true);
    assertEquals(autoriserMutationScolarite(role, "edit-student"), true);
    assertEquals(autoriserMutationScolarite(role, "archive-student"), true);
    assertEquals(autoriserMutationScolarite(role, "change-class"), true);
  }
  for (const role of ["prof", "parent", "disc", "surv", "caisse", "plateforme"]) {
    assertEquals(autoriserMutationScolarite(role, "create-student"), false);
  }
  assertEquals(autoriserMutationScolarite("admin", "delete-database"), false);
  for (const action of ["read-dossier", "produce-fiche", "save-dossier", "list-class-documents", "generate-fiches", "read-document"]) {
    for (const role of ["dir", "direction", "admin"]) {
      assertEquals(autoriserMutationScolarite(role, action), true);
    }
    for (const role of ["prof", "parent", "disc", "surv", "caisse"]) {
      assertEquals(autoriserMutationScolarite(role, action), false);
    }
  }
});

Deno.test("la classe valide les niveaux, sections normalisées et montants", () => {
  assertEquals(validerCreationClasseScolarite({ niveau: "1re Primaire", section: " a ", fraisUsd: 25 }), {
    ok: true, value: { niveau: "1re Primaire", section: "A", fraisUsd: 25 },
  });
  assertEquals(validerCreationClasseScolarite({ niveau: "Unknown", section: "A", fraisUsd: 25 }).ok, false);
  assertEquals(validerCreationClasseScolarite({ niveau: "1re Primaire", section: "", fraisUsd: 25 }).ok, false);
});

Deno.test("les détails filtrent les champs inconnus et normalisent les téléphones", () => {
  const result = validerDetailsScolarite({ nationalite: "Congolaise", pereTelephone: "081 234 5678", ignored: "x" });
  assertEquals(result.ok, true);
  if (result.ok) {
    assertEquals(result.value.pereTelephone, "+243812345678");
    assertEquals("ignored" in result.value, false);
  }
  assertEquals(validerDetailsScolarite({ provinceOrigine: "Province inventée" }).ok, false);
  assertEquals(validerDetailsScolarite({ pourcentage: "120" }).ok, false);
});

Deno.test("l'inscription étudiant valide les données sensibles et rejette les parents hors format", () => {
  const result = validerCreationEleveScolarite(student);
  assertEquals(result.ok, true);
  assertEquals(validerCreationEleveScolarite({ ...student, parents: ["not-a-uuid"] }).ok, false);
  assertEquals(validerCreationEleveScolarite({ ...student, photo: "not-jpeg" }).ok, false);
  assertEquals(validerCreationEleveScolarite({ ...student, nom: "X" }).ok, false);
});

Deno.test("la matière valide classe, coefficient, professeur et domaine", () => {
  assertEquals(validerCreationMatiereScolarite({ classeId: id, nom: "Mathématiques", coefficient: 2, professeurId: null, domaine: "" }).ok, true);
  assertEquals(validerCreationMatiereScolarite({ classeId: id, nom: "Mathématiques", coefficient: 0, professeurId: null, domaine: "" }).ok, false);
  assertEquals(validerCreationMatiereScolarite({ classeId: id, nom: "Mathématiques", coefficient: 2, professeurId: null, domaine: "Nope" }).ok, false);
});

Deno.test("les actions d'archivage exigent un UUID et un booléen", () => {
  assertEquals(validerUuidEtBool({ classeId: id, archivee: true }, "classeId", "archivee"), true);
  assertEquals(validerUuidEtBool({ classeId: id, archivee: "true" }, "classeId", "archivee"), false);
  assertEquals(estUuidScolarite(id), true);
  assertEquals(estUuidScolarite("nope"), false);
});

Deno.test("la modification conserve la validation du formulaire de fiche", () => {
  assertEquals(validerModificationEleve({ eleveId: id, nom: "Kanku", postnom: "", prenom: "Joel", dateNaissance: null, sexe: null, adresse: "" }).ok, true);
  assertEquals(validerModificationEleve({ eleveId: id, nom: "", prenom: "Joel" }).ok, false);
});

Deno.test("les identités sont comparées après normalisation et sans confondre les dates", () => {
  assertEquals(normaliserIdentiteScolarite({ nom: "M'Bala", postnom: "  ", prenom: "Élie" }), "m bala elie");
  assertEquals(normaliserTelephoneScolarite("081 234 5678"), "+243812345678");
  assertEquals(normaliserTelephoneScolarite("bad"), null);
});

Deno.test("les permissions Convocations et Horaires sont séparées par rôle", () => {
  for (const role of ["dir", "direction", "disc", "parent"]) {
    assertEquals(autoriserMutationScolarite(role, "list-convocations"), true);
  }
  assertEquals(autoriserMutationScolarite("admin", "list-convocations"), true);
  for (const role of ["prof", "surv", "caisse"]) {
    assertEquals(autoriserMutationScolarite(role, "list-convocations"), false);
  }
  for (const role of ["dir", "disc"]) {
    assertEquals(autoriserMutationScolarite(role, "create-convocation"), true);
    assertEquals(autoriserMutationScolarite(role, "close-convocation"), true);
  }
  assertEquals(autoriserMutationScolarite("parent", "consult-convocation"), true);
  for (const role of ["dir", "direction", "disc", "prof", "surv"]) {
    assertEquals(autoriserMutationScolarite(role, "list-schedules"), true);
  }
  assertEquals(autoriserMutationScolarite("parent", "list-schedules"), false);
  assertEquals(autoriserMutationScolarite("admin", "list-schedules"), true);
  assertEquals(autoriserMutationScolarite("caisse", "list-schedules"), true);
  assertEquals(autoriserMutationScolarite("dir", "set-schedule"), true);
  assertEquals(autoriserMutationScolarite("direction", "set-schedule"), false);
});

Deno.test("les convocations valident UUID, texte et date réelle", () => {
  const valide = validerConvocationScolarite({
    eleveId: id, motif: "Absences répétées", message: "Veuillez rencontrer la Direction.", date: "2027-01-05",
  });
  console.log("CONVOCATION_VALIDATION_DIAGNOSTIC", valide);
  assertEquals(valide.ok, true);
  assertEquals(validerConvocationScolarite({
    eleveId: id, motif: "x", message: "Message suffisant", date: "2027-01-05",
  }).ok, false);
  assertEquals(validerConvocationScolarite({
    eleveId: id, motif: "Motif valable", message: "Message suffisant", date: "2027-02-30",
  }).ok, false);
});

Deno.test("les horaires valident jours, périodes et plages cohérentes", () => {
  const valid = { classeId: id, matiereId: id, jour: 1, periode: 2, heureDebut: "08:00", heureFin: "08:50" };
  const valide = validerHoraireScolarite(valid);
  console.log("HORAIRE_VALIDATION_DIAGNOSTIC", valide);
  assertEquals(valide.ok, true);
  assertEquals(validerHoraireScolarite({ ...valid, jour: 8 }).ok, false);
  assertEquals(validerHoraireScolarite({ ...valid, periode: 25 }).ok, false);
  assertEquals(validerHoraireScolarite({ ...valid, heureDebut: "09:00", heureFin: "08:50" }).ok, false);
  assertEquals(validerHoraireScolarite({ ...valid, heureDebut: null, heureFin: "08:50" }).ok, false);
  assertEquals(validerHoraireScolarite({ ...valid, heureDebut: null, heureFin: null }).ok, true);
});
