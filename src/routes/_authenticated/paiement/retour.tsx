import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

import { Carte, TitreSection } from "@/components/ks/carte";

export const Route = createFileRoute("/_authenticated/paiement/retour")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Confirmation du paiement — KING SCHOOL" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: RetourPaiementPage,
});

function RetourPaiementPage() {
  const { compte } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const schoolId = compte.etablissement?.id;

  useEffect(() => {
    // Refresh the school catalogue after returning from the hosted checkout.
    // This page never trusts the query-string status or activates a subscription.
    if (schoolId) {
      void queryClient.invalidateQueries({ queryKey: ["espace-saas", schoolId] });
    }
  }, [queryClient, schoolId]);

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-8">
      <Carte>
        <TitreSection className="mt-0">Retour du paiement reçu</TitreSection>
        <p className="text-sm text-muted-foreground">
          Votre navigateur est revenu de la page OPT Gateway. Cela ne confirme pas, à lui seul,
          que le paiement a été reçu.
        </p>
        <p className="text-sm text-muted-foreground">
          KING SCHOOL active l’abonnement uniquement après réception et vérification du webhook
          OPT Gateway signé, avec une référence, un montant et une devise correspondant à votre
          demande.
        </p>
        <p className="text-sm font-medium">
          Ne relancez pas immédiatement un deuxième paiement si la confirmation n’apparaît pas.
          Revenez dans l’espace Abonnement et actualisez le catalogue après vérification du statut.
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
