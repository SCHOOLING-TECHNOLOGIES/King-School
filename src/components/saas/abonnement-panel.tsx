import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { BottomSheet } from "@/components/ks/bottom-sheet";
import { Carte, TitreSection } from "@/components/ks/carte";
import { Chip } from "@/components/ks/chip";
import { Button } from "@/components/ui/button";
import { PLAFONDS, STATUT_ABONNEMENT, STATUT_PAIEMENT } from "@/lib/offres";
import { obtenirEspaceSaas, simulerSouscriptionSaas, type OffreSaas } from "@/lib/saas.functions";
import { cn } from "@/lib/utils";

const argent = (minor: number, currency: string) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(minor / 100);
const nombre = (n: number) => new Intl.NumberFormat("fr-FR").format(n);
const jour = (d: string) => new Date(d).toLocaleDateString("fr-FR");
const duree = (mois: number) => (mois === 12 ? "par an" : mois === 1 ? "par mois" : `pour ${mois} mois`);

export function AbonnementPanel() {
  const queryClient = useQueryClient();
  const simuler = useServerFn(simulerSouscriptionSaas);
  const [periode, setPeriode] = useState(1);
  const [choix, setChoix] = useState<OffreSaas | null>(null);
  const { data, isPending, error, refetch } = useQuery({ queryKey: ["espace-saas"], queryFn: () => obtenirEspaceSaas() });
  const souscrire = useMutation({
    mutationFn: (planId: string) => simuler({ data: { planId } }),
    onSuccess: async (r) => {
      if (!r.ok) return void toast.error(r.erreur);
      toast.success(r.message);
      setChoix(null);
      await queryClient.invalidateQueries({ queryKey: ["espace-saas"] });
    },
    onError: () => void toast.error("La simulation n'a pas été enregistrée."),
  });

  if (isPending) return <p className="text-sm text-muted-foreground">Chargement de l'abonnement…</p>;
  if (error || !data) {
    return (
      <Carte>
        <p role="alert" className="text-sm text-bad">L'abonnement n'a pas pu être chargé.</p>
        <Button variant="outline" onClick={() => void refetch()}>Réessayer</Button>
      </Carte>
    );
  }

  const { abonnement, abonne } = data;
  const periodes = [...new Set(data.offres.map((o) => o.billingPeriodMonths))].sort((a, b) => a - b);
  const periodeAffichee = periodes.includes(periode) ? periode : periodes[0];
  return (
    <>
      <h1 className="text-xl">Abonnement</h1>
      <div className="grid gap-3 tab:grid-cols-2 md:gap-4">
        <Carte>
          <TitreSection className="mt-0">Offre de l'école</TitreSection>
          <div className="flex items-center justify-between gap-2">
            <b className="font-display text-lg">{abonne && abonnement ? abonnement.planName : "Gratuit"}</b>
            <Chip ton={abonne ? "ok" : "mute"}>{abonne ? "Actif" : "Mode gratuit"}</Chip>
          </div>
          <p className="text-sm text-muted-foreground">
            {abonne && abonnement
              ? `Valable jusqu'au ${jour(abonnement.currentPeriodEnd)}.`
              : "Sans abonnement payé, les inscriptions, appels et notes restent des brouillons sur l'appareil pendant 72 heures."}
          </p>
          {!abonne && abonnement && (
            <p className="text-sm text-muted-foreground">
              Dernière demande : {abonnement.planName}, {STATUT_ABONNEMENT[abonnement.status].toLowerCase()}.
            </p>
          )}
        </Carte>
        <Carte>
          <TitreSection className="mt-0">Utilisation</TitreSection>
          {data.quotas.map((q) => {
            const part = q.limite ? Math.min(100, (q.utilise / q.limite) * 100) : 0;
            return (
              <div key={q.code} className="flex flex-col gap-1 text-sm">
                <div className="flex justify-between gap-3">
                  <span>{PLAFONDS[q.code].libelle}</span>
                  <b className="tabular-nums">
                    {nombre(q.utilise)}
                    <span className="font-normal text-muted-foreground"> {q.limite === null ? "sans limite" : `sur ${nombre(q.limite)}`}</span>
                  </b>
                </div>
                {q.limite !== null && (
                  <div className="h-1.5 overflow-hidden rounded-full bg-mute" aria-hidden="true">
                    <div className={cn("h-full rounded-full", part >= 100 ? "bg-bad" : part >= 80 ? "bg-sun" : "bg-brand")} style={{ width: `${part}%` }} />
                  </div>
                )}
              </div>
            );
          })}
        </Carte>
      </div>

      {data.offres.length > 0 && (
        <>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg">Offres</h2>
            {periodes.length > 1 && (
              <div role="group" aria-label="Durée" className="flex rounded-[10px] bg-muted p-1">
                {periodes.map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={p === periodeAffichee}
                    onClick={() => setPeriode(p)}
                    className={cn(
                      "min-h-9 rounded-[8px] px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden",
                      p === periodeAffichee ? "bg-card shadow-card" : "text-muted-foreground",
                    )}
                  >
                    {p === 12 ? "Annuel" : p === 1 ? "Mensuel" : `${p} mois`}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="grid gap-3 tab:grid-cols-3 md:gap-4">
            {data.offres.filter((o) => o.billingPeriodMonths === periodeAffichee).map((o) => (
              <Carte key={o.id} className="md:p-4">
                <h3 className="text-base font-semibold">{o.name}</h3>
                <p>
                  <b className="font-display text-2xl">{argent(o.priceMinor, o.currency)}</b>{" "}
                  <span className="text-sm text-muted-foreground">{duree(o.billingPeriodMonths)}</span>
                </p>
                <ul className="flex flex-1 flex-col gap-1 text-sm text-muted-foreground">
                  <li>{o.maxEleves === null ? "Élèves sans limite" : `Jusqu'à ${nombre(o.maxEleves)} élèves`}</li>
                  <li>Classes et reçus sans limite</li>
                  <li>Kin Assistant et travail hors ligne</li>
                </ul>
                <Button variant="outline" disabled={abonne} onClick={() => setChoix(o)}>Simuler cette offre</Button>
              </Carte>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Le paiement en ligne n'est pas encore ouvert. Une simulation ne débite rien et n'active aucun abonnement.
          </p>
        </>
      )}

      {data.historique.length > 0 && (
        <Carte>
          <TitreSection className="mt-0">Transactions de l'abonnement</TitreSection>
          <ul className="flex flex-col divide-y divide-border text-sm">
            {data.historique.map((t) => (
              <li key={t.id} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2">
                <span>{jour(t.createdAt)}</span>
                <span className="tabular-nums">{argent(t.amountMinor, t.currency)}</span>
                <span className="text-muted-foreground">{t.simulation ? "Simulation, rien n'a été débité" : STATUT_PAIEMENT[t.status]}</span>
              </li>
            ))}
          </ul>
        </Carte>
      )}

      <BottomSheet
        ouvert={choix !== null}
        onFermer={() => setChoix(null)}
        titre="Simuler la souscription"
        description="Aucun argent n'est débité et l'abonnement n'est pas activé."
      >
        {choix && (
          <>
            <p className="text-sm">
              Offre <b>{choix.name}</b>, {argent(choix.priceMinor, choix.currency)} {duree(choix.billingPeriodMonths)}.
            </p>
            <Button disabled={souscrire.isPending} onClick={() => souscrire.mutate(choix.id)}>
              {souscrire.isPending ? "Enregistrement…" : "Enregistrer la simulation"}
            </Button>
          </>
        )}
      </BottomSheet>
    </>
  );
}
