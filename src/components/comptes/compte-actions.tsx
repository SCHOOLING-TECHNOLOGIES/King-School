import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { BottomSheet } from "@/components/ks/bottom-sheet";
import { Champ } from "@/components/ks/champ";
import { Chip } from "@/components/ks/chip";
import { Button } from "@/components/ui/button";
import { definirCompteActif, definirRolesCompte, reinitialiserMotDePasse, voirTelephoneCompte } from "@/lib/comptes.functions";
import type { Role } from "@/lib/roles";
import { formaterTelephone } from "@/lib/telephone";

import { ChoixRoles } from "./choix-roles";

export interface CompteCible {
  id: string;
  nom: string;
  /** Numéro masqué. */
  telephone: string;
  libelleRole: string;
  /** Présent quand les rôles métier du compte peuvent être modifiés. */
  roles?: Role[];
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
  const enregistrerRoles = useServerFn(definirRolesCompte);
  const voirNumero = useServerFn(voirTelephoneCompte);
  const [motDePasse, setMotDePasse] = useState("");
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [numero, setNumero] = useState<string | null>(null);
  const rolesAffiches = roles ?? compte?.roles ?? [];

  function fermer() {
    setMotDePasse("");
    setRoles(null);
    setNumero(null);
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

  const changerRoles = useMutation({
    mutationFn: () => enregistrerRoles({ data: { userId: compte?.id ?? "", roles: rolesAffiches } }),
    onSuccess: async (resultat) => {
      if (!resultat.ok) return void toast.error(resultat.erreur);
      toast.success("Rôles enregistrés.");
      await queryClient.invalidateQueries({ queryKey: cleListe });
      fermer();
    },
    onError: () => void toast.error("Une erreur est survenue. Réessayez."),
  });

  const telephone = useMutation({
    mutationFn: () => voirNumero({ data: { userId: compte?.id ?? "" } }),
    onSuccess: (resultat) => {
      if (!resultat.ok) return void toast.error(resultat.erreur);
      setNumero(resultat.telephone);
      toast.success("Numéro affiché. La consultation est inscrite au journal.");
    },
    onError: () => void toast.error("Le numéro n'a pas pu être affiché."),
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
        ? { description: compte.libelleRole }
        : {})}
    >
      {compte && (
        <>
          <div>
            <EtatCompte compte={compte} />
          </div>
          <div className="flex min-h-11 items-center justify-between gap-2 rounded-[10px] bg-muted px-3 text-sm">
            <span className="tabular-nums">{numero ? formaterTelephone(numero) : compte.telephone}</span>
            {!numero && (
              <Button variant="ghost" size="sm" disabled={telephone.isPending} onClick={() => telephone.mutate()}>
                Afficher le numéro
              </Button>
            )}
          </div>
          {compte.roles && (
            <div className="flex flex-col gap-3 border-y border-border py-3">
              <ChoixRoles roles={rolesAffiches} onChange={setRoles} />
              <Button
                variant="outline"
                disabled={changerRoles.isPending || !roles || !rolesAffiches.length}
                onClick={() => changerRoles.mutate()}
              >
                {changerRoles.isPending ? "Enregistrement…" : "Enregistrer les rôles"}
              </Button>
            </div>
          )}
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
