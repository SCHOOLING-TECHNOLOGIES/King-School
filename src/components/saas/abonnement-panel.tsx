import { useQuery } from "@tanstack/react-query";
import { useHydrated } from "@tanstack/react-router";
import { useState } from "react";

import { Carte, TitreSection } from "@/components/ks/carte";
import { Button } from "@/components/ui/button";
import { creerCheckoutSaasEcole, obtenirCatalogueSaasEcole } from "@/lib/saas-catalog";
import { cn } from "@/lib/utils";

const argent = (minor: number, currency: string) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(minor / 100);

const nombre = (value: number) => new Intl.NumberFormat("fr-FR").format(value);

const libellePeriode = (months: number) => {
  if (months === 3) return "Trimestre";
  if (months === 6) return "Semestre";
  return "Année";
};

export function AbonnementPanel({ schoolId }: { schoolId: string }) {
  const [periode, setPeriode] = useState<3 | 6 | 12>(3);
  const [checkoutPending, setCheckoutPending] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const hydrated = useHydrated();
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["espace-saas", schoolId],
    queryFn: () => obtenirCatalogueSaasEcole(schoolId),
    enabled: hydrated,
  });

  if (!hydrated || isPending) {
    return <p className="text-sm text-muted-foreground">Calcul de la formule de l’établissement…</p>;
  }

  if (error || !data) {
    return (
      <Carte>
        <p role="alert" className="text-sm text-bad">Le catalogue tarifaire n’a pas pu être chargé.</p>
        <Button variant="outline" onClick={() => void refetch()}>Réessayer</Button>
      </Carte>
    );
  }

  const effectif = data.effectifActif ?? 0;
  const offre = data.offres.find((item) => item.billingPeriodMonths === periode);

  const lancerCheckout = async () => {
    if (!data.checkoutAvailable || !offre || checkoutPending) return;
    const idempotencyKey = requestId ?? crypto.randomUUID();
    setRequestId(idempotencyKey);
    setCheckoutPending(true);
    setCheckoutError(null);
    try {
      const url = await creerCheckoutSaasEcole(schoolId, periode, idempotencyKey);
      window.location.assign(url);
    } catch (cause) {
      setCheckoutError(cause instanceof Error ? cause.message : "Le paiement n’a pas pu être préparé.");
      setCheckoutPending(false);
    }
  };

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl">Abonnement de l’établissement</h1>
        <p className="text-sm text-muted-foreground">
          Le tarif est déterminé automatiquement à partir de l’effectif actif vérifié côté Supabase.
        </p>
      </div>

      <Carte>
        <TitreSection className="mt-0">Effectif de référence</TitreSection>
        <p className="font-display text-2xl tabular-nums">
          {nombre(effectif)} élève{effectif > 1 ? "s" : ""} actif{effectif > 1 ? "s" : ""}
        </p>
        <p className="text-sm text-muted-foreground">
          Les élèves archivés ne sont pas comptés. L’effectif n’est pas fourni par le navigateur.
        </p>
      </Carte>

      {effectif === 0 ? (
        <Carte>
          <TitreSection className="mt-0">Formule à déterminer</TitreSection>
          <p className="text-sm text-muted-foreground">
            Aucun élève actif n’est actuellement enregistré. Ajoutez au moins un élève actif
            pour déterminer la tranche et afficher le tarif de l’établissement.
          </p>
        </Carte>
      ) : (
        <>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg">Périodicité</h2>
          <div role="group" aria-label="Périodicité de l’abonnement" className="flex rounded-[10px] bg-muted p-1">
            {([3, 6, 12] as const).map((months) => (
              <button
                key={months}
                type="button"
                aria-pressed={months === periode}
                onClick={() => {
                  setPeriode(months);
                  setRequestId(null);
                  setCheckoutError(null);
                }}
                className={cn(
                  "min-h-9 rounded-[8px] px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden",
                  months === periode ? "bg-card shadow-card" : "text-muted-foreground",
                )}
              >
                {libellePeriode(months)}
              </button>
            ))}
          </div>
        </div>
  
        {offre ? (
          <Carte className="md:p-4">
            <p className="text-sm font-semibold text-muted-foreground">
              {libellePeriode(offre.billingPeriodMonths)}
            </p>
            <h2 className="text-lg font-semibold">{offre.name}</h2>
            <p className="flex flex-wrap items-baseline gap-2">
              <b className="font-display text-3xl tabular-nums">
                {argent(offre.priceMinor, offre.currency)}
              </b>
              <span className="text-sm text-muted-foreground">prix net de base</span>
            </p>
            <p className="text-sm text-muted-foreground">
              Tranche : {nombre(offre.minEleves)} à{" "}
              {offre.maxEleves === null ? "plus de 1 200" : nombre(offre.maxEleves)} élèves actifs.
            </p>
            <p className="text-sm text-muted-foreground">
              La formule affichée dépend de l’effectif constaté côté serveur.
            </p>
          </Carte>
        ) : (
          <Carte>
            <p className="text-sm text-bad">Aucun tarif disponible pour cette périodicité.</p>
            <Button variant="outline" onClick={() => void refetch()}>Actualiser</Button>
          </Carte>
        )}
  
  
        </>
      )}

      <Carte>
        <TitreSection className="mt-0">Paiement et accès</TitreSection>
        <p className="text-sm text-muted-foreground">
          Le tarif affiché est le prix net de base. OPT Gateway ajoute les frais au payeur
          selon la configuration du compte marchand ; aucun pourcentage n’est calculé par KING SCHOOL.
        </p>
        <Button
          type="button"
          disabled={!data.checkoutAvailable || !offre || checkoutPending}
          onClick={() => void lancerCheckout()}
        >
          {checkoutPending ? "Préparation du paiement…" : "Continuer vers OPT Gateway"}
        </Button>
        {!data.checkoutAvailable ? (
          <p className="text-sm text-muted-foreground">
            Paiement test indisponible : la clé sandbox, les méthodes actives, le webhook signé
            et le mode de frais payés par l’établissement ne sont pas encore configurés.
          </p>
        ) : null}
        {checkoutError ? <p role="alert" className="text-sm text-bad">{checkoutError}</p> : null}
        <p className="text-sm text-muted-foreground">
          Seul un webhook OPT Gateway signé confirme le paiement. Le retour du navigateur ne valide
          jamais une transaction. Un remboursement nécessite une revue manuelle ; il ne bloque pas
          automatiquement les notes, les bulletins ni les données scolaires existantes.
        </p>
      </Carte>
    </>
  );
}
