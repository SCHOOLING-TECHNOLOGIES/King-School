import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight, Plus, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { BottomSheet } from "@/components/ks/bottom-sheet";
import { Carte } from "@/components/ks/carte";
import { Champ } from "@/components/ks/champ";
import { EtatVide } from "@/components/ks/etat-vide";
import { Button } from "@/components/ui/button";
import { comptesMinistereQueryOptions } from "@/lib/comptes-queries";
import { creerCompteMinistere } from "@/lib/comptes.functions";
import { normaliserTelephone } from "@/lib/telephone";

import { CompteActions, EtatCompte, type CompteCible } from "./compte-actions";

const VIDE = { nom: "", telephone: "", motDePasse: "" };

function NouveauCompteMinistere({ ouvert, onFermer }: { ouvert: boolean; onFermer: () => void }) {
  const queryClient = useQueryClient();
  const creer = useServerFn(creerCompteMinistere);
  const [f, setF] = useState(VIDE);
  const [erreur, setErreur] = useState<string | null>(null);
  const champ = (cle: keyof typeof VIDE) => ({
    value: f[cle],
    onChange: (e: { target: { value: string } }) => setF((p) => ({ ...p, [cle]: e.target.value })),
  });
  function fermer() {
    setF(VIDE);
    setErreur(null);
    onFermer();
  }
  const mutation = useMutation({
    mutationFn: () => creer({ data: f }),
    onSuccess: async (r) => {
      if (!r.ok) return setErreur(r.erreur);
      toast.success("Compte Ministère créé.");
      await queryClient.invalidateQueries({ queryKey: comptesMinistereQueryOptions.queryKey });
      fermer();
    },
    onError: () => setErreur("Une erreur est survenue. Réessayez."),
  });
  function soumettre(e: FormEvent) {
    e.preventDefault();
    if (f.nom.trim().length < 2) return setErreur("Indiquez le nom complet.");
    if (!normaliserTelephone(f.telephone)) return setErreur("Numéro de téléphone invalide.");
    if (f.motDePasse.length < 8) return setErreur("Le mot de passe provisoire doit compter au moins 8 caractères.");
    setErreur(null);
    mutation.mutate();
  }
  return (
    <BottomSheet
      ouvert={ouvert}
      onFermer={fermer}
      titre="Nouveau compte Ministère"
      description="Ce compte voit uniquement des chiffres d'ensemble, sans aucun nom."
    >
      <form onSubmit={soumettre} className="flex flex-col gap-3" noValidate>
        <Champ label="Nom complet" autoComplete="off" {...champ("nom")} />
        <Champ label="Numéro de téléphone" type="tel" inputMode="tel" placeholder="081 234 5678" autoComplete="off" {...champ("telephone")} />
        <Champ
          label="Mot de passe provisoire"
          autoComplete="off"
          aide="8 caractères au minimum. Il devra être changé à la première connexion."
          {...champ("motDePasse")}
        />
        {erreur && (
          <p role="alert" className="rounded-[10px] bg-bad-soft px-3 py-2 text-sm font-semibold text-bad">
            {erreur}
          </p>
        )}
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Création…" : "Créer le compte"}
        </Button>
      </form>
    </BottomSheet>
  );
}

/** Onglet « Ministère » de la Plateforme. */
export function MinistereComptesPanel() {
  const { data: comptes } = useSuspenseQuery(comptesMinistereQueryOptions);
  const [creation, setCreation] = useState(false);
  const [cible, setCible] = useState<CompteCible | null>(null);
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <h1 className="truncate text-xl">Comptes du Ministère</h1>
        <Button size="sm" onClick={() => setCreation(true)}>
          <Plus /> Nouveau compte
        </Button>
      </div>
      {comptes.length === 0 ? (
        <EtatVide icone={<ShieldCheck />} titre="Aucun compte">
          Créez un compte pour ouvrir l'espace de statistiques anonymes.
        </EtatVide>
      ) : (
        <Carte flush className="lg:max-w-3xl">
          {comptes.map((c) => (
            <button
              key={c.id}
              type="button"
              className="flex w-full items-center gap-2.5 border-b border-border px-3 py-2.5 text-left last:border-b-0 hover:bg-muted focus-visible:bg-muted focus-visible:outline-hidden"
              onClick={() => setCible({ ...c, libelleRole: "Ministère" })}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <b className="truncate">{c.nom}</b>
                <span className="text-[12.5px] text-muted-foreground tabular-nums">{c.telephone}</span>
                <span><EtatCompte compte={c} /></span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          ))}
        </Carte>
      )}
      <NouveauCompteMinistere ouvert={creation} onFermer={() => setCreation(false)} />
      <CompteActions compte={cible} cleListe={comptesMinistereQueryOptions.queryKey} onFermer={() => setCible(null)} />
    </>
  );
}
