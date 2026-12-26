import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Printer, ReceiptText, Wallet } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Carte, TitreSection } from "@/components/ks/carte";
import { Champ, ChampListe } from "@/components/ks/champ";
import { EtatVide } from "@/components/ks/etat-vide";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { telechargerCsv } from "@/lib/export-csv";
import { enregistrerPaiement, listerFinances, modifierFraisEleve, modifierTauxFinancier } from "@/lib/finances.functions";
import type { Contexte } from "@/lib/comptes.functions";

type Paiement = {
  id: string;
  student_id: string;
  annee_scolaire: string;
  numero_recu: string;
  montant: number;
  devise: "USD" | "CDF";
  taux_applique: number | null;
  taux_date: string | null;
  montant_usd: number;
  mode: string;
  reference: string;
  date_paiement: string;
  motif: string;
};
type EleveFinance = {
  id: string;
  matricule: string;
  nom: string;
  classe: string;
  anneeScolaire: string | null;
  archive: boolean;
  tarifClasseUsd: number;
  fraisUsd: number;
  fraisAjuste: boolean;
  motifAjustement: string;
  payeUsd: number;
  soldeUsd: number;
  paiements: Paiement[];
};
type Recu = { paiement: Paiement; eleve: EleveFinance };

const MODES: Record<string, string> = {
  especes: "Espèces",
  mobile_money: "Mobile Money (saisie manuelle)",
  banque: "Banque / virement",
  cheque: "Chèque",
  autre: "Autre",
};

function dateLocale() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function montant(valeur: number, devise = "USD") {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: devise, maximumFractionDigits: 2 }).format(valeur);
}
function dateLisible(date: string) {
  return new Intl.DateTimeFormat("fr-FR").format(new Date(`${date}T00:00:00`));
}

export function FinancesPanel({ compte, onglet }: { compte: Contexte; onglet: string }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["finances"], queryFn: () => listerFinances() });
  const estPrefet = compte.role === "dir";
  const estCaisse = compte.role === "caisse";
  const estParent = compte.role === "parent";
  const lectureSeule = compte.role === "direction";
  const data = query.data as { taux: number | null; tauxDate: string | null; eleves: EleveFinance[] } | undefined;
  const eleves = data?.eleves ?? [];
  const [eleveId, setEleveId] = useState("");
  const [tauxSaisi, setTauxSaisi] = useState("");
  const [montantSaisi, setMontantSaisi] = useState("");
  const [devise, setDevise] = useState<"USD" | "CDF">("USD");
  const [mode, setMode] = useState("especes");
  const [reference, setReference] = useState("");
  const [date, setDate] = useState(dateLocale());
  const [motif, setMotif] = useState("");
  const [motifErreur, setMotifErreur] = useState("");
  const [fraisAjuste, setFraisAjuste] = useState("");
  const [motifAjuste, setMotifAjuste] = useState("");
  const [recu, setRecu] = useState<Recu | null>(null);
  const [recherche, setRecherche] = useState("");
  const enregistrer = useServerFn(enregistrerPaiement);
  const modifierTaux = useServerFn(modifierTauxFinancier);
  const modifierFrais = useServerFn(modifierFraisEleve);
  const eleve = eleves.find((e) => e.id === eleveId) ?? null;

  useEffect(() => {
    if (!eleveId && eleves.length) setEleveId(eleves[0]?.id ?? "");
  }, [eleves, eleveId]);
  useEffect(() => {
    if (data?.taux != null) setTauxSaisi(String(data.taux));
  }, [data?.taux]);
  useEffect(() => {
    if (eleve) {
      setFraisAjuste(String(eleve.fraisUsd));
      setMotifAjuste(eleve.motifAjustement);
    }
  }, [eleve?.id, eleve?.fraisUsd, eleve?.motifAjustement]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["finances"] });
  const mutationPaiement = useMutation({
    mutationFn: () => enregistrer({ data: {
      eleveId,
      montant: Number(montantSaisi),
      devise,
      mode: mode as "especes" | "mobile_money" | "banque" | "cheque" | "autre",
      reference,
      date,
      motif,
    } }),
    onSuccess: async (resultat) => {
      if (!resultat.ok) return setMotifErreur(resultat.erreur);
      if (resultat.paiement && eleve) setRecu({ paiement: resultat.paiement as Paiement, eleve });
      toast.success("Paiement enregistré. Le reçu est prêt à imprimer.");
      setMontantSaisi(""); setReference(""); setMotif(""); setMotifErreur("");
      await invalidate();
    },
    onError: () => setMotifErreur("Le paiement n'a pas été enregistré. Vérifiez le solde et réessayez."),
  });
  const mutationTaux = useMutation({
    mutationFn: () => modifierTaux({ data: { taux: Number(tauxSaisi) } }),
    onSuccess: async (r) => {
      if (!r.ok) { toast.error(r.erreur); return; }
      toast.success("Taux USD/CDF mis à jour. Les anciens paiements restent inchangés.");
      await invalidate();
    },
    onError: () => toast.error("Le taux n'a pas été mis à jour."),
  });
  const mutationFrais = useMutation({
    mutationFn: (montantUsd: number | null) => modifierFrais({ data: { eleveId, montantUsd, motif: montantUsd === null ? "" : motifAjuste } }),
    onSuccess: async (r) => {
      if (!r.ok) { toast.error(r.erreur); return; }
      toast.success("Frais scolaires mis à jour.");
      await invalidate();
    },
    onError: () => toast.error("L'ajustement des frais a échoué."),
  });

  function soumettrePaiement(e: FormEvent) {
    e.preventDefault();
    if (!eleveId || !eleve) return setMotifErreur("Choisissez un élève.");
    if (!Number.isFinite(Number(montantSaisi)) || Number(montantSaisi) <= 0) return setMotifErreur("Saisissez un montant supérieur à zéro.");
    if (motif.trim().length < 3) return setMotifErreur("Indiquez le motif du paiement.");
    if (devise === "CDF" && (!data?.taux || data.taux <= 0)) return setMotifErreur("Le Préfet doit d'abord configurer le taux USD/CDF.");
    if (new Date(`${date}T00:00:00`) > new Date(`${dateLocale()}T23:59:59`)) return setMotifErreur("La date ne peut pas être dans le futur.");
    const valeurUsd = devise === "USD" ? Number(montantSaisi) : Number((Number(montantSaisi) / (data?.taux ?? 1)).toFixed(2));
    if (valeurUsd > eleve.soldeUsd) return setMotifErreur(`Le montant converti dépasse le solde de ${montant(eleve.soldeUsd)}.`);
    setMotifErreur("");
    mutationPaiement.mutate();
  }

  const tousLesPaiements = useMemo(() => eleves.flatMap((e) => e.paiements.map((p) => ({ paiement: p, eleve: e })))
    .sort((a, b) => b.paiement.date_paiement.localeCompare(a.paiement.date_paiement)), [eleves]);
  const elevesFiltres = eleves.filter((e) => `${e.nom} ${e.matricule} ${e.classe}`.toLowerCase().includes(recherche.toLowerCase()));
  const titre = estParent ? "Frais scolaires" : onglet === "historique" ? "Historique des paiements" : onglet === "soldes" ? "Soldes des élèves" : "Finances";

  function exporterSoldes() {
    telechargerCsv("soldes", ["Matricule", "Élève", "Classe", "Année scolaire", "Frais attendus (USD)", "Payé (USD)", "Reste (USD)"],
      elevesFiltres.map((e) => [e.matricule, e.nom, e.classe, e.anneeScolaire, e.fraisUsd, e.payeUsd, e.soldeUsd]));
    toast.success("Liste des soldes préparée.");
  }

  if (query.isPending) return <p className="text-sm text-muted-foreground">Chargement des informations financières…</p>;
  if (query.isError) return <EtatVide icone={<Wallet />} titre="Finances indisponibles"><p>Le module Caisse attend la mise à jour de la base de l'école. Aucun paiement n'a été enregistré.</p></EtatVide>;

  return (
    <div className={cn("flex flex-col gap-3 md:gap-4", (estPrefet || lectureSeule) && "tab:grid tab:grid-cols-2 tab:items-start tab:[&>*]:col-span-full")}>
      <div><h1 className="text-xl">{titre}</h1><p className="text-xs text-muted-foreground">Frais, paiements manuels et reçus de l'année scolaire.</p></div>

      {recu && <>
        <style>{`@media print { body * { visibility: hidden !important; } #recu-impression, #recu-impression * { visibility: visible !important; } #recu-impression { display: block !important; position: fixed; inset: 0; width: 100%; padding: 24px; background: white; color: black; } .recu-actions { display: none !important; } }`}</style>
        <Carte>
          <div id="recu-impression" className="text-foreground">
            <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">KIN SCHOOL</p><h2 className="mt-1 text-lg font-bold">Reçu de paiement</h2></div><ReceiptText className="size-8 text-brand" /></div>
            <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
              <span className="text-muted-foreground">N° du reçu</span><b>{recu.paiement.numero_recu}</b>
              <span className="text-muted-foreground">Élève</span><b>{recu.eleve.nom} · {recu.eleve.matricule}</b>
              <span className="text-muted-foreground">Classe</span><b>{recu.eleve.classe}</b>
              <span className="text-muted-foreground">Année scolaire</span><b>{recu.paiement.annee_scolaire}</b>
              <span className="text-muted-foreground">Date</span><b>{dateLisible(recu.paiement.date_paiement)}</b>
              <span className="text-muted-foreground">Montant reçu</span><b>{montant(Number(recu.paiement.montant), recu.paiement.devise)}</b>
              {recu.paiement.devise === "CDF" && <><span className="text-muted-foreground">Taux appliqué</span><b>1 USD = {montant(Number(recu.paiement.taux_applique), "CDF")}</b><span className="text-muted-foreground">Date du taux</span><b>{recu.paiement.taux_date ? dateLisible(recu.paiement.taux_date) : "—"}</b><span className="text-muted-foreground">Équivalent USD</span><b>{montant(Number(recu.paiement.montant_usd))}</b></>}
              <span className="text-muted-foreground">Mode</span><b>{MODES[recu.paiement.mode] ?? recu.paiement.mode}</b>
              <span className="text-muted-foreground">Référence</span><b>{recu.paiement.reference || "—"}</b>
              <span className="text-muted-foreground">Motif</span><b>{recu.paiement.motif}</b>
            </div>
            <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">Saisie manuelle — paiement non confirmé électroniquement.</p>
          </div>
          <div className="recu-actions mt-3 flex gap-2"><Button size="sm" onClick={() => window.print()}><Printer /> Imprimer le reçu</Button><Button size="sm" variant="ghost" onClick={() => setRecu(null)}>Fermer</Button></div>
        </Carte>
      </>}

      {(data?.taux != null || estPrefet) && <Carte className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2"><div><b className="text-sm">{data?.taux != null ? "Taux de référence" : "Configurer le taux de référence"}</b><p className="text-xs text-muted-foreground">{data?.taux != null ? <>1 USD = {montant(data.taux, "CDF")} · {data.tauxDate ? dateLisible(data.tauxDate) : "date inconnue"}</> : "Saisissez le taux applicable avant le premier paiement en CDF."}</p></div>
          {estPrefet && <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (Number(tauxSaisi) > 0) mutationTaux.mutate(); }}><Champ label="Taux CDF par USD" type="number" min="0.01" step="0.01" value={tauxSaisi} onChange={(e) => setTauxSaisi(e.target.value)} /><Button size="sm" type="submit" disabled={mutationTaux.isPending || Number(tauxSaisi) <= 0}>{mutationTaux.isPending ? "Enregistrement…" : data?.taux != null ? "Mettre à jour" : "Configurer"}</Button></form>}
        </div>
      </Carte>}

      {estCaisse && onglet === "encaisser" && <Carte className="md:max-w-2xl md:p-5">
        <TitreSection className="mt-0">Enregistrer un paiement</TitreSection>
        <form className="flex flex-col gap-3" onSubmit={soumettrePaiement} noValidate>
          <ChampListe label="Élève" value={eleveId} onChange={(e) => setEleveId(e.target.value)}><option value="">Choisir un élève</option>{eleves.filter((x) => !x.archive).map((x) => <option key={x.id} value={x.id}>{x.nom} · {x.classe} · solde {montant(x.soldeUsd)}</option>)}</ChampListe>
          {eleve && <p className="rounded-lg bg-info-soft px-3 py-2 text-xs text-info">Frais attendus : {montant(eleve.fraisUsd)} · Déjà payé : {montant(eleve.payeUsd)} · Reste : <b>{montant(eleve.soldeUsd)}</b></p>}
          <div className="grid grid-cols-2 gap-2"><Champ label="Montant" type="number" min="0.01" step="0.01" value={montantSaisi} onChange={(e) => setMontantSaisi(e.target.value)} /><ChampListe label="Devise" value={devise} onChange={(e) => setDevise(e.target.value as "USD" | "CDF")}><option value="USD">USD</option><option value="CDF">CDF</option></ChampListe></div>
          {devise === "CDF" && <p className="text-xs text-muted-foreground">Taux automatique : 1 USD = {data?.taux ? montant(data.taux, "CDF") : "non configuré"}. Ce taux sera conservé sur le reçu.</p>}
          <div className="grid grid-cols-2 gap-2"><ChampListe label="Mode de paiement" value={mode} onChange={(e) => setMode(e.target.value)}>{Object.entries(MODES).map(([id, libelle]) => <option key={id} value={id}>{libelle}</option>)}</ChampListe><Champ label="Date" type="date" value={date} max={dateLocale()} onChange={(e) => setDate(e.target.value)} /></div>
          <Champ label="Référence (facultatif)" maxLength={100} value={reference} onChange={(e) => setReference(e.target.value)} />
          <Champ label="Motif" maxLength={240} value={motif} onChange={(e) => setMotif(e.target.value)} />
          {motifErreur && <p className="text-sm text-bad" role="alert">{motifErreur}</p>}
          <Button type="submit" disabled={mutationPaiement.isPending || !eleve || eleve.soldeUsd <= 0}>{mutationPaiement.isPending ? "Enregistrement…" : "Enregistrer et préparer le reçu"}</Button>
        </form>
      </Carte>}

      {estPrefet && eleve && <Carte>
        <TitreSection className="mt-0">Ajuster les frais d'un élève</TitreSection>
        <ChampListe label="Élève" value={eleveId} onChange={(e) => setEleveId(e.target.value)}>{eleves.map((x) => <option key={x.id} value={x.id}>{x.nom} · {x.classe}</option>)}</ChampListe>
        <p className="mt-2 text-xs text-muted-foreground">Tarif de classe : {montant(eleve.tarifClasseUsd)}{eleve.fraisAjuste ? " · ajustement individuel actif" : " · appliqué à cet élève"}</p>
        <div className="mt-2 flex flex-col gap-2 lg:grid lg:grid-cols-[12rem_minmax(0,1fr)_auto] lg:items-end lg:gap-3"><Champ label="Frais attendus (USD)" type="number" min="0" step="0.01" value={fraisAjuste} onChange={(e) => setFraisAjuste(e.target.value)} /><Champ label="Motif de l'ajustement" maxLength={500} value={motifAjuste} onChange={(e) => setMotifAjuste(e.target.value)} />
          <div className="grid grid-cols-2 gap-2"><Button variant="outline" disabled={!eleve.fraisAjuste || mutationFrais.isPending} onClick={() => mutationFrais.mutate(null)}>Reprendre le tarif de classe</Button><Button disabled={mutationFrais.isPending || !Number.isFinite(Number(fraisAjuste)) || Number(fraisAjuste) < 0 || motifAjuste.trim().length < 3} onClick={() => mutationFrais.mutate(Number(fraisAjuste))}>Enregistrer l'ajustement</Button></div></div>
      </Carte>}

      {!estParent && (estPrefet || lectureSeule || onglet === "soldes") && <Carte className={cn("flex flex-col gap-2", (estPrefet || lectureSeule) && "tab:col-span-1!")}>
        <div className="flex items-center justify-between"><TitreSection className="mt-0">Soldes scolaires</TitreSection>{eleves.length > 0 && <Button size="sm" variant="outline" onClick={exporterSoldes}><Download /> Exporter</Button>}</div>
        {eleves.length ? <>
          <Champ label="Rechercher" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
          {!elevesFiltres.length && <p className="text-sm text-muted-foreground">Aucun élève ne correspond à cette recherche.</p>}
          {elevesFiltres.map((e) => <div key={e.id} className="flex items-center justify-between gap-3 border-t border-border py-2"><div className="min-w-0"><b className="block truncate text-sm">{e.nom}</b><span className="text-xs text-muted-foreground">{e.matricule} · {e.classe} · {e.anneeScolaire ?? "sans année"}</span></div><div className="shrink-0 text-right"><b className={`text-sm ${e.soldeUsd <= 0 ? "text-ok" : "text-foreground"}`}>{e.soldeUsd <= 0 ? "Soldé" : montant(e.soldeUsd)}</b><p className="text-[11px] text-muted-foreground">sur {montant(e.fraisUsd)}</p></div></div>)}
        </> : <p className="text-sm text-muted-foreground">Aucun élève à afficher.</p>}
      </Carte>}

      {estParent && eleves.map((e) => <Carte key={e.id} className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2"><div><b>{e.nom}</b><p className="text-xs text-muted-foreground">{e.matricule} · {e.classe}</p></div><span className="rounded-full bg-info-soft px-2 py-1 text-xs text-info">{e.soldeUsd <= 0 ? "Soldé" : `Reste ${montant(e.soldeUsd)}`}</span></div>
        <p className="text-xs text-muted-foreground">Frais : {montant(e.fraisUsd)} · Paiements : {montant(e.payeUsd)}</p>
        {e.paiements.map((p) => <PaiementLigne key={p.id} paiement={p} eleve={e} onRecu={setRecu} />)}
      </Carte>)}

      {!estParent && (estCaisse || estPrefet || lectureSeule) && (onglet === "historique" || estPrefet || lectureSeule) && <Carte className={cn("flex flex-col gap-2", (estPrefet || lectureSeule) && "tab:col-span-1!")}>
        <TitreSection className="mt-0">Historique des paiements</TitreSection>
        {tousLesPaiements.length ? tousLesPaiements.slice(0, onglet === "historique" ? 200 : 12).map(({ paiement, eleve: e }) => <PaiementLigne key={paiement.id} paiement={paiement} eleve={e} onRecu={setRecu} />) : <EtatVide icone={<ReceiptText />} titre="Aucun paiement"><p>Les paiements saisis apparaîtront ici.</p></EtatVide>}
      </Carte>}

      {estParent && !eleves.length && <EtatVide icone={<Wallet />} titre="Aucun frais disponible"><p>Les informations financières de vos enfants apparaîtront ici.</p></EtatVide>}
      {!eleves.length && !estParent && <EtatVide icone={<Wallet />} titre="Aucun élève disponible"><p>Créez d'abord les classes et les fiches d'élèves.</p></EtatVide>}
    </div>
  );
}

function PaiementLigne({ paiement, eleve, onRecu }: { paiement: Paiement; eleve: EleveFinance; onRecu: (recu: Recu) => void }) {
  return <div className="flex items-center justify-between gap-2 border-t border-border py-2">
    <div className="min-w-0"><b className="block truncate text-sm">{montant(Number(paiement.montant), paiement.devise)} · {paiement.numero_recu}</b><span className="text-xs text-muted-foreground">{dateLisible(paiement.date_paiement)} · {MODES[paiement.mode] ?? paiement.mode}{paiement.devise === "CDF" ? ` · taux ${montant(Number(paiement.taux_applique), "CDF")}/USD` : ""}</span></div>
    <Button size="sm" variant="ghost" onClick={() => onRecu({ paiement, eleve })} aria-label={`Afficher le reçu ${paiement.numero_recu}`}><ReceiptText /></Button>
  </div>;
}
