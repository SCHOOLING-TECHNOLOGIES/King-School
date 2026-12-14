import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { BottomSheet } from "@/components/ks/bottom-sheet";
import { Champ } from "@/components/ks/champ";
import { Chip } from "@/components/ks/chip";
import { Button } from "@/components/ui/button";
import { definirCompteActif, reinitialiserMotDePasse } from "@/lib/comptes.functions";
import { formaterTelephone } from "@/lib/telephone";

export interface CompteCible {
  id: string;
  nom: string;
  telephone: string;
  libelleRole: string;
  actif: boolean;
  doitChangerMdp: boolean;
}

export function EtatCompte({ compte }: { compte: Pick<CompteCible, "actif" | "doitChangerMdp"> }) {
  if (!compte.actif) return <Chip ton="bad">Désactivé</Chip>;
  if (compte.doitChangerMdp) return <Chip ton="warn">Mot de passe provisoire</Chip>;
  return <Chip ton="ok">Actif</Chip>;
}

/** Actions sur un compte géré : nouveau mot de passe provisoire, désactivation, réactivation. */
export function CompteActions({
  compte,
  cleListe,
  onFermer,
}: {
  compte: CompteCible | null;
  cleListe: readonly string[];
  onFermer: () => void;
}) {
  const queryClient = useQueryClient();
  const basculer = useServerFn(definirCompteActif);
  const reinitialiser = useServerFn(reinitialiserMotDePasse);
  const [motDePasse, setMotDePasse] = useState("");

  function fermer() {
    setMotDePasse("");
    onFermer();
  }

  const actif = useMutation({
    mutationFn: (valeur: boolean) => basculer({ data: { userId: compte?.id ?? "", actif: valeur } }),
    onSuccess: async (resultat, valeur) => {
      if (!resultat.ok) return void toast.error(resultat.erreur);
      toast.success(valeur ? "Compte réactivé." : "Compte désactivé.");
      await queryClient.invalidateQueries({ queryKey: cleListe });
      fermer();
    },
    onError: () => void toast.error("Une erreur est survenue. Réessayez."),
  });

  const mdp = useMutation({
    mutationFn: () => reinitialiser({ data: { userId: compte?.id ?? "", motDePasse } }),
    onSuccess: async (resultat) => {
      if (!resultat.ok) return void toast.error(resultat.erreur);
      toast.success("Mot de passe provisoire enregistré.");
      await queryClient.invalidateQueries({ queryKey: cleListe });
      fermer();
    },
    onError: () => void toast.error("Une erreur est survenue. Réessayez."),
  });

  function soumettre(e: FormEvent) {
    e.preventDefault();
    if (motDePasse.length < 8) return void toast.error("Le mot de passe doit compter au moins 8 caractères.");
    mdp.mutate();
  }

  return (
    <BottomSheet
      ouvert={compte !== null}
      onFermer={fermer}
      titre={compte?.nom ?? "Compte"}
      {...(compte
        ? { description: `${compte.libelleRole} · ${formaterTelephone(compte.telephone)}` }
        : {})}
    >
      {compte && (
        <>
          <div>
            <EtatCompte compte={compte} />
          </div>
          <form onSubmit={soumettre} className="flex flex-col gap-3" noValidate>
            <Champ
              label="Nouveau mot de passe provisoire"
              type="text"
              autoComplete="off"
              aide="À transmettre à la personne. Elle devra le changer à sa prochaine connexion."
              value={motDePasse}
              onChange={(e) => setMotDePasse(e.target.value)}
            />
            <Button type="submit" variant="outline" disabled={mdp.isPending || !motDePasse}>
              {mdp.isPending ? "Enregistrement…" : "Réinitialiser le mot de passe"}
            </Button>
          </form>
          {compte.actif ? (
            <Button variant="destructive" disabled={actif.isPending} onClick={() => actif.mutate(false)}>
              Désactiver le compte
            </Button>
          ) : (
            <Button disabled={actif.isPending} onClick={() => actif.mutate(true)}>
              Réactiver le compte
            </Button>
          )}
        </>
      )}
    </BottomSheet>
  );
}
