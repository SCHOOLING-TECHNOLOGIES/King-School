import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CloudUpload, WifiOff } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { BottomSheet } from "@/components/ks/bottom-sheet";
import { Button } from "@/components/ui/button";
import { useEnLigne } from "@/hooks/use-en-ligne";
import { useEspaceTemporaire } from "@/hooks/use-espace-temporaire";
import { compterSaisiesExpirees, modifierActionTemporaire } from "@/lib/mode-temporaire";
import { enregistrerNotes } from "@/lib/resultats.functions";
import type { Role } from "@/lib/roles";
import { creerEleve } from "@/lib/scolarite.functions";
import { decrireSaisie, retirerSaisie, ROLES_SAISIE_HORS_LIGNE, saisiesEnAttente, synchroniserSaisies } from "@/lib/synchronisation";
import { cn } from "@/lib/utils";
import { creerSessionAppel, enregistrerPresences, listerSessionsAppel } from "@/lib/vie-scolaire.functions";

const saisies = (n: number) => `${n} saisie${n > 1 ? "s" : ""}`;

/** État du réseau et saisies à envoyer. L'envoi se fait ici, quel que soit l'écran ouvert. */
export function BandeauReseau({ userId, role, etablissementId }: { userId: string; role: Role; etablissementId: string | null }) {
  const queryClient = useQueryClient();
  const enLigne = useEnLigne();
  const espace = useEspaceTemporaire(userId);
  const [ouvert, setOuvert] = useState(false);
  const enCours = useRef(false);
  const [expirees] = useState(() => compterSaisiesExpirees(userId));
  const eleve = useServerFn(creerEleve);
  const notes = useServerFn(enregistrerNotes);
  const appel = useServerFn(creerSessionAppel);
  const appels = useServerFn(listerSessionsAppel);
  const presences = useServerFn(enregistrerPresences);

  const attente = saisiesEnAttente(espace, role);
  const aEnvoyer = attente.filter((a) => !a.refus).length;
  const refusees = attente.length - aEnvoyer;

  const envoyer = useCallback(async () => {
    if (enCours.current || !navigator.onLine) return;
    enCours.current = true;
    try {
      const travail = () => synchroniserSaisies(userId, role, {
        creerEleve: (data) => eleve({ data }),
        enregistrerNotes: (data) => notes({ data }),
        creerAppel: (data) => appel({ data }),
        listerAppels: (classeId) => appels({ data: { classeId } }),
        enregistrerPresences: (data) => presences({ data }),
      });
      // Deux onglets ouverts n'envoient pas la même saisie en même temps.
      const bilan = navigator.locks
        ? await navigator.locks.request(`kin-school-sync-${userId}`, { ifAvailable: true }, (verrou) => (verrou ? travail() : null))
        : await travail();
      if (!bilan) return;
      if (bilan.envoyees) {
        toast.success(`${saisies(bilan.envoyees)} envoyée${bilan.envoyees > 1 ? "s" : ""} à l'école.`);
        await Promise.all(["scolarite", "resultats", "vie-scolaire"].map((cle) => queryClient.invalidateQueries({ queryKey: [cle] })));
      }
      if (bilan.refusees) toast.error(`${saisies(bilan.refusees)} refusée${bilan.refusees > 1 ? "s" : ""}. Ouvrez la liste pour voir pourquoi.`);
    } finally {
      enCours.current = false;
    }
  }, [userId, role, eleve, notes, appel, appels, presences, queryClient]);

  useEffect(() => {
    if (!enLigne || !aEnvoyer) return;
    void envoyer();
    const reprise = window.setInterval(() => void envoyer(), 30_000);
    return () => window.clearInterval(reprise);
  }, [enLigne, aEnvoyer, envoyer]);

  // Une ancienne saisie de la version à durée limitée reste annoncée si elle a été retirée.
  const precedent = useRef(espace);
  useEffect(() => {
    const avant = precedent.current;
    precedent.current = espace;
    const perdues = !espace && avant && avant.expireLe <= Date.now() ? saisiesEnAttente(avant, role).length : 0;
    if (perdues) toast.error(`Une saisie n'a pas pu être synchronisée : ${saisies(perdues)} à vérifier.`, { duration: 15_000 });
  }, [espace, role]);
  useEffect(() => {
    if (expirees) toast.error(`Une saisie n'a pas pu être synchronisée : ${saisies(expirees)} à vérifier.`, { duration: 15_000, id: "saisies-expirees" });
  }, [expirees]);

  if (enLigne && !attente.length) return null;
  const abonne = role !== "parent" && Boolean(etablissementId);
  const limite = espace?.mode === "gratuit" ? new Date(espace.expireLe).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "";
  return (
    <div
      role="status"
      className={cn(
        "flex flex-none items-center gap-2 px-3.5 py-1.5 text-[13px] md:col-start-2 md:row-start-2 md:px-6 lg:px-8",
        refusees ? "bg-bad-soft text-bad" : "bg-sun text-sun-foreground",
      )}
    >
      {enLigne ? <CloudUpload className="size-4 shrink-0" aria-hidden="true" /> : <WifiOff className="size-4 shrink-0" aria-hidden="true" />}
      <span className="min-w-0 flex-1">
        {!enLigne && "Hors ligne. "}
        {refusees
          ? `${saisies(refusees)} refusée${refusees > 1 ? "s" : ""} par l'école.`
          : aEnvoyer
            ? `${saisies(aEnvoyer)} à envoyer dès le retour du réseau.`
            : abonne && ROLES_SAISIE_HORS_LIGNE.includes(role)
              ? "Vos saisies resteront sur cet appareil jusqu'à leur synchronisation."
              : "Reconnectez-vous à Internet pour enregistrer."}
      </span>
      {attente.length > 0 && (
        <button type="button" className="min-h-8 shrink-0 font-semibold underline underline-offset-2" onClick={() => setOuvert(true)}>
          Voir
        </button>
      )}
      <BottomSheet
        ouvert={ouvert}
        onFermer={() => setOuvert(false)}
        titre="Saisies à envoyer"
        description={attente.length ? "Elles sont gardées sur cet appareil jusqu'à leur synchronisation." : "Tout a été envoyé."}
      >
        {attente.map((a) => (
          <div key={a.id} className="flex flex-col gap-2 rounded-[14px] border border-border p-3 text-sm text-foreground">
            <b>{decrireSaisie(a)}</b>
            <p className={a.refus ? "text-bad" : "text-muted-foreground"}>
              {a.refus ?? (enLigne ? "Envoi en cours" : "Partira au retour d'Internet")}
            </p>
            <div className="flex gap-2">
              {a.refus && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!enLigne}
                  onClick={() => modifierActionTemporaire(userId, a.id, { refus: undefined })}
                >
                  Réessayer
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  retirerSaisie(userId, a);
                  toast.success("Saisie supprimée de cet appareil.");
                }}
              >
                Supprimer
              </Button>
            </div>
          </div>
        ))}
      </BottomSheet>
    </div>
  );
}
