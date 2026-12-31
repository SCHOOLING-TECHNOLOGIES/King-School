export interface EleveResultat {
  id: string;
  matricule: string;
  nom: string;
  postnom: string | null;
  prenom: string;
}

export interface MatiereResultat {
  id: string;
  nom: string;
  coefficient: number;
}

export interface EvaluationResultat {
  id: string;
  matiere_id: string;
  bareme: number;
  statut: string;
}

export interface NoteResultat {
  evaluation_id: string;
  student_id: string;
  valeur: number;
}

export interface MatiereBulletinPublic {
  matiereId: string;
  nom: string;
  coefficient: number;
  moyenne: number | null;
  complet: boolean;
}

export interface LigneBulletinPublic {
  eleveId: string;
  matricule: string;
  nom: string;
  moyenne: number | null;
  rang: number | null;
  complet: boolean;
  matieres: MatiereBulletinPublic[];
}

export interface BulletinPeriodePublic {
  anneeScolaire: string;
  trimestre: 1 | 2 | 3;
  publiee: boolean;
  completClasse: boolean;
  rangsDisponibles: boolean;
  lignes: LigneBulletinPublic[];
}

export interface BulletinAnnuelPublic {
  anneeScolaire: string;
  complet: boolean;
  rangsDisponibles: boolean;
  publiee: boolean;
  lignes: LigneBulletinPublic[];
}

export function normaliserMatriculePublic(input: string): string | null {
  const match = input.toUpperCase().trim().match(/^KS[\s-]*(\d{2})[\s-]*(\d{1,4})$/);
  return match ? `KS-${match[1]}-${match[2]!.padStart(4, "0")}` : null;
}

export function calculerBulletinPeriodePublic(input: {
  anneeScolaire: string;
  trimestre: number;
  publiee: boolean;
  eleves: EleveResultat[];
  matieres: MatiereResultat[];
  evaluations: EvaluationResultat[];
  notes: NoteResultat[];
}): BulletinPeriodePublic {
  const notesParCle = new Map(
    input.notes.map((note) => [`${note.evaluation_id}:${note.student_id}`, Number(note.valeur)]),
  );
  const evaluations = input.evaluations;
  const lignes = input.eleves.map((eleve) => {
    const matieres = input.matieres.map((matiere) => {
      const evaluationsMatiere = evaluations.filter((evaluation) => evaluation.matiere_id === matiere.id);
      const valeurs = evaluationsMatiere.map((evaluation) => {
        const valeur = notesParCle.get(`${evaluation.id}:${eleve.id}`);
        return valeur === undefined ? null : (valeur / Number(evaluation.bareme)) * 20;
      });
      const obtenues = valeurs.filter((value): value is number => value !== null);
      const moyenne = obtenues.length
        ? Math.round((obtenues.reduce((sum, value) => sum + value, 0) / obtenues.length) * 100) / 100
        : null;
      return {
        matiereId: matiere.id,
        nom: matiere.nom,
        coefficient: Number(matiere.coefficient),
        moyenne,
        complet: evaluationsMatiere.length > 0 && obtenues.length === evaluationsMatiere.length,
      };
    });
    const notesDisponibles = matieres.filter((matiere) => matiere.moyenne !== null);
    const poids = notesDisponibles.reduce((sum, matiere) => sum + matiere.coefficient, 0);
    const moyenne = poids
      ? Math.round((notesDisponibles.reduce((sum, matiere) => sum + matiere.moyenne! * matiere.coefficient, 0) / poids) * 100) / 100
      : null;
    const complet = evaluations.length > 0 &&
      evaluations.every((evaluation) => notesParCle.has(`${evaluation.id}:${eleve.id}`));
    return {
      eleveId: eleve.id,
      matricule: eleve.matricule,
      nom: [eleve.nom, eleve.postnom, eleve.prenom].filter(Boolean).join(" "),
      moyenne,
      rang: null,
      complet,
      matieres,
    };
  });

  const completClasse = lignes.length > 0 && evaluations.length > 0 && lignes.every((ligne) => ligne.complet);
  const toutesValidees = evaluations.length > 0 && evaluations.every((evaluation) => evaluation.statut === "validee");
  const rangsDisponibles = completClasse && toutesValidees;
  if (rangsDisponibles) attribuerRangs(lignes);

  return {
    anneeScolaire: input.anneeScolaire,
    trimestre: input.trimestre as 1 | 2 | 3,
    publiee: input.publiee,
    completClasse,
    rangsDisponibles,
    lignes,
  };
}

function attribuerRangs(lignes: LigneBulletinPublic[]): void {
  const triees = [...lignes]
    .filter((ligne) => ligne.moyenne !== null)
    .sort((a, b) => b.moyenne! - a.moyenne!);
  let rang = 0;
  let precedente: number | null = null;
  for (let index = 0; index < triees.length; index++) {
    const ligne = triees[index];
    if (!ligne) continue;
    if (ligne.moyenne !== precedente) rang = index + 1;
    ligne.rang = rang;
    precedente = ligne.moyenne;
  }
}

export function calculerBulletinAnnuelPublic(
  anneeScolaire: string,
  periodes: BulletinPeriodePublic[],
): BulletinAnnuelPublic | null {
  if (periodes.length !== 3 || periodes.some((periode) => !periode)) return null;
  const trimestres = periodes;
  const personnes = trimestres[0]?.lignes ?? [];
  const lignes = personnes.map((eleve) => {
    const matieres = eleve.matieres.map((matiere) => {
      const lignesMatiere = trimestres.map((periode) =>
        periode.lignes.find((ligne) => ligne.eleveId === eleve.eleveId)?.matieres.find(
          (item) => item.matiereId === matiere.matiereId,
        )
      );
      const valeurs = lignesMatiere.map((item) => item?.moyenne ?? null);
      const complet = valeurs.every((value) => value !== null) && lignesMatiere.every((item) => item?.complet);
      const moyenne = complet
        ? Math.round((valeurs.reduce((sum, value) => sum + (value ?? 0), 0) / 3) * 100) / 100
        : null;
      return { ...matiere, moyenne, complet };
    });
    const valides = matieres.filter((matiere) => matiere.moyenne !== null);
    const poids = valides.reduce((sum, matiere) => sum + matiere.coefficient, 0);
    const moyenne = poids
      ? Math.round((valides.reduce((sum, matiere) => sum + matiere.moyenne! * matiere.coefficient, 0) / poids) * 100) / 100
      : null;
    return {
      ...eleve,
      moyenne,
      rang: null,
      complet: matieres.length > 0 && matieres.every((matiere) => matiere.complet),
      matieres,
    };
  });
  const complet = lignes.length > 0 && lignes.every((ligne) => ligne.complet) &&
    trimestres.every((periode) => periode.completClasse);
  const rangsDisponibles = complet && trimestres.every((periode) => periode.rangsDisponibles);
  if (rangsDisponibles) attribuerRangs(lignes);
  return {
    anneeScolaire,
    complet,
    rangsDisponibles,
    publiee: trimestres.every((periode) => periode.publiee),
    lignes,
  };
}
