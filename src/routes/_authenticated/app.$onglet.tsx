import type { FetchQueryOptions, QueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter, type ErrorComponentProps } from "@tanstack/react-router";

import { AssistantPanel } from "@/components/assistant/assistant-panel";
import { ComptesPanel } from "@/components/comptes/comptes-panel";
import { EcolesPanel } from "@/components/comptes/ecoles-panel";
import { MinistereComptesPanel } from "@/components/comptes/ministere-comptes-panel";
import { InscriptionsPanel } from "@/components/inscriptions/inscriptions-panel";
import { EtatVide } from "@/components/ks/etat-vide";
import { ICONES } from "@/components/ks/icones";
import { StatistiquesPanel } from "@/components/ministere/statistiques-panel";
import { ScolaritePanel } from "@/components/scolarite/scolarite-panel";
import { ResultatsPanel } from "@/components/resultats/resultats-panel";
import { PresencesPanel } from "@/components/vie-scolaire/presences-panel";
import { DisciplinePanel } from "@/components/vie-scolaire/discipline-panel";
import { JustificatifsPanel } from "@/components/vie-scolaire/justificatifs-panel";
import { FinancesPanel } from "@/components/finances/finances-panel";
import { ConvocationsPanel } from "@/components/convocations/convocations-panel";
import { HorairesPanel } from "@/components/horaires/horaires-panel";
import { AbonnementPanel } from "@/components/saas/abonnement-panel";
import { DashboardPanel } from "@/components/dashboard/dashboard-panel";
import { ParentAccueilPanel } from "@/components/dashboard/parent-accueil-panel";
import { Button } from "@/components/ui/button";
import { comptesMinistereQueryOptions, comptesQueryOptions, ecolesQueryOptions } from "@/lib/comptes-queries";
import { ongletAutorise, ongletsDe, premierOnglet } from "@/lib/roles";

/** Hors ligne, un écran jamais ouvert affiche une erreur claire au lieu d'attendre sans fin. */
function charger<T, K extends readonly unknown[]>(queryClient: QueryClient, options: FetchQueryOptions<T, Error, T, K>) {
  if (!navigator.onLine && queryClient.getQueryData(options.queryKey) === undefined) throw new Error("Hors ligne");
  return queryClient.ensureQueryData(options);
}

export const Route = createFileRoute("/_authenticated/app/$onglet")({
  // Un onglet qui n'appartient pas au rôle connecté n'est jamais affiché.
  beforeLoad: ({ context, params }) => {
    const { role } = context.compte;
    if (role && !ongletAutorise(role, params.onglet)) {
      throw redirect({ to: "/app/$onglet", params: { onglet: premierOnglet(role) }, replace: true });
    }
  },
  loader: async ({ context, params }) => {
    const { compte, queryClient } = context;
    if (compte.statut !== "actif" || compte.doitChangerMdp) return;
    if (compte.role === "dir" && params.onglet === "plus") {
      await charger(queryClient, comptesQueryOptions);
    }
    if (compte.role === "plateforme" && params.onglet === "ecoles") {
      await charger(queryClient, ecolesQueryOptions);
    }
    if (compte.role === "plateforme" && params.onglet === "comptes-ministere") {
      await charger(queryClient, comptesMinistereQueryOptions);
    }
  },
  head: () => ({ meta: [{ title: "KIN SCHOOL" }, { name: "robots", content: "noindex" }] }),
  component: PageOnglet,
  errorComponent: ErreurOnglet,
  notFoundComponent: () => <p className="text-sm text-muted-foreground">Cet onglet n'existe pas.</p>,
});

function ErreurOnglet({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="flex flex-col gap-3 rounded-[14px] border border-border bg-bad-soft p-4">
      <p className="text-sm font-semibold text-bad">Cet écran ne s'est pas chargé. Vérifiez votre connexion Internet.</p>
      <Button
        variant="outline"
        onClick={() => {
          void router.invalidate();
          reset();
        }}
      >
        Réessayer
      </Button>
    </div>
  );
}

function PageOnglet() {
  const { compte } = Route.useRouteContext();
  const { onglet: id } = Route.useParams();
  const role = compte.role;
  if (!role) return null;

  if (role === "dir" && id === "plus") return <ComptesPanel compte={compte} />;
  if (role === "plateforme" && id === "ecoles") return <EcolesPanel />;
  if (role === "plateforme" && id === "comptes-ministere") return <MinistereComptesPanel />;
  if (role === "minedu_admin" && id === "statistiques") return <StatistiquesPanel />;
  // La clé vide l'écran quand le rôle change : une conversation n'est jamais reprise par un autre rôle.
  if (id === "assistant") return <AssistantPanel key={role} compte={compte} role={role} />;
  if (id === "accueil" && (role === "dir" || role === "direction")) return <DashboardPanel compte={compte} />;
  if (id === "accueil" && role === "parent") return <ParentAccueilPanel compte={compte} />;
  if (["evaluations", "resultats", "notes"].includes(id)) return <ResultatsPanel compte={compte} />;
  if (["appel", "presences"].includes(id)) return <PresencesPanel compte={compte} />;
  if (["discipline", "rapports", "sanctions", "vie-scolaire"].includes(id)) return <DisciplinePanel compte={compte} onglet={id} />;
  if (["justificatifs", "justifier"].includes(id)) return <JustificatifsPanel compte={compte} />;
  if (["finances", "encaisser", "soldes", "historique", "frais"].includes(id)) return <FinancesPanel compte={compte} onglet={id} />;
  if (id === "inscriptions") return <InscriptionsPanel compte={compte} />;
  if (id === "convocations") return <ConvocationsPanel compte={compte} />;
  if (id === "abonnement" && (role === "dir" || role === "admin")) {
    const schoolId = compte.etablissement?.id;
    if (!schoolId) {
      return <p role="alert" className="text-sm text-bad">Aucun établissement actif n’est sélectionné pour cet espace.</p>;
    }
    return <AbonnementPanel schoolId={schoolId} />;
  }
  if (["horaire", "horaires"].includes(id)) return <HorairesPanel compte={compte} />;
  if ((id === "eleves" || id === "classes") && compte.etablissement) {
    return <ScolaritePanel compte={compte} onglet={id} />;
  }

  const onglet = ongletsDe(role).find((x) => x.id === id);
  if (!onglet) return null;
  const Icone = ICONES[onglet.icone];
  return (
    <>
      <h1 className="text-xl">{onglet.libelle}</h1>
      <EtatVide icone={<Icone />} titre="Bientôt disponible">
        <p>{onglet.resume}</p>
        <p className="mt-2 font-semibold text-foreground">Prévu à la phase {onglet.phase}.</p>
      </EtatVide>
    </>
  );
}
