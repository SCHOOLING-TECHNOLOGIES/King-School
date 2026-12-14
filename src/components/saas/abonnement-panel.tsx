import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { obtenirEspaceSaas, simulerSouscriptionSaas } from "@/lib/saas.functions";
import { toast } from "sonner";

function argent(minor: number, currency: string) {
  return new Intl.NumberFormat("fr-CD", { style: "currency", currency }).format(minor / 100);
}

export function AbonnementPanel() {
  const queryClient = useQueryClient();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const { data, isPending, error } = useQuery({
    queryKey: ["espace-saas"],
    queryFn: () => obtenirEspaceSaas(),
  });
  const souscrire = useMutation({
    mutationFn: (planId: string) => simulerSouscriptionSaas({ data: { planId } }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["espace-saas"] });
      setConfirmId(null);
      if (result.ok) toast.success(result.message);
      else toast.error(result.erreur);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Impossible d'enregistrer la simulation."),
  });

  if (isPending) return <p className="text-sm text-muted-foreground">Chargement de l'abonnement…</p>;
  if (error) return <p className="text-sm text-bad">Impossible de charger les données SaaS.</p>;
  if (!data) return null;

  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-xl">Abonnement</h1>
      {data.offres.length === 0 ? (
        <p className="rounded-[14px] border border-border p-4 text-sm text-muted-foreground">
          Aucune offre active n'est publiée pour votre profil.
        </p>
      ) : (
        data.offres.map((offre) => (
          <article key={offre.id} className="rounded-[14px] border border-border bg-muted p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold">{offre.name}</h2>
                <p className="text-sm text-muted-foreground">{offre.billingPeriodMonths} mois</p>
              </div>
              <b>{argent(offre.priceMinor, offre.currency)}</b>
            </div>
            <Button
              className="mt-3 w-full"
              variant={confirmId === offre.id ? "destructive" : "secondary"}
              disabled={souscrire.isPending}
              onClick={() => {
                if (confirmId !== offre.id) {
                  setConfirmId(offre.id);
                  return;
                }
                souscrire.mutate(offre.id);
              }}
            >
              {confirmId === offre.id ? "Confirmer la simulation" : "Simuler la souscription"}
            </Button>
          </article>
        ))
      )}

      <section className="rounded-[14px] border border-border p-4">
        <h2 className="font-semibold">Abonnement en cours</h2>
        {data.abonnement ? (
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Offre</dt><dd>{data.abonnement.planName}</dd>
            <dt className="text-muted-foreground">Statut</dt><dd>{data.abonnement.status}</dd>
            <dt className="text-muted-foreground">Fin</dt><dd>{new Date(data.abonnement.currentPeriodEnd).toLocaleDateString("fr-CD")}</dd>
          </dl>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">Aucun abonnement actif.</p>
        )}
      </section>

      <section className="rounded-[14px] border border-border p-4">
        <h2 className="font-semibold">Quotas</h2>
        {data.quotas.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Aucune limite configurée.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2 text-sm">
            {data.quotas.map((quota) => (
              <li key={quota.code} className="flex justify-between gap-3">
                <span>{quota.code}</span>
                <b>{quota.used} / {quota.limit ?? "illimité"}</b>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-[14px] border border-border p-4">
        <h2 className="font-semibold">Historique SaaS</h2>
        {data.historique.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Aucune transaction.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2 text-sm">
            {data.historique.map((transaction) => (
              <li key={transaction.id} className="flex justify-between gap-3">
                <span>{new Date(transaction.createdAt).toLocaleDateString("fr-CD")}</span>
                <span>{transaction.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-xs text-muted-foreground">
        Environnement SaaS: les paiements Flex Mobile restent désactivés jusqu'à la configuration des accès et la validation de leur API.
      </p>
    </div>
  );
}
