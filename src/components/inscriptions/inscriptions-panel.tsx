import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardPen } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { BottomSheet } from "@/components/ks/bottom-sheet";
import { Carte } from "@/components/ks/carte";
import { Champ, ChampListe } from "@/components/ks/champ";
import { EtatVide } from "@/components/ks/etat-vide";
import { Imprimable } from "@/components/ks/impression";
import { Alerte } from "@/components/ks/page-publique";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { Contexte } from "@/lib/comptes.functions";
import { accepterDemande, definirServicesPublics, lireDemande, listerDemandes, refuserDemande, type DemandeListe } from "@/lib/inscriptions.functions";
import { listerClasses } from "@/lib/scolarite.functions";

import { BoutonPdf, FicheInscription } from "./fiche-inscription";

const FILTRES = { en_attente: "En attente", acceptee: "Acceptées", refusee: "Refusées" } as const;
type Filtre = keyof typeof FILTRES;
const VIDES: Record<Filtre, string> = {
  en_attente: "Les demandes envoyées depuis la page d'accueil apparaîtront ici.",
  acceptee: "Aucune demande acceptée pour le moment.",
  refusee: "Aucune demande refusée.",
};

export function InscriptionsPanel({ compte }: { compte: Contexte }) {
  const queryClient = useQueryClient();
  const [filtre, setFiltre] = useState<Filtre>("en_attente");
  const [choix, setChoix] = useState<string | null>(null);
  const query = useQuery({ queryKey: ["inscriptions"], queryFn: () => listerDemandes(), refetchInterval: 60_000 });
  const services = useMutation({
    mutationFn: (data: { inscriptionsOuvertes: boolean; resultatsEnLigne: boolean }) => definirServicesPublics({ data }),
    onSuccess: async (r) => {
      if (!r.ok) return void toast.error(r.erreur);
      await queryClient.invalidateQueries({ queryKey: ["inscriptions"] });
      toast.success("Réglage enregistré.");
    },
    onError: () => toast.error("Le réglage n'a pas été enregistré."),
  });

  if (query.isPending) return <p className="text-sm text-muted-foreground">Chargement des inscriptions…</p>;
  if (query.isError) return (
    <EtatVide icone={<ClipboardPen />} titre="Inscriptions indisponibles">
      <p>Les demandes ne se sont pas chargées. Vérifiez votre connexion Internet. Si un avis de mise à jour s'affiche en haut, cette page l'attend.</p>
      <Button className="mt-3" variant="outline" onClick={() => void query.refetch()}>Réessayer</Button>
    </EtatVide>
  );
  const { demandes, inscriptionsOuvertes, resultatsEnLigne, abonne } = query.data;
  const visibles = demandes.filter((d) => d.fiche.statut === filtre);
  const reglages = [
    { libelle: "Recevoir des inscriptions en ligne", texte: "L'école apparaît dans le formulaire public.", actif: inscriptionsOuvertes, suite: { inscriptionsOuvertes: !inscriptionsOuvertes, resultatsEnLigne } },
    { libelle: "Publier les résultats en ligne", texte: "Trimestres publiés seulement, avec matricule et code personnel.", actif: resultatsEnLigne, suite: { inscriptionsOuvertes, resultatsEnLigne: !resultatsEnLigne } },
  ];
  return (
    <div className="flex flex-col gap-3 md:gap-4">
      <div><h1 className="text-xl">Inscriptions en ligne</h1><p className="text-xs text-muted-foreground">Le matricule est attribué quand vous acceptez une demande.</p></div>
      <Carte className="gap-3">
        {reglages.map((r) => (
          <label key={r.libelle} className="flex items-center justify-between gap-3 text-sm">
            <span><b>{r.libelle}</b><span className="block text-xs text-muted-foreground">{r.texte}</span></span>
            <Switch checked={r.actif} disabled={compte.role !== "dir" || services.isPending} onCheckedChange={() => services.mutate(r.suite)} aria-label={r.libelle} />
          </label>
        ))}
        {compte.role !== "dir" && <p className="text-xs text-muted-foreground">Seul le Préfet modifie ces réglages.</p>}
        {!abonne && <p className="rounded-[10px] bg-warn-soft px-3 py-2 text-sm text-warn">L'école n'apparaît pas dans le formulaire en mode gratuit. Un abonnement actif est nécessaire.</p>}
      </Carte>
      <div className="flex gap-2 overflow-x-auto">
        {(Object.keys(FILTRES) as Filtre[]).map((f) => (
          <Button key={f} size="sm" variant={filtre === f ? "default" : "outline"} aria-pressed={filtre === f} onClick={() => setFiltre(f)}>
            {FILTRES[f]} ({demandes.filter((d) => d.fiche.statut === f).length})
          </Button>
        ))}
      </div>
      {visibles.length ? (
        <Carte flush className="divide-y divide-border">
          {visibles.map((d) => (
            <button key={d.id} type="button" onClick={() => setChoix(d.id)} className="flex items-center justify-between gap-3 p-3 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden focus-visible:ring-inset">
              <span className="min-w-0"><b className="block truncate text-sm">{[d.fiche.nom, d.fiche.postnom, d.fiche.prenom].filter(Boolean).join(" ")}</b><span className="text-xs text-muted-foreground">{d.fiche.classe}</span></span>
              <span className="shrink-0 text-right text-xs text-muted-foreground tabular-nums">{d.fiche.matricule ?? new Date(d.fiche.date!).toLocaleDateString("fr-FR")}</span>
            </button>
          ))}
        </Carte>
      ) : <EtatVide icone={<ClipboardPen />} titre="Aucune demande"><p>{VIDES[filtre]}</p></EtatVide>}
      {demandes.length === 500 && <p className="text-xs text-muted-foreground">Seules les 500 demandes les plus récentes sont affichées.</p>}
      <Traitement key={choix} demande={demandes.find((d) => d.id === choix) ?? null} onFermer={() => setChoix(null)} />
    </div>
  );
}

function Traitement({ demande, onFermer }: { demande: DemandeListe | null; onFermer: () => void }) {
  const queryClient = useQueryClient();
  const [classeId, setClasseId] = useState<string | null>(null);
  const [refus, setRefus] = useState(false);
  const [motif, setMotif] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const classes = useQuery({ queryKey: ["scolarite", "classes"], queryFn: () => listerClasses() });
  // Photo et PDF : relus après l'accord, quand le matricule et la classe sont connus.
  const dossier = useQuery({
    queryKey: ["inscriptions", "dossier", demande?.id, demande?.fiche.statut],
    queryFn: () => lireDemande({ data: { demandeId: demande!.id } }),
    enabled: Boolean(demande),
  });
  const joint = dossier.data?.ok ? dossier.data : null;
  const actives = (classes.data ?? []).filter((c) => !c.archivee);
  // Une seule section pour ce niveau : elle est proposée d'office.
  const memeNiveau = actives.filter((c) => c.niveau === demande?.niveau);
  const classe = classeId ?? (memeNiveau.length === 1 ? memeNiveau[0]!.id : "");
  const actualiser = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["inscriptions"] }),
    queryClient.invalidateQueries({ queryKey: ["scolarite"] }),
  ]);
  const accepter = useMutation({
    mutationFn: () => accepterDemande({ data: { demandeId: demande!.id, classeId: classe } }),
    onSuccess: async (r) => {
      if (!r.ok) return setErreur(r.erreur);
      setErreur(null);
      toast.success(`Élève inscrit. Matricule ${r.matricule}.`);
      if (!r.rangee) toast.warning("La fiche n'a pas été rangée. Ouvrez le dossier de la classe pour la créer.");
      await actualiser();
    },
    onError: () => setErreur("L'inscription n'a pas abouti. Vérifiez la liste avant de réessayer."),
  });
  const refuser = useMutation({
    mutationFn: () => refuserDemande({ data: { demandeId: demande!.id, motif } }),
    onSuccess: async (r) => {
      if (!r.ok) return setErreur(r.erreur);
      toast.success("Demande refusée.");
      await actualiser();
      onFermer();
    },
    onError: () => setErreur("Le refus n'a pas été enregistré."),
  });
  const occupe = accepter.isPending || refuser.isPending;
  return (
    <BottomSheet ouvert={Boolean(demande)} onFermer={onFermer} titre="Demande d'inscription">
      {demande && <>
        <Imprimable libelle="Imprimer la fiche"><FicheInscription fiche={demande.fiche} photo={joint?.photo} /></Imprimable>
        <BoutonPdf pdf={joint?.pdf} fiche={demande.fiche} />
        {(dossier.isError || dossier.data?.ok === false) && <Alerte>La photo et le PDF ne se sont pas chargés. Fermez puis rouvrez la demande.</Alerte>}
        {demande.fiche.statut === "en_attente" && (refus ? (
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (motif.trim().length < 3) return setErreur("Indiquez le motif du refus."); refuser.mutate(); }}>
            <Champ label="Motif du refus, visible par la famille" maxLength={240} value={motif} onChange={(e) => setMotif(e.target.value)} />
            {erreur && <Alerte>{erreur}</Alerte>}
            <Button type="submit" variant="destructive" disabled={occupe}>{refuser.isPending ? "Enregistrement…" : "Refuser la demande"}</Button>
            <Button type="button" variant="ghost" onClick={() => { setRefus(false); setErreur(null); }}>Revenir</Button>
          </form>
        ) : (
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (!classe) return setErreur("Choisissez une classe."); accepter.mutate(); }}>
            <ChampListe label="Classe de l'élève" value={classe} onChange={(e) => setClasseId(e.target.value)}>
              <option value="">Choisir une classe</option>
              {actives.map((c) => <option key={c.id} value={c.id}>{c.niveau} {c.section} ({c.nombreEleves} élèves)</option>)}
            </ChampListe>
            {erreur && <Alerte>{erreur}</Alerte>}
            <Button type="submit" disabled={occupe}>{accepter.isPending ? "Inscription…" : "Accepter et donner le matricule"}</Button>
            <Button type="button" variant="ghost" disabled={occupe} onClick={() => { setRefus(true); setErreur(null); }}>Refuser…</Button>
          </form>
        ))}
      </>}
    </BottomSheet>
  );
}
