export interface MatiereBulletin {
  matiereId: string;
  nom: string;
  coefficient: number;
  moyenne: number | null;
  complet: boolean;
}

export interface LigneBulletin {
  eleveId: string;
  matricule: string;
  nom: string;
  moyenne: number | null;
  rang: number | null;
  complet: boolean;
  matieres: MatiereBulletin[];
}

export interface BulletinTrimestre {
  anneeScolaire: string;
  trimestre: 1 | 2 | 3;
  publiee: boolean;
  completClasse: boolean;
  rangsDisponibles: boolean;
  lignes: LigneBulletin[];
}

export interface BulletinAnnuel {
  anneeScolaire: string;
  complet: boolean;
  rangsDisponibles: boolean;
  publiee: boolean;
  lignes: LigneBulletin[];
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function normaliserCodeResultats(input: string): string | null {
  let code = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length === 13 && code.startsWith("INS")) code = code.slice(3);
  return code.length === 10 && [...code].every((c) => CODE_ALPHABET.includes(c))
    ? code
    : null;
}

export function normaliserMatriculeResultats(input: string): string | null {
  const match = input.toUpperCase().trim().match(/^KS[\s-]*(\d{2})[\s-]*(\d{1,4})$/);
  return match ? `KS-${match[1]}-${match[2]!.padStart(4, "0")}` : null;
}

export interface EleveSource {
  id: string;
  matricule: string;
  nom: string;
  postnom: string;
  prenom: string;
}

export interface MatiereSource {
  id: string;
  nom: string;
  coefficient: number | string;
}

export interface EvaluationSource {
  id: string;
  matiere_id: string;
  bareme: number | string;
  statut: string;
}

export interface NoteSource {
  evaluation_id: string;
  student_id: string;
  valeur: number | string;
}

export function calculerBulletinClasse(input: {
  anneeScolaire: string;
  trimestre: 1 | 2 | 3;
  publiee: boolean;
  eleves: EleveSource[];
  matieres: MatiereSource[];
  evaluations: EvaluationSource[];
  notes: NoteSource[];
}): BulletinTrimestre {
  const noteParCle = new Map(
    input.notes.map((note) => [
      `${note.evaluation_id}:${note.student_id}`,
      Number(note.valeur),
    ]),
  );

  const lignes = input.eleves.map((eleve): LigneBulletin => {
    const matieres = input.matieres.map((matiere): MatiereBulletin => {
      const evaluations = input.evaluations.filter((evaluation) => evaluation.matiere_id === matiere.id);
      const values = evaluations.map((evaluation) => {
        const value = noteParCle.get(`${evaluation.id}:${eleve.id}`);
        return value === undefined ? null : (value / Number(evaluation.bareme)) * 20;
      });
      const obtained = values.filter((value): value is number => value !== null);
      const average = obtained.length
        ? Math.round((obtained.reduce((sum, value) => sum + value, 0) / obtained.length) * 100) / 100
        : null;
      return {
        matiereId: matiere.id,
        nom: matiere.nom,
        coefficient: Number(matiere.coefficient),
        moyenne: average,
        complet: evaluations.length > 0 && obtained.length === evaluations.length,
      };
    });

    const available = matieres.filter((matiere) => matiere.moyenne !== null);
    const weight = available.reduce((sum, matiere) => sum + matiere.coefficient, 0);
    const average = weight
      ? Math.round((available.reduce((sum, matiere) => sum + matiere.moyenne! * matiere.coefficient, 0) / weight) * 100) / 100
      : null;
    const complete = input.evaluations.length > 0 &&
      input.evaluations.every((evaluation) => noteParCle.has(`${evaluation.id}:${eleve.id}`));

    return {
      eleveId: eleve.id,
      matricule: eleve.matricule,
      nom: [eleve.nom, eleve.postnom, eleve.prenom].filter(Boolean).join(" "),
      moyenne: average,
      rang: null,
      complet: complete,
      matieres,
    };
  });

  const completClasse = lignes.length > 0 &&
    input.evaluations.length > 0 &&
    lignes.every((ligne) => ligne.complet);
  const toutesValidees = input.evaluations.length > 0 &&
    input.evaluations.every((evaluation) => evaluation.statut === "validee");
  const rangsDisponibles = completClasse && toutesValidees;

  if (rangsDisponibles) attribuerRangs(lignes);

  return {
    anneeScolaire: input.anneeScolaire,
    trimestre: input.trimestre,
    publiee: input.publiee,
    completClasse,
    rangsDisponibles,
    lignes,
  };
}

function attribuerRangs(lignes: LigneBulletin[]): void {
  const tries = [...lignes]
    .filter((ligne) => ligne.moyenne !== null)
    .sort((a, b) => b.moyenne! - a.moyenne!);
  let rang = 0;
  let precedente: number | null = null;
  for (let index = 0; index < tries.length; index++) {
    const ligne = tries[index];
    if (!ligne) continue;
    if (ligne.moyenne !== precedente) rang = index + 1;
    ligne.rang = rang;
    precedente = ligne.moyenne;
  }
}

export function calculerBulletinAnnuel(bulletins: BulletinTrimestre[]): BulletinAnnuel | null {
  if (bulletins.length !== 3) return null;
  const firstRows = bulletins[0]?.lignes ?? [];
  const lignes = firstRows.map((student): LigneBulletin => {
    const matieres = student.matieres.map((matiere): MatiereBulletin => {
      const terms = bulletins.map((bulletin) =>
        bulletin.lignes.find((row) => row.eleveId === student.eleveId)
          ?.matieres.find((row) => row.matiereId === matiere.matiereId)
      );
      const values = terms.map((term) => term?.moyenne ?? null);
      const complete = values.every((value) => value !== null) &&
        terms.every((term) => term?.complet === true);
      const average = complete
        ? Math.round((values.reduce((sum, value) => sum + (value ?? 0), 0) / 3) * 100) / 100
        : null;
      return { ...matiere, moyenne: average, complet: complete };
    });
    const available = matieres.filter((matiere) => matiere.moyenne !== null);
    const weight = available.reduce((sum, matiere) => sum + matiere.coefficient, 0);
    const average = weight
      ? Math.round((available.reduce((sum, matiere) => sum + matiere.moyenne! * matiere.coefficient, 0) / weight) * 100) / 100
      : null;
    return {
      ...student,
      moyenne: average,
      rang: null,
      complet: matieres.length > 0 && matieres.every((matiere) => matiere.complet),
      matieres,
    };
  });

  const complet = lignes.length > 0 &&
    lignes.every((ligne) => ligne.complet) &&
    bulletins.every((bulletin) => bulletin.completClasse);
  const rangsDisponibles = complet && bulletins.every((bulletin) => bulletin.rangsDisponibles);
  if (rangsDisponibles) attribuerRangs(lignes);

  return {
    anneeScolaire: bulletins[0]!.anneeScolaire,
    complet,
    rangsDisponibles,
    publiee: bulletins.every((bulletin) => bulletin.publiee),
    lignes,
  };
}
