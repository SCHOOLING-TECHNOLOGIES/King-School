import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, Bell, BookOpenCheck, ClipboardList, Wallet } from "lucide-react";

import { Carte, TitreSection } from "@/components/ks/carte";
import { EtatVide } from "@/components/ks/etat-vide";
import { listerConvocations } from "@/lib/convocations.functions";
import { listerFinances } from "@/lib/finances.functions";
import { listerIncidents, listerJustificatifs } from "@/lib/vie-scolaire.functions";
import { listerClasses, listerEleves } from "@/lib/scolarite.functions";
import { obtenirModeAccesProduit } from "@/lib/saas.functions";
import type { Contexte } from "@/lib/comptes.functions";

const usd = (n: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "USD" }).format(n);

function Indicateur({ titre, valeur, icone: Icone, onglet, detail }: {
  titre: string; valeur: string | number; icone: typeof Wallet; onglet: string; detail: string;
}) {
  return <Link to="/app/$onglet" params={{ onglet }} className="block rounded-[14px] focus-visible:outline-2 focus-visible:outline-ring">
    <Carte className="h-full transition-colors hover:border-brand/40">
      <div className="flex items-start justify-between gap-2"><div><p className="text-xs text-muted-foreground">{titre}</p><p className="mt-1 text-2xl font-bold">{valeur}</p></div><Icone className="size-5 text-brand" /></div>
      <p className="mt-2 text-[11px] text-muted-foreground">{detail}</p>
    </Carte>
  </Link>;
}

export function DashboardPanel({ compte }: { compte: Contexte }) {
  const role = compte.role;
  const mode = useQuery({ queryKey: ["mode-acces-produit"], queryFn: () => obtenirModeAccesProduit() });
  const statistiquesActives = mode.data?.mode === "abonne";
  const eleves = useQuery({ queryKey: ["dashboard", "eleves"], queryFn: () => listerEleves(), enabled: statistiquesActives && (role === "dir" || role === "direction") });
  const classes = useQuery({ queryKey: ["dashboard", "classes"], queryFn: () => listerClasses(), enabled: statistiquesActives && (role === "dir" || role === "direction") });
  const incidents = useQuery({ queryKey: ["dashboard", "incidents"], queryFn: () => listerIncidents(), enabled: statistiquesActives && (role === "dir" || role === "direction") });
  const justificatifs = useQuery({ queryKey: ["dashboard", "justificatifs"], queryFn: () => listerJustificatifs(), enabled: statistiquesActives && (role === "dir" || role === "direction") });
  const convocations = useQuery({ queryKey: ["dashboard", "convocations"], queryFn: () => listerConvocations(), enabled: statistiquesActives && (role === "dir" || role === "direction") });
  const finances = useQuery({ queryKey: ["dashboard", "finances"], queryFn: () => listerFinances(), enabled: statistiquesActives && (role === "dir" || role === "direction"), retry: false });
  const noms = new Map((eleves.data ?? []).map((e) => [e.id, `${e.nom} ${e.prenom}`]));
  const elevesActifs = (eleves.data ?? []).filter((e) => !e.archive);
  const classesActives = (classes.data ?? []).filter((c) => !c.archivee);
  const incidentsEnAttente = (incidents.data ?? []).filter((i: any) => i.statut === "a_valider");
  const justificatifsEnAttente = (justificatifs.data ?? []).filter((j: any) => j.statut === "a_traiter");
  const convocationsNouvelles = (convocations.data ?? []).filter((c: any) => c.statut === "nouvelle");
  const soldes = finances.data?.eleves ?? [];
  const totalRestant = Number(soldes.reduce((t: number, e: any) => t + (e.archive ? 0 : Number(e.soldeUsd)), 0).toFixed(2));
  if (mode.isPending) return <p className="text-sm text-muted-foreground">Vérification de l’accès…</p>;
  if (mode.data?.mode !== "abonne") return <div className="flex flex-col gap-3">
    <div><h1 className="text-xl">Accueil</h1><p className="text-xs text-muted-foreground">Vue d’ensemble de {compte.etablissement?.nom ?? "votre école"}.</p></div>
    <Carte className="flex flex-col gap-2"><b className="text-sm">Mode gratuit</b><p className="text-sm text-muted-foreground">Les statistiques d’ensemble et les indicateurs en temps réel sont masqués dans ce mode.</p></Carte>
    <div className="grid grid-cols-2 gap-2 tab:grid-cols-4 tab:gap-3">
      <Link to="/app/$onglet" params={{ onglet: "eleves" }}><Carte className="h-full text-sm font-semibold">Élèves</Carte></Link>
      <Link to="/app/$onglet" params={{ onglet: "classes" }}><Carte className="h-full text-sm font-semibold">Classes</Carte></Link>
      <Link to="/app/$onglet" params={{ onglet: "presences" }}><Carte className="h-full text-sm font-semibold">Présences</Carte></Link>
      <Link to="/app/$onglet" params={{ onglet: "resultats" }}><Carte className="h-full text-sm font-semibold">Résultats</Carte></Link>
    </div>
    <Link to="/app/$onglet" params={{ onglet: "abonnement" }} className="text-sm font-semibold text-brand">Voir les offres</Link>
  </div>;
  const enChargement = eleves.isPending || classes.isPending;
  if (enChargement) return <p className="text-sm text-muted-foreground">Préparation du tableau de bord…</p>;
  if (eleves.isError || classes.isError) return <EtatVide icone={<BookOpenCheck />} titre="Tableau de bord indisponible"><p>Les indicateurs de l'école n'ont pas pu être chargés.</p></EtatVide>;

  return <div className="flex flex-col gap-3 md:gap-4 xl:grid xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
    <div className="xl:col-span-full"><h1 className="text-xl">Accueil</h1><p className="text-xs text-muted-foreground">Vue d'ensemble de {compte.etablissement?.nom ?? "votre école"}.</p></div>
    <div className="grid grid-cols-2 gap-2 md:gap-3 tab:grid-cols-3">
      <Indicateur titre="Élèves actifs" valeur={elevesActifs.length} icone={BookOpenCheck} onglet="eleves" detail="Ouvrir les fiches élèves" />
      <Indicateur titre="Classes actives" valeur={classesActives.length} icone={ClipboardList} onglet="classes" detail="Voir les classes" />
      <Indicateur titre="Incidents à valider" valeur={incidents.isError ? "—" : incidentsEnAttente.length} icone={AlertTriangle} onglet="rapports" detail="Signalements en attente" />
      <Indicateur titre="Justificatifs à traiter" valeur={justificatifs.isError ? "—" : justificatifsEnAttente.length} icone={ClipboardList} onglet="justificatifs" detail="Demandes des parents" />
      <Indicateur titre="Convocations nouvelles" valeur={convocations.isError ? "—" : convocationsNouvelles.length} icone={Bell} onglet="convocations" detail="Suivi des familles" />
      <Indicateur titre="Soldes restants" valeur={finances.isError ? "—" : usd(totalRestant)} icone={Wallet} onglet="finances" detail="Total des frais non réglés" />
    </div>
    <Carte>
      <TitreSection className="mt-0">À suivre</TitreSection>
      {incidentsEnAttente.length || justificatifsEnAttente.length || convocationsNouvelles.length ? <div className="flex flex-col gap-2 md:grid md:grid-cols-2 xl:flex">
        {incidentsEnAttente.slice(0, 3).map((i: any) => <Link key={i.id} to="/app/$onglet" params={{ onglet: "rapports" }} className="rounded-lg border border-border p-2 text-sm hover:bg-muted"><b>Incident à valider</b><p className="text-xs text-muted-foreground">{noms.get(i.student_id) ?? "Élève"} · {i.type}</p></Link>)}
        {justificatifsEnAttente.slice(0, 3).map((j: any) => <Link key={j.id} to="/app/$onglet" params={{ onglet: "justificatifs" }} className="rounded-lg border border-border p-2 text-sm hover:bg-muted"><b>Justificatif à examiner</b><p className="text-xs text-muted-foreground">{noms.get(j.student_id) ?? "Élève"} · {j.date_absence}</p></Link>)}
        {convocationsNouvelles.slice(0, 2).map((c: any) => <Link key={c.id} to="/app/$onglet" params={{ onglet: "convocations" }} className="rounded-lg border border-border p-2 text-sm hover:bg-muted"><b>Convocation nouvelle</b><p className="text-xs text-muted-foreground">{noms.get(c.student_id) ?? "Élève"} · {c.date_convocation}</p></Link>)}
      </div> : <p className="text-sm text-muted-foreground">Aucune alerte en attente pour le moment.</p>}
    </Carte>
    {(incidents.isError || justificatifs.isError || convocations.isError || finances.isError) && <p className="text-xs text-muted-foreground">Certains indicateurs attendent encore l’activation de leur module dans la base.</p>}
  </div>;
}
