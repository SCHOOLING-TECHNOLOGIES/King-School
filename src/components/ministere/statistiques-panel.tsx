import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { Carte, TitreSection } from "@/components/ks/carte";
import { Button } from "@/components/ui/button";
import { telechargerCsv } from "@/lib/export-csv";
import { obtenirStatistiquesMinistere, type GroupeAnonymeMinistere } from "@/lib/ministere-catalog";

const nombre = (n: number) => new Intl.NumberFormat("fr-FR").format(n);
const NIVEAUX = ["Maternelle", "Primaire", "EB", "CTEB", "Humanités"];
const rangNiveau = (nom: string) => {
  const cycle = NIVEAUX.findIndex((n) => nom.toLowerCase().includes(n.toLowerCase()));
  return (cycle < 0 ? 9 : cycle) * 100 + (Number.parseInt(nom, 10) || 0);
};

function Chiffre({ libelle, valeur }: { libelle: string; valeur: string }) {
  return (
    <div className="flex flex-col gap-0.5 px-3 py-3 md:px-4">
      <dt className="text-xs text-muted-foreground">{libelle}</dt>
      <dd className="font-display text-2xl font-extrabold tabular-nums">{valeur}</dd>
    </div>
  );
}

function Repartition({ titre, groupes, detail }: { titre: string; groupes: Array<GroupeAnonymeMinistere & { ecoles?: number }>; detail?: boolean }) {
  const max = Math.max(1, ...groupes.map((g) => g.eleves ?? 0));
  return (
    <Carte className="md:p-4">
      <TitreSection className="mt-0">{titre}</TitreSection>
      {!groupes.length && <p className="text-sm text-muted-foreground">Aucune donnée pour le moment.</p>}
      <ul className="flex flex-col gap-3">
        {groupes.map((g) => (
          <li key={g.nom} className="flex flex-col gap-1 text-sm">
            <div className="flex justify-between gap-3">
              <span>
                {g.nom}
                {detail && <span className="text-muted-foreground"> ({g.ecoles} école{g.ecoles === 1 ? "" : "s"})</span>}
              </span>
              <b className="tabular-nums">{g.eleves === null ? "Moins de 5" : nombre(g.eleves)}</b>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-mute" aria-hidden="true">
              <div className="h-full rounded-full bg-brand" style={{ width: `${((g.eleves ?? 0) / max) * 100}%` }} />
            </div>
            <span className="text-xs text-muted-foreground tabular-nums">
              {g.filles === null || g.garcons === null
                ? "Répartition masquée : groupe trop petit"
                : `${nombre(g.filles)} filles, ${nombre(g.garcons)} garçons`}
            </span>
          </li>
        ))}
      </ul>
    </Carte>
  );
}

/** Espace Ministère : chiffres d'ensemble, sans nom d'élève, d'agent ou d'école. */
export function StatistiquesPanel() {
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["minedu_admin", "statistiques"],
    queryFn: () => obtenirStatistiquesMinistere(),
  });
  if (isPending) return <p className="text-sm text-muted-foreground">Calcul des statistiques…</p>;
  if (isError || !data) {
    return (
      <Carte>
        <p role="alert" className="text-sm text-bad">Les statistiques Ministère ne sont pas activées ou ne sont pas disponibles. L'accès restera fermé jusqu'à la validation institutionnelle.</p>
        <Button variant="outline" onClick={() => void refetch()}>Réessayer</Button>
      </Carte>
    );
  }
  const s = data;
  const parNiveau = [...s.parNiveau].sort((a, b) => rangNiveau(a.nom) - rangNiveau(b.nom));
  function exporter() {
    const ligne = (groupe: string, g: GroupeAnonymeMinistere) => [groupe, g.nom || "Ensemble", g.eleves ?? "Masqué (< 5)", g.filles ?? "Masqué", g.garcons ?? "Masqué"];
    telechargerCsv("statistiques-scolaires", ["Groupe", "Nom", "Élèves", "Filles", "Garçons"], [
      ligne("Total", s.total),
      ...s.parVille.map((g) => ligne("Ville", g)),
      ...parNiveau.map((g) => ligne("Niveau", g)),
    ]);
    toast.success("Fichier des statistiques préparé.");
  }
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <div>
          <h1 className="text-xl">Statistiques scolaires</h1>
          <p className="text-xs text-muted-foreground">Écoles actives sur KIN SCHOOL. Aucun nom n'est affiché.</p>
        </div>
        <Button size="sm" variant="outline" onClick={exporter}>
          <Download /> Exporter
        </Button>
      </div>
      <Carte flush>
        <dl className="grid grid-cols-2 tab:grid-cols-5">
          <Chiffre libelle="Élèves" valeur={s.total.eleves === null ? "Masqué (< 5)" : nombre(s.total.eleves)} />
          <Chiffre libelle="Écoles" valeur={s.ecoles === null ? "Masqué (< 5)" : nombre(s.ecoles)} />
          <Chiffre libelle="Classes" valeur={s.classes === null ? "Masqué (< 5)" : nombre(s.classes)} />
          <Chiffre libelle="Enseignants" valeur={s.enseignants === null ? "Masqué (< 5)" : nombre(s.enseignants)} />
          <Chiffre libelle="Présence sur 30 jours" valeur={s.presence === null ? "—" : `${nombre(s.presence)} %`} />
        </dl>
        <p className="border-t border-border px-3 py-2.5 text-sm md:px-4">
          {s.total.filles === null || s.total.garcons === null
            ? "Répartition filles et garçons masquée : groupe trop petit."
            : `${nombre(s.total.filles)} filles et ${nombre(s.total.garcons)} garçons.`}
        </p>
      </Carte>
      <div className="grid items-start gap-3 md:gap-4 tab:grid-cols-2">
        <Repartition titre="Par ville" groupes={s.parVille} detail />
        <Repartition titre="Par niveau" groupes={parNiveau} />
      </div>
    </>
  );
}
