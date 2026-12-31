import { assert } from "jsr:@std/assert@1";
import { bulletinsPdf } from "./bulletins-pdf.ts";
import { calculerBulletins } from "./bulletin-rdc.ts";

Deno.test("génère un PDF de bulletin sans aucune donnée externe", async () => {
  const result = calculerBulletins({
    niveau: "Secondaire 1",
    matieres: [{id:"m1",nom:"Mathématiques",coefficient:2,domaine:"Domaine des mathématiques"}],
    evaluations: [{id:"v1",matiereId:"m1",colonne:"P1",bareme:20,validee:true}],
    notes: [{evaluationId:"v1",eleveId:"s1",valeur:15}],
    eleveIds: ["s1"],
  });
  const bytes = await bulletinsPdf({
    ecole:{nom:"LAB TEST SCHOOL A",ville:"Kinshasa",province:"Kinshasa",commune:"Limete",code:"LAB-A"},
    classe:"Secondaire 1 A",niveau:"Secondaire 1",anneeScolaire:"2026-2027",resultat:result,effectif:1,
    eleves:[{id:"s1",matricule:"KS-26-0001",nom:"Mwamba Aline",sexe:"F",dateNaissance:"2012-05-12",lieuNaissance:"Kinshasa",numeroPermanent:"",appreciations:{},decision:""}],
  });
  assert(bytes.length>1000);
  assert(new TextDecoder().decode(bytes.slice(0,8)).startsWith("%PDF"));
});
