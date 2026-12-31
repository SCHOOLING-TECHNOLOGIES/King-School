import { createFileRoute, Link } from "@tanstack/react-router";

import { Carte, TitreSection } from "@/components/ks/carte";

export const Route = createFileRoute("/_authenticated/paiement/annule")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Paiement interrompu — KING SCHOOL" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: PaiementAnnulePage,
});

function PaiementAnnulePage() {
  const { compte } = Route.useRouteContext();

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-8">
      <Carte>
        <TitreSection className="mt-0">Paiement interrompu</TitreSection>
        <p className="text-sm text-muted-foreground">
          La page de paiement a été quittée ou annulée. Ce retour ne modifie pas votre abonnement
          et ne constitue pas une confirmation de paiement.
        </p>
        <p className="text-sm text-muted-foreground">
          Si le paiement a été traité juste avant l’annulation, attendez le webhook signé avant
          toute nouvelle tentative. Une demande dont le résultat est incertain peut nécessiter
          une vérification manuelle afin d’éviter un double paiement.
        </p>
        <Link
          to="/app/$onglet"
          params={{ onglet: compte.role === "dir" || compte.role === "admin" ? "abonnement" : "accueil" }}
          className="inline-flex min-h-10 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
        >
          Retourner à KING SCHOOL
        </Link>
      </Carte>
    </main>
  );
}
