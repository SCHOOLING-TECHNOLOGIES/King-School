import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Landmark, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { BottomSheet } from "@/components/ks/bottom-sheet";
import { Carte } from "@/components/ks/carte";
import { Champ } from "@/components/ks/champ";
import { Chip } from "@/components/ks/chip";
import { EtatVide } from "@/components/ks/etat-vide";
import { Button } from "@/components/ui/button";
import { creerCompteMinistere, listerComptesMinistere } from "@/lib/comptes.functions";
import { LIBELLE_ROLE } from "@/lib/roles";
import { formaterTelephone } from "@/lib/telephone";

import { CompteActions, EtatCompte, type CompteCible } from "./compte-actions";

const CLE = ["comptes-ministere"] as const;

export function ComptesMinisterePanel() {
  const queryClient = useQueryClient();
  const comptes = useQuery({ queryKey: CLE, queryFn: () => listerComptesMinistere() });
  const creer = useServerFn(creerCompteMinistere);
  const [creation, setCreation] = useState(false);
  const [cible, setCible] = useState<CompteCible | null>(null);
  const [nom, setNom] = useState("");
  const [telephone, setTelephone] = useState("");
  const [motDePasse, setMotDePasse] = useState("");

  function fermerCreation() {
    setCreation(false);
    setNom("");
    setTelephone("");
    setMotDePasse("");
  }

  const mutation = useMutation({
    mutationFn: () => creer({ data: { nom, telephone, motDePasse } }),
    onSuccess: async (resultat) => {
      if (!resultat.ok) return void toast.error(resultat.erreur);
      toast.success("Compte Ministère créé.");
      await queryClient.invalidateQueries({ queryKey: CLE });
      fermerCreation();
    },
    onError: () => toast.error("Le compte Ministère n'a pas pu être créé."),
  });

  function soumettre(event: FormEvent) {
    event.preventDefault();
    if (nom.trim().length < 2) return void toast.error("Indiquez le nom du titulaire.");
    if (motDePasse.length < 8) return void toast.error("Le mot de passe doit compter au moins 8 caractères.");
    mutation.mutate();
  }

  return (
    <Carte flush>
      <div className="flex items-center justify-between gap-2 border-b border-border bg-muted px-3 py-2.5">
        <div>
          <h2 className="text-base">Comptes Ministère</h2>
          <p className="text-xs text-muted-foreground">Espace distinct, sans rattachement à une école.</p>
        </div>
        <Button size="sm" onClick={() => setCreation(true)}><Plus /> Créer</Button>
      </div>
      {comptes.isPending ? <p className="px-3 py-4 text-sm text-muted-foreground">Chargement…</p>
        : comptes.isError ? <p className="px-3 py-4 text-sm text-bad">Liste des comptes indisponible.</p>
        : comptes.data?.length ? comptes.data.map((compte) => (
          <button key={compte.id} type="button" onClick={() => setCible({
            id: compte.id, nom: compte.nom, telephone: compte.telephone,
            libelleRole: LIBELLE_ROLE.minedu_admin, actif: compte.actif, doitChangerMdp: compte.doitChangerMdp,
          })} className="flex w-full items-center gap-3 border-b border-border px-3 py-2.5 text-left last:border-0 hover:bg-muted">
            <Landmark className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <b className="truncate text-sm">{compte.nom}</b>
              <span className="text-xs text-muted-foreground tabular-nums">{formaterTelephone(compte.telephone)}</span>
              <span className="flex gap-1.5"><Chip ton="info">MINEDU-NC</Chip><EtatCompte compte={compte} /></span>
            </span>
          </button>
        )) : <EtatVide icone={<Landmark />} titre="Aucun compte Ministère">Créez le premier compte institutionnel.</EtatVide>}

      <BottomSheet ouvert={creation} onFermer={fermerCreation} titre="Nouveau compte Ministère"
        description="Le compte n'est associé à aucune école. Les indicateurs restent désactivés jusqu'à validation des vues agrégées.">
        <form className="flex flex-col gap-3" onSubmit={soumettre} noValidate>
          <Champ label="Nom du titulaire" value={nom} onChange={(event) => setNom(event.target.value)} />
          <Champ label="Téléphone" type="tel" inputMode="tel" autoComplete="off" value={telephone}
            onChange={(event) => setTelephone(event.target.value)} />
          <Champ label="Mot de passe provisoire" type="text" autoComplete="off" value={motDePasse}
            aide="8 caractères au minimum. À changer à la première connexion."
            onChange={(event) => setMotDePasse(event.target.value)} />
          <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Création…" : "Créer le compte"}</Button>
        </form>
      </BottomSheet>
      <CompteActions compte={cible} cleListe={CLE} onFermer={() => setCible(null)} />
    </Carte>
  );
}
