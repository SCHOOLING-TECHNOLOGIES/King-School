import { z } from "zod";

import { supabase } from "@/integrations/supabase/client";
import { APPRECIATIONS, COLONNES, DECISIONS, DOMAINES, type Appreciations, type Colonne, type Decision, type ResultatRdc } from "@/lib/bulletin-rdc";

const id = z.string().uuid();
const nullableNumber = z.number().finite().nullable();

const periodeSchema = z.object({
  id,
  anneeScolaire: z.string(),
  trimestre: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  dateDebut: z.string().nullable(),
  dateFin: z.string().nullable(),
  publiee: z.boolean(),
});
const evaluationSchema = z.object({
  id, classeId: id, periodeId: id,
  trimestre: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  matiereId: id, matiere: z.string(), titre: z.string(),
  type: z.enum(["interrogation","devoir","dictee","composition","travail_pratique","autre"]),
  bareme: z.number().positive(), date: z.string(),
  statut: z.enum(["saisie","a_valider","a_corriger","validee"]),
  motifRetour: z.string(), periodePubliee: z.boolean(), colonne: z.string().nullable(),
});
const ligneNoteSchema = z.object({ eleveId:id, matricule:z.string(), nom:z.string(), valeur:z.number().nullable() });
const matiereBulletinSchema = z.object({
  matiereId:id, nom:z.string(), coefficient:z.number(), moyenne:nullableNumber, complet:z.boolean(),
});
const ligneBulletinSchema = z.object({
  eleveId:id, matricule:z.string(), nom:z.string(), moyenne:nullableNumber,
  rang:z.number().int().nullable(), complet:z.boolean(), matieres:z.array(matiereBulletinSchema),
});
const bulletinSchema = z.object({
  anneeScolaire:z.string(), trimestre:z.union([z.literal(1),z.literal(2),z.literal(3)]),
  publiee:z.boolean().optional(), completClasse:z.boolean(), rangsDisponibles:z.boolean(),
  lignes:z.array(ligneBulletinSchema),
});
const annuelSchema = z.object({
  anneeScolaire:z.string(), complet:z.boolean(), rangsDisponibles:z.boolean(),
  publiee:z.boolean().optional(), lignes:z.array(ligneBulletinSchema),
});
const classeSchema = z.object({
  id, anneeScolaire:z.string(), niveau:z.string(), section:z.string(),
  fraisUsd:z.number(), archivee:z.boolean(), nombreEleves:z.number().int().nonnegative(),
});
const matiereSchema = z.object({
  id, nom:z.string(), coefficient:z.number(), professeurId:id.nullable(),
  professeurNom:z.string().nullable(), domaine:z.string(),
});
const parentBulletinSchema = z.object({
  eleveId:id, nom:z.string(), matricule:z.string(),
  bulletins:z.array(z.object({
    anneeScolaire:z.string(), trimestre:z.union([z.literal(1),z.literal(2),z.literal(3)]),
    moyenne:nullableNumber, rang:z.number().int().nullable(), complet:z.boolean(),
    matieres:z.array(matiereBulletinSchema),
  })),
});
const successSchema = z.object({ok:z.literal(true)}).passthrough();
const failureSchema = z.object({ok:z.literal(false),erreur:z.string()}).strict();
const arrayOf = <T,>(schema:z.ZodType<T>) => z.array(schema);

export type PeriodeListe=z.infer<typeof periodeSchema>;
export type EvaluationListe=z.infer<typeof evaluationSchema>;
export type LigneNote=z.infer<typeof ligneNoteSchema>;
export type MatiereBulletin=z.infer<typeof matiereBulletinSchema>;
export type LigneBulletin=z.infer<typeof ligneBulletinSchema>;
export type BulletinCalcule=z.infer<typeof bulletinSchema>;
export type ClasseListe=z.infer<typeof classeSchema>;
export type MatiereListe=z.infer<typeof matiereSchema>;
export type BulletinParentListe=z.infer<typeof parentBulletinSchema>;

export interface PointsClasse {
  niveau: string;
  classe: string;
  annee: string;
  ecole: { nom: string; ville: string; province: string; commune: string; code: string };
  resultat: ResultatRdc;
  eleves: { id: string; matricule: string; nom: string; appreciations: Appreciations; decision: Decision }[];
  aClasser: { id: string; titre: string; matiere: string; date: string }[];
}

const appreciationValueSchema = z.enum(Object.keys(APPRECIATIONS) as [keyof typeof APPRECIATIONS, ...(keyof typeof APPRECIATIONS)[]]);
const decisionValueSchema = z.enum(Object.keys(DECISIONS) as [Decision, ...Decision[]]);
const resultatRdcSchema = z.object({
  matieres: z.array(z.object({
    id, nom: z.string(), coefficient: z.number(), domaine: z.string(),
  }).strict()),
  maxima: z.record(z.string(), z.number()),
  eleves: z.record(z.string(), z.object({
    points: z.record(z.string(), z.record(z.string(), z.number())),
    totaux: z.record(z.string(), z.object({
      points: z.number(), pourcentage: z.number(), place: z.number().int().nullable(),
    }).strict()),
  }).strict()),
  manques: z.array(z.object({
    matiere: z.string(), colonne: z.string(),
    raison: z.enum(["aucune","a_valider","notes"]),
    eleves: z.number().int().nonnegative(),
  }).strict()),
  nonClassees: z.number().int().nonnegative(),
}).strict();
const pointsClasseSchema = z.object({
  niveau: z.string(),
  classe: z.string(),
  annee: z.string(),
  ecole: z.object({
    nom: z.string(), ville: z.string(), province: z.string(), commune: z.string(), code: z.string(),
  }).strict(),
  resultat: resultatRdcSchema,
  eleves: z.array(z.object({
    id, matricule: z.string(), nom: z.string(),
    appreciations: z.record(z.enum(COLONNES), z.object({
      application: appreciationValueSchema.optional(),
      conduite: appreciationValueSchema.optional(),
    }).strict()),
    decision: decisionValueSchema,
  }).strict()),
  aClasser: z.array(z.object({
    id, titre: z.string(), matiere: z.string(), date: z.string(),
  }).strict()),
}).strict();
const pointsResponseSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), points: pointsClasseSchema }).strict(),
  failureSchema,
]);
const bulletinsResponseSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), nombre: z.number().int().nonnegative(), pdf: z.string().nullable() }).strict(),
  failureSchema,
]);

async function invoke<T>(action:string,data:Record<string,unknown>,schema:z.ZodType<T>):Promise<T>{
  const {data:payload,error}=await supabase.functions.invoke<unknown>("resultats-admin",{
    method:"POST",body:{action,data},
  });
  if(error)throw new Error("L'opération sur les résultats n'a pas abouti. Vérifiez votre connexion puis réessayez.");
  return schema.parse(payload);
}

export async function listerPeriodes():Promise<PeriodeListe[]>{
  return invoke("list-periods",{},arrayOf(periodeSchema));
}
export async function definirDatesPeriode(input:{data:{trimestre:1|2|3;dateDebut:string|null;dateFin:string|null}}){
  return invoke("set-period-dates",input.data,z.union([successSchema,failureSchema]));
}
export async function listerClasses():Promise<ClasseListe[]>{
  return invoke("list-classes",{},arrayOf(classeSchema));
}
export async function listerMatieres(input:{data:{classeId:string}}):Promise<MatiereListe[]>{
  return invoke("list-subjects",input.data,arrayOf(matiereSchema));
}
export async function listerEvaluations(input:{data:{classeId:string;periodeId:string}}):Promise<EvaluationListe[]>{
  return invoke("list-evaluations",input.data,arrayOf(evaluationSchema));
}
export async function creerEvaluation(input:{data:{
  classeId:string;periodeId:string;matiereId:string;titre:string;
  type:"interrogation"|"devoir"|"dictee"|"composition"|"travail_pratique"|"autre";
  bareme:number;date:string;colonne:string;
}}){
  const schema=z.union([z.object({ok:z.literal(true),id}).strict(),failureSchema]);
  return invoke("create-evaluation",input.data,schema);
}
const notesDetailSchema=z.object({
  ok:z.literal(true),evaluation:evaluationSchema,eleves:arrayOf(ligneNoteSchema),
}).strict();
export async function listerNotesEvaluation(input:{data:{evaluationId:string}}){
  const result=await invoke("read-notes",input.data,z.union([notesDetailSchema,failureSchema]));
  if(!result.ok)return null;
  return {evaluation:result.evaluation,eleves:result.eleves};
}
export async function enregistrerNotes(input:{data:{evaluationId:string;notes:{eleveId:string;valeur:number|null}[]}}){
  return invoke("save-notes",input.data,z.union([
    z.object({ok:z.literal(true),nombre:z.number().int().nonnegative()}).strict(),failureSchema
  ]));
}
export async function soumettreEvaluation(input:{data:{evaluationId:string}}){
  return invoke("submit-evaluation",input.data,z.union([successSchema,failureSchema]));
}
export async function traiterEvaluation(input:{data:{evaluationId:string;decision:"valider"|"retourner";motif:string}}){
  return invoke("treat-evaluation",input.data,z.union([successSchema,failureSchema]));
}
export async function publierTrimestre(input:{data:{periodeId:string}}){
  return invoke("publish-term",input.data,z.union([successSchema,failureSchema]));
}
export async function listerBulletinsPubliesParent():Promise<BulletinParentListe[]>{
  return invoke("parent-published",{},arrayOf(parentBulletinSchema));
}
export async function calculerBulletinTrimestre(input:{data:{classeId:string;periodeId:string}}):Promise<BulletinCalcule|null>{
  return invoke("read-quarter",input.data,bulletinSchema.nullable());
}
export async function calculerBilanAnnuel(input:{data:{classeId:string}}){
  return invoke("read-annual",input.data,annuelSchema.nullable());
}

export async function obtenirPoints(input:{data:{classeId:string}}){
  return await invoke("read-bulletin-points",input.data,pointsResponseSchema) as
    | {ok:true;points:PointsClasse}
    | {ok:false;erreur:string};
}
export async function genererBulletins(input:{data:{classeId:string;eleveIds:string[]}}){
  return await invoke("generate-bulletins",input.data,bulletinsResponseSchema);
}
export async function enregistrerSuiviBulletin(input:{data:{
  eleveId:string;appreciations:Appreciations;decision:Decision;
}}){
  return await invoke("save-bulletin-followup",input.data,z.union([successSchema,failureSchema]));
}
export async function classerEvaluation(input:{data:{evaluationId:string;colonne:Colonne}}){
  return await invoke("classify-evaluation",input.data,z.union([successSchema,failureSchema]));
}
export async function reglerBulletin(input:{data:{
  classeId:string;ecole:{province:string;commune:string;code:string};domaines:Record<string,""| (typeof DOMAINES)[number]>;
}}){
  return await invoke("bulletin-settings",input.data,z.union([successSchema,failureSchema]));
}
