import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCheck, Plus, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Carte, TitreSection } from "@/components/ks/carte";
import { Champ, ChampListe } from "@/components/ks/champ";
import { EtatVide } from "@/components/ks/etat-vide";
import { Button } from "@/components/ui/button";
import { listerEleves } from "@/lib/scolarite.functions";
import { ajouterSanction, creerIncident, listerIncidents, listerSanctions, traiterIncident } from "@/lib/vie-scolaire.functions";
import type { Contexte } from "@/lib/comptes.functions";

const TYPES: Record<string, string> = {
  retard_repetitif: "Retards répétés",
  absence_non_justifiee: "Absence non justifiée",
  perturbation: "Perturbation",
  comportement: "Comportement",
  autre: "Autre",
};
const SANCTIONS: Record<string, string> = {
  observation: "Observation",
  avertissement: "Avertissement",
  retenue: "Retenue",
  exclusion: "Exclusion",
};

function FormulaireIncident({ compte, onCree }: { compte: Contexte; onCree: () => Promise<void> }) {
  const queryClient = useQueryClient();
  const creer = useServerFn(creerIncident);
  const eleves = useQuery({ queryKey: ["scolarite", "eleves"], queryFn: () => listerEleves() });
  const actifs = (eleves.data ?? []).filter((e) => !e.archive);
  const [eleveId, setEleveId] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [type, setType] = useState("comportement");
  const [motif, setMotif] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: () => creer({ data: { eleveId, date, type: type as keyof typeof TYPES, motif } }),
    onSuccess: async (r) => {
      if (!r.ok) return setErreur(r.erreur);
      toast.success("Incident signalé au responsable pour validation.");
      setMotif("");
      setErreur(null);
      await queryClient.invalidateQueries({ queryKey: ["vie-scolaire", "incidents"] });
      await onCree();
    },
    onError: () => setErreur("L'incident n'a pas pu être signalé."),
  });
  function soumettre(e: FormEvent) {
    e.preventDefault();
    if (!eleveId || motif.trim().length < 3) return setErreur("Choisissez un élève et décrivez l'incident.");
    setErreur(null);
    mutation.mutate();
  }
  if (!["dir", "prof", "surv"].includes(compte.role ?? "")) return null;
  return (
    <Carte>
      <TitreSection className="mt-0">Signaler un incident</TitreSection>
      <p className="text-xs text-muted-foreground">Un incident ne compte qu'après validation par le Préfet ou le Directeur de discipline.</p>
      <form className="flex flex-col gap-3" onSubmit={soumettre} noValidate>
        <ChampListe label="Élève" value={eleveId} onChange={(e) => setEleveId(e.target.value)}>
          <option value="">Choisir un élève</option>{actifs.map((e) => <option key={e.id} value={e.id}>{e.nom} {e.prenom} · {e.classe}</option>)}
        </ChampListe>
        <div className="grid grid-cols-2 gap-2">
          <Champ label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <ChampListe label="Type" value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(TYPES).map(([id, nom]) => <option key={id} value={id}>{nom}</option>)}</ChampListe>
        </div>
        <Champ label="Description" value={motif} maxLength={1000} onChange={(e) => setMotif(e.target.value)} />
        {erreur && <p role="alert" className="text-sm text-bad">{erreur}</p>}
        <Button type="submit" disabled={mutation.isPending || !actifs.length}><Plus /> Signaler</Button>
      </form>
    </Carte>
  );
}

function SanctionForm({ incidentId, eleveNom, onCree }: { incidentId: string; eleveNom: string; onCree: () => Promise<void> }) {
  const ajouter = useServerFn(ajouterSanction);
  const [type, setType] = useState("observation");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [motif, setMotif] = useState("");
  const [ouvert, setOuvert] = useState(false);
  const mutation = useMutation({
    mutationFn: () => ajouter({ data: { incidentId, type: type as keyof typeof SANCTIONS, date, motif } }),
    onSuccess: async (r) => {
      if (!r.ok) { toast.error(r.erreur); return; }
      toast.success("Sanction enregistrée.");
      setOuvert(false);
      await onCree();
    },
    onError: () => toast.error("La sanction n'a pas été enregistrée."),
  });
  return ouvert ? <div className="mt-2 flex flex-col gap-2 rounded-[10px] bg-muted p-2">
    <span className="text-xs font-semibold">Sanction · {eleveNom}</span>
    <ChampListe label="Mesure" value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(SANCTIONS).map(([id, nom]) => <option key={id} value={id}>{nom}</option>)}</ChampListe>
    <Champ label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
    <Champ label="Détail (facultatif)" value={motif} maxLength={1000} onChange={(e) => setMotif(e.target.value)} />
    <div className="grid grid-cols-2 gap-2"><Button size="sm" variant="ghost" onClick={() => setOuvert(false)}>Annuler</Button><Button size="sm" disabled={mutation.isPending} onClick={() => mutation.mutate()}>Enregistrer</Button></div>
  </div> : <Button size="sm" variant="outline" onClick={() => setOuvert(true)}>Ajouter une sanction</Button>;
}

export function DisciplinePanel({ compte, onglet }: { compte: Contexte; onglet: string }) {
  const queryClient = useQueryClient();
  const incidentsQuery = useQuery({ queryKey: ["vie-scolaire", "incidents"], queryFn: () => listerIncidents() });
  const sanctionsQuery = useQuery({ queryKey: ["vie-scolaire", "sanctions"], queryFn: () => listerSanctions(), enabled: onglet === "sanctions" });
  const elevesQuery = useQuery({ queryKey: ["scolarite", "eleves"], queryFn: () => listerEleves() });
  const traiter = useServerFn(traiterIncident);
  const noms = new Map((elevesQuery.data ?? []).map((e) => [e.id, `${e.nom} ${e.prenom} · ${e.matricule}`]));
  const mutation = useMutation({
    mutationFn: ({ incidentId, decision }: { incidentId: string; decision: "valide" | "rejete" }) => traiter({ data: { incidentId, decision } }),
    onSuccess: async (r) => {
      if (!r.ok) { toast.error(r.erreur); return; }
      toast.success("Décision enregistrée.");
      await queryClient.invalidateQueries({ queryKey: ["vie-scolaire", "incidents"] });
    },
    onError: () => toast.error("L'incident n'a pas été traité."),
  });
  const recharger = async () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["vie-scolaire", "incidents"] }),
    queryClient.invalidateQueries({ queryKey: ["vie-scolaire", "sanctions"] }),
  ]).then(() => undefined);
  const titre = onglet === "rapports" ? "Rapports d'incidents" : onglet === "sanctions" ? "Sanctions" : "Discipline";
  const incidents = incidentsQuery.data ?? [];
  const sanctions = sanctionsQuery.data ?? [];
  return (
    <>
      <div><h1 className="text-xl">{titre}</h1><p className="text-xs text-muted-foreground">Les signalements restent en attente jusqu'à validation.</p></div>
      <div className={onglet === "sanctions" ? "contents" : "contents tab:grid tab:grid-cols-[18rem_minmax(0,1fr)] tab:[&>*:only-child]:col-span-full tab:items-start tab:gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]"}>
      {onglet !== "sanctions" && <FormulaireIncident compte={compte} onCree={recharger} />}
      {onglet === "sanctions" ? sanctions.length ? <Carte flush>{sanctions.map((s: any) => <div key={s.id} className="border-b border-border px-3 py-2.5 last:border-0"><b className="text-sm">{noms.get(s.student_id) ?? "Élève"}</b><p className="text-xs text-muted-foreground">{SANCTIONS[s.type] ?? s.type} · {new Intl.DateTimeFormat("fr-FR").format(new Date(`${s.date_sanction}T00:00:00`))}</p>{s.motif && <p className="mt-1 text-sm">{s.motif}</p>}</div>)}</Carte> : <EtatVide icone={<ShieldCheck />} titre="Aucune sanction"><p>Les sanctions liées à des incidents validés apparaîtront ici.</p></EtatVide> : incidents.length ? (
        <Carte flush>{incidents.map((i: any) => <div key={i.id} className="flex flex-col gap-2 border-b border-border px-3 py-3 last:border-0">
          <div className="flex items-start justify-between gap-2"><div className="min-w-0"><b className="block truncate text-sm">{noms.get(i.student_id) ?? "Élève"}</b><span className="text-xs text-muted-foreground">{new Intl.DateTimeFormat("fr-FR").format(new Date(`${i.date_incident}T00:00:00`))} · {TYPES[i.type] ?? i.type}</span></div>
            <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] ${i.statut === "valide" ? "bg-ok-soft text-ok" : i.statut === "rejete" ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn"}`}>{i.statut === "valide" ? "Validé" : i.statut === "rejete" ? "Rejeté" : "À valider"}</span>
          </div>
          <p className="text-sm">{i.motif}</p>
          {(["dir", "disc"].includes(compte.role ?? "") && i.statut === "a_valider") && <div className="grid grid-cols-2 gap-2 md:max-w-sm">
            <Button variant="outline" size="sm" disabled={mutation.isPending} onClick={() => mutation.mutate({ incidentId: i.id, decision: "rejete" })}>Rejeter</Button>
            <Button size="sm" disabled={mutation.isPending} onClick={() => mutation.mutate({ incidentId: i.id, decision: "valide" })}><CheckCheck /> Valider</Button>
          </div>}
          {(["dir", "disc"].includes(compte.role ?? "") && i.statut === "valide") && <SanctionForm incidentId={i.id} eleveNom={noms.get(i.student_id) ?? "Élève"} onCree={recharger} />}
        </div>)}</Carte>
      ) : <EtatVide icone={<AlertTriangle />} titre="Aucun signalement"><p>Les incidents signalés apparaîtront ici.</p></EtatVide>}
      </div>
    </>
  );
}
