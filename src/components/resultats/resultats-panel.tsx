import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ClipboardList, Plus, Send, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useEnLigne } from "@/hooks/use-en-ligne";

import { BottomSheet } from "@/components/ks/bottom-sheet";
import { Carte, TitreSection } from "@/components/ks/carte";
import { Champ, ChampListe } from "@/components/ks/champ";
import { EtatVide } from "@/components/ks/etat-vide";
import { Button } from "@/components/ui/button";
import { PointsClasse } from "@/components/resultats/points-classe";
import { colonneProposee, colonnesDe, libelleCle, type Colonne } from "@/lib/bulletin-rdc";
import { listerClasses } from "@/lib/scolarite.functions";
import { listerMatieres } from "@/lib/scolarite.functions";
import { calculerBilanAnnuel, calculerBulletinTrimestre, creerEvaluation, definirDatesPeriode, listerBulletinsPubliesParent, listerEvaluations, listerNotesEvaluation, listerPeriodes, publierTrimestre, soumettreEvaluation, traiterEvaluation, enregistrerNotes, type PeriodeListe } from "@/lib/resultats.functions";
import { useEspaceTemporaire } from "@/hooks/use-espace-temporaire";
import { enregistrerActionTemporaire, supprimerActionTemporaire } from "@/lib/mode-temporaire";
import { obtenirModeAccesProduit } from "@/lib/saas.functions";
import type { Contexte } from "@/lib/comptes.functions";

const TYPES: Record<string, string> = {
  interrogation: "Interrogation",
  devoir: "Devoir",
  dictee: "Dictée",
  composition: "Composition",
  travail_pratique: "Travail pratique",
  autre: "Autre",
};

function FormulaireEvaluation({
  ouvert,
  onFermer,
  classeId,
  niveau,
  periode,
  onCree,
}: {
  ouvert: boolean;
  onFermer: () => void;
  classeId: string;
  niveau: string;
  periode: PeriodeListe | undefined;
  onCree: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const creer = useServerFn(creerEvaluation);
  const matieres = useQuery({
    queryKey: ["scolarite", "matieres", classeId],
    queryFn: () => listerMatieres({ data: { classeId } }),
    enabled: Boolean(classeId && ouvert),
  });
  const [matiereId, setMatiereId] = useState("");
  const [titre, setTitre] = useState("");
  const [type, setType] = useState("interrogation");
  const [bareme, setBareme] = useState("20");
  const [date, setDate] = useState(periode?.dateDebut ?? "");
  const [choixColonne, setChoixColonne] = useState<Colonne | "">("");
  const colonne = choixColonne || (periode?.dateDebut && periode.dateFin && date ? colonneProposee(niveau, periode.trimestre, type, date, periode.dateDebut, periode.dateFin) : "P1");
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => {
    setDate(periode?.dateDebut ?? "");
    setMatiereId("");
    setChoixColonne("");
  }, [periode?.id, ouvert, niveau]);
  const mutation = useMutation({
    mutationFn: () => creer({ data: {
      classeId, periodeId: periode!.id, matiereId, titre, type: type as keyof typeof TYPES,
      bareme: Number(bareme), date, colonne,
    } }),
    onSuccess: async (r) => {
      if (!r.ok) return setErreur(r.erreur);
      toast.success("Évaluation créée.");
      await queryClient.invalidateQueries({ queryKey: ["resultats", "evaluations"] });
      onCree(r.id);
      onFermer();
    },
    onError: () => setErreur("Impossible de créer cette évaluation."),
  });
  function soumettre(e: FormEvent) {
    e.preventDefault();
    if (!matiereId || titre.trim().length < 2) return setErreur("Choisissez une matière et indiquez le titre.");
    if (!Number.isFinite(Number(bareme)) || Number(bareme) <= 0) return setErreur("Le barème doit être supérieur à zéro.");
    if (!periode?.dateDebut || !periode.dateFin) return setErreur("Les dates de ce trimestre ne sont pas encore configurées.");
    if (!date || date < periode.dateDebut || date > periode.dateFin) return setErreur("Choisissez une date comprise dans le trimestre.");
    setErreur(null);
    mutation.mutate();
  }
  return (
    <BottomSheet ouvert={ouvert} onFermer={onFermer} titre="Nouvelle évaluation" description="Les notes resteront privées jusqu'à la publication du trimestre par le Préfet.">
      <form className="flex flex-col gap-3" onSubmit={soumettre} noValidate>
        <ChampListe label="Matière" value={matiereId} onChange={(e) => setMatiereId(e.target.value)}>
          <option value="">Choisir une matière</option>
          {(matieres.data ?? []).map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}
        </ChampListe>
        <Champ label="Titre" placeholder="Ex. Interrogation 1" value={titre} onChange={(e) => setTitre(e.target.value)} />
        <div className="grid grid-cols-2 gap-2">
          <ChampListe label="Type" value={type} onChange={(e) => setType(e.target.value)}>
            {Object.entries(TYPES).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </ChampListe>
          <Champ label="Barème" type="number" min="0.01" step="0.01" value={bareme} onChange={(e) => setBareme(e.target.value)} />
        </div>
        <Champ label="Date" type="date" min={periode?.dateDebut ?? undefined} max={periode?.dateFin ?? undefined} value={date} onChange={(e) => setDate(e.target.value)} />
        <ChampListe label="Période du bulletin" value={colonne} onChange={(e) => setChoixColonne(e.target.value as Colonne)}>
          {colonnesDe(niveau).map((c) => <option key={c} value={c}>{libelleCle(c, niveau)}</option>)}
        </ChampListe>
        {erreur && <p role="alert" className="rounded-[10px] bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">{erreur}</p>}
        <Button type="submit" disabled={mutation.isPending || !periode?.dateDebut || !periode.dateFin}>{mutation.isPending ? "Création…" : "Créer l'évaluation"}</Button>
      </form>
    </BottomSheet>
  );
}

function CalendrierTrimestres({ periodes }: { periodes: PeriodeListe[] }) {
  const queryClient = useQueryClient();
  const definir = useServerFn(definirDatesPeriode);
  const [dates, setDates] = useState<Record<number, { debut: string; fin: string }>>({});
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => setDates(Object.fromEntries(periodes.map((p) => [p.trimestre, { debut: p.dateDebut ?? "", fin: p.dateFin ?? "" }]))), [periodes]);
  const mutation = useMutation({
    mutationFn: (trimestre: 1 | 2 | 3) => definir({ data: {
      trimestre,
      dateDebut: dates[trimestre]?.debut || null,
      dateFin: dates[trimestre]?.fin || null,
    } }),
    onSuccess: async (r) => {
      if (!r.ok) return setErreur(r.erreur);
      toast.success("Calendrier mis à jour.");
      setErreur(null);
      await queryClient.invalidateQueries({ queryKey: ["resultats", "periodes"] });
    },
    onError: () => setErreur("Le calendrier n'a pas été modifié."),
  });
  return (
    <Carte>
      <TitreSection className="mt-0">Calendrier scolaire · {periodes[0]?.anneeScolaire}</TitreSection>
      <p className="text-xs text-muted-foreground">Les dates sont configurables. Les trimestres ne se chevauchent pas.</p>
      <div className="contents lg:grid lg:grid-cols-3 lg:gap-6">{periodes.map((p) => <div key={p.id} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 border-t border-border pt-2 lg:grid-cols-2">
        <span className="col-span-3 text-sm font-semibold lg:col-span-2">Trimestre {p.trimestre}{p.publiee ? " · publié" : ""}</span>
        <Champ label="Début" type="date" disabled={p.publiee} value={dates[p.trimestre]?.debut ?? ""}
          onChange={(e) => setDates((v) => ({ ...v, [p.trimestre]: { debut: e.target.value, fin: v[p.trimestre]?.fin ?? "" } }))} />
        <Champ label="Fin" type="date" disabled={p.publiee} value={dates[p.trimestre]?.fin ?? ""}
          onChange={(e) => setDates((v) => ({ ...v, [p.trimestre]: { debut: v[p.trimestre]?.debut ?? "", fin: e.target.value } }))} />
        <Button size="sm" variant="outline" className="lg:col-span-2" disabled={p.publiee || mutation.isPending} onClick={() => mutation.mutate(p.trimestre)}>Enregistrer</Button>
      </div>)}</div>
      {erreur && <p role="alert" className="text-sm text-bad">{erreur}</p>}
    </Carte>
  );
}

function NotesEvaluation({
  evaluationId,
  role,
  userId,
  modeAcces,
  onActualise,
}: {
  evaluationId: string;
  role: string;
  userId: string;
  modeAcces: "gratuit" | "abonne" | undefined;
  onActualise: () => Promise<void>;
}) {
  const queryClient = useQueryClient();
  const enLigne = useEnLigne();
  const notesQuery = useQuery({
    queryKey: ["resultats", "notes", evaluationId],
    queryFn: () => listerNotesEvaluation({ data: { evaluationId } }),
    enabled: Boolean(evaluationId),
  });
  const enregistrer = useServerFn(enregistrerNotes);
  const soumettre = useServerFn(soumettreEvaluation);
  const traiter = useServerFn(traiterEvaluation);
  const [valeurs, setValeurs] = useState<Record<string, string>>({});
  const [motif, setMotif] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const espace = useEspaceTemporaire(userId);
  const brouillons = (espace?.actions ?? []).filter((action) => action.type === "notes" && (!action.role || action.role === role) &&
    (action.donnees as { evaluationId?: string }).evaluationId === evaluationId);
  const brouillon = brouillons.at(-1);
  const idBrouillon = brouillon?.id;
  const expirationBrouillon = brouillon ? espace?.expireLe ?? null : null;
  useEffect(() => {
    if (!notesQuery.data?.eleves) return;
    const base = Object.fromEntries(notesQuery.data.eleves.map((e) => [e.eleveId, e.valeur === null ? "" : String(e.valeur)]));
    if (brouillon) {
      const notes = (brouillon.donnees as { notes: { eleveId: string; valeur: number | null }[] }).notes;
      for (const note of notes) base[note.eleveId] = note.valeur === null ? "" : String(note.valeur);
    }
    setValeurs(base);
    // Le contenu d'un brouillon ne change jamais : son identifiant suffit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notesQuery.data, evaluationId, idBrouillon]);
  const evaluation = notesQuery.data?.evaluation;
  const peutModifier = Boolean(evaluation && !evaluation.periodePubliee && (role === "dir" || (role === "prof" && ["saisie", "a_corriger"].includes(evaluation.statut))));
  const mutationNotes = useMutation({
    mutationFn: async () => {
      const data = {
      evaluationId,
      notes: (notesQuery.data?.eleves ?? []).map((e) => ({ eleveId: e.eleveId, valeur: valeurs[e.eleveId]?.trim() ? Number(valeurs[e.eleveId]) : null })),
      };
      if (modeAcces === "gratuit") {
        if (!enLigne) throw new Error("Le mode gratuit ne permet pas les actions hors ligne.");
        const espace = enregistrerActionTemporaire(userId, "gratuit", "notes", data, role);
        if (!espace) throw new Error("Le navigateur ne peut pas conserver le brouillon temporaire.");
        return { mode: "temporaire" as const };
      }
      if (modeAcces !== "abonne") throw new Error("Vérification de l'abonnement en cours.");
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const espace = enregistrerActionTemporaire(userId, "hors_ligne_abonne", "notes", data, role);
        if (!espace) throw new Error("Le navigateur ne peut pas conserver l'action hors ligne.");
        return { mode: "hors_ligne" as const };
      }
      try {
        return { mode: "serveur" as const, resultat: await enregistrer({ data }) };
      } catch (error) {
        if (modeAcces !== "abonne") throw error;
        const espace = enregistrerActionTemporaire(userId, "hors_ligne_abonne", "notes", data, role);
        if (!espace) throw error;
        return { mode: "hors_ligne" as const };
      }
    },
    onSuccess: async (action) => {
      if (action.mode === "temporaire") {
        toast.success("Brouillon local uniquement; il sera effacé après 72 heures.");
        setErreur(null);
        return;
      }
      if (action.mode === "hors_ligne") {
        toast.warning("Action conservée hors ligne; elle sera envoyée au retour du réseau.");
        setErreur(null);
        return;
      }
      const r = action.resultat;
      if (!r.ok) return setErreur(r.erreur);
      for (const ancien of brouillons) supprimerActionTemporaire(userId, ancien.id);
      toast.success(r.nombre ? `${r.nombre} note(s) enregistrée(s).` : "Aucune modification.");
      setErreur(null);
      await queryClient.invalidateQueries({ queryKey: ["resultats", "notes", evaluationId] });
      await queryClient.invalidateQueries({ queryKey: ["resultats", "bulletin"] });
      await onActualise();
    },
    onError: () => setErreur("Les notes n'ont pas été enregistrées."),
  });
  const mutationSoumettre = useMutation({
    mutationFn: () => soumettre({ data: { evaluationId } }),
    onSuccess: async (r) => {
      if (!r.ok) return setErreur(r.erreur);
      toast.success("Évaluation envoyée au Préfet pour validation.");
      await onActualise();
      await queryClient.invalidateQueries({ queryKey: ["resultats", "notes", evaluationId] });
    },
    onError: () => setErreur("La soumission a échoué."),
  });
  const mutationTraitement = useMutation({
    mutationFn: (decision: "valider" | "retourner") => traiter({ data: { evaluationId, decision, motif } }),
    onSuccess: async (r) => {
      if (!r.ok) return setErreur(r.erreur);
      toast.success("Décision du Préfet enregistrée.");
      setMotif("");
      setErreur(null);
      await onActualise();
      await queryClient.invalidateQueries({ queryKey: ["resultats", "notes", evaluationId] });
    },
    onError: () => setErreur("La décision n'a pas été enregistrée."),
  });
  if (notesQuery.isPending) return <p className="py-5 text-center text-sm text-muted-foreground">Chargement des notes…</p>;
  if (notesQuery.isError || !notesQuery.data || !evaluation) return <p role="alert" className="text-sm text-bad">Notes indisponibles.</p>;
  const etat = { saisie: "En saisie", a_valider: "À valider par le Préfet", a_corriger: "À corriger", validee: "Validée par le Préfet" }[evaluation.statut];
  const compteNotes = notesQuery.data.eleves.filter((e) => valeurs[e.eleveId]?.trim()).length;
  return (
    <Carte>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><h2 className="truncate font-semibold">{evaluation.titre}</h2><p className="text-xs text-muted-foreground">{evaluation.matiere} · {TYPES[evaluation.type]} · {evaluation.bareme} points</p></div>
        <span className="shrink-0 rounded-full bg-muted px-2 py-1 text-[11px]">{evaluation.periodePubliee ? "Trimestre publié" : etat}</span>
      </div>
      {evaluation.statut === "a_corriger" && evaluation.motifRetour && <p className="rounded-[10px] bg-warn-soft p-2 text-sm">Correction demandée : {evaluation.motifRetour}</p>}
      {expirationBrouillon && <p role="status" className="rounded-[10px] bg-warn-soft p-2 text-xs text-warn">{modeAcces === "gratuit" ? "Brouillon gratuit, conservé sur cet appareil jusqu’au" : "Action hors ligne, à synchroniser avant le"} {new Date(expirationBrouillon).toLocaleString("fr-CD")}.</p>}
      {modeAcces === "gratuit" && !enLigne && <p role="alert" className="text-xs text-bad">Le mode hors ligne est réservé aux abonnés; reconnectez-vous avant de garder ce brouillon gratuit.</p>}
      {modeAcces === "abonne" && <p className="text-xs text-muted-foreground">{compteNotes}/{notesQuery.data.eleves.length} notes saisies. Une case vide reste une note manquante, pas un zéro.</p>}
      <div className="flex flex-col divide-y divide-border rounded-[10px] border border-border">
        {notesQuery.data.eleves.map((eleve) => <div key={eleve.eleveId} className="grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-2 px-2.5 py-2">
          <span className="min-w-0"><b className="block truncate text-sm">{eleve.nom}</b><span className="text-[11px] text-muted-foreground">{eleve.matricule}</span></span>
          {peutModifier ? <input aria-label={`Note de ${eleve.nom}`} type="number" min="0" max={evaluation.bareme} step="0.01" inputMode="decimal" className="h-10 w-20 rounded-lg border border-input bg-background px-2 text-right text-sm" value={valeurs[eleve.eleveId] ?? ""} onChange={(e) => setValeurs((v) => ({ ...v, [eleve.eleveId]: e.target.value }))} /> : <span className="text-right text-sm font-semibold">{eleve.valeur === null ? "—" : `${eleve.valeur}/${evaluation.bareme}`}</span>}
        </div>)}
      </div>
      {erreur && <p role="alert" className="rounded-[10px] bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">{erreur}</p>}
      {peutModifier && <Button variant="outline" disabled={mutationNotes.isPending || !modeAcces || (modeAcces === "gratuit" && !enLigne)} onClick={() => mutationNotes.mutate()}>{mutationNotes.isPending ? "Enregistrement…" : modeAcces === "gratuit" ? "Garder le brouillon (72 h)" : !enLigne ? "Mettre en attente (1 h)" : "Enregistrer les notes"}</Button>}
      {(role === "dir" || role === "prof") && !evaluation.periodePubliee && ["saisie", "a_corriger"].includes(evaluation.statut) && <Button disabled={mutationSoumettre.isPending} onClick={() => mutationSoumettre.mutate()}><Send /> {mutationSoumettre.isPending ? "Envoi…" : "Soumettre au Préfet"}</Button>}
      {role === "dir" && !evaluation.periodePubliee && evaluation.statut === "a_valider" && <>
        <Champ label="Motif si retour pour correction" value={motif} maxLength={500} onChange={(e) => setMotif(e.target.value)} />
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" disabled={mutationTraitement.isPending} onClick={() => mutationTraitement.mutate("retourner")}>Renvoyer</Button>
          <Button disabled={mutationTraitement.isPending} onClick={() => mutationTraitement.mutate("valider")}><ShieldCheck /> Valider</Button>
        </div>
      </>}
    </Carte>
  );
}

function AfficherBulletin({
  titre,
  complet,
  rangsDisponibles,
  lignes,
  messageVide,
}: {
  titre: string;
  complet: boolean;
  rangsDisponibles: boolean;
  lignes: { eleveId: string; matricule: string; nom: string; moyenne: number | null; rang: number | null; complet: boolean; matieres: { nom: string; coefficient: number; moyenne: number | null; complet: boolean }[] }[];
  messageVide?: string;
}) {
  return (
    <Carte>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{titre}</h2>
        <span className={`rounded-full px-2 py-1 text-[11px] font-semibold ${complet ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn"}`}>
          {complet ? "Complet" : "Provisoire"}
        </span>
      </div>
      {!lignes.length ? <p className="text-sm text-muted-foreground">{messageVide ?? "Aucun élève à afficher."}</p> : <>
        <p className="text-xs text-muted-foreground">Moyennes sur 20. Une note manquante garde le bilan provisoire ; les rangs apparaissent seulement après complétude et validation.</p>
        <div className="flex flex-col divide-y divide-border rounded-[10px] border border-border">
          {lignes.map((ligne) => <details key={ligne.eleveId} className="px-2.5 py-2">
            <summary className="flex cursor-pointer list-none items-center gap-2">
              <span className="min-w-0 flex-1"><b className="block truncate text-sm">{ligne.nom}</b><span className="text-[11px] text-muted-foreground">{ligne.matricule}</span></span>
              <span className="text-right text-sm font-bold tabular-nums">{ligne.moyenne === null ? "—" : `${ligne.moyenne.toFixed(2)}/20`}</span>
              {rangsDisponibles && ligne.rang !== null && <span className="min-w-10 text-right text-xs text-muted-foreground">{ligne.rang}e</span>}
            </summary>
            <div className="mt-2 flex flex-col gap-1 border-t border-border pt-2">
              {ligne.matieres.map((m) => <div key={m.nom} className="flex justify-between gap-3 text-xs">
                <span className="truncate text-muted-foreground">{m.nom} · coef. {m.coefficient}{m.complet ? "" : " · provisoire"}</span>
                <b className="shrink-0 tabular-nums">{m.moyenne === null ? "—" : `${m.moyenne.toFixed(2)}/20`}</b>
              </div>)}
            </div>
          </details>)}
        </div>
      </>}
    </Carte>
  );
}

export function ResultatsPanel({ compte }: { compte: Contexte }) {
  if (compte.role === "parent") return <ResultatsParentPanel />;
  return <ResultatsEtablissementPanel compte={compte} />;
}

function ResultatsParentPanel() {
  const bulletins = useQuery({ queryKey: ["resultats", "parent-publies"], queryFn: () => listerBulletinsPubliesParent() });
  return <>
    <div><h1 className="text-xl">Résultats</h1><p className="text-xs text-muted-foreground">Seuls les bulletins publiés par l’école sont affichés.</p></div>
    {bulletins.isLoading && <Carte><p className="text-sm text-muted-foreground">Chargement des bulletins…</p></Carte>}
    {bulletins.isError && <Carte><p className="text-sm text-bad">Les bulletins n’ont pas pu être chargés. Réessayez plus tard.</p></Carte>}
    {(bulletins.data ?? []).map((enfant) => <Carte key={enfant.eleveId}>
      <TitreSection className="mt-0">{enfant.nom}</TitreSection>
      {enfant.bulletins.length ? <div className="flex flex-col gap-3">
        {enfant.bulletins.map((bulletin) => <section key={`${bulletin.anneeScolaire}-${bulletin.trimestre}`} className="rounded-xl border border-border p-3">
          <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">Trimestre {bulletin.trimestre} · {bulletin.anneeScolaire}</h2>
            <span className="text-sm font-semibold tabular-nums">{bulletin.moyenne === null ? "—" : `${bulletin.moyenne.toFixed(2)}/20`}</span></div>
          {bulletin.rang !== null && <p className="mt-1 text-xs text-muted-foreground">Rang : {bulletin.rang}</p>}
          <ul className="mt-2 divide-y divide-border">
            {bulletin.matieres.map((matiere) => <li key={matiere.matiereId} className="flex items-center justify-between gap-3 py-1.5 text-sm">
              <span>{matiere.nom}</span><b className="tabular-nums">{matiere.moyenne === null ? "—" : `${matiere.moyenne.toFixed(2)}/20`}</b>
            </li>)}
          </ul>
          {!bulletin.complet && <p className="mt-2 text-xs text-muted-foreground">Certaines notes ne sont pas encore enregistrées.</p>}
        </section>)}
      </div> : <p className="text-sm text-muted-foreground">Aucun bulletin n’a encore été publié pour cet élève.</p>}
    </Carte>)}
    {!bulletins.isLoading && !bulletins.isError && !bulletins.data?.length && <EtatVide icone={<ClipboardList />} titre="Aucun enfant rattaché"><p>Demandez à l’école de vérifier le lien entre votre compte et l’élève.</p></EtatVide>}
  </>;
}

function ResultatsEtablissementPanel({ compte }: { compte: Contexte }) {
  const queryClient = useQueryClient();
  const modeAcces = useQuery({ queryKey: ["mode-acces-produit"], queryFn: () => obtenirModeAccesProduit() });
  const [classeId, setClasseId] = useState("");
  const [periodeId, setPeriodeId] = useState("");
  const [evaluationId, setEvaluationId] = useState("");
  const [creerOuvert, setCreerOuvert] = useState(false);
  const [vue, setVue] = useState<"notes" | "points">("notes");
  const classes = useQuery({ queryKey: ["scolarite", "classes"], queryFn: () => listerClasses() });
  const periodes = useQuery({ queryKey: ["resultats", "periodes"], queryFn: () => listerPeriodes() });
  useEffect(() => { if (!classeId && classes.data?.length) setClasseId(classes.data[0]?.id ?? ""); }, [classeId, classes.data]);
  useEffect(() => { if (!periodeId && periodes.data?.length) setPeriodeId(periodes.data[0]?.id ?? ""); }, [periodeId, periodes.data]);
  const evaluations = useQuery({
    queryKey: ["resultats", "evaluations", classeId, periodeId],
    queryFn: () => listerEvaluations({ data: { classeId, periodeId } }),
    enabled: Boolean(classeId && periodeId),
  });
  const bulletin = useQuery({
    queryKey: ["resultats", "bulletin", classeId, periodeId],
    queryFn: () => calculerBulletinTrimestre({ data: { classeId, periodeId } }),
    enabled: Boolean(classeId && periodeId && modeAcces.data?.mode === "abonne"),
  });
  const annuel = useQuery({
    queryKey: ["resultats", "annuel", classeId],
    queryFn: () => calculerBilanAnnuel({ data: { classeId } }),
    enabled: Boolean(classeId && modeAcces.data?.mode === "abonne"),
  });
  useEffect(() => {
    if (evaluations.data && !evaluations.data.some((e) => e.id === evaluationId)) setEvaluationId(evaluations.data[0]?.id ?? "");
  }, [evaluations.data, evaluationId]);
  const periode = periodes.data?.find((p) => p.id === periodeId);
  const classe = classes.data?.find((c) => c.id === classeId);
  const publier = useServerFn(publierTrimestre);
  const mutationPublier = useMutation({
    mutationFn: () => publier({ data: { periodeId } }),
    onSuccess: async (r) => {
      if (!r.ok) { toast.error(r.erreur); return; }
      toast.success("Trimestre publié aux parents.");
      await queryClient.invalidateQueries({ queryKey: ["resultats"] });
      await queryClient.invalidateQueries({ queryKey: ["resultats", "periodes"] });
    },
    onError: () => toast.error("Le trimestre n'a pas pu être publié."),
  });
  const toutesValidees = Boolean(evaluations.data?.length && evaluations.data.every((e) => e.statut === "validee"));
  const peutCreer = compte.role === "dir" || compte.role === "prof";
  const publierPossible = compte.role === "dir" && Boolean(periode && !periode.publiee && toutesValidees);
  const voitPoints = modeAcces.data?.mode === "abonne" && (compte.role === "dir" || compte.role === "direction");
  const evaluationsQueryKey = useMemo(() => ["resultats", "evaluations", classeId, periodeId], [classeId, periodeId]);

  const onglets = voitPoints && (
    <div className="grid grid-cols-2 gap-1 rounded-[12px] bg-muted p-1 md:max-w-md">
      {([["notes", "Notes"], ["points", "Points et bulletins"]] as const).map(([v, libelle]) => (
        <button key={v} type="button" aria-pressed={vue === v} onClick={() => setVue(v)}
          className={`min-h-10 rounded-[9px] px-2 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden ${vue === v ? "bg-card text-foreground shadow-card" : "text-muted-foreground"}`}>{libelle}</button>
      ))}
    </div>
  );
  if (voitPoints && vue === "points") return (
    <>
      <div><h1 className="text-xl">Points et bulletins</h1><p className="text-xs text-muted-foreground">Seules les évaluations validées sont comptées.</p></div>
      {onglets}
      <div className="md:max-w-xs"><ChampListe label="Classe" value={classeId} onChange={(e) => { setClasseId(e.target.value); setEvaluationId(""); }}>
        <option value="">Choisir</option>{(classes.data ?? []).filter((c) => !c.archivee).map((c) => <option key={c.id} value={c.id}>{c.niveau} {c.section}</option>)}
      </ChampListe></div>
      <PointsClasse key={classeId} classeId={classeId} prefet={compte.role === "dir"} />
    </>
  );
  return (
    <>
      <div className="flex items-start justify-between gap-2"><div><h1 className="text-xl">Notes et évaluations</h1><p className="text-xs text-muted-foreground">{classe?.anneeScolaire ?? ""} · Validation par le Préfet avant publication</p></div>
        {peutCreer && <Button size="sm" disabled={!classeId || !periode?.dateDebut || !periode.dateFin || periode.publiee} onClick={() => setCreerOuvert(true)}><Plus /> Nouvelle</Button>}
      </div>
      {onglets}
      {modeAcces.data?.mode === "gratuit" && <p className="rounded-[10px] bg-muted px-3 py-2 text-sm text-muted-foreground">Les moyennes, rangs et bilans sont masqués en mode gratuit. La saisie des notes reste disponible.</p>}
      {compte.role === "dir" && periodes.data && <CalendrierTrimestres periodes={periodes.data} />}
      <div className="grid grid-cols-2 gap-2">
        <ChampListe label="Classe" value={classeId} onChange={(e) => { setClasseId(e.target.value); setEvaluationId(""); }}>
          <option value="">Choisir</option>{(classes.data ?? []).filter((c) => !c.archivee).map((c) => <option key={c.id} value={c.id}>{c.niveau} {c.section}</option>)}
        </ChampListe>
        <ChampListe label="Trimestre" value={periodeId} onChange={(e) => { setPeriodeId(e.target.value); setEvaluationId(""); }}>
          <option value="">Choisir</option>{(periodes.data ?? []).map((p) => <option key={p.id} value={p.id}>T{p.trimestre}{p.publiee ? " · publié" : ""}</option>)}
        </ChampListe>
      </div>
      {periode && <p className="text-xs text-muted-foreground">{periode.dateDebut && periode.dateFin ? `${new Intl.DateTimeFormat("fr-FR").format(new Date(`${periode.dateDebut}T00:00:00`))} – ${new Intl.DateTimeFormat("fr-FR").format(new Date(`${periode.dateFin}T00:00:00`))}` : "Dates du trimestre à définir par le Préfet."}</p>}
      {compte.role === "dir" && publierPossible && <Button variant="sun" disabled={mutationPublier.isPending} onClick={() => mutationPublier.mutate()}><Send /> Publier le trimestre aux parents</Button>}
      {compte.role === "dir" && periode?.publiee && <p className="rounded-[10px] bg-ok-soft p-2 text-sm text-ok">Les résultats de ce trimestre sont publiés.</p>}
      {evaluations.isPending && <p className="py-5 text-center text-sm text-muted-foreground">Chargement des évaluations…</p>}
      {evaluations.isError && <EtatVide icone={<ClipboardList />} titre="Données indisponibles"><p>La migration des notes doit être appliquée à Supabase avant d'utiliser ce module.</p></EtatVide>}
      <div className="contents tab:grid tab:grid-cols-2 tab:items-start tab:gap-4">
      <div className="contents tab:flex tab:min-w-0 tab:flex-col tab:gap-3 tab:empty:hidden">{evaluations.data && evaluations.data.length > 0 && <>
        <ChampListe label="Évaluation" value={evaluationId} onChange={(e) => setEvaluationId(e.target.value)}>
          {evaluations.data.map((e) => <option key={e.id} value={e.id}>{e.matiere} · {e.titre} · {e.statut === "validee" ? "Validée" : e.statut === "a_valider" ? "À valider" : e.statut === "a_corriger" ? "À corriger" : "Saisie"}</option>)}
        </ChampListe>
        {evaluationId && <NotesEvaluation key={evaluationId} evaluationId={evaluationId} role={compte.role ?? ""} userId={compte.userId} modeAcces={modeAcces.data?.mode} onActualise={async () => { await queryClient.invalidateQueries({ queryKey: evaluationsQueryKey }); }} />}
      </>}</div>
      <div className="contents tab:flex tab:min-w-0 tab:flex-col tab:gap-3 tab:empty:hidden">
      {modeAcces.data?.mode === "abonne" && bulletin.data && <AfficherBulletin
        titre={`Bulletin du trimestre ${bulletin.data.trimestre}`}
        complet={bulletin.data.completClasse}
        rangsDisponibles={bulletin.data.rangsDisponibles}
        lignes={bulletin.data.lignes}
        messageVide="Aucun élève actif dans cette classe."
      />}
      {modeAcces.data?.mode === "abonne" && compte.role === "parent" && annuel.data === null && <Carte><TitreSection className="mt-0">Bilan annuel</TitreSection><p className="text-sm text-muted-foreground">Le bilan annuel sera visible après publication des trois trimestres.</p></Carte>}
      {modeAcces.data?.mode === "abonne" && annuel.data && <AfficherBulletin
        titre={`Bilan annuel · ${annuel.data.anneeScolaire}`}
        complet={annuel.data.complet}
        rangsDisponibles={annuel.data.rangsDisponibles}
        lignes={annuel.data.lignes}
        messageVide="Aucun résultat annuel à afficher."
      />}</div>
      </div>
      {evaluations.data?.length === 0 && <EtatVide icone={<ClipboardList />} titre="Aucune évaluation"><p>{periode?.dateDebut ? "Créez une évaluation pour cette classe et ce trimestre." : "Configurez les dates du trimestre avant la première évaluation."}</p></EtatVide>}
      {compte.role === "dir" && evaluations.data?.length ? <p className="text-xs text-muted-foreground">Publication possible après validation de toutes les évaluations du trimestre.</p> : null}
      <FormulaireEvaluation ouvert={creerOuvert} onFermer={() => setCreerOuvert(false)} classeId={classeId} niveau={classe?.niveau ?? ""} periode={periode} onCree={(id) => setEvaluationId(id)} />
    </>
  );
}
