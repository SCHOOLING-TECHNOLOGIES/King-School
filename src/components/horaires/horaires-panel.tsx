import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Clock3, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Carte, TitreSection } from "@/components/ks/carte";
import { Champ, ChampListe } from "@/components/ks/champ";
import { EtatVide } from "@/components/ks/etat-vide";
import { Button } from "@/components/ui/button";
import { listerClasses, listerMatieres } from "@/lib/scolarite-queries";
import { definirHoraire, listerHoraires, supprimerHoraire } from "@/lib/horaires-client";
import type { Contexte } from "@/lib/comptes-client";

const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
type Horaire = { id: string; classeId: string; matiereId: string; matiere: string; professeur: string | null; jour: number; periode: number; heureDebut: string | null; heureFin: string | null };

export function HorairesPanel({ compte }: { compte: Contexte }) {
  const queryClient = useQueryClient();
  const estPrefet = compte.role === "dir";
  const classes = useQuery({ queryKey: ["scolarite", "classes"], queryFn: () => listerClasses(), enabled: compte.role !== "parent" });
  const horaires = useQuery({ queryKey: ["horaires"], queryFn: () => listerHoraires(), enabled: compte.role !== "parent" });
  const [classeId, setClasseId] = useState("");
  const [matiereId, setMatiereId] = useState("");
  const [jour, setJour] = useState("1");
  const [periode, setPeriode] = useState("1");
  const [heureDebut, setHeureDebut] = useState("");
  const [heureFin, setHeureFin] = useState("");
  const [erreur, setErreur] = useState("");
  const matieres = useQuery({
    queryKey: ["scolarite", "matieres", classeId],
    queryFn: () => listerMatieres({ data: { classeId } }),
    enabled: Boolean(classeId && estPrefet),
  });
  const creer = definirHoraire;
  const supprimer = supprimerHoraire;
  const classeListe = classes.data ?? [];
  const cours = (horaires.data ?? []) as Horaire[];
  useEffect(() => {
    if (!classeId && classeListe.length) setClasseId(classeListe[0]?.id ?? "");
  }, [classeListe, classeId]);
  useEffect(() => {
    if (!matiereId && matieres.data?.length) setMatiereId(matieres.data[0]?.id ?? "");
    else if (matiereId && matieres.data?.length && !matieres.data.some((m) => m.id === matiereId)) setMatiereId(matieres.data[0]?.id ?? "");
  }, [matieres.data, matiereId]);
  const coursClasse = useMemo(() => cours.filter((c) => c.classeId === classeId)
    .sort((a, b) => a.jour - b.jour || a.periode - b.periode), [cours, classeId]);
  const enregistrer = useMutation({
    mutationFn: () => creer({ data: {
      classeId, matiereId, jour: Number(jour), periode: Number(periode),
      heureDebut: heureDebut || null, heureFin: heureFin || null,
    } }),
    onSuccess: async (r) => {
      if (!r.ok) { setErreur(r.erreur); return; }
      toast.success("Cours ajouté à la grille."); setErreur("");
      await queryClient.invalidateQueries({ queryKey: ["horaires"] });
    },
    onError: () => setErreur("Le cours n'a pas pu être enregistré. Vérifiez les créneaux du professeur."),
  });
  const retirer = useMutation({
    mutationFn: (horaireId: string) => supprimer({ data: { horaireId } }),
    onSuccess: async (r) => {
      if (!r.ok) { toast.error(r.erreur); return; }
      toast.success("Cours retiré de la grille.");
      await queryClient.invalidateQueries({ queryKey: ["horaires"] });
    },
    onError: () => toast.error("Le cours n'a pas été supprimé."),
  });
  function soumettre(e: FormEvent) {
    e.preventDefault();
    if (!classeId || !matiereId) return setErreur("Choisissez une classe et une matière.");
    if (!Number.isInteger(Number(periode)) || Number(periode) < 1 || Number(periode) > 24) return setErreur("La période doit être comprise entre 1 et 24.");
    if (Boolean(heureDebut) !== Boolean(heureFin)) return setErreur("Renseignez l'heure de début et l'heure de fin, ou laissez les deux vides.");
    if (heureDebut && heureFin <= heureDebut) return setErreur("L'heure de fin doit suivre l'heure de début.");
    setErreur(""); enregistrer.mutate();
  }
  if (compte.role === "parent") return <EtatVide icone={<CalendarClock />} titre="Horaire non disponible"><p>La consultation des horaires n’est pas encore activée pour le rôle Parent.</p></EtatVide>;
  if (classes.isPending || horaires.isPending) return <p className="text-sm text-muted-foreground">Chargement des horaires…</p>;
  if (classes.isError || horaires.isError) return <EtatVide icone={<CalendarClock />} titre="Horaires indisponibles"><p>La grille hebdomadaire doit être activée dans la base de l'école.</p></EtatVide>;

  return <div className="flex flex-col gap-3">
    <div><h1 className="text-xl">{compte.role === "prof" ? "Mon horaire" : compte.role === "parent" ? "Horaire de la classe" : "Horaires"}</h1><p className="text-xs text-muted-foreground">Grille hebdomadaire par jour et période.</p></div>
    {!classeListe.length ? <EtatVide icone={<CalendarClock />} titre="Aucune classe accessible"><p>Les horaires apparaîtront après la création des classes et l'affectation des matières.</p></EtatVide> : <>
      {classeListe.length > 1 && <Carte className="md:max-w-sm"><ChampListe label="Classe" value={classeId} onChange={(e) => setClasseId(e.target.value)}>{classeListe.map((c) => <option key={c.id} value={c.id}>{c.niveau} {c.section} · {c.anneeScolaire}</option>)}</ChampListe></Carte>}
      {estPrefet && <Carte>
        <TitreSection className="mt-0">Ajouter ou remplacer une période</TitreSection>
        <form className="flex flex-col gap-3 lg:grid lg:grid-cols-4 lg:items-end lg:[&>div]:col-span-2 lg:[&>p]:col-span-full lg:[&>button]:col-span-full lg:[&>button]:justify-self-start" onSubmit={soumettre} noValidate>
          <ChampListe label="Classe" value={classeId} onChange={(e) => setClasseId(e.target.value)}>{classeListe.map((c) => <option key={c.id} value={c.id}>{c.niveau} {c.section} · {c.anneeScolaire}</option>)}</ChampListe>
          <ChampListe label="Matière" value={matiereId} onChange={(e) => setMatiereId(e.target.value)}><option value="">Choisir une matière</option>{(matieres.data ?? []).map((m) => <option key={m.id} value={m.id}>{m.nom}{m.professeurNom ? ` · ${m.professeurNom}` : " · sans professeur"}</option>)}</ChampListe>
          <div className="grid grid-cols-2 gap-2"><ChampListe label="Jour" value={jour} onChange={(e) => setJour(e.target.value)}>{JOURS.map((d, i) => <option key={d} value={String(i + 1)}>{d}</option>)}</ChampListe><Champ label="Période" type="number" min="1" max="24" step="1" value={periode} onChange={(e) => setPeriode(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-2"><Champ label="Début (facultatif)" type="time" value={heureDebut} onChange={(e) => setHeureDebut(e.target.value)} /><Champ label="Fin (facultatif)" type="time" value={heureFin} onChange={(e) => setHeureFin(e.target.value)} /></div>
          <p className="text-xs text-muted-foreground">Un cours déjà présent à cette période dans la classe sera remplacé. Le système bloque les doubles affectations d'un même professeur.</p>
          {erreur && <p role="alert" className="text-sm text-bad">{erreur}</p>}
          <Button type="submit" disabled={enregistrer.isPending || !matieres.data?.length}>Enregistrer le cours</Button>
        </form>
      </Carte>}
      <div className="contents md:grid md:grid-cols-2 md:gap-3 xl:grid-cols-3">{JOURS.map((nom, index) => {
        const lignes = coursClasse.filter((c) => c.jour === index + 1);
        return <Carte key={nom}>
          <TitreSection className="mt-0">{nom}</TitreSection>
          {lignes.length ? lignes.map((c) => <div key={c.id} className="flex items-center justify-between gap-2 border-t border-border py-2 first:border-0">
            <div className="flex min-w-0 items-start gap-2"><span className="min-w-12 rounded-lg bg-info-soft px-2 py-1 text-center text-xs font-semibold text-info">P{c.periode}</span><div className="min-w-0"><b className="block truncate text-sm">{c.matiere}</b><span className="text-xs text-muted-foreground">{c.professeur ?? "Professeur à affecter"}{c.heureDebut && c.heureFin ? ` · ${c.heureDebut}–${c.heureFin}` : ""}</span></div></div>
            {estPrefet && <Button size="icon" variant="ghost" aria-label={`Retirer ${c.matiere} du ${nom}, période ${c.periode}`} onClick={() => retirer.mutate(c.id)} disabled={retirer.isPending}><Trash2 /></Button>}
          </div>) : <p className="text-sm text-muted-foreground">Aucun cours prévu.</p>}
        </Carte>;
      })}</div>
    </>}
  </div>;
}
